import { validerGeoJSON } from "@parcours/geodata-model";

/**
 * Repère du site pour dessiner une variante : mètres vers l'est et vers le nord, depuis le centre du cadre de la zone
 * d'étude, dans le plan tangent à l'ellipsoïde WGS 84. Il ne sert qu'à la saisie : la zone créée est en longitude et latitude.
 */
export interface PointSite { readonly x: number; readonly y: number }
export interface RepereSite { readonly lon: number; readonly lat: number; readonly metresLon: number; readonly metresLat: number }
export interface ZoneSite {
  readonly repere: RepereSite;
  /** Contours et trous, sans répéter le premier point. */
  readonly anneaux: readonly (readonly PointSite[])[];
  readonly largeur: number;
  readonly hauteur: number;
}

const RAD = Math.PI / 180;
const A = 6_378_137;
const E2 = 0.00669437999014;
/** Au-delà, un seul plan tangent ne vaut plus pour toute la zone. */
const ETENDUE_MAX_DEGRES = 2;
/** Écart au bord qui vient du seul arrondi des coordonnées (même valeur que la mesure, en mètres). */
const ECART_BORD_M = 0.02;

function repereEn(lon: number, lat: number): RepereSite {
  const w = 1 - E2 * Math.sin(lat * RAD) ** 2;
  return { lon, lat, metresLon: RAD * A * Math.cos(lat * RAD) / Math.sqrt(w), metresLat: RAD * A * (1 - E2) / w ** 1.5 };
}

export const versSite = (r: RepereSite, [lon, lat]: readonly [number, number]): PointSite =>
  ({ x: (lon - r.lon) * r.metresLon, y: (lat - r.lat) * r.metresLat });
/** Au même pas que GeoData : sept décimales de degré. */
export const versGeographique = (r: RepereSite, { x, y }: PointSite): [number, number] =>
  [Number((r.lon + x / r.metresLon).toFixed(7)), Number((r.lat + y / r.metresLat).toFixed(7))];

/** Zone d'étude dans son repère, ou `null` si elle ne se dessine pas dans un seul plan. */
export function zoneSite(geometrie: { type: string; coordinates: unknown } | undefined): ZoneSite | null {
  if (!geometrie || (geometrie.type !== "Polygon" && geometrie.type !== "MultiPolygon")) return null;
  const lue = validerGeoJSON({ type: "Feature", properties: {}, geometry: geometrie });
  if (!lue.ok || !lue.rapport.emprise) return null;
  const [ouest, sud, est, nord] = lue.rapport.emprise;
  if (est <= ouest || nord <= sud || est - ouest > ETENDUE_MAX_DEGRES || nord - sud > ETENDUE_MAX_DEGRES || nord >= 86 || sud <= -86) return null;
  const repere = repereEn((ouest + est) / 2, (sud + nord) / 2);
  const { coordinates } = lue.objets[0]!.geometrie;
  const polygones = (geometrie.type === "Polygon" ? [coordinates] : coordinates) as [number, number][][][];
  return {
    repere, anneaux: polygones.flat().map(anneau => anneau.slice(0, -1).map(p => versSite(repere, p))),
    largeur: (est - ouest) * repere.metresLon, hauteur: (nord - sud) * repere.metresLat,
  };
}

const cotes = (points: readonly PointSite[]) => points.map((a, i) => [a, points[(i + 1) % points.length]!] as const);
const croix = (o: PointSite, a: PointSite, b: PointSite) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

export const aireSite = (points: readonly PointSite[]): number =>
  Math.abs(cotes(points).reduce((s, [a, b]) => s + a.x * b.y - b.x * a.y, 0)) / 2;

function distanceCote(p: PointSite, a: PointSite, b: PointSite): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** Pair-impair sur tous les anneaux : un trou est dehors. */
const dedans = (p: PointSite, anneaux: ZoneSite["anneaux"]) => anneaux.flatMap(cotes).filter(([a, b]) =>
  (a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x).length % 2 === 1;
const auBord = (p: PointSite, anneaux: ZoneSite["anneaux"]) =>
  anneaux.some(anneau => cotes(anneau).some(([a, b]) => distanceCote(p, a, b) <= ECART_BORD_M));

/** Position, le long de `a`-`b`, du croisement avec `c`-`d`. */
function croisement(a: PointSite, b: PointSite, c: PointSite, d: PointSite): number | null {
  const base = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
  if (!base) return null;
  const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / base;
  const u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / base;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

function seCroise(points: readonly PointSite[]): boolean {
  const segments = cotes(points);
  return segments.some(([a, b], i) => segments.some(([c, d], j) => {
    if (j <= i) return false;
    const voisin = j === i + 1 ? d : i === 0 && j === segments.length - 1 ? c : null;
    // Deux côtés voisins se touchent à leur sommet commun ; ils se recouvrent si l'un revient sur l'autre.
    if (voisin) {
      const [o, p] = j === i + 1 ? [b, a] : [a, b];
      return croix(o, p, voisin) === 0 && (p.x - o.x) * (voisin.x - o.x) + (p.y - o.y) * (voisin.y - o.y) > 0;
    }
    if (croisement(a, b, c, d) !== null) return true;
    return [[a, c, d], [b, c, d], [c, a, b], [d, a, b]].some(([p, q, r]) => distanceCote(p!, q!, r!) === 0);
  }));
}

/** Un côté reste dans la zone si, entre deux croisements avec son bord, son milieu y est ; un trou couvert le fait sortir. */
function sort(points: readonly PointSite[], anneaux: ZoneSite["anneaux"]): boolean {
  const dansZone = (p: PointSite) => dedans(p, anneaux) || auBord(p, anneaux);
  return cotes(points).some(([a, b]) => {
    const t = [0, 1, ...anneaux.flatMap(cotes).flatMap(([c, d]) => croisement(a, b, c, d) ?? [])].sort((u, v) => u - v);
    const en = (u: number) => ({ x: a.x + u * (b.x - a.x), y: a.y + u * (b.y - a.y) });
    return !dansZone(a) || t.slice(1).some((fin, i) => !dansZone(en((t[i]! + fin) / 2)));
  }) || anneaux.some(anneau => anneau.some(p => dedans(p, [points]) && !auBord(p, [points])));
}

export type MotifContour = "points" | "croise" | "dehors";

/** Ce qui empêche de créer la variante. Le serveur vérifie à nouveau qu'elle est contenue dans la zone d'étude. */
export function controlerContour(points: readonly PointSite[], zone: ZoneSite): MotifContour | null {
  if (points.length < 3) return "points";
  if (seCroise(points) || aireSite(points) === 0) return "croise";
  return sort(points, zone.anneaux) ? "dehors" : null;
}

/** Contour fermé en longitude et latitude, tel que GeoData l'enregistre. */
export function geometrieDuContour(points: readonly PointSite[], repere: RepereSite) {
  const anneau = points.map(p => versGeographique(repere, p));
  return { type: "Polygon" as const, coordinates: [[...anneau, anneau[0]!]] };
}
