import { useEffect, useState } from "react";
import { csvHorizon, MOTIFS_VISIBILITE as motifs, secteurOrientation, type LectureVisibilite, type ReponseVisibilite } from "@parcours/geodata-model";
import oeil from "@tabler/icons/outline/eye.svg";
import alerte from "@tabler/icons/outline/alert-triangle.svg";
import fichier from "@tabler/icons/outline/file-description.svg";
import ligne from "@tabler/icons/outline/line.svg";
import contour from "@tabler/icons/outline/polygon.svg";
import nuage from "@tabler/icons/outline/cloud.svg";
import { calculs } from "../calculs";
import exporter from "@tabler/icons/outline/download.svg";
import horizonIcone from "@tabler/icons/outline/building-skyscraper.svg";
import { api, ErreurGeoData, type AltitudeRecue } from "../client";
import { telecharger } from "../export-png";
import { NOMS_SECTEURS } from "../terrain-ops";
import { SommairePliable } from "./SommairePliable";

type Point = Extract<AltitudeRecue, { disponible: true }>;
const icone = (src: string) => <img alt="" width="19" height="19" src={src} />;
// Nombre d'interface écrit à la française ; le traducteur le convertit en anglais.
const arrondi = (v: number, decimales: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: decimales }).format(v);
/** Valeur brute, réservée aux références techniques. */
const brut = (v: number) => new Intl.NumberFormat("fr-FR", { maximumSignificantDigits: 7 }).format(v);
const pourcent = (v: number) => arrondi(100 * v, 1);

/** Deux décimales ; une valeur non nulle trop petite n'est jamais écrite « 0 ». */
function DeuxDecimales({ v, unite = "" }: { v: number; unite?: string }) {
  if (v !== 0 && Math.abs(v) < 0.005) return <><span>moins de</span> <span>{`0,01${unite}`}</span></>;
  return <span>{`${arrondi(v, 2)}${unite}`}</span>;
}

function Portee({ metres }: { metres: number }) {
  return <span data-gd-portee><span>Portée horizontale</span> <b>{`${arrondi(metres, 2)} m`}</b></span>;
}

/** Ne jamais engager une réponse d'une autre sélection ou d'une autre révision. */
export function coherente(v: LectureVisibilite, point: Point) {
  return v.reference.versionId === point.source.versionId && v.provenance.terrain === point.source.versionId
    && v.reference.lon === point.lon && v.reference.lat === point.lat && !!v.revision
    && [v.visee, v.isoviste, v.ciel, v.horizon].every(r => r.etat === "évalué" ? r.revision === v.revision && r.valeur !== null : r.valeur === null)
    && [v.isoviste, v.ciel, v.horizon].every(r => !r.valeur || r.valeur.porteeM === v.provenance.porteeM);
}

function Plan({ v }: { v: LectureVisibilite }) {
  const o = v.observateur, b = v.cible;
  const dx = b.x - o.x, dy = o.y - b.y;
  const echelle = 86 / Math.max(v.provenance.porteeM, Math.hypot(dx, dy));
  const x = 150 + dx * echelle, y = 105 + dy * echelle;
  const iso = v.isoviste.valeur;
  const visee = v.visee.valeur;
  const distance = Math.hypot(dx, dy, b.z - o.z);
  const part = visee?.distanceM == null ? 1 : visee.distanceM / distance;
  return <svg viewBox="0 0 300 210" width="100%" role="img" aria-label="Vue en plan" className="gd-vue-visibilite">
    {iso && iso.aireM2 > 0 && iso.contour.length >= 3 &&
      <polygon fill="var(--gd-accent)" fillOpacity=".16" stroke="var(--gd-accent)"
        points={iso.contour.map(p => [150 + (p.x - o.x) * echelle, 105 + (o.y - p.y) * echelle].join(",")).join(" ")} />}
    <line x1="150" y1="105" x2={x} y2={y} stroke="currentColor" strokeDasharray="5 4" />
    {visee && <line x1="150" y1="105" x2={150 + part * dx * echelle} y2={105 + part * dy * echelle} stroke="var(--gd-accent)" strokeWidth="3" />}
    <circle cx="150" cy="105" r="4" fill="currentColor" /><text x="137" y="99">A</text>
    <circle cx={x} cy={y} r="3" fill="currentColor" /><text x={x + 6} y={y + 12}>B</text>
  </svg>;
}

