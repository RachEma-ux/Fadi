/**
 * Soleil et irradiation en un point du sol, relief compris (E15). Pur : ni base, ni fichier. La position du soleil et le test
 * « caché » sont ceux du calcul solaire commun (`core-geometry/soleil.ts`) ; rien n'en est refait ici.
 *
 * Horizon : dans chaque direction (tous les degrés, azimut vrai), plus haut angle sous lequel le relief est vu du point, courbure
 * de la Terre comprise, sans réfraction (comme la hauteur géométrique du soleil). Là où le meilleur relief s'arrête ou a un trou,
 * la direction se poursuit sur le relief suivant. Chaque relief est comparé à SA propre altitude du site : deux références
 * verticales ne sont jamais mélangées. La distance lue est rendue, et un trou que rien ne comble empêche tout résultat.
 *
 * Irradiation perdue : pour chaque mois et chaque heure de la source, la part directe (global moins diffus) est retirée au
 * prorata du temps où le soleil est derrière l'horizon, pesé par le sinus de sa hauteur, le 15 du mois. Le diffus n'est pas
 * réduit : la part de ciel cachée par le relief n'est pas comptée.
 */
import { estMasque, PAS_SILHOUETTE, positionSoleil, type SilhouetteMasques } from "@parcours/core-geometry/soleil";

const RAYON_TERRE = 6_371_008.8;
const DEG = 180 / Math.PI;
const DIRECTIONS = 360;
/** Relief lu au plus loin (m), et au moins loin dans toute direction pour dire quelque chose de l'horizon (choix Fadi). */
export const RAYON_MAX = 20_000;
export const RAYON_MIN = 1_000;

/** Distances lues dans chaque direction : le pas du relief, puis 1 % de la distance. */
export function distancesHorizon(pas: number, rayon: number): number[] {
  const d: number[] = [];
  for (let x = pas; x <= rayon; x += Math.max(pas, x / 100)) d.push(x);
  return d;
}

/** Points à lire (m, est et nord vrais depuis le site) : une direction après l'autre. */
export const pointsHorizon = (distances: readonly number[]): [number, number][] =>
  Array.from({ length: DIRECTIONS }, (_, a) => distances.map((d): [number, number] => [d * Math.sin(a / DEG), d * Math.cos(a / DEG)])).flat();

/** Altitudes d'un relief : au site, puis aux `pointsHorizon` de ses distances ; `null` : aucune valeur à ce point. */
export interface ReliefLu {
  readonly site: number;
  readonly distances: readonly number[];
  readonly altitudes: readonly (number | null)[];
  /** Vrai quand la lecture s'arrête avant `RAYON_MAX` parce que le relief est trop fin, pas parce qu'il finit. */
  readonly limite: boolean;
}

/** `distanceMin` : direction lue le moins loin sans trou. `court` : le relief finit ; `limite` : notre lecture s'arrête. */
export type Horizon =
  | { readonly etat: "lu"; readonly silhouette: SilhouetteMasques; readonly distanceMin: number; readonly distanceMax: number;
      /** Rangs des reliefs dont une valeur a servi. */
      readonly utilises: readonly number[]; readonly limite: boolean }
  | { readonly etat: "trou" | "court" | "limite"; readonly distanceMin: number };

/** Horizon lu sur des reliefs donnés du meilleur au moins bon. */
export function horizon(reliefs: readonly ReliefLu[]): Horizon {
  const angles: number[] = [], utilises = new Set<number>();
  let distanceMin = Infinity, distanceMax = 0, trou = false, court = false, limite = false;
  for (let a = 0; a < DIRECTIONS; a++) {
    let angle = 0, fin = 0, dernier = 0, arret = false;
    reliefs.forEach(({ site, distances, altitudes, limite: borne }, rang) => {
      const depart = a * distances.length;
      for (let i = 0; i < distances.length; i++) if (altitudes[depart + i] !== null) dernier = Math.max(dernier, distances[i]!);
      for (let i = distances.findIndex((d) => d > fin); i >= 0 && i < distances.length; i++) {
        const z = altitudes[depart + i]!, d = distances[i]!;
        if (z === null) break;
        angle = Math.max(angle, Math.atan((z - (d * d) / (2 * RAYON_TERRE) - site) / d) * DEG);
        fin = d;
        arret = borne && i === distances.length - 1;
        utilises.add(rang);
      }
    });
    distanceMin = Math.min(distanceMin, fin);
    distanceMax = Math.max(distanceMax, fin);
    trou ||= dernier > fin;
    court ||= fin < RAYON_MIN && !arret;
    limite ||= arret;
    angles.push(angle);
  }
  if (trou) return { etat: "trou", distanceMin };
  if (distanceMin < RAYON_MIN) return { etat: court ? "court" : "limite", distanceMin };
  // Une tranche prend la plus haute des directions qui la bordent ou la traversent : une crête entre deux n'est pas perdue.
  const hauteurs = Array.from({ length: DIRECTIONS / PAS_SILHOUETTE }, (_, k) =>
    Math.max(...Array.from({ length: PAS_SILHOUETTE + 1 }, (__, i) => angles[(k * PAS_SILHOUETTE + i) % DIRECTIONS]!)));
  return { etat: "lu", silhouette: { pas: PAS_SILHOUETTE, hauteurs, intervalles: hauteurs.map((h) => h > 0 ? [[0, h]] : []) }, distanceMin, distanceMax,
    utilises: [...utilises].sort((x, y) => x - y), limite };
}

