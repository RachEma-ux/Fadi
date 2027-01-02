/** G14 · Géométrie pure, sans accès au catalogue. Les distances sont en mètres.
 * L'hôte doit établir la couverture complète du disque autour de l'observateur,
 * les droits et la révision commune. Aucun volume n'est déduit d'une empreinte. */
import { versCsv } from "./tableau-de-bord.js";

export interface PositionG14 {
  readonly repere: "local";
  readonly x: number;
  readonly y: number;
}
export type PointG14 = PositionG14 & { readonly z: number };
export interface VolumeG14 {
  readonly id: string;
  /** Polygone strictement convexe, sans répétition du premier sommet. */
  readonly contour: readonly PositionG14[];
  /** Cotes absolues attestées dans le repère de l'observateur. */
  readonly bas: number | null;
  readonly haut: number | null;
}
export interface SceneG14 {
  readonly revision: string;
  readonly observateur: PointG14;
  readonly rayonCouvertM: number | null;
  readonly volumes: readonly VolumeG14[];
}

type XY = { x: number; y: number };
type Intervalle = { entree: number; sortie: number; tangent: boolean };
type Prisme = { id: string; sommets: XY[]; bas: number | null; haut: number | null };
const refus = (motif: string) => ({ etat: "non évalué", valeur: null, motif } as const);
const resultat = <T>(revision: string, epsilonM: number, valeur: T) =>
  ({ etat: "évalué", revision, provenance: { epsilonM }, valeur } as const);
const local = (p: PositionG14) => p?.repere === "local" && Number.isFinite(p.x) && Number.isFinite(p.y);
const identifiant = (s: string) => typeof s === "string" && s.trim().length > 0;
const point = (p: PointG14) => local(p) && Number.isFinite(p.z);
const moins = (a: XY, b: XY) => ({ x: a.x - b.x, y: a.y - b.y });
const det = (a: XY, b: XY) => a.x * b.y - a.y * b.x;
const longueur = (p: XY) => Math.hypot(p.x, p.y);
const suivant = (s: XY[], i: number) => s[(i + 1) % s.length]!;
/** Un milliardième de la longueur du segment ou de la portée horizontale, en mètres.
 * Dans la bande de contact, les extrémités et le bord du disque sont exclus.
 * Une tangence intérieure reste indéterminée. Aucun terme lié à l'origine. */
const tolerance = (longueurM: number) => 1e-9 * longueurM;

function preparer(scene: SceneG14, rayon: number, eps: number) {
  const o = scene?.observateur;
  if (!point(o) || !identifiant(scene.revision) || !Array.isArray(scene.volumes)
    || !Number.isFinite(rayon) || rayon < 0) return refus("Repère, révision ou géométrie invalide.");
  if (scene.rayonCouvertM === null || !Number.isFinite(scene.rayonCouvertM) || scene.rayonCouvertM < 0
    || (rayon > scene.rayonCouvertM && (scene.rayonCouvertM === 0
      || rayon - scene.rayonCouvertM > eps)))
    return refus("Couverture incomplète sur la portée demandée.");
  const ids = new Set<string>();
  const prismes: Prisme[] = [];
  for (const v of scene.volumes as readonly VolumeG14[]) {
    if (!identifiant(v?.id) || ids.has(v.id) || !Array.isArray(v.contour) || v.contour.length < 3
      || !Array.from(v.contour).every(local)) return refus("Identifiant ambigu ou contour local invalide.");
    ids.add(v.id);
    const s = v.contour.map((p: PositionG14) => moins(p, o));
    if (det(moins(s[1]!, s[0]!), moins(s[2]!, s[0]!)) < 0) s.reverse();
    // Chaque autre sommet doit être à gauche de chaque arête, y compris pour écarter les étoiles.
    for (const [i, a] of s.entries()) {
      const b = suivant(s, i), e = moins(b, a);
      if (!Number.isFinite(longueur(e)) || longueur(e) <= eps || s.some((p, j) =>
        j !== i && j !== (i + 1) % s.length && !(det(e, moins(p, a)) > eps * longueur(e))))
        return refus("Contour non convexe ou dégénéré.");
    }
    const bas = v.bas === null ? null : v.bas - o.z;
    const haut = v.haut === null ? null : v.haut - o.z;
    if ((bas !== null && (!Number.isFinite(v.bas) || !Number.isFinite(bas)))
      || (haut !== null && (!Number.isFinite(v.haut) || !Number.isFinite(haut)))
      || (bas !== null && haut !== null && bas >= haut)) return refus("Cotes de volume invalides.");
    prismes.push({ id: v.id, sommets: s, bas, haut });
  }
  return { prismes };
}

