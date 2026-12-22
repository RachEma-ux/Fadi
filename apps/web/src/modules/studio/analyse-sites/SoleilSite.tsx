import { useEffect, useId, useState } from "react";
import { emplacementDepuisSite, type SelectionContexteStudio05 } from "@parcours/domain-model";
import { lireSite, type SiteOuvert } from "../../../lib/sites/client";
import { MESSAGES_SOLEIL as M } from "./messages-soleil";
import { courseSite, instantsCivils, type CourseSite, type SiteSolaire } from "./soleil";
import "./soleil.css";

type Lecture = { etat: "chargement" } | { etat: "erreur" } | { etat: "revision" } | { etat: "prete"; valeur: SiteOuvert };

const MINUTE = 60_000;

/** Le site lu n'est employé que s'il est exactement le couple (id, révision) retenu dans le contexte de l'étude. */
export function lectureSite(retenu: SelectionContexteStudio05["site"], valeur: SiteOuvert): Lecture {
  return valeur.id === retenu.id && String(valeur.revision) === retenu.revision ? { etat: "prete", valeur } : { etat: "revision" };
}
const format = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const degres = (v: number) => format.format(v);
const heureUtc = (t: number) => new Date(t).toISOString().slice(11, 16);

/** Trajectoire solaire (famille 09) et exposition (famille 10) au site du contexte de l'étude, sinon en saisie libre. */
export function SoleilSite({ selectionContexte, exposition }: { selectionContexte: SelectionContexteStudio05 | null; exposition: boolean }) {
  const site = selectionContexte?.site ?? null;
  const [lecture, definirLecture] = useState<Lecture>({ etat: "chargement" });

  useEffect(() => {
    if (!site) return;
    let courant = true;
    definirLecture({ etat: "chargement" });
    void lireSite(site.id).then(valeur => {
      if (!courant) return;
      definirLecture(lectureSite(site, valeur));
    }).catch(() => {
      if (courant) definirLecture({ etat: "erreur" });
    });
    return () => { courant = false; };
  }, [site?.id, site?.revision]);

  return (
    <article className="as-soleil" aria-label={M.emplacement}>
      <h3>{M.emplacement}</h3>
      {!site && <><p>{M.saisieLibre}</p><ParametresSoleil /></>}
      {site && lecture.etat === "chargement" && <p role="status">{M.chargement}</p>}
      {site && lecture.etat === "erreur" && <p role="alert">{M.siteIndisponible}</p>}
      {site && lecture.etat === "revision" && <p role="alert">{M.revisionModifiee}</p>}
      {site && lecture.etat === "prete" && (lecture.valeur.position
        ? <ParametresSoleil key={site.id + ":" + site.revision} site={lecture.valeur} />
        : <p role="status">{M.positionNonEvaluee}</p>)}
      {exposition && (
        <dl className="as-soleil-exposition">
          <div><dt>{M.dureeExposition}</dt><dd>{M.dureeNonEvaluee}</dd></div>
          <div><dt>{M.irradiation}</dt><dd>{M.irradiationNonEvaluee}</dd></div>
        </dl>
      )}
    </article>
  );
}

function ParametresSoleil({ site }: { site?: SiteOuvert }) {
  const id = useId();
  const emplacement = site ? emplacementDepuisSite(site, site.position) : null;
  const nord = emplacement?.nordEvalue ? emplacement.nord : null;
  const [lieu, definirLieu] = useState({
    latitude: emplacement ? String(emplacement.latitude) : "",
    longitude: emplacement ? String(emplacement.longitude) : "",
  });
  const [civil, definirCivil] = useState("");
  const [fuseau, definirFuseau] = useState("UTC");
  const [resultat, definirResultat] = useState<CourseSite | null>(null);
  const [erreur, definirErreur] = useState(false);
  const effacer = () => { definirResultat(null); definirErreur(false); };
  const champs = [
    { cle: "latitude", texte: M.latitude, borne: 90, lecture: !!site },
    { cle: "longitude", texte: M.longitude, borne: 180, lecture: !!site },
  ] as const;

  return (
    <>
      {site?.position && (
        <p>
          <strong>{M.siteContexte}</strong>{" "}
          <code translate="no">{site.id} / {site.revision}</code>{" "}· {M.positionSite} : <span translate="no">{site.position.source}</span>
          {site.position.hypothese && <> · {M.hypothese}</>}
        </p>
      )}
      {nord === null ? <p>{M.nordNonRenseigne}</p> : <p>{M.nord} : {degres(nord)}</p>}
      <form onSubmit={event => {
        event.preventDefault();
        const instants = instantsCivils(civil, fuseau.trim());
        if (instants.length !== 1) { definirResultat(null); definirErreur(true); return; }
        const debut = instants[0]!;
        const position = site?.position;
        const lieuSolaire: SiteSolaire = {
          latitude: Number(lieu.latitude), longitude: Number(lieu.longitude), ...(nord !== null ? { nord } : {}),
          ...(site && position ? { reference: { id: site.id, revision: site.revision, source: position.source, hypothese: position.hypothese } } : {}),
        };
        try {
          definirResultat(courseSite(lieuSolaire, debut, debut + 60 * MINUTE, 10));
        } catch {
          definirResultat(null);
          definirErreur(true);
        }
      }}>
        <fieldset className="as-soleil-saisie">
          {champs.map(c => (
            <label key={c.cle}>{c.texte}
              <input type="number" required step="any" min={-c.borne} max={c.borne} readOnly={c.lecture}
                value={lieu[c.cle]} onChange={e => { effacer(); definirLieu({ ...lieu, [c.cle]: e.target.value }); }} />
            </label>
          ))}
          <label>{M.dateHeure}
            <input type="datetime-local" required value={civil} onChange={e => { effacer(); definirCivil(e.target.value); }} />
          </label>
          <label>{M.fuseau}
            <input required translate="no" value={fuseau} onChange={e => { effacer(); definirFuseau(e.target.value); }} />
          </label>
        </fieldset>
        <button>{M.calculer}</button>
      </form>
      {erreur && <p role="alert">{M.instantInvalide}</p>}
      <div aria-live="polite">
        {resultat && (
          <section aria-labelledby={id + "-tableau"}>
            <dl className="as-soleil-resume">
              <div><dt>{M.methode}</dt><dd translate="no">{resultat.methode}</dd></div>
              <div><dt>{M.instant}</dt><dd translate="no">{new Date(resultat.provenance.debut).toISOString().slice(0, 16).replace("T", " ")} UTC</dd></div>
              <div><dt>{M.hauteur}</dt><dd>{degres(resultat.position.hauteur)}</dd></div>
              <div><dt>{M.azimut}</dt><dd>{degres(resultat.position.azimut)}</dd></div>
            </dl>
            <div className="as-profile-table" role="region" aria-label={M.tableau} tabIndex={0}>
              <table>
                <caption id={id + "-tableau"}>{M.tableau}</caption>
                <thead><tr><th>{M.utc}</th><th>{M.hauteur}</th><th>{M.azimut}</th></tr></thead>
                <tbody>{resultat.points.map(p => (
                  <tr key={p.utc}><td translate="no">{heureUtc(p.utc)}</td><td>{degres(p.hauteur)}</td><td>{degres(p.azimut)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
