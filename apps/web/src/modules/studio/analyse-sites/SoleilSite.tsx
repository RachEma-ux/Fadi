import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import { auPole, estFuseauLieu } from "@parcours/core-geometry";
import { emplacementDepuisSite, type SelectionContexteStudio05 } from "@parcours/domain-model";
import { lireSite, type SiteOuvert } from "../../../lib/sites/client";
import { MESSAGES_SOLEIL as M } from "./messages-soleil";
import { versionDe } from "./NomsContexte";
import { SectionPliee } from "./SectionPliee";
import { courseSite, instantsCivils, type CourseSite, type SiteSolaire } from "./soleil";
import { bornesJournee, dateLocale, etiquettesAzimut, fuseauValide, joursDansAnnee, lectureAnimee, minuteCurseur, minuteSuivante, segmentsCourse } from "./course-affichage";
import { LANGUE, NOMBRES } from "../../../lib/i18n";
import "./soleil.css";

type Lecture = { etat: "chargement" } | { etat: "erreur" } | { etat: "revision" } | { etat: "prete"; valeur: SiteOuvert };

const MINUTE = 60_000;

/** Le site lu n'est employé que s'il est exactement le couple (id, révision) retenu dans le contexte de l'étude. */
export function lectureSite(retenu: SelectionContexteStudio05["site"], valeur: SiteOuvert): Lecture {
  return valeur.id === retenu.id && String(valeur.revision) === retenu.revision ? { etat: "prete", valeur } : { etat: "revision" };
}
const format = new Intl.NumberFormat(NOMBRES, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const degres = (v: number) => format.format(v);
const azimutOuNonEvalue = (v: number | null) => (v === null ? M.nonEvalue : degres(v));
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
      {/* Règle du 22.12.2026 : la carte est une section pliée par défaut ; un site illisible l'ouvre. */}
      <SectionPliee titre={M.emplacement} entier data-analyser-section="emplacement"
        ouvrirSi={!!site && (lecture.etat === "erreur" || lecture.etat === "revision")}
        resume={!site ? M.saisieLibre : lecture.etat === "chargement" ? M.chargement : lecture.etat === "erreur" ? M.siteIndisponible
          : lecture.etat === "revision" ? M.revisionModifiee : lecture.valeur.position
            ? <><span translate="no">{lecture.valeur.fiche.nom}</span></> : M.positionNonEvaluee}>
      {!site && <><p>{M.saisieLibre}</p><ParametresSoleil exposition={exposition} /></>}
      {site && lecture.etat === "chargement" && <p role="status">{M.chargement}</p>}
      {site && lecture.etat === "erreur" && <p role="alert">{M.siteIndisponible}</p>}
      {site && lecture.etat === "revision" && <p role="alert">{M.revisionModifiee}</p>}
      {site && lecture.etat === "prete" && (lecture.valeur.position
        ? <ParametresSoleil key={site.id + ":" + site.revision} site={lecture.valeur} exposition={exposition} />
        : <p role="status">{M.positionNonEvaluee}</p>)}
      </SectionPliee>
    </article>
  );
}

const JOUR = 1440 * MINUTE;
const LARGEUR = 360, HAUTEUR = 120;

function aujourdhui(): string {
  return dateLocale(new Date());
}
function dateDuRang(annee: number, rang: number): string {
  return new Date(Date.UTC(annee, 0, rang)).toISOString().slice(0, 10);
}
function rangDuJour(date: string): number {
  const d = Date.parse(date + "T00:00Z");
  return Math.round((d - Date.UTC(new Date(d).getUTCFullYear(), 0, 1)) / JOUR) + 1;
}
const texteMinute = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

