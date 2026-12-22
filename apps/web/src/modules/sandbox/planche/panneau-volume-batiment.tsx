/**
 * Panneau « Volume vers bâtiment » (cas 4, lot C1, suite point 5a : D4-F5-023 ; maquette
 * `cas-4/maquettes/c1-suite-5a-volume.png`). Présentation seulement : l'aperçu (étages, altitudes, murs, surfaces
 * indicatives et contours) est calculé par la Planche sans rien modifier ; « Créer » publie un pas par étage.
 */
import { useState } from "react";
import type { EtageVolume, SignalPoteauVolume, SourcePoteauVolume } from "@parcours/sandbox-planche-model";
import { SectionPliable } from "./section-pliable";
import { t } from "../messages";

const arreter = (e: { stopPropagation: () => void }) => e.stopPropagation();

export interface SaisieVolumeBatiment {
  readonly hauteur: string;
  readonly murs: string;
  readonly cote: "interieur" | "axe" | "exterieur";
  readonly dalles: string;
  readonly nom: string;
  readonly altitude: string;
}

type EtageApercu = EtageVolume;

export interface PropsPanneauVolume {
  readonly volume: boolean;
  readonly saisie: SaisieVolumeBatiment;
  /** Hauteur du volume (m) ; `null` si l'objet n'est pas un volume. */
  readonly hauteurVolume: number | null;
  readonly etages: readonly EtageApercu[] | null;
  readonly erreur: string | null;
  readonly lecture: boolean;
  readonly separateur: "." | ",";
  readonly onSaisie: (s: SaisieVolumeBatiment) => void;
  readonly onCreer: () => void;
  readonly onAnnuler: () => void;
  readonly groupesPoteaux?: readonly { readonly id: string; readonly nom: string }[];
  readonly sourcesPoteaux?: readonly SourcePoteauVolume[];
  readonly rapportPoteaux?: readonly SignalPoteauVolume[];
  readonly rapportFinal?: readonly SignalPoteauVolume[] | null;
  readonly poteauxBloquants?: boolean;
  readonly onSourcesPoteaux?: (sources: readonly SourcePoteauVolume[]) => void;
}

const MOTIFS = {
  source: "Source indisponible, masquée ou déjà attribuée.",
  niveau: "Étage non choisi ou absent de l’aperçu.",
  ouvert: "Contour ouvert ou ramifié.",
  "hors-plan": "Contour non horizontal.",
  contour: "Contour invalide ou auto-intersecté.",
  "hors-emprise": "Hors de l’emprise ou trop près d’un mur.",
  conflit: "Contour superposé à un autre poteau proposé.",
  limite: "Source trop complexe pour cette opération.",
} satisfies Record<SignalPoteauVolume["motif"], string>;