export interface Lieu { readonly lon: number; readonly lat: number }

const soleilA = (lieu: Lieu, utc: number) => {
  const t = new Date(utc);
  return positionSoleil({ annee: t.getUTCFullYear(), mois: t.getUTCMonth() + 1, jour: t.getUTCDate(),
    heure: t.getUTCHours() + t.getUTCMinutes() / 60 + t.getUTCSeconds() / 3600, decalageMinutes: 0, latitude: lieu.lat, longitude: lieu.lon });
};

const MINUTE = 60_000;
export interface JourSoleil {
  /** Minutes où le soleil est au-dessus de l'horizon du relief. */
  readonly minutes: number;
  /** Première et dernière minute de soleil : instant UTC et heure solaire vraie du lieu (h). */
  readonly debut: { readonly utc: number; readonly solaire: number } | null;
  readonly fin: { readonly utc: number; readonly solaire: number } | null;
}

/** Sans azimut, le soleil est au zénith, au-dessus de tout relief ; le pôle, seul autre cas, est hors de la carte (Mercator). */
const derriereRelief = (silhouette: SilhouetteMasques, p: ReturnType<typeof soleilA>) =>
  p.azimut !== null && estMasque(silhouette, p.azimut, p.hauteur);

/** Soleil visible pendant la journée solaire d'une date, minute par minute. */
export function jourSoleil(lieu: Lieu, silhouette: SilhouetteMasques, annee: number, mois: number, jour: number): JourSoleil {
  const minuit = Date.UTC(annee, mois - 1, jour) - Math.round(lieu.lon * 4) * MINUTE;
  let minutes = 0, debut: JourSoleil["debut"] = null, fin: JourSoleil["fin"] = null;
  for (let m = 0; m < 1440; m++) {
    const utc = minuit + m * MINUTE, p = soleilA(lieu, utc);
    if (p.hauteur <= 0 || derriereRelief(silhouette, p)) continue;
    minutes++;
    fin = { utc, solaire: p.heureSolaire };
    debut ??= fin;
  }
  return { minutes, debut, fin };
}

/** Rayonnement moyen (W/m²) par mois puis par heure, 12 × 24 valeurs. */
export interface RayonnementHoraire { readonly global: readonly number[]; readonly diffus: readonly number[] }

/** Jours des mois d'une année moyenne : la source moyenne vingt ans, 29 février compris. */
const JOURS = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
const somme = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);
/** Énergie de chaque mois, kWh/m². */
export const energieParMois = (v: readonly number[]): number[] => JOURS.map((j, m) => somme(v.slice(m * 24, m * 24 + 24)) * j / 1000);

/** Pas de lecture du soleil dans une heure (min). */
const PAS_HEURE = 5;

/** Irradiation directe perdue derrière l'horizon, kWh/m² par an. `fuseau` : heure de la source sur UTC, pour la maille lue. */
export function perteRelief(lieu: Lieu, silhouette: SilhouetteMasques, r: RayonnementHoraire, fuseau: number, annee: number): number {
  return somme(JOURS.map((jours, m) => {
    let perdu = 0;
    for (let h = 0; h < 24; h++) {
      // À l'aube, la source donne parfois un diffus de quelques watts au-dessus du global : aucun direct à perdre.
      const direct = Math.max(0, r.global[m * 24 + h]! - r.diffus[m * 24 + h]!);
      if (!direct) continue;
      let total = 0, cache = 0;
      for (let x = PAS_HEURE / 2; x < 60; x += PAS_HEURE) {
        const p = soleilA(lieu, Date.UTC(annee, m, 15) + ((h - fuseau) * 60 + x) * MINUTE);
        if (p.hauteur <= 0) continue;
        const poids = Math.sin(p.hauteur / DEG);
        total += poids;
        if (derriereRelief(silhouette, p)) cache += poids;
      }
      if (total) perdu += direct * cache / total;
    }
    return perdu * jours / 1000;
  }));
}