function ParametresSoleil({ site, exposition = false }: { site?: SiteOuvert; exposition?: boolean }) {
  const id = useId();
  const emplacement = site ? emplacementDepuisSite(site, site.position) : null;
  const nord = emplacement?.nordEvalue ? emplacement.nord : null;
  const [lieu, definirLieu] = useState({
    latitude: emplacement ? String(emplacement.latitude) : "",
    longitude: emplacement ? String(emplacement.longitude) : "",
  });
  const [date, definirDate] = useState(aujourdhui());
  const [minute, definirMinute] = useState(720);
  // Relecture (P2) : aucun fuseau par défaut. Le modèle de site ne porte pas de fuseau : il reste « Non évalué »
  // jusqu'à ce qu'un fuseau IANA soit saisi.
  const [fuseau, definirFuseau] = useState("");
  const fuseauSaisi = fuseau.trim() !== "";
  const fuseauAmbigu = fuseauSaisi && !estFuseauLieu(fuseau.trim());
  const [lecture, definirLectureAnim] = useState(false);
  const svg = useRef<SVGSVGElement>(null);

  const latitude = Number(lieu.latitude), longitude = Number(lieu.longitude);
  const lieuValide = lieu.latitude !== "" && lieu.longitude !== "" && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  const lieuSolaire: SiteSolaire | null = lieuValide ? {
    latitude, longitude, ...(nord !== null ? { nord } : {}),
    ...(site?.position ? { reference: { id: site.id, revision: site.revision, source: site.position.source, hypothese: site.position.hypothese } } : {}),
  } : null;
  const instants = instantsCivils(`${date}T${texteMinute(minute)}`, fuseau.trim());
  // Journée civile du fuseau (23, 24 ou 25 heures), indépendante de l'instant choisi : le diagramme reste dessiné
  // même quand la minute choisie n'existe pas ou se répète ; seul le point de l'instant manque alors.
  const bornes = bornesJournee(date, fuseau.trim());
  let journee: CourseSite | null = null, heure: CourseSite | null = null;
  if (lieuSolaire && bornes) {
    try { journee = courseSite(lieuSolaire, bornes.debut, bornes.fin, 10); } catch { journee = null; }
  }
  if (lieuSolaire && instants.length === 1) {
    try { heure = courseSite(lieuSolaire, instants[0]!, instants[0]! + 60 * MINUTE, 10); } catch { heure = null; }
  }

  const fuseauOk = fuseauValide(fuseau, date);
  const anime = lectureAnimee(lecture, lieuValide, fuseauOk);
  // Fuseau vidé ou devenu invalide (ou emplacement retiré) pendant la lecture : la lecture s'arrête, le bouton
  // revient à « Lecture » ; elle ne reprendrait pas seule quand le fuseau redevient valide.
  useEffect(() => {
    if (lecture && !anime) definirLectureAnim(false);
  }, [lecture, anime]);
  useEffect(() => {
    if (!anime) return;
    const t = setInterval(() => definirMinute(m => minuteSuivante(m, date, fuseau.trim())), 250);
    return () => clearInterval(t);
  }, [anime, date, fuseau]);

  const x = (azimut: number) => (azimut / 360) * LARGEUR;
  const y = (hauteur: number) => HAUTEUR - (Math.max(0, hauteur) / 90) * HAUTEUR;
  const jour = journee?.points.flatMap(p => p.hauteur > 0 && p.azimut !== null ? [{ ...p, azimut: p.azimut }] : []) ?? [];
  const pole = lieuValide && auPole(latitude);
  function deplacer(e: PointerEvent<SVGSVGElement>) {
    if (!svg.current || !jour.length || (e.type === "pointermove" && e.buttons !== 1)) return;
    const r = svg.current.getBoundingClientRect();
    const az = ((e.clientX - r.left) / r.width) * 360;
    const proche = jour.reduce((a, b) => Math.abs(b.azimut - az) < Math.abs(a.azimut - az) ? b : a);
    definirMinute(minuteCurseur(proche.utc, fuseau.trim()));
  }
  const position = heure?.position ?? null;
  const resumeEmplacement = !lieuValide ? M.nonEvalue
    : `${site ? `${site.fiche.nom}, ${versionDe(site.revision)} · ` : ""}${degres(latitude)} ; ${degres(longitude)}${nord === null ? " · " + M.nordAbsent : ""}`;
  const resumeDate = `${date} · ${texteMinute(minute)} · ${fuseauSaisi ? fuseau.trim() : M.fuseauNonEvalueCourt}`;
  const motifNonEvalue = !lieuValide ? M.controlesNonEvalues : !fuseauSaisi ? M.fuseauNonEvalue : fuseauAmbigu ? M.fuseauAmbigu : M.instantNonEvalue;
  const resumeCourse = position ? `${M.hauteurCourte} ${degres(position.hauteur)}° · ${M.azimutCourt} ${position.azimut === null ? M.nonEvalueCourt : `${degres(position.azimut)}°`}` : M.nonEvalue;
  const resumeTableau = heure ? `${heure.points.length} × 10 min · ${heureUtc(heure.provenance.debut)} UTC` : M.nonEvalue;

  return (
    <div className="as-sections-pliees">
      <SectionPliee titre={M.emplacementCourt} resume={resumeEmplacement}>
        {site?.position && (
          <p>
            <strong>{M.siteContexte}</strong>{" "}
            <span translate="no">{site.fiche.nom}</span>, <span>{versionDe(site.revision)}</span>{" "}· {M.positionSite} : <span translate="no">{site.position.source}</span>
            {site.position.hypothese && <> · {M.hypothese}</>}
          </p>
        )}
        {nord === null ? <p>{M.nordNonRenseigne}</p> : <p>{M.nord} : {degres(nord)}</p>}
        <fieldset className="as-soleil-saisie">
          {([["latitude", M.latitude, 90], ["longitude", M.longitude, 180]] as const).map(([cle, texte, borne]) => (
            <label key={cle}>{texte}
              <input type="number" step="any" min={-borne} max={borne} readOnly={!!site}
                value={lieu[cle]} onChange={e => definirLieu({ ...lieu, [cle]: e.target.value })} />
            </label>
          ))}
        </fieldset>
      </SectionPliee>
      <SectionPliee titre={M.dateHeureCourt} resume={resumeDate}>
        <fieldset className="as-soleil-curseurs" disabled={!lieuValide}>
          <label>{M.jourAnnee} <output translate="no">{date}</output>
            <input type="range" min={1} max={joursDansAnnee(Number(date.slice(0, 4)))} value={rangDuJour(date)}
              onChange={e => definirDate(dateDuRang(Number(date.slice(0, 4)), Number(e.target.value)))} />
          </label>
          <label>{M.heureCivile} <output translate="no">{texteMinute(minute)}</output>
            <input type="range" min={0} max={1430} step={10} value={minute} onChange={e => definirMinute(Number(e.target.value))} />
          </label>
          <div className="as-soleil-ligne-controles">
            <button type="button" aria-pressed={anime} onClick={() => definirLectureAnim(!anime)}>{anime ? M.pause : M.lecture}</button>
            <label>{M.date}<input type="date" value={date} onChange={e => e.target.value && definirDate(e.target.value)} /></label>
            <label>{M.fuseau}<input translate="no" value={fuseau} onChange={e => definirFuseau(e.target.value)} /></label>
          </div>
        </fieldset>
        {!lieuValide && <p role="status">{M.controlesNonEvalues}</p>}
        {lieuValide && !fuseauSaisi && <p role="status">{M.fuseauNonEvalue}</p>}
        {lieuValide && fuseauAmbigu && <p role="alert">{M.fuseauAmbigu}</p>}
        {lieuValide && fuseauSaisi && !fuseauAmbigu && instants.length !== 1 && !anime && <p role="alert">{M.instantInvalide}</p>}
      </SectionPliee>
      <SectionPliee titre={M.course} resume={resumeCourse}>
        {pole && <p role="status">{M.azimutPole}</p>}
        {pole && journee ? null : journee ? (
          <figure className="as-soleil-diagramme">
            <svg ref={svg} viewBox={`-28 -8 ${LARGEUR + 40} ${HAUTEUR + 30}`} role="img" aria-label={M.diagramme}
              onPointerDown={deplacer} onPointerMove={deplacer}>
              {[0, 30, 60, 90].map(h => <g key={h}><line x1={0} x2={LARGEUR} y1={y(h)} y2={y(h)} className="as-soleil-grille" /><text x={-6} y={y(h) + 3} textAnchor="end">{h}°</text></g>)}
              {[0, 90, 180, 270, 360].map(a => <g key={a}><line x1={x(a)} x2={x(a)} y1={0} y2={HAUTEUR} className="as-soleil-grille" /><text x={x(a)} y={HAUTEUR + 14} textAnchor="middle">{etiquettesAzimut(LANGUE)[a / 90]}</text></g>)}
              {segmentsCourse(jour, x, y).map((points, i) => <polyline key={i} className="as-soleil-courbe" points={points} />)}
              {position && position.azimut !== null && position.hauteur > 0 && <circle className="as-soleil-point" cx={x(position.azimut)} cy={y(position.hauteur)} r={6} />}
            </svg>
            {position && position.hauteur > 0 && <figcaption>{M.legendeDiagramme}</figcaption>}
          </figure>
        ) : <p role="status">{motifNonEvalue}</p>}
        {journee && !position && <p role="status" className="as-soleil-sans-point">{M.instantNonEvalue}</p>}
        {position && position.hauteur <= 0 && <p>{M.sousHorizon}</p>}
        {heure && (
          <dl className="as-soleil-resume">
            <div><dt>{M.methode}</dt><dd translate="no">{heure.methode}</dd></div>
            <div><dt>{M.instant}</dt><dd translate="no">{new Date(heure.provenance.debut).toISOString().slice(0, 16).replace("T", " ")} UTC</dd></div>
            <div><dt>{M.hauteur}</dt><dd>{degres(heure.position.hauteur)}</dd></div>
            <div><dt>{M.azimut}</dt><dd>{azimutOuNonEvalue(heure.position.azimut)}</dd></div>
          </dl>
        )}
      </SectionPliee>
      <SectionPliee titre={M.tableauCourt} resume={resumeTableau}>
        {heure ? (
          <div className="as-profile-table" role="region" aria-label={M.tableau} tabIndex={0}>
            <table>
              <caption id={id + "-tableau"}>{M.tableau}</caption>
              <thead><tr><th>{M.utc}</th><th>{M.hauteur}</th><th>{M.azimut}</th></tr></thead>
              <tbody>{heure.points.map(p => (
                <tr key={p.utc}><td translate="no">{heureUtc(p.utc)}</td><td>{degres(p.hauteur)}</td><td>{azimutOuNonEvalue(p.azimut)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p role="status">{motifNonEvalue}</p>}
      </SectionPliee>
      {exposition && (
        <SectionPliee titre={M.expositionCourt} resume={M.nonEvalue}>
          <dl className="as-soleil-exposition">
            <div><dt>{M.dureeExposition}</dt><dd>{M.dureeNonEvaluee}</dd></div>
            <div><dt>{M.irradiation}</dt><dd>{M.irradiationNonEvaluee}</dd></div>
          </dl>
        </SectionPliee>
      )}
    </div>
  );
}
