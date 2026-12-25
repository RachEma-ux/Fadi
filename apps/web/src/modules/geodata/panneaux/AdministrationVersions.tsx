/**
 * B7-1 · écran « Publication des versions » du responsable de publication (☰ › Administration GeoData) : versions de couche et de
 * relief, en sections pliées. Publier ou retirer se fait en deux temps : l'effet et le motif d'abord, la confirmation
 * ensuite. Rien n'est effacé. Le serveur refait tous les contrôles et refuse le geste aux autres comptes.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  effetDuGeste, gestesPossibles, motifValable, phraseEtat, phrasesUtilisation, reliefsReliables, resumeSection, SECTIONS, versionPerimee, versionsDeCouches, versionsDeReliefs,
  type FamilleVersion, type GesteVersion, type ReliefReliable, type VersionAdministree,
} from "../administration-versions-ops";
import { apiAdministration, ErreurGeoData, type ZoneRecue } from "../client";
import { nombreFr } from "../jeu-contexte-ops";
import { ConfirmationGeste, type ProprietesConfirmation } from "./ConfirmationGeste";
import { IconeTabler } from "./IconeTabler";
import { PublicationCouche } from "./PublicationCouche";
import { ReliefRelie } from "./ReliefRelie";

/** Une famille lue, ou la raison pour laquelle elle ne l'est pas : l'échec de l'une ne cache pas l'autre. */
export interface LectureVersions { readonly versions: readonly VersionAdministree[]; readonly total: number; readonly erreur: string | null }
export type LecturesVersions = Readonly<Record<FamilleVersion, LectureVersions | null>>;

const texteErreur = (e: unknown) => (e instanceof Error ? e.message : String(e));
export const motifsDuRefus = (e: unknown): readonly string[] =>
  e instanceof ErreurGeoData && e.code === "derogation_requise" ? ["Ce relief est lu à distance : sa publication attend une dérogation écrite."]
    : e instanceof ErreurGeoData && Array.isArray(e.corps["motifs"]) && e.corps["motifs"].length ? e.corps["motifs"].map(String) : [texteErreur(e)];

export function ConfirmationVersion(p: Omit<ProprietesConfirmation, "titre" | "effets" | "danger"> & { readonly version: VersionAdministree; readonly geste: GesteVersion }) {
  const { version, geste, ...reste } = p;
  return <ConfirmationGeste {...reste} titre={geste === "retirer" ? "Confirmer ce retrait" : "Confirmer la publication"} danger={geste === "retirer"} effets={effetDuGeste(version, geste)} />;
}

function LigneVersion(p: { readonly version: VersionAdministree; readonly reliefs: readonly ReliefReliable[]; readonly onFait: (avis: string) => void; readonly onPerimee: () => void }) {
  const v = p.version;
  const [geste, setGeste] = useState<GesteVersion | null>(null);
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [refus, setRefus] = useState<readonly string[]>([]);
  // Abandon : le focus revient au premier geste de la version.
  const gestes = useRef<HTMLDivElement>(null);
  const etaitOuvert = useRef(false);
  useEffect(() => {
    if (!geste && etaitOuvert.current) gestes.current?.querySelector("button")?.focus();
    etaitOuvert.current = geste !== null;
  }, [geste]);
  const ouvrir = (g: GesteVersion | null) => { setGeste(g); setMotif(""); setRefus([]); };
  const confirmer = async () => {
    const m = motifValable(motif);
    if (!geste || m === null || envoi) return;
    setEnvoi(true); setRefus([]);
    try {
      await apiAdministration.agirVersion(v.famille, v.id, geste, m);
      p.onFait(geste === "publier" ? "Version publiée." : "Version retirée.");
    } catch (e) {
      // État changé entre-temps par un autre compte : la confirmation, écrite pour l'ancien état, se ferme ; la liste est
      // relue et l'écran le dit.
      if (versionPerimee(e)) { ouvrir(null); p.onPerimee(); } else setRefus(motifsDuRefus(e));
    } finally { setEnvoi(false); }
  };
  return (
    <li className="gd-carte-couche" data-gd-version={v.id}>
      <strong translate="no">{v.titre}</strong>
      {v.libelle && <p className="gd-discret" translate="no">{v.libelle}</p>}
      <p className="gd-discret">{phraseEtat(v)}</p>
      <p className="gd-discret">Licence : <span translate={v.licence ? "no" : undefined}>{v.licence || "Non évalué"}</span></p>
      {/* La confirmation du retrait les redit : une seule fois à l'écran. */}
      {v.etat !== "a-publier" && geste !== "retirer" && phrasesUtilisation(v.utilisation).map((t) => <p key={t} className="gd-discret">{t}</p>)}
      {v.etat === "retiree" && <p>Motif du retrait : <span translate={v.motifRetrait ? "no" : undefined}>{v.motifRetrait || "Non évalué"}</span></p>}
      {geste === null && gestesPossibles(v).length > 0 && (
        <div ref={gestes} className="gd-actions">
          {gestesPossibles(v).map((g) => (
            <button key={g} type="button" onClick={() => ouvrir(g)} data-gd-geste={g}>
              <IconeTabler nom={g === "publier" ? "eye" : "eye-off"} /> {g === "retirer" ? "Retirer cette version" : v.etat === "remplacee" ? "Republier cette version" : "Publier cette version"}</button>
          ))}
        </div>
      )}
      {geste && <ConfirmationVersion version={v} geste={geste} motif={motif} envoi={envoi} refus={refus} onMotif={setMotif}
        onConfirmer={() => void confirmer()} onAbandon={() => ouvrir(null)} />}
      {v.famille === "couche" && v.etat === "publiee" && geste === null &&
        <ReliefRelie version={v.id} lien={v.lien ?? null} reliefs={p.reliefs} onFait={p.onFait} onPerimee={p.onPerimee} />}
    </li>
  );
}

