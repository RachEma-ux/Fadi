/**
 * Panneau « Volume vers bâtiment » (cas 4, lot C1, suite point 5a : D4-F5-023 ; maquette
 * `cas-4/maquettes/c1-suite-5a-volume.png`). Présentation seulement : l'aperçu (étages, altitudes, murs, surfaces
 * indicatives) est calculé par la Planche sans rien modifier ; « Créer » fait un seul pas d'historique.
 */
import { ChampNombre } from "./champ-nombre";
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

export interface EtageApercu {
  readonly nom: string;
  readonly altitude: number;
  readonly hauteur: number;
  readonly murs: number;
  readonly surface: number;
}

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
}

export function PanneauVolumeBatiment(p: PropsPanneauVolume) {
  if (!p.volume) return <div className="planche-controle planche-scinder" data-planche-volume="aucun"><p className="inspecteur-aide">{t("planche.volume-batiment.aucun")}</p></div>;
  const n = (x: number, d = 2) => x.toFixed(d).replace(".", p.separateur);
  const s = p.saisie;
  const champ = (cle: keyof SaisieVolumeBatiment, large = false) => (
    <ChampNombre
      className={large ? "planche-volume-nom" : undefined}
      value={s[cle]}
      inputMode={cle === "nom" ? "text" : "decimal"}
      disabled={p.lecture}
      onKeyDown={(e) => {
        arreter(e);
        if (e.key === "Enter" && p.etages) p.onCreer();
      }}
      onChange={(e) => p.onSaisie({ ...s, [cle]: e.target.value })}
      data-planche-volume-saisie={cle}
    />
  );
  const e = p.etages;
  const total = e ? e.reduce((a, x) => a + x.surface, 0) : 0;
  const murs = e ? e.reduce((a, x) => a + x.murs, 0) : 0;
  const texteEtages = (() => {
    if (!e || !e.length) return "";
    const h = e[0]!.hauteur;
    const dernier = e[e.length - 1]!.hauteur;
    if (e.length === 1) return t("planche.volume-batiment.etages.un", { h: n(h) });
    if (Math.abs(dernier - h) > 1e-6) return t("planche.volume-batiment.etages.reste", { n: String(e.length), h: n(h), d: n(dernier) });
    return t("planche.volume-batiment.etages.plusieurs", { n: String(e.length), h: n(h) });
  })();
  return (
    <div className="planche-controle planche-scinder planche-volume" data-planche-volume={e ? "pret" : "refuse"}>
      <p className="inspecteur-aide">{t("planche.volume-batiment.intro")}</p>
      <table className="planche-scinder-table">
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
      <table className="planche-scinder-table">
        <thead>
          <tr>
            <th>{t("planche.volume-batiment.niveau")}</th>
            <th className="n">{t("planche.volume-batiment.altitude")}</th>
            <th className="n">{t("planche.volume-batiment.nb-murs")}</th>
            <th className="n">{t("planche.volume-batiment.surface")}</th>
          </tr>
        </thead>
        <tbody>
          {e?.map((x) => (
            <tr key={x.nom} data-planche-volume-niveau={x.nom} data-altitude={x.altitude}>
              <td translate="no">{x.nom}</td>
              <td className="n">{n(x.altitude)} m</td>
              <td className="n">{x.murs}</td>
              <td className="n">{n(x.surface, 1)} m²</td>
            </tr>
          ))}
          {e && (
            <tr data-planche-volume-total={total}>
              <td>
                <b>{t("planche.volume-batiment.total")}</b>
              </td>
              <td />
              <td className="n">{murs}</td>
              <td className="n">
                <b>{n(total, 1)} m²</b> <span className="planche-volume-indicatif">{t("planche.volume-batiment.indicatif")}</span>
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <div className="planche-types-murs-boutons">
        <button type="button" className="est-principal" disabled={p.lecture || !e} onClick={p.onCreer} data-planche-volume-creer>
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
      <p className="inspecteur-aide">{t("planche.volume-batiment.pied")}</p>
    </div>
  );
}
