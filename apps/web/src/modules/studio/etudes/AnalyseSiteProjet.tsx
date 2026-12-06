import { Link } from "react-router-dom";
import { cheminAccueilStudio, cheminEtudeStudio } from "../routes-studio";

type Etude = { readonly id: string; readonly name: string; readonly archived: boolean };
export type EtatEtudes =
  | { readonly type: "sans-projet" }
  | { readonly type: "chargement" | "indisponible" }
  | { readonly type: "prete"; readonly projectId: string; readonly etudes: readonly Etude[] };

/** S01, interface seule. Ce composant ne charge pas de projet et n'interroge ni GeoData ni le catalogue G25. */
export function AnalyseSiteProjet({ etat }: { etat: EtatEtudes }) {
  return (
    <details data-studio-analyse-site>
      <summary>Analyse du Site de Projet</summary>
      <h3>Source et état du site</h3>
      <p data-studio-analyse-site-source>Non évaluée</p>
      <p>Le site ne dispose pas encore de données qualifiées pour cette analyse.</p>
      <dl data-studio-analyse-site-rubriques>
        <div><dt>Limites et topographie</dt><dd>Non évaluée</dd></div>
        <div><dt>Contexte</dt><dd>Non évaluée</dd></div>
        <div><dt>Contraintes</dt><dd>Non évaluée</dd></div>
      </dl>
      <EtudesAnalyse etat={etat} />
    </details>
  );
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