// Intersection des demi-plans du contour avec le rayon o + t u, dans le repère centré sur o.
function traverser(s: XY[], u: XY, limite: number): Intervalle | null {
  const eps = tolerance(limite);
  let entree = 0, sortie = limite, tangent = false;
  for (const [i, a] of s.entries()) {
    const e = moins(suivant(s, i), a);
    // Distances signées en mètres avant toute division par une pente rasante.
    const l = longueur(e);
    const pente = det(e, u) / l, seuil = det(e, a) / l;
    const debut = -seuil, fin = pente * limite - seuil;
    if ((debut < -eps && fin <= eps) || (fin < -eps && debut <= eps)) return null;
    if (Math.abs(pente) * limite <= eps) {
      if (Math.min(debut, fin) <= eps) tangent = true;
    } else if (pente > 0) entree = Math.max(entree, seuil / pente);
    else sortie = Math.min(sortie, seuil / pente);
    if (sortie < entree - eps) return null;
  }
  return { entree, sortie, tangent };
}

/** Segment ouvert. Une lacune avant le premier obstacle empêche d'en affirmer le rang. */
export function ligneDeVisee(scene: SceneG14, cible: PointG14) {
  if (!point(cible) || !point(scene?.observateur)) return refus("Extrémité locale absente ou invalide.");
  const delta = moins(cible, scene.observateur), dz = cible.z - scene.observateur.z;
  const distance = Math.hypot(delta.x, delta.y, dz);
  if (!Number.isFinite(distance) || distance === 0) return refus("Segment nul ou invalide.");
  const eps = tolerance(distance);
  const preparation = preparer(scene, longueur(delta), eps);
  if ("motif" in preparation) return preparation;
  const u = { x: delta.x / distance, y: delta.y / distance }, uz = dz / distance;
  let premier = Infinity, doute = Infinity;
  let obstacle: string | null = null;
  for (const { id, sommets, bas, haut } of preparation.prismes) {
    const coupe = traverser(sommets, u, distance);
    if (!coupe) continue;
    let { entree, sortie, tangent } = coupe;
    // Une cote absente ouvre un seul côté de la tranche des hauteurs possibles.
    const basPossible = bas ?? -Infinity, hautPossible = haut ?? Infinity;
    if ((basPossible > eps && dz <= basPossible + eps) || (hautPossible < -eps && dz >= hautPossible - eps)
      || (basPossible >= -eps && dz < basPossible - eps) || (hautPossible <= eps && dz > hautPossible + eps)) continue;
    if (Math.abs(dz) <= eps) {
      if (basPossible > eps || hautPossible < -eps) continue;
      tangent ||= Math.abs(basPossible) <= eps || Math.abs(hautPossible) <= eps;
    } else {
      entree = Math.max(entree, (uz > 0 ? basPossible : hautPossible) / uz);
      sortie = Math.min(sortie, (uz > 0 ? hautPossible : basPossible) / uz);
    }
    if (sortie <= eps || distance - entree <= eps || sortie < entree - eps) continue;
    if (bas === null || haut === null || tangent || sortie - entree <= eps) doute = Math.min(doute, entree);
    else if (Math.abs(entree - premier) <= eps) doute = Math.min(doute, entree);
    else if (entree < premier) { premier = entree; obstacle = id; }
  }
  if (Number.isFinite(doute) && doute <= premier + eps)
    return refus("Hauteur non prouvée, tangence ou premier obstacle ambigu.");
  return resultat(scene.revision, eps, { libre: obstacle === null, obstacle, distanceM: obstacle === null ? null : premier });
}

