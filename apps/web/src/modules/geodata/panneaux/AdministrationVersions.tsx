/**
 * B7-1 · écran « Versions publiées » du responsable de publication (☰ › Administration GeoData) : versions de couche et de
 * relief, en sections pliées. Publier ou retirer se fait en deux temps : l'effet et le motif d'abord, la confirmation
 * ensuite. Rien n'est effacé. Le serveur refait tous les contrôles et refuse le geste aux autres comptes.
 */
import { useCallback, useEffect, useState } from "react";
import {
  effetDuGeste, gestesPossibles, MOTIF_MAX, motifValable, phraseEtat, phrasesUtilisation, resumeSection, SECTIONS, versionsDeCouches, versionsDeReliefs,
  type FamilleVersion, type GesteVersion, type VersionAdministree,
} from "../administration-versions-ops";
import { apiAdministration, ErreurGeoData } from "../client";
import { nombreFr } from "../jeu-contexte-ops";
import { IconeTabler } from "./IconeTabler";

/** Une famille lue, ou la raison pour laquelle elle ne l'est pas : l'échec de l'une ne cache pas l'autre. */
export interface LectureVersions { readonly versions: readonly VersionAdministree[]; readonly total: number; readonly erreur: string | null }
export type LecturesVersions = Readonly<Record<FamilleVersion, LectureVersions | null>>;

const texteErreur = (e: unknown) => (e instanceof Error ? e.message : String(e));
export const motifsDuRefus = (e: unknown): readonly string[] =>
  e instanceof ErreurGeoData && e.code === "derogation_requise" ? ["Ce relief est lu à distance : sa publication attend une dérogation écrite."]
    : e instanceof ErreurGeoData && Array.isArray(e.corps["motifs"]) && e.corps["motifs"].length ? e.corps["motifs"].map(String) : [texteErreur(e)];

export function ConfirmationVersion(p: {
  readonly version: VersionAdministree; readonly geste: GesteVersion; readonly motif: string; readonly envoi: boolean; readonly refus: readonly string[];
  readonly onMotif: (m: string) => void; readonly onConfirmer: () => void; readonly onAbandon: () => void;
}) {
  const retrait = p.geste === "retirer";
  return (
    <div className="gd-administration-confirmation" role="group" aria-label={retrait ? "Confirmer le retrait" : "Confirmer la publication"} data-gd-confirmation={p.geste}>
      <ul data-gd-effet>{effetDuGeste(p.version, p.geste).map((t) => <li key={t}>{t}</li>)}</ul>
      <label>Motif (obligatoire)
        <textarea value={p.motif} maxLength={MOTIF_MAX} autoFocus onChange={(e) => p.onMotif(e.target.value)} data-gd-motif />
      </label>
      <p className="gd-discret">Écrivez au moins 10 caractères. Le motif est gardé dans le journal avec votre compte et la date.</p>
      {p.refus.length > 0 && <ul role="alert" className="gd-alerte">{p.refus.map((m) => <li key={m}>{m}</li>)}</ul>}
      <div className="gd-actions">
        <button type="button" className={retrait ? "gd-danger" : undefined} disabled={p.envoi || motifValable(p.motif) === null} onClick={p.onConfirmer} data-gd-confirmer>
          <IconeTabler nom="check" /> {retrait ? "Confirmer le retrait" : "Confirmer la publication"}</button>
        <button type="button" disabled={p.envoi} onClick={p.onAbandon} data-gd-abandonner><IconeTabler nom="x" /> Ne rien changer</button>
      </div>
    </div>
  );
}