export function RapportPoteauxVolume({ signaux, separateur }: { readonly signaux: readonly SignalPoteauVolume[]; readonly separateur: "." | "," }) {
  if (!signaux.length) return null;
  const n = (x: number) => x.toFixed(3).replace(".", separateur);
  return (
    <section data-planche-volume-rapport aria-label="Contours de poteaux non reconnus">
      <p className="inspecteur-aide">Contours de poteaux non reconnus</p>
      <ul>
        {signaux.map((r, i) => (
          <li key={i} data-planche-volume-signal={r.motif}>
            <b>{r.calque ?? r.source.groupe}</b> · <span translate="no">{r.source.niveau || "—"} · {r.id}</span> · <span>{MOTIFS[r.motif]}</span>
            {r.position && <span translate="no"> · ({n(r.position.x)} ; {n(r.position.y)} ; {n(r.position.z)}) m</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Plan schématique du niveau : périmètre/dalle, un trait par mur et chaque contour de poteau à sa position réelle. */
function DessinEtageVolume({ e }: { readonly e: EtageApercu }) {
  const xs = e.contour.map((v) => v.x);
  const ys = e.contour.map((v) => -v.y);
  const xmin = Math.min(...xs);
  const ymin = Math.min(...ys);
  const largeur = Math.max(...xs) - xmin;
  const profondeur = Math.max(...ys) - ymin;
  const marge = Math.max(largeur, profondeur) * 0.05;
  const pts = (c: readonly { x: number; y: number }[]) => c.map((v) => `${v.x - xmin},${-v.y - ymin}`).join(" ");
  return (
    <svg role="img" aria-label="Aperçu des murs, de la dalle et des poteaux" viewBox={`${-marge} ${-marge} ${largeur + 2 * marge} ${profondeur + 2 * marge}`} width="100%" height={110} data-planche-volume-apercu-etage={e.nom}>
      <polygon points={pts(e.contour)} fill="currentColor" fillOpacity={0.07} />
      {e.contour.map((a, i) => {
        const b = e.contour[(i + 1) % e.contour.length]!;
        return <line key={i} x1={a.x - xmin} y1={-a.y - ymin} x2={b.x - xmin} y2={-b.y - ymin} stroke="currentColor" strokeWidth={2} vectorEffect="non-scaling-stroke" />;
      })}
      {e.propositionsPoteaux.map((a) => (
        <polygon key={a.id} data-planche-volume-poteau={a.id} points={pts(a.contour)} fill="currentColor" fillOpacity={0.65} stroke="currentColor" strokeWidth={1} vectorEffect="non-scaling-stroke">
          <title translate="no">{a.calque ?? a.id}</title>
        </polygon>
      ))}
    </svg>
  );
}

export function PanneauVolumeBatiment(p: PropsPanneauVolume) {
  const [groupe, setGroupe] = useState("");
  const [niveau, setNiveau] = useState("");
  if (!p.volume && p.rapportFinal) return (
    <div className="planche-controle planche-scinder" data-planche-volume="fini">
      <p className="inspecteur-aide">Bâtiment créé. Les contours signalés n’ont pas été convertis.</p>
      <RapportPoteauxVolume signaux={p.rapportFinal} separateur={p.separateur} />
      <button type="button" onClick={p.onAnnuler}>{t("planche.scinder-mur.annuler")}</button>
    </div>
  );
  if (!p.volume) return <div className="planche-controle planche-scinder" data-planche-volume="aucun"><p className="inspecteur-aide">{t("planche.volume-batiment.aucun")}</p></div>;
  const n = (x: number, d = 2) => x.toFixed(d).replace(".", p.separateur);
  const s = p.saisie;
  const creationPossible = !!p.etages && !p.poteauxBloquants && !p.lecture;
  const champ = (cle: keyof SaisieVolumeBatiment, large = false) => (
    <input
      className={large ? "planche-volume-nom" : undefined}
      value={s[cle]}
      inputMode={cle === "nom" ? "text" : "decimal"}
      disabled={p.lecture}
      onKeyDown={(e) => {
        arreter(e);
        if (e.key === "Enter" && creationPossible) p.onCreer();
      }}
      onChange={(e) => p.onSaisie({ ...s, [cle]: e.target.value })}
      data-planche-volume-saisie={cle}
    />
  );
  const e = p.etages;
  const total = e ? e.reduce((a, x) => a + x.surface, 0) : 0;
  const murs = e ? e.reduce((a, x) => a + x.murs, 0) : 0;
  const poteaux = e ? e.reduce((a, x) => a + x.poteaux, 0) : 0;
  const sources = p.sourcesPoteaux ?? [];
  const groupes = p.groupesPoteaux ?? [];
  const disponibles = groupes.filter((g) => !sources.some((v) => v.groupe === g.id));
  const ajoutPossible = !p.lecture && !!p.onSourcesPoteaux && disponibles.some((g) => g.id === groupe) && !!e?.some((x) => x.nom === niveau);
  const ajouterSource = () => {
    if (!ajoutPossible) return;
    p.onSourcesPoteaux?.([...sources, { groupe, niveau }]);
    setGroupe("");
    setNiveau("");
  };
  const texteEtages = (() => {
    if (!e || !e.length) return "";
    const h = e[0]!.hauteur;
    const dernier = e[e.length - 1]!.hauteur;
    if (e.length === 1) return t("planche.volume-batiment.etages.un", { h: n(h) });
    if (Math.abs(dernier - h) > 1e-6) return t("planche.volume-batiment.etages.reste", { n: String(e.length), h: n(h), d: n(dernier) });
    return t("planche.volume-batiment.etages.plusieurs", { n: String(e.length), h: n(h) });
  })();
  return (
    <div className="planche-controle planche-scinder planche-volume" data-planche-volume={e && !p.poteauxBloquants ? "pret" : "refuse"}>
      <p className="inspecteur-aide">{t("planche.volume-batiment.intro")}</p>
      <table className="planche-scinder-table planche-table-reglages">
        <thead>
          <tr>
            <th colSpan={2}>{t("planche.volume-batiment.reglages")}</th>
          </tr>
        </thead>
        <tbody>
          <tr className="sel">
            <td>{t("planche.volume-batiment.hauteur")}</td>
            <td className="planche-reduire-saisie">{champ("hauteur")} m</td>
          </tr>
          <tr>
            <td>{t("planche.volume-batiment.murs")}</td>
            <td className="planche-reduire-saisie">
              {champ("murs")} m · {t("planche.volume-batiment.cote")}{" "}
              <select value={s.cote} disabled={p.lecture} onChange={(ev) => p.onSaisie({ ...s, cote: ev.target.value as SaisieVolumeBatiment["cote"] })} onKeyDown={arreter} data-planche-volume-cote>
                {(["interieur", "axe", "exterieur"] as const).map((c) => (
                  <option key={c} value={c}>
                    {t(`planche.volume-batiment.cote.${c}`)}
                  </option>
                ))}
              </select>
            </td>
          </tr>
          <tr>
            <td>{t("planche.volume-batiment.dalles")}</td>
            <td className="planche-reduire-saisie">{champ("dalles")} m</td>
          </tr>
          <tr>
            <td>{t("planche.volume-batiment.premier")}</td>
            <td className="planche-reduire-saisie">
              {champ("nom", true)} {t("planche.volume-batiment.a")} {champ("altitude")} m
            </td>
          </tr>
        </tbody>
      </table>
      {p.onSourcesPoteaux && (
        <section className="planche-champs" data-planche-volume-sources>
          <p className="inspecteur-aide">Poteaux : choisir un groupe de contours ou un calque DXF et son étage.</p>
          <div className="planche-types-murs-boutons">
            <select aria-label="Groupe ou calque de poteaux" data-planche-volume-groupe value={groupe} disabled={p.lecture} onChange={(ev) => setGroupe(ev.target.value)} onKeyDown={arreter}>
              <option value="">Choisir un groupe</option>
              {disponibles.map((g) => <option key={g.id} value={g.id} translate="no">{g.nom}</option>)}
            </select>
            <select aria-label="Étage des poteaux" data-planche-volume-etage-poteaux value={niveau} disabled={p.lecture} onChange={(ev) => setNiveau(ev.target.value)} onKeyDown={arreter}>
              <option value="">Choisir un étage</option>
              {e?.map((x) => <option key={x.nom} value={x.nom} translate="no">{x.nom}</option>)}
            </select>
            <button type="button" data-planche-volume-ajouter-source disabled={!ajoutPossible} onClick={ajouterSource}>Affecter</button>
          </div>
          {sources.length > 0 && (
            <ul>
              {sources.map((v, i) => (
                <li key={v.groupe}>
                  <span translate="no">{groupes.find((g) => g.id === v.groupe)?.nom ?? v.groupe} · {v.niveau}</span>{" "}
                  <button type="button" data-planche-volume-retirer-source={v.groupe} disabled={p.lecture} onClick={() => p.onSourcesPoteaux?.(sources.filter((_, j) => j !== i))}>Retirer</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <table className="planche-scinder-table planche-table-blocs">
        <thead>
          <tr>
            <th>{t("planche.volume-batiment.niveau")}</th>
            <th className="n">{t("planche.volume-batiment.altitude")}</th>
            <th className="n">{t("planche.volume-batiment.nb-murs")}</th>
            <th className="n">{t("planche.volume-batiment.nb-dalles")}</th>
            <th className="n">{t("planche.volume-batiment.nb-poteaux")}</th>
            <th className="n">{t("planche.volume-batiment.surface")}</th>
          </tr>
        </thead>
        <tbody>
          {e?.map((x) => (
            <tr key={x.nom} data-planche-volume-niveau={x.nom} data-altitude={x.altitude}>
              <td translate="no">{x.nom}</td>
              <td className="n" data-libelle={t("planche.volume-batiment.altitude")}>{n(x.altitude)} m</td>
              <td className="n" data-libelle={t("planche.volume-batiment.nb-murs")}>{x.murs}</td>
              <td className="n" data-libelle={t("planche.volume-batiment.nb-dalles")}>{x.dalles}</td>
              <td className="n" data-libelle={t("planche.volume-batiment.nb-poteaux")} data-planche-volume-nb-poteaux>{x.poteaux}</td>
              <td className="n" data-libelle={t("planche.volume-batiment.surface")}>{n(x.surface, 1)} m²</td>
            </tr>
          ))}
          {e && (
            <tr data-planche-volume-total={total}>
              <td>
                <b>{t("planche.volume-batiment.total")}</b>
              </td>
              <td />
              <td className="n" data-libelle={t("planche.volume-batiment.nb-murs")}>{murs}</td>
              <td className="n" data-libelle={t("planche.volume-batiment.nb-dalles")}>{e.length}</td>
              <td className="n" data-libelle={t("planche.volume-batiment.nb-poteaux")}>{poteaux}</td>
              <td className="n" data-libelle={t("planche.volume-batiment.surface")}>
                <b>{n(total, 1)} m²</b> <span className="planche-volume-indicatif">{t("planche.volume-batiment.indicatif")}</span>
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {e && <SectionPliable nom="apercu-plan" titre="Aperçu en plan par étage" resume={t("planche.volume-batiment.apercu.resume", { etages: String(e.length), murs: String(murs), dalles: String(e.length), poteaux: String(poteaux) })}>
        {e.map((x) => <figure key={x.nom} style={{ margin: "0 0 0.5rem" }}><figcaption translate="no">{x.nom}</figcaption><DessinEtageVolume e={x} /></figure>)}
      </SectionPliable>}
      <RapportPoteauxVolume signaux={p.rapportPoteaux ?? []} separateur={p.separateur} />
      {p.poteauxBloquants && <p className="planche-scinder-erreur" role="alert">Source de poteaux ou étage non valide : rien n’a été créé.</p>}
      <div className="planche-types-murs-boutons">
        <button type="button" className="est-principal" disabled={!creationPossible} onClick={p.onCreer} data-planche-volume-creer>
          {t("planche.volume-batiment.creer")}
        </button>
        <button type="button" onClick={p.onAnnuler} data-planche-volume-annuler>
          {t("planche.scinder-mur.annuler")}
        </button>
      </div>
      {p.erreur ? (
        <p className="planche-scinder-erreur" role="alert" data-planche-volume-erreur>
          {p.erreur}
        </p>
      ) : (
        e &&
        p.hauteurVolume !== null && (
          <p className="planche-reduire-note" data-planche-volume-note>
            {t("planche.volume-batiment.note", { hauteur: n(p.hauteurVolume), etages: texteEtages })}
          </p>
        )
      )}
      <p className="inspecteur-aide">Un pas d’historique par étage. Le volume d’origine est conservé, masqué à la fin.</p>
    </div>
  );
}