const TOUR = 2 * Math.PI;
const direction = (a: number) => ({ x: Math.cos(a), y: Math.sin(a) });
const angle = (p: XY) => (Math.atan2(p.y, p.x) + TOUR) % TOUR;

/** Distance minimale à l'empreinte et événements du balayage dans le disque.
 * Tester la couverture avant l'échantillonnage évite de manquer une lacune étroite. */
function relever(s: XY[], rayon: number, angles: Set<number>) {
  const eps = tolerance(rayon);
  let minimum = Infinity, dedans = true;
  for (const [i, a] of s.entries()) {
    const e = moins(suivant(s, i), a), l = longueur(e);
    const u = { x: e.x / l, y: e.y / l };
    const projection = -(a.x * u.x + a.y * u.y);
    const aDistance = (t: number) => ({ x: a.x + u.x * t, y: a.y + u.y * t });
    const ecart = det(u, a);
    // Pied intérieur : la distance à la droite évite de reconstruire le pied par soustraction.
    minimum = Math.min(minimum, projection <= 0 ? longueur(a)
      : projection >= l ? longueur(suivant(s, i)) : Math.abs(ecart));
    if (ecart > eps) dedans = false;
    if (longueur(a) > eps) angles.add(angle(a));
    // Passage d'une arête à l'intérieur de la portée, même si ses sommets sont hors disque.
    if (Math.abs(ecart) <= rayon) {
      const demi = Math.sqrt((rayon - Math.abs(ecart)) * (rayon + Math.abs(ecart)));
      for (const t of [projection - demi, projection + demi])
        if (t > 0 && t < l) angles.add(angle(aDistance(t)));
    }
  }
  return dedans ? 0 : minimum;
}

function balayage(scene: SceneG14, rayon: number, divisions: number, ciel: boolean) {
  const eps = tolerance(rayon);
  if (!(rayon > 0) || !Number.isInteger(divisions) || divisions < 8 || divisions > 8192)
    return refus("Portée ou résolution angulaire invalide (8 à 8 192 divisions).");
  const preparation = preparer(scene, rayon, eps);
  if ("motif" in preparation) return preparation;
  const angles = new Set(Array.from({ length: divisions }, (_, i) => i * TOUR / divisions));
  const volumes: (Prisme & { bas: number; haut: number })[] = [];
  for (const v of preparation.prismes) {
    const { bas, haut } = v;
    if (ciel ? haut !== null && haut <= 0 : (haut !== null && haut < -eps) || (bas !== null && bas > eps))
      continue;
    // Garder les événements locaux tant que la portée n’est pas vérifiée.
    const evenements = new Set<number>();
    const minimum = relever(v.sommets, rayon, evenements);
    if (!Number.isFinite(minimum)) return refus("Empreinte hors plage numérique.");
    // Un contact ponctuel au bord ne masque aucun secteur du disque ouvert.
    if (rayon - minimum <= eps) continue;
    if (bas === null || haut === null) return refus("Hauteur non prouvée dans le disque demandé.");
    if (!ciel && (Math.abs(haut) <= eps || Math.abs(bas) <= eps))
      return refus("Coupe horizontale tangente à une face.");
    for (const a of evenements) angles.add(a);
    volumes.push({ ...v, bas, haut });
  }
  return { volumes, angles: [...angles, TOUR].sort((a, b) => a - b) };
}

/** Coupe à la cote de l'observateur. Contour polygonal implicitement fermé,
 * approché par cordes sur les arcs de portée. Les deux côtés de chaque sommet
 * sont échantillonnés pour conserver les discontinuités derrière un écran. */