/** Tour complet déplié, du nord au nord : la silhouette au-dessus de l'horizontale de l'œil. */
function Panorama({ horizon }: { horizon: NonNullable<LectureVisibilite["horizon"]["valeur"]> }) {
  const plafond = Math.min(90, Math.max(10, Math.ceil((horizon.sommet?.elevationDeg ?? 0) / 10) * 10));
  const x = (azimut: number) => 10 + azimut * 280 / 360, y = (elevation: number) => 80 - elevation * 66 / plafond;
  const trace = [{ azimutDeg: 0, elevationDeg: horizon.points[0]?.elevationDeg ?? 0 }, ...horizon.points, { azimutDeg: 360, elevationDeg: horizon.points.at(-1)?.elevationDeg ?? 0 }]
    .map(p => `${x(p.azimutDeg).toFixed(2)},${y(p.elevationDeg).toFixed(2)}`).join(" ");
  return <svg viewBox="0 0 300 100" width="100%" role="img" aria-label="Ligne d'horizon, tour complet depuis le nord" className="gd-vue-visibilite" data-gd-horizon-vue>
    {[90, 180, 270].map(a => <line key={a} x1={x(a)} y1="14" x2={x(a)} y2="80" stroke="currentColor" strokeOpacity=".25" strokeDasharray="2 3" />)}
    <polygon points={`10,80 ${trace} 290,80`} fill="var(--gd-accent)" fillOpacity=".28" stroke="var(--gd-accent)" />
    <line x1="10" y1="80" x2="290" y2="80" stroke="currentColor" />
    <text x="12" y="11" fontSize="9">{`${plafond}°`}</text>
    {([[0, "Nord", "start"], [90, "Est", "middle"], [180, "Sud", "middle"], [270, "Ouest", "middle"], [360, "Nord", "end"]] as const).map(([a, nom, ancre]) =>
      <text key={a} x={x(a)} y="93" fontSize="9" textAnchor={ancre}>{nom}</text>)}
  </svg>;
}

/** Une ligne lisible carte pliée : ce qui est évalué, et ce qui ne l'est pas. */
function Resume({ lecture }: { lecture: ReponseVisibilite | null }) {
  const vue = lecture?.valeur?.visee.valeur, ciel = lecture?.valeur?.ciel.valeur;
  return <span data-gd-visibilite-resume>
    {!lecture ? <span>Vérification des preuves de visibilité</span> : !vue && !ciel ? <span>Non évaluée</span> : <>
      <span>{!vue ? "Visée non évaluée" : vue.libre ? "Visée libre" : "Visée masquée"}</span>{", "}
      <span>{ciel ? `ciel visible ${pourcent(ciel.fraction)} %` : "ciel non évalué"}</span>
    </>}
  </span>;
}