/** Message d'un geste, avec la version qu'il concerne. */
export interface AvisVersion { readonly version: string; readonly texte: string }

/** Contenu de l'écran, sans lecture de la liste. */
export function VueVersions(p: {
  readonly lectures: LecturesVersions; readonly avis: AvisVersion | null; readonly zones: readonly ZoneRecue[]; readonly onOuvrirZones: () => void;
  readonly onFermer: () => void; readonly onFait: (v: VersionAdministree, avis: string) => void; readonly onPerimee: (v: VersionAdministree) => void;
}) {
  // Le focus va au titre à l'ouverture, puis après chaque geste : la version traitée a quitté sa place.
  const titre = useRef<HTMLHeadingElement>(null);
  useEffect(() => { titre.current?.focus(); }, [p.avis]);
  const reliefs = reliefsReliables(p.lectures.relief?.versions ?? []);
  return (
    <section className="gd-ecran-gabarits gd-administration" role="dialog" aria-modal="false" aria-labelledby="gd-versions-titre" data-gd-administration-versions>
      <div className="gd-gabarits-entete">
        <h2 id="gd-versions-titre" ref={titre} tabIndex={-1}><IconeTabler nom="stack-2" /> Publication des versions</h2>
        <button type="button" onClick={p.onFermer} data-gd-fermer><IconeTabler nom="arrow-left" /> Retour à la carte</button>
      </div>
      <p className="gd-discret">Réservé au responsable de publication. Publier et retirer demandent un motif et une confirmation ; rien n'est effacé.</p>
      {p.avis && <p role="status" className="gd-publication-avis"><strong translate="no">{p.avis.version}</strong><br /><span>{p.avis.texte}</span></p>}
      {(["couche", "relief"] as const).map((famille) => {
        const l = p.lectures[famille];
        if (!l) return <p key={famille} className="gd-discret">{famille === "couche" ? "Lecture des couches…" : "Lecture des reliefs…"}</p>;
        return (
          <div key={famille} data-gd-famille={famille}>
            {l.erreur && <p role="alert" className="gd-alerte">{famille === "couche" ? "Couches illisibles : " : "Reliefs illisibles : "}<span>{l.erreur}</span></p>}
            {(!l.erreur || l.versions.length > 0) && SECTIONS.filter((s) => s.famille === famille).map((s) => {
              const versions = l.versions.filter((v) => v.etat === s.etat);
              return (
                <details key={s.titre} className="gd-carte-couche" data-gd-section={`${famille}-${s.etat}`}>
                  <summary className="gd-jeu-sommaire">
                    <span className="gd-jeu-chevron"><IconeTabler nom="chevron-right" /></span>
                    <span className="gd-jeu-texte"><span className="gd-jeu-titre">{s.titre}</span><span className="gd-discret">{resumeSection(versions.length)}</span></span>
                  </summary>
                  <ul className="gd-liste">{versions.map((v) => {
                    const suite = { version: v, onFait: (texte: string) => p.onFait(v, texte), onPerimee: () => p.onPerimee(v) };
                    return v.preparation ? <PublicationCouche key={v.id} {...suite} preparation={v.preparation} zones={p.zones} onOuvrirZones={p.onOuvrirZones} /> : <LigneVersion key={v.id} {...suite} reliefs={reliefs} />;
                  })}</ul>
                </details>
              );
            })}
            {l.total > l.versions.length && !l.erreur && <p className="gd-discret">{`Seules les ${nombreFr(l.versions.length)} versions les plus récentes sont affichées, sur ${nombreFr(l.total)}.`}</p>}
          </div>
        );
      })}
    </section>
  );
}

export function AdministrationVersions(p: { readonly zones: readonly ZoneRecue[]; readonly onChange: () => void; readonly onOuvrirZones: () => void; readonly onFermer: () => void }) {
  const [lectures, setLectures] = useState<LecturesVersions>({ couche: null, relief: null });
  const [avis, setAvis] = useState<AvisVersion | null>(null);
  const charger = useCallback(async () => {
    const lire = async (famille: FamilleVersion, f: () => Promise<{ versions: readonly VersionAdministree[]; total: number }>) => {
      try {
        const r = await f();
        setLectures((l) => ({ ...l, [famille]: { ...r, erreur: null } }));
      } catch (e) {
        // Échec d'une relecture : la dernière liste lue reste visible, avec la raison.
        setLectures((l) => ({ ...l, [famille]: { versions: l[famille]?.versions ?? [], total: l[famille]?.total ?? 0, erreur: texteErreur(e) } }));
      }
    };
    await Promise.all([
      lire("couche", async () => { const r = await apiAdministration.couches(); return { versions: versionsDeCouches(r.versions), total: r.total }; }),
      lire("relief", async () => { const r = await apiAdministration.reliefs(); return { versions: versionsDeReliefs(r.reliefs), total: r.total }; }),
    ]);
  }, []);
  useEffect(() => { void charger(); }, [charger]);
  const suite = (v: VersionAdministree, texte: string) => { setAvis({ version: [v.titre, v.libelle].filter(Boolean).join(", "), texte }); void charger(); p.onChange(); };
  return <VueVersions lectures={lectures} avis={avis} zones={p.zones} onOuvrirZones={p.onOuvrirZones} onFermer={p.onFermer} onFait={suite}
    onPerimee={(v) => suite(v, "Cette version a changé entre-temps : la liste est relue, vérifiez-la avant de recommencer.")} />;
}