function LigneVersion(p: { readonly version: VersionAdministree; readonly onFait: (avis: string) => void; readonly onPerimee: () => void }) {
  const v = p.version;
  const [geste, setGeste] = useState<GesteVersion | null>(null);
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [refus, setRefus] = useState<readonly string[]>([]);
  const ouvrir = (g: GesteVersion | null) => { setGeste(g); setMotif(""); setRefus([]); };
  const confirmer = async () => {
    const m = motifValable(motif);
    if (!geste || m === null || envoi) return;
    setEnvoi(true); setRefus([]);
    try {
      await apiAdministration.agirVersion(v.famille, v.id, geste, m);
      p.onFait(geste === "publier" ? "Version publiée." : "Version retirée.");
    } catch (e) {
      setRefus(motifsDuRefus(e));
      // État changé entre-temps par un autre compte : la liste est relue, et l'écran le dit.
      if (e instanceof ErreurGeoData && (e.statut === 404 || e.code === "deja_publiee" || e.code === "etat_incompatible")) p.onPerimee();
    } finally { setEnvoi(false); }
  };
  return (
    <li className="gd-carte-couche" data-gd-version={v.id}>
      <strong translate="no">{v.titre}</strong>
      {v.libelle && <p className="gd-discret" translate="no">{v.libelle}</p>}
      <p className="gd-discret">{phraseEtat(v)}</p>
      <p className="gd-discret">Licence : <span translate={v.licence ? "no" : undefined}>{v.licence || "Non évalué"}</span></p>
      {v.etat !== "a-publier" && phrasesUtilisation(v.utilisation).map((t) => <p key={t} className="gd-discret">{t}</p>)}
      {v.etat === "retiree" && <p>Motif du retrait : <span translate={v.motifRetrait ? "no" : undefined}>{v.motifRetrait || "Non évalué"}</span></p>}
      {geste === null && gestesPossibles(v).length > 0 && (
        <div className="gd-actions">
          {gestesPossibles(v).map((g) => (
            <button key={g} type="button" onClick={() => ouvrir(g)} data-gd-geste={g}>
              <IconeTabler nom={g === "publier" ? "eye" : "eye-off"} /> {g === "retirer" ? "Retirer cette version" : v.etat === "remplacee" ? "Republier cette version" : "Publier cette version"}</button>
          ))}
        </div>
      )}
      {geste && <ConfirmationVersion version={v} geste={geste} motif={motif} envoi={envoi} refus={refus} onMotif={setMotif}
        onConfirmer={() => void confirmer()} onAbandon={() => ouvrir(null)} />}
    </li>
  );
}

/** Contenu de l'écran, sans lecture réseau. */
export function VueVersions(p: {
  readonly lectures: LecturesVersions; readonly avis: string | null;
  readonly onFermer: () => void; readonly onFait: (avis: string) => void; readonly onPerimee: () => void;
}) {
  return (
    <section className="gd-ecran-gabarits gd-administration" role="dialog" aria-modal="false" aria-labelledby="gd-versions-titre" data-gd-administration-versions>
      <div className="gd-gabarits-entete">
        <h2 id="gd-versions-titre"><IconeTabler nom="stack-2" /> Versions publiées</h2>
        <button type="button" onClick={p.onFermer} data-gd-fermer><IconeTabler nom="arrow-left" /> Retour à la carte</button>
      </div>
      <p className="gd-discret">Réservé au responsable de publication. Publier et retirer demandent un motif et une confirmation ; rien n'est effacé.</p>
      {p.avis && <p role="status">{p.avis}</p>}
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
                  <ul className="gd-liste">{versions.map((v) => <LigneVersion key={v.id} version={v} onFait={p.onFait} onPerimee={p.onPerimee} />)}</ul>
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

export function AdministrationVersions(p: { readonly onFermer: () => void }) {
  const [lectures, setLectures] = useState<LecturesVersions>({ couche: null, relief: null });
  const [avis, setAvis] = useState<string | null>(null);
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
  return <VueVersions lectures={lectures} avis={avis} onFermer={p.onFermer} onPerimee={() => { setAvis("Cette version a changé entre-temps : la liste est relue, vérifiez-la avant de recommencer."); void charger(); }}
    onFait={(texte) => { setAvis(texte); void charger(); }} />;
}