export function Visibilite({ point, ouvert, onOuvert }: { point: Point; ouvert: boolean; onOuvert: (ouvert: boolean) => void }) {
  const [lecture, afficher] = useState<ReponseVisibilite | null>(null);
  useEffect(() => {
    afficher(null);
    const { lon, lat, source } = point;
    const calcul = calculs.lancer("terrain.visibilite", signal => api.terrainVisibilite({ lon, lat, versionId: source.versionId }, signal), { delaiMs: 15000 });
    void calcul.issue.then(i => {
      if (i.etat === "ok") afficher(i.valeur.valeur === null || coherente(i.valeur.valeur, point)
        ? i.valeur : { etat: "non évalué", valeur: null, motif: "revision" });
      else if (i.etat === "erreur") {
        const e = i.erreur instanceof ErreurGeoData ? i.erreur : null;
        afficher({ etat: "non évalué", valeur: null, motif: e?.statut === 429 ? "debit" : e?.code === "delai" ? "annulation" : "indisponible" });
      }
    });
    return calcul.annuler;
  }, [point]);
  const v = lecture?.valeur;
  const p = v?.provenance;
  const probleme = v && [v.visee, v.isoviste, v.ciel, v.horizon].find(r => r.etat === "non évalué");
  const motif = lecture?.etat === "non évalué" ? motifs[lecture.motif] ?? motifs["indisponible"]
    : probleme?.motif.includes("non convexe") ? "Seuls les prismes verticaux à contour strictement convexe sont admis."
    : probleme?.motif;
  const vue = v?.visee.valeur, iso = v?.isoviste.valeur, ciel = v?.ciel.valeur, horizon = v?.horizon.valeur;
  const absence = <strong>Non évaluée</strong>;
  return <details className="gd-terrain-resultat gd-visibilite" aria-label="Visibilité" data-gd-visibilite
    open={ouvert} onToggle={(e) => { if (e.target === e.currentTarget) onOuvert(e.currentTarget.open); }}>
    <SommairePliable titre={<h3>{icone(oeil)}<span>Visibilité</span></h3>} resume={<Resume lecture={lecture} />} />
    {!lecture ? <p role="status">Vérification des preuves de visibilité</p> : <>
      {motif && <p role="status" className="gd-alerte">{icone(alerte)} {absence} <span>{motif}</span></p>}
      {iso?.aireM2 === 0 && <p>Aire nulle. Aucun polygone à afficher.</p>}
      <div data-gd-preuves>
        <h4>{icone(fichier)}<span>Provenance</span></h4>
        <p translate="no">{point.source.titre}</p>
        {p && v ? <>
          <p translate="no">{p.attribution} ({p.licence})</p>
          <Portee metres={p.porteeM} />
          <details className="gd-terrain-details" data-gd-preuves-detail>
            <SommairePliable titre="Consulter les preuves" resume="Couverture, référence verticale et altitude" />
            <p><span>Couverture du relevé</span> <span translate="no">{p.couverture}</span> <span>{`(${arrondi(p.rayonM, 2)} m)`}</span></p>
            <p><span>Référence verticale</span> <span translate="no">{p.verticale}</span></p>
            <p>{p.interpolee ? "Altitude interpolée" : "Altitude de la cellule"}</p>
            <details className="gd-terrain-details" data-gd-references-techniques>
              <SommairePliable titre="Références techniques" resume="Versions, empreintes et tolérances de calcul" />
              <p><span>Version du terrain</span> <span translate="no">{point.source.versionId}</span></p>
              <p translate="no">{p.algorithme} ({p.divisions})</p>
              <code translate="no">{v.revision}</code>
              {v.visee.valeur && <p><span>Tolérance de visée</span> <span>{`${brut(v.visee.provenance.epsilonM)} m`}</span></p>}
              {v.ciel.valeur && <p><span>Tolérance du disque</span> <span>{`${brut(v.ciel.provenance.epsilonM)} m`}</span></p>}
              <p><span>Relevé indépendant</span> <span translate="no">{p.version} {p.chemin} {p.empreinte} {p.fiche.chemin} {p.fiche.empreinte}</span></p>
              <p><span>Objet</span> <span translate="no">{p.objet} {p.empreinteObjet} {p.ficheObjet}</span></p>
              <p><span>Terrain</span> <span translate="no">{p.fichierTerrain.chemin} {p.fichierTerrain.empreinte} {p.derive}</span></p>
            </details>
          </details>
        </> : <p>Provenance des obstacles non vérifiée.</p>}
      </div>
      {v && <><Plan v={v} /><p><span>A Observateur</span> <span>B Cible</span></p></>}
      <h4>{icone(ligne)}<span>Ligne de visée</span></h4>
      {!vue ? absence : vue.libre ? <span>Visée libre</span> :
        <p><span>Premier obstacle</span> <b><span translate="no">{vue.obstacle}</span> <span>{`(${arrondi(vue.distanceM!, 2)} m)`}</span></b></p>}
      <h4>{icone(contour)}<span>Isoviste horizontale</span></h4>
      {!iso ? absence : <>
        <p><span>Aire approchée</span> <b><span>{arrondi(iso.aireM2, iso.aireM2 < 10 ? 2 : 0)}</span> <span translate="no">m²</span></b></p>
        <Portee metres={iso.porteeM} />
        <p><span>Cote locale</span> <span>{`${arrondi(v!.observateur.z, 2)} m`}</span></p>
        <p><span>Pas maximal en degrés</span> <DeuxDecimales v={iso.pasMaxDeg} /></p>
      </>}
      <h4>{icone(nuage)}<span>Fraction de ciel visible</span></h4>
      {!ciel ? absence : <>
        <p data-gd-ciel><b>{`${pourcent(ciel.fraction)} %`}</b> <Portee metres={ciel.porteeM} /></p>
        <p><span>Angle solide</span> <DeuxDecimales v={ciel.steradians} unite=" sr" /></p>
        <p><span>Écart de convergence indicatif</span> <DeuxDecimales v={ciel.ecartConvergence} /></p>
      </>}
      <h4>{icone(horizonIcone)}<span>Ligne d'horizon</span></h4>
      {!horizon ? absence : <div data-gd-horizon>
        <Panorama horizon={horizon} />
        {!horizon.sommet ? <p>Horizon dégagé sur tout le tour, dans la portée du relevé.</p> : <>
          <p><span>Point le plus haut</span> <b><span>{`${arrondi(horizon.sommet.elevationDeg, 1)}°`}</span>{", "}<span>{NOMS_SECTEURS[secteurOrientation(horizon.sommet.azimutDeg)]}</span></b>{" · "}<span translate="no">{horizon.sommet.obstacle}</span></p>
          <p><span>Tour d'horizon dégagé</span> <b>{`${pourcent(horizon.partDegagee)} %`}</b>{" · "}<Portee metres={horizon.porteeM} /></p>
        </>}
        <p className="gd-discret">Volumes du relevé vus depuis l'observateur, hauteurs attestées seulement.</p>
      </div>}
      {v && <button type="button" data-gd-horizon-csv
        onClick={() => telecharger(new Blob([csvHorizon(v, point.source.titre)], { type: "text/csv;charset=utf-8" }), "geodata-ligne-d-horizon.csv")}>
        {icone(exporter)}<span>Exporter la ligne d'horizon en CSV</span>
      </button>}
    </>}
  </details>;
}
