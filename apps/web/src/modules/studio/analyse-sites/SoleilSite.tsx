import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from "react";
import { auPole, estFuseauLieu } from "@parcours/core-geometry";
import { emplacementDepuisSite, type SelectionContexteStudio05 } from "@parcours/domain-model";
import { lireSite, type SiteOuvert } from "../../../lib/sites/client";
import { MESSAGES_SOLEIL as M } from "./messages-soleil";
import { MESSAGES_TERRAIN as T } from "./messages-terrain";
import { ReferencesTechniques } from "./ReferencesTechniques";
import { versionDe } from "./NomsContexte";
import { SectionPliee } from "./SectionPliee";
import { anneeSite, courseSite, dureeSoleil, instantsCivils, type AnneeSite, type CourseSite, type MasqueRecepteur, type SiteSolaire } from "./soleil";
import { bornesJournee, dateLocale, etiquettesAzimut, fuseauValide, joursCivils, joursDansAnnee, lectureAnimee, minuteCurseur, minuteSuivante, segmentsCourse } from "./course-affichage";
import { MESSAGES_OMBRES as O, PERIODES, type Periode } from "./messages-ombres";
import { lireOmbres, masqueOmbres, obstaclesDevant, type SaisieOmbres } from "./ombres";
import { SaisieObstacles } from "./SaisieObstacles";
import { SceneSoleil } from "./SceneSoleil";
import { morceauxCourse, type SceneSolaire, type VueEtude } from "./vues-resultat";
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

interface ProprietesSoleil {
  exposition: boolean;
  vue: VueEtude;
  ombres: SaisieOmbres;
  modifierOmbres: (saisie: SaisieOmbres) => void;
}