export function isovisteHorizontale(scene: SceneG14, porteeM: number, divisions: number) {
  const b = balayage(scene, porteeM, divisions, false);
  if ("motif" in b) return b;
  const relatif: XY[] = [];
  for (let i = 1; i < b.angles.length; i++) {
    const a = b.angles[i - 1]!, fin = b.angles[i]!;
    const decalage = Math.min(1e-8, (fin - a) / 4);
    for (const azimut of [a + decalage, fin - decalage]) {
      const u = direction(azimut);
      let distance = porteeM;
      for (const v of b.volumes) {
        const coupe = traverser(v.sommets, u, porteeM);
        if (coupe && coupe.sortie > coupe.entree && !coupe.tangent) distance = Math.min(distance, coupe.entree);
      }
      relatif.push({ x: distance * u.x, y: distance * u.y });
    }
  }
  const aireM2 = relatif.reduce((s, p, i) => s + det(p, suivant(relatif, i)), 0) / 2;
  const o = scene.observateur;
  const contour = relatif.map(p => ({ repere: "local" as const, x: o.x + p.x, y: o.y + p.y, z: o.z }));
  if (!Number.isFinite(aireM2) || !contour.every(point)) return refus("Contour hors plage numérique.");
  return resultat(scene.revision, tolerance(porteeM), { contour, aireM2, porteeM, pasMaxDeg: 360 / divisions });
}

/** Pour un azimut fixé, dΩ = d( sin élévation ) d( azimut ).
 * Les prismes surélevés peuvent laisser voir le ciel sous leur base.
 * Réunir les bandes occultées avant intégration évite de compter deux fois un masque. */
function cielParAzimut(volumes: (Prisme & { bas: number; haut: number })[], rayon: number, a: number) {
  const u = direction(a);
  const bandes: [number, number][] = [];
  for (const v of volumes) {
    const coupe = traverser(v.sommets, u, rayon);
    if (!coupe || coupe.tangent || coupe.sortie <= coupe.entree) continue;
    const bas = Math.max(0, v.bas);
    bandes.push([bas / Math.hypot(bas, coupe.sortie), v.haut / Math.hypot(v.haut, coupe.entree)]);
  }
  let fin = 0, masque = 0;
  for (const [lo, hi] of bandes.sort((a, b) => a[0] - b[0])) {
    masque += Math.max(0, hi - Math.max(fin, lo));
    fin = Math.max(fin, hi);
  }
  return Math.max(0, 1 - masque);
}

/** Fraction géométrique de l'hémisphère supérieur, sans pondération radiométrique.
 * Portée horizontale. Deux quadratures au point milieu par secteur angulaire,
 * à une puis deux subdivisions. L'écart mesure la convergence, sans borner l'erreur. */
export function fractionCielVisible(scene: SceneG14, porteeM: number, divisions: number) {
  const b = balayage(scene, porteeM, divisions, true);
  if ("motif" in b) return b;
  let grossier = 0, fin = 0;
  const part = (a: number) => cielParAzimut(b.volumes, porteeM, a);
  for (let i = 1; i < b.angles.length; i++) {
    const a = b.angles[i - 1]!, largeur = b.angles[i]! - a;
    grossier += part(a + largeur / 2) * largeur;
    fin += (part(a + largeur / 4) + part(a + 3 * largeur / 4)) * largeur / 2;
  }
  const fraction = Math.min(1, fin / TOUR);
  if (!Number.isFinite(fraction)) return refus("Angle solide hors plage numérique.");
  return resultat(scene.revision, tolerance(porteeM), { fraction, steradians: fraction * TOUR, porteeM,
    pasMaxDeg: 180 / divisions, ecartConvergence: Math.abs(fin - grossier) / TOUR });
}

export interface PointHorizon {
  /** Degrés depuis le nord vrai, dans le sens des aiguilles d'une montre. */
  readonly azimutDeg: number;
  /** Angle au-dessus de l'horizontale de l'œil ; 0 : aucun volume ne dépasse dans cette direction. */
  readonly elevationDeg: number;
  readonly obstacle: string | null;
}

/** Ligne d'horizon (skyline) : pour chaque direction, le sommet apparent le plus haut parmi les volumes attestés. Un
 * volume haut se lit derrière un volume bas. Mêmes événements que le ciel visible, deux lectures par secteur pour garder
 * les ressauts. `nordDeg` : rotation du repère local depuis le nord vrai. Une cote inconnue rend l'ensemble non évalué. */
