import type { ReactNode, Ref } from "react";
import type { SiteProjetResume } from "../../../lib/api";
import { Link } from "react-router-dom";
import { cheminAccueilStudio, cheminEtudeStudio } from "../routes-studio";

type Etude = { readonly id: string; readonly name: string; readonly archived: boolean };
export type EtatEtudes =
  | { readonly type: "sans-projet" }
  | { readonly type: "chargement" | "indisponible" }
  | { readonly type: "prete"; readonly projectId: string; readonly etudes: readonly Etude[] };

export type EtatSiteAnalyse =
  | { readonly type: "chargement" | "indisponible" }
  | { readonly type: "lu"; readonly resume: Pick<SiteProjetResume, "nom" | "revision"> | null };

/** La source est injectée par la page projet autorisée ; aucune lecture depuis cette rubrique ni depuis la Console. */
export function AnalyseSiteProjet({ etat, site, detailsRef, children }: {
  etat: EtatEtudes; site?: EtatSiteAnalyse; detailsRef?: Ref<HTMLDetailsElement>; children?: ReactNode;
}) {
  return (
    <details ref={detailsRef} data-studio-analyse-site>
      <summary>Analyse du Site de Projet</summary>
      <h3>Source et état du site</h3>
      {site && <ResumeSite site={site} />}
      <p data-studio-analyse-site-source>Non évaluée</p>
      <p>Le site ne dispose pas encore de données qualifiées pour cette analyse.</p>
      <dl data-studio-analyse-site-rubriques>
        <div><dt>Limites et topographie</dt><dd>Non évaluée</dd></div>
        <div><dt>Contexte</dt><dd>Non évaluée</dd></div>
        <div><dt>Contraintes</dt><dd>Non évaluée</dd></div>
      </dl>
      {children && <><h3 tabIndex={-1} data-studio-contraintes-site-titre>Contraintes du site</h3>
        <p>Limite d’emprise qualifiée indisponible.</p>{children}</>}
      <EtudesAnalyse etat={etat} />
    </details>
  );
}

function ResumeSite({ site }: { site: EtatSiteAnalyse }) {
  if (site.type === "chargement") return <p role="status">Lecture du site de projet…</p>;
  if (site.type === "indisponible") return <p role="alert">Site de projet indisponible ou accès refusé.</p>;
  if (site.type === "lu" && site.resume) return <p data-studio-analyse-site-revision={site.resume.revision}>
    <span>Source : site de projet enregistré</span> · <strong translate="no">{site.resume.nom}</strong> · <span>Révision</span> <span translate="no">{site.resume.revision}</span>
  </p>;
  return <p>Aucun site de projet enregistré pour ce projet.</p>;
}

/** Liens strictement issus du dossier déjà autorisé par la page hôte. */
export function EtudesAnalyse({ etat }: { etat: EtatEtudes }) {
  const actives = etat.type === "prete" ? etat.etudes.filter((s) => !s.archived) : [];
  return (<>
      <h3>Études du dossier courant</h3>
      {etat.type === "sans-projet" && (
        <p>Choisissez un projet pour accéder à ses études. <Link to={cheminAccueilStudio()}>Choisir un projet Studio</Link></p>
      )}
      {etat.type === "chargement" && <p role="status">Chargement des études…</p>}
      {etat.type === "indisponible" && <p role="alert">Études indisponibles ou accès refusé.</p>}
      {etat.type === "prete" && (actives.length === 0 ? <p>Aucune étude active dans ce projet pour l’instant.</p> : (
        <ul data-studio-analyse-site-etudes>
          {actives.map((s) => <li key={s.id}><Link to={cheminEtudeStudio(etat.projectId, s.id)} translate="no">{s.name}</Link></li>)}
        </ul>
      ))}
  </>);
}