/** Trajectoire solaire (famille 09) et exposition (famille 10) au site du contexte de l'étude, sinon en saisie libre. */
export function SoleilSite({ selectionContexte, ...reste }: { selectionContexte: SelectionContexteStudio05 | null } & ProprietesSoleil) {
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
      {!site && <><p>{M.saisieLibre}</p><ParametresSoleil {...reste} /></>}
      {site && lecture.etat === "chargement" && <p role="status">{M.chargement}</p>}
      {site && lecture.etat === "erreur" && <p role="alert">{M.siteIndisponible}</p>}
      {site && lecture.etat === "revision" && <p role="alert">{M.revisionModifiee}</p>}
      {site && lecture.etat === "prete" && (lecture.valeur.position
        ? <ParametresSoleil key={site.id + ":" + site.revision} site={lecture.valeur} {...reste} />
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
const nomMois = (mois: number) => new Intl.DateTimeFormat(LANGUE, { month: "long", timeZone: "UTC" }).format(Date.UTC(2001, mois - 1, 1));
const texteMinute = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Durée en heures et minutes ; elle est échantillonnée toutes les dix minutes, jamais plus fine. */
const texteDuree = (minutes: number) => `${Math.floor(minutes / 60).toLocaleString(NOMBRES)} h ${String(Math.round(minutes % 60)).padStart(2, "0")}`;
/** Un calcul refusé (hors du domaine de la méthode) reste « non évalué ». */
function tenter<T>(calcul: () => T): T | null {
  try { return calcul(); } catch { return null; }
}

/**
 * Calculs solaires de la saisie. Chaque résultat ne dépend que de ses propres données : ni la vue, ni son orientation, ni
 * la lecture d'un autre instant n'en relancent un (STU-268).
 */
function useSoleil({ lieu, date, minute, fuseau, periode, masque }: {
  lieu: SiteSolaire | null; date: string; minute: number; fuseau: string; periode: Periode; masque: MasqueRecepteur | undefined;
}) {
  const instants = useMemo(() => instantsCivils(`${date}T${texteMinute(minute)}`, fuseau), [date, minute, fuseau]);
  // Journée civile du fuseau (23, 24 ou 25 heures), indépendante de l'instant choisi : le diagramme reste dessiné
  // même quand la minute choisie n'existe pas ou se répète ; seul le point de l'instant manque alors.
  const journee = useMemo<CourseSite | null>(() => {
    const bornes = lieu && bornesJournee(date, fuseau);
    return bornes ? tenter(() => courseSite(lieu, bornes.debut, bornes.fin, 10, masque)) : null;
  }, [lieu, date, fuseau, masque]);
  const heure = useMemo<CourseSite | null>(() => lieu && instants.length === 1
    ? tenter(() => courseSite(lieu, instants[0]!, instants[0]! + 60 * MINUTE, 10, masque)) : null, [lieu, instants, masque]);
  const an = Number(date.slice(0, 4)), voulue = periode === "annee";
  const annee = useMemo<AnneeSite | null>(() => {
    const jours = voulue && lieu ? joursCivils(an, fuseau) : null;
    return jours ? tenter(() => anneeSite(lieu!, jours, 10, masque)) : null;
  }, [voulue, lieu, an, fuseau, masque]);
  return { instants, journee, heure, annee };
}

function ParametresSoleil({ site, exposition, vue, ombres: saisie, modifierOmbres }: { site?: SiteOuvert } & ProprietesSoleil) {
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
  const [periode, definirPeriode] = useState<Periode>("instant");
  const [fuseau, definirFuseau] = useState("");
  const fuseauSaisi = fuseau.trim() !== "";
  const fuseauAmbigu = fuseauSaisi && !estFuseauLieu(fuseau.trim());
  const [lecture, definirLectureAnim] = useState(false);
  const svg = useRef<SVGSVGElement>(null);

  const latitude = Number(lieu.latitude), longitude = Number(lieu.longitude);
  const lieuValide = lieu.latitude !== "" && lieu.longitude !== "" && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  const lieuSolaire = useMemo<SiteSolaire | null>(() => lieuValide ? {
    latitude, longitude, ...(nord !== null ? { nord } : {}),
    ...(site?.position ? { reference: { id: site.id, revision: site.revision, source: site.position.source, hypothese: site.position.hypothese } } : {}),
  } : null, [lieuValide, latitude, longitude, nord, site]);
  const lectureOmbres = useMemo(() => lireOmbres(saisie), [saisie]);
  // Les obstacles ne comptent que dans « Ombres et exposition » : « Trajectoires solaires » reste la course sans masque.
  const ombres = exposition && lectureOmbres.etat === "lue" ? lectureOmbres.ombres : null;
  const masque = useMemo(() => ombres?.obstacles.length ? masqueOmbres(ombres) : undefined, [ombres]);
  const { instants, journee, heure, annee } = useSoleil({ lieu: lieuSolaire, date, minute, fuseau: fuseau.trim(), periode, masque });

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
  const enInstant = periode === "instant";
  const position = enInstant ? heure?.position ?? null : null;
  // Un point sans azimut (soleil exactement au zénith) ne se place pas ; la nuit reste, elle coupe la course.
  const course = useMemo(() => journee?.points.flatMap(p => p.azimut !== null || p.hauteur <= 0 ? [{ ...p, azimut: p.azimut ?? 0 }] : []) ?? [], [journee]);
  const scene = useMemo<SceneSolaire | null>(() => journee && !pole ? {
    ombres, course, soleil: position && position.azimut !== null ? { azimut: position.azimut, hauteur: position.hauteur } : null,
  } : null, [journee, pole, course, ombres, position]);
  const devant = ombres && !pole && position && position.azimut !== null && position.hauteur > 0 ? obstaclesDevant(ombres, position.azimut, position.hauteur) : null;
  const total = periode === "annee"
    ? annee && { soleil: annee.minutesSoleil, expose: annee.minutesExposees }
    : journee && { soleil: dureeSoleil(journee), expose: journee.minutesExposees };
  const resumeEmplacement = !lieuValide ? M.nonEvalue
    : `${site ? `${site.fiche.nom}, ${versionDe(site.revision)} · ` : ""}${degres(latitude)} ; ${degres(longitude)}${nord === null ? " · " + M.nordAbsent : ""}`;
  const resumeDate = `${date} · ${texteMinute(minute)} · ${fuseauSaisi ? fuseau.trim() : M.fuseauNonEvalueCourt}`;
  const resumeDateScene = enInstant ? resumeDate : `${date} · ${fuseauSaisi ? fuseau.trim() : M.fuseauNonEvalueCourt}`;
  const motifNonEvalue = !lieuValide ? M.controlesNonEvalues : !fuseauSaisi ? M.fuseauNonEvalue : fuseauAmbigu ? M.fuseauAmbigu : M.instantNonEvalue;
  const resumeCourse = !enInstant ? (total ? texteDuree(total.soleil) : M.nonEvalue)
    : position ? `${M.hauteurCourte} ${degres(position.hauteur)}° · ${M.azimutCourt} ${position.azimut === null ? M.nonEvalueCourt : `${degres(position.azimut)}°`}` : M.nonEvalue;
  const resumeTableau = periode === "annee" ? (annee ? O.douzeMois.replace("{0}", date.slice(0, 4)) : M.nonEvalue)
    : periode === "journee" ? (journee ? `${date} · 10 min` : M.nonEvalue) : heure ? `${heure.points.length} × 10 min · ${heureUtc(heure.provenance.debut)} UTC` : M.nonEvalue;

  // Un résultat de journée suppose un fuseau reconnu : sans lui, aucune ligne n'est écrite.
  const heureLocale = periode === "journee" && journee
    ? new Intl.DateTimeFormat("en-GB", { timeZone: fuseau.trim(), hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : null;
  const etendue = periode === "annee" ? O.surAnnee : O.surJournee;
  const titreTableau = periode === "annee" ? O.annee : periode === "journee" ? O.journee : M.tableauCourt;
  const visibilite = (v: boolean | null) => v === null ? M.nonEvalue : v ? O.oui : O.non;
  const lignes = periode === "journee" ? journee?.points.filter(p => p.hauteur > 0) : enInstant ? heure?.points : undefined;
  return (
    <div className="as-sections-pliees">
      <fieldset className="as-periode">
        <legend>{O.periode}</legend>
        {(Object.keys(PERIODES) as Periode[]).map(cle => (
          <label key={cle}><input type="radio" name={id + "-periode"} checked={periode === cle}
            onChange={() => { definirPeriode(cle); definirLectureAnim(false); }} />{PERIODES[cle]}</label>
        ))}
      </fieldset>
      {scene ? <SceneSoleil scene={scene} vue={vue} legende={periode === "annee" ? <>{O.exemple} <span translate="no">{resumeDateScene}</span></> : resumeDateScene} /> : <p role="status" className="as-scene-motif">{pole && journee ? M.azimutPole : motifNonEvalue}</p>}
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
      <SectionPliee titre={M.dateHeureCourt} resume={resumeDateScene}>
        <fieldset className="as-soleil-curseurs" disabled={!lieuValide}>
          <label>{M.jourAnnee} <output translate="no">{date}</output>
            <input type="range" min={1} max={joursDansAnnee(Number(date.slice(0, 4)))} value={rangDuJour(date)}
              onChange={e => definirDate(dateDuRang(Number(date.slice(0, 4)), Number(e.target.value)))} />
          </label>
          {enInstant && <label>{M.heureCivile} <output translate="no">{texteMinute(minute)}</output>
            <input type="range" min={0} max={1430} step={10} value={minute} onChange={e => definirMinute(Number(e.target.value))} />
          </label>}
          <div className="as-soleil-ligne-controles">
            {enInstant && <button type="button" aria-pressed={anime} onClick={() => definirLectureAnim(!anime)}>{anime ? M.pause : M.lecture}</button>}
            <label>{M.date}<input type="date" value={date} onChange={e => e.target.value && definirDate(e.target.value)} /></label>
            <label>{M.fuseau}<input translate="no" value={fuseau} onChange={e => definirFuseau(e.target.value)} /></label>
          </div>
        </fieldset>
        {!lieuValide && <p role="status">{M.controlesNonEvalues}</p>}
        {lieuValide && !fuseauSaisi && <p role="status">{M.fuseauNonEvalue}</p>}
          {lieuValide && fuseauAmbigu && <p role="alert">{M.fuseauAmbigu}</p>}
          {enInstant && lieuValide && fuseauSaisi && !fuseauAmbigu && instants.length !== 1 && !anime && <p role="alert">{M.instantInvalide}</p>}
      </SectionPliee>
      {exposition && <SaisieObstacles saisie={saisie} lecture={lectureOmbres} modifier={modifierOmbres} />}
      <SectionPliee titre={M.course} resume={resumeCourse}>
        {pole && <p role="status">{M.azimutPole}</p>}
        {pole && journee ? null : journee ? (
          <figure className="as-soleil-diagramme">
            <svg ref={svg} viewBox={`-28 -8 ${LARGEUR + 40} ${HAUTEUR + 30}`} role="img" aria-label={M.diagramme}
              onPointerDown={deplacer} onPointerMove={deplacer}>
              {[0, 30, 60, 90].map(h => <g key={h}><line x1={0} x2={LARGEUR} y1={y(h)} y2={y(h)} className="as-soleil-grille" /><text x={-6} y={y(h) + 3} textAnchor="end">{h}°</text></g>)}
              {[0, 90, 180, 270, 360].map(a => <g key={a}><line x1={x(a)} x2={x(a)} y1={0} y2={HAUTEUR} className="as-soleil-grille" /><text x={x(a)} y={HAUTEUR + 14} textAnchor="middle">{etiquettesAzimut(LANGUE)[a / 90]}</text></g>)}
              {morceauxCourse(course).flatMap(({ cachee, points }, i) => segmentsCourse(points, x, y).map((trace, j) =>
                <polyline key={`${i}-${j}`} className={cachee ? "as-soleil-courbe as-soleil-cachee" : "as-soleil-courbe"} points={trace} />))}
              {position && position.azimut !== null && position.hauteur > 0 && <circle className="as-soleil-point" cx={x(position.azimut)} cy={y(position.hauteur)} r={6} />}
            </svg>
            {position && position.hauteur > 0 && <figcaption>{M.legendeDiagramme}</figcaption>}
          </figure>
        ) : <p role="status">{motifNonEvalue}</p>}
        {enInstant && journee && !position && <p role="status" className="as-soleil-sans-point">{M.instantNonEvalue}</p>}
        {position && position.hauteur <= 0 && <p>{M.sousHorizon}</p>}
        {total && !enInstant && <dl className="as-soleil-resume"><div><dt>{O.dureeSoleil}</dt><dd>{texteDuree(total.soleil)}</dd></div></dl>}
        {enInstant && heure && (
          <dl className="as-soleil-resume">
            <div><dt>{M.methode}</dt><dd translate="no">{heure.methode}</dd></div>
            <div><dt>{M.instant}</dt><dd translate="no">{new Date(heure.provenance.debut).toISOString().slice(0, 16).replace("T", " ")} UTC</dd></div>
            <div><dt>{M.hauteur}</dt><dd>{degres(heure.position.hauteur)}</dd></div>
            <div><dt>{M.azimut}</dt><dd>{azimutOuNonEvalue(heure.position.azimut)}</dd></div>
          </dl>
        )}
      </SectionPliee>
      <SectionPliee titre={titreTableau} resume={resumeTableau}>
        {lignes || annee && periode === "annee" ? (
          <div className={periode === "journee" ? "as-profile-table as-tableau-long" : "as-profile-table"} role="region" aria-label={titreTableau} tabIndex={0}>
            <table>
              <caption id={id + "-tableau"}>{enInstant ? M.tableau : titreTableau}</caption>
              {lignes ? <>
                <thead><tr>{!enInstant && <th>{O.heureLocale}</th>}<th>{M.utc}</th><th>{enInstant ? M.hauteur : O.hauteur}</th><th>{enInstant ? M.azimut : O.azimut}</th>{masque && <th>{O.visible}</th>}</tr></thead>
                <tbody>{lignes.map(p => (
                  <tr key={p.utc}>{heureLocale && <td translate="no">{heureLocale.format(p.utc)}</td>}<td translate="no">{heureUtc(p.utc)}</td><td>{degres(p.hauteur)}</td><td>{azimutOuNonEvalue(p.azimut)}</td>{masque && <td>{visibilite(p.visible)}</td>}</tr>
                ))}</tbody>
              </> : <>
                <thead><tr><th>{O.mois}</th><th>{O.dureeSoleil}</th>{exposition && <th>{M.dureeExposition}</th>}</tr></thead>
                <tbody>{annee!.mois.map(m => (
                  <tr key={m.mois}><td translate="no">{nomMois(m.mois)}</td><td>{texteDuree(m.minutesSoleil)}</td>{exposition && <td>{m.minutesExposees === null ? M.nonEvalue : texteDuree(m.minutesExposees)}</td>}</tr>
                ))}</tbody>
              </>}
            </table>
          </div>
        ) : <p role="status">{motifNonEvalue}</p>}
      </SectionPliee>
      {exposition && (
        <SectionPliee titre={M.expositionCourt} resume={total && total.expose !== null ? <>{texteDuree(total.expose)} <span>{etendue}</span></> : M.nonEvalue}>
          {devant && ombres!.obstacles.length > 0 && <p role="status">{devant.length
            ? <>{O.cacheePar} <span translate="no">{devant.map(o => o.nom).join(", ")}</span></> : O.visibleInstant}</p>}
          <dl className="as-soleil-exposition">
            <div><dt>{M.dureeExposition}</dt><dd>{total && total.expose !== null ? <>{texteDuree(total.expose)} <span>{etendue}</span></> : M.dureeNonEvaluee}</dd></div>
            {total && <div><dt>{O.dureeSoleil}</dt><dd>{texteDuree(total.soleil)}</dd></div>}
            <div><dt>{M.irradiation}</dt><dd>{M.irradiationNonEvaluee}</dd></div>
            {masque && <div><dt>{O.repere}</dt><dd translate="no">{masque.repereVertical}</dd></div>}
          </dl>
          {masque && <>
            <p className="as-soleil-aide">{O.hypotheseObstacles}</p>
            <ReferencesTechniques titre={T.referencesTechniques} libelle={O.empreintes}
              lignes={[{ cle: "obstacles", texte: masque.revisionObstacles }, { cle: "recepteur", texte: masque.revisionRecepteur }]} />
          </>}
        </SectionPliee>
      )}
    </div>
  );
}