export function ligneHorizon(scene: SceneG14, porteeM: number, divisions: number, nordDeg: number) {
  if (!Number.isFinite(nordDeg)) return refus("Orientation du repère absente.");
  const b = balayage(scene, porteeM, divisions, true);
  if ("motif" in b) return b;
  const points: PointHorizon[] = [];
  let degage = 0;
  const lire = (a: number) => {
    const u = direction(a);
    let elevation = 0, obstacle: string | null = null;
    for (const v of b.volumes) {
      const coupe = traverser(v.sommets, u, porteeM);
      if (!coupe || coupe.tangent || coupe.sortie <= coupe.entree) continue;
      const vue = Math.atan2(v.haut, coupe.entree) * 360 / TOUR;
      if (vue > elevation) { elevation = vue; obstacle = v.id; }
    }
    points.push({ azimutDeg: ((90 - a * 360 / TOUR - nordDeg) % 360 + 360) % 360, elevationDeg: elevation, obstacle });
    return elevation;
  };
  for (let i = 1; i < b.angles.length; i++) {
    const a = b.angles[i - 1]!, fin = b.angles[i]!, decalage = Math.min(1e-8, (fin - a) / 4);
    const debut = lire(a + decalage), bout = lire(fin - decalage);
    if (debut === 0 && bout === 0) degage += fin - a;
  }
  points.sort((p, q) => p.azimutDeg - q.azimutDeg);
  const sommet = points.reduce<PointHorizon | null>((m, p) => (p.elevationDeg > (m?.elevationDeg ?? 0) ? p : m), null);
  return resultat(scene.revision, tolerance(porteeM), { points, sommet, partDegagee: Math.min(1, degage / TOUR), porteeM,
    pasMaxDeg: 360 / divisions });
}

/** Résultat d'une lecture serveur, sans transmettre les archives ni les volumes. */
export interface LectureVisibilite {
  reference: { lon: number; lat: number; versionId: string };
  revision: string;
  provenance: {
    version: string; chemin: string; empreinte: string; fiche: { chemin: string; empreinte: string };
    fichierTerrain: { chemin: string; empreinte: string }; terrain: string; derive: string;
    objet: string; ficheObjet: string; empreinteObjet: string; verticale: string; interpolee: boolean;
    couverture: string; rayonM: number; porteeM: number; attribution: string; licence: string;
    algorithme: string; divisions: number;
  };
  observateur: PointG14; cible: PointG14;
  visee: ReturnType<typeof ligneDeVisee>;
  isoviste: ReturnType<typeof isovisteHorizontale>;
  ciel: ReturnType<typeof fractionCielVisible>;
  horizon: ReturnType<typeof ligneHorizon>;
}
export type ReponseVisibilite = { etat: "non évalué"; valeur: null; motif: string }
  | { etat: "évalué"; valeur: LectureVisibilite };

const MENTION_HORIZON = "Volumes du relevé vus depuis l'observateur, hauteurs attestées seulement.";
/**
 * Ligne d'horizon en tableau CSV : une ligne par direction lue, puis ce dont elle dépend. Sans ligne évaluée, le tableau
 * porte « non évaluée » et son motif, jamais une élévation nulle.
 */
export function csvHorizon(lecture: LectureVisibilite, source: string): string {
  const { horizon, provenance: p, reference: r } = lecture, n = (v: number, d: number) => Number(v.toFixed(d));
  return versCsv(["Azimut depuis le nord vrai (°)", "Élévation au-dessus de l'œil (°)", "Obstacle"],
    horizon.valeur?.points.map(q => [n(q.azimutDeg, 3), n(q.elevationDeg, 3), q.obstacle ?? "aucun volume attesté"]) ?? [["", "non évaluée", horizon.etat === "évalué" ? "" : horizon.motif]],
    [`Observateur : longitude ${r.lon}, latitude ${r.lat}`, `Portée horizontale (m) : ${n(p.porteeM, 2)}`, `Référence verticale : ${p.verticale}`,
      `Terrain : ${source}`, `Relevé : ${p.attribution} (${p.licence})`, `Révision de la lecture : ${lecture.revision}`, MENTION_HORIZON]);
}
