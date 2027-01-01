/**
 * Cas 2 du catalogue, lot 5 — soleil (n° 77, 105, 110). Pur, sans React ni DOM. Partagé par la Planche et par Studio 05
 * (trajectoire solaire, ASP-L07) : il vit ici, hors du modèle du Sandbox, pour qu'aucun module n'importe ce modèle (AX18).
 *
 * - Position du soleil par l'algorithme de référence de la NOAA (Solar Calculator, d'après J. Meeus, « Astronomical
 *   Algorithms », 1991) : déclinaison, équation du temps, angle horaire, hauteur et azimut ; précision de l'ordre du
 *   centième de degré entre 1901 et 2099 (sans réfraction atmosphérique : la hauteur est géométrique).
 * - Heure légale (n° 105) : le décalage du fuseau par rapport à UTC est **fourni** par l'interface (table du serveur pour
 *   la Planche, base des fuseaux du navigateur pour Studio 05) ; sans décalage, l'heure donnée est l'heure solaire vraie du lieu, comme avant le lot 5.
 * - Course solaire et masques depuis un point (n° 110) : trois courses (équinoxe de mars, solstices de juin et de
 *   décembre), heure par heure à pas fin, et silhouette des masques formée par les objets de la Planche seulement — le
 *   relief et les bâtiments non modélisés ne sont pas fournis (non évalués).
 */
/** Point 3D en mètres dans le repère local du modèle (x, y horizontaux, z vers le haut). */
interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const RAD = Math.PI / 180;
const deg = (r: number): number => r / RAD;
const modulo = (a: number, n: number): number => ((a % n) + n) % n;

/** Jour julien d'une date civile (calendrier grégorien) à 0 h UTC. */
export function jourJulien(annee: number, mois: number, jour: number): number {
  let a = annee;
  let m = mois;
  if (m <= 2) {
    a -= 1;
    m += 12;
  }
  const A = Math.floor(a / 100);
  const B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (a + 4716)) + Math.floor(30.6001 * (m + 1)) + jour + B - 1524.5;
}

/** Rang du jour dans l'année (1 à 366). */
export function rangDuJour(annee: number, mois: number, jour: number): number {
  return Math.round(jourJulien(annee, mois, jour) - jourJulien(annee, 1, 1)) + 1;
}

/** Date civile (mois 1–12, jour) d'un rang de jour dans l'année. */
export function dateDuRang(annee: number, rang: number): { readonly mois: number; readonly jour: number } {
  const d = new Date(Date.UTC(annee, 0, 1) + (Math.max(1, Math.round(rang)) - 1) * 86_400_000);
  return { mois: d.getUTCMonth() + 1, jour: d.getUTCDate() };
}

/** Déclinaison (degrés) et équation du temps (minutes) au siècle julien `T` (NOAA). */
function ephemeride(T: number): { readonly declinaison: number; readonly equationTemps: number } {
  const L0 = modulo(280.46646 + T * (36000.76983 + T * 0.0003032), 360);
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = Math.sin(M * RAD) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M * RAD) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * RAD) * 0.000289;
  const omega = 125.04 - 1934.136 * T;
  const longitudeApparente = L0 + C - 0.00569 - 0.00478 * Math.sin(omega * RAD);
  const obliquiteMoyenne = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const obliquite = obliquiteMoyenne + 0.00256 * Math.cos(omega * RAD);
  const declinaison = deg(Math.asin(Math.sin(obliquite * RAD) * Math.sin(longitudeApparente * RAD)));
  const y = Math.tan((obliquite / 2) * RAD) ** 2;
  const eot = y * Math.sin(2 * L0 * RAD) - 2 * e * Math.sin(M * RAD) + 4 * e * y * Math.sin(M * RAD) * Math.cos(2 * L0 * RAD) - 0.5 * y * y * Math.sin(4 * L0 * RAD) - 1.25 * e * e * Math.sin(2 * M * RAD);
  return { declinaison, equationTemps: 4 * deg(eot) };
}

export interface DemandeSoleil {
  readonly annee: number;
  /** Mois (1–12) et jour du mois. */
  readonly mois: number;
  readonly jour: number;
  /** Heure (décimale, 0–24) : heure légale si `decalageMinutes` est donné, sinon heure solaire vraie du lieu. */
  readonly heure: number;
  /** Décalage du fuseau sur UTC, en minutes (heure d'été comprise), lu dans la base des fuseaux ; absent = heure solaire. */
  readonly decalageMinutes?: number | null;
  /** Degrés décimaux, nord positif. */
  readonly latitude: number;
  /** Degrés décimaux, est positif ; nécessaire à l'heure légale. */
  readonly longitude?: number | null;
  /** Nord vrai : angle depuis l'axe vert, sens horaire vu de dessus (degrés). */
  readonly nord?: number;
}

export interface PositionSoleil {
  /** Hauteur géométrique au-dessus de l'horizon (degrés). */
  readonly hauteur: number;
  /** Azimut depuis le nord vrai, vers l'est (0 à 360) ; `null` = non évalué : à un pôle, ou soleil au zénith, il n'existe pas. */
  readonly azimut: number | null;
  /**
   * Direction **vers** le soleil dans le repère du dessin (unitaire), toujours calculée. À un pôle, le nord du dessin est
   * compté depuis le méridien du lieu : à midi solaire, le soleil est au sud au pôle Nord, au nord au pôle Sud.
   */
  readonly direction: Vec3;
  /** Heure solaire vraie du lieu (décimale). */
  readonly heureSolaire: number;
  /** Équation du temps (minutes) : heure solaire vraie − heure solaire moyenne. */
  readonly equationTemps: number;
  /** Déclinaison du soleil (degrés). */
  readonly declinaison: number;
  /** `true` : l'heure donnée est l'heure légale (fuseau et longitude connus). */
  readonly legale: boolean;
}

/** Heure solaire vraie (décimale) d'une heure légale, d'après le fuseau, la longitude et l'équation du temps. */
export const heureSolaireVraie = (heureLegale: number, decalageMinutes: number, longitude: number, equationTemps: number): number =>
  modulo(heureLegale * 60 + equationTemps + 4 * longitude - decalageMinutes, 1440) / 60;

/** Latitude d'un pôle : toutes les directions y sont le sud (ou le nord), l'azimut du soleil n'y est pas défini. */
export const auPole = (latitude: number): boolean => Math.abs(latitude) >= 90 - 1e-9;

/** Azimut (0 à 360, depuis le nord vrai) d'une direction du dessin, pour lire une silhouette ; sans valeur à la verticale. */
export const azimutDeDirection = (direction: Vec3, nord = 0): number => modulo(deg(Math.atan2(direction.x, direction.y)) - nord, 360);

/**
 * Fuseau d'un lieu (nom IANA « Région/Ville », ou « UTC »). Refusés : les abréviations, qui désignent plusieurs heures
 * (« CST » : Chicago, Shanghai ou La Havane ; « IST » : Inde, Irlande ou Israël), et les décalages signés (« +05:30 »,
 * « Etc/GMT+5 », dont le signe est inversé), qui ignorent les changements d'heure.
 */
export const estFuseauLieu = (zone: string): boolean => zone === "UTC" || (/^[A-Za-z][A-Za-z_-]*(?:\/[A-Za-z][A-Za-z0-9_-]*)+$/.test(zone) && !/^etc\//i.test(zone));

/** Position du soleil (n° 77, 105). L'heure légale n'est employée que si le décalage **et** la longitude sont connus. */
export function positionSoleil(d: DemandeSoleil): PositionSoleil {
  const legale = d.decalageMinutes !== undefined && d.decalageMinutes !== null && d.longitude !== undefined && d.longitude !== null;
  const jj0 = jourJulien(d.annee, d.mois, d.jour);
  // Instant UTC : exact en heure légale ; en heure solaire, midi solaire approché (la déclinaison varie peu dans la journée).
  const utc = legale ? d.heure - (d.decalageMinutes as number) / 60 : d.heure - (d.longitude ?? 0) / 15;
  const T = (jj0 + utc / 24 - 2451545) / 36525;
  const { declinaison, equationTemps } = ephemeride(T);
  const heureSolaire = legale ? heureSolaireVraie(d.heure, d.decalageMinutes as number, d.longitude as number, equationTemps) : modulo(d.heure, 24);
  const angleHoraire = (heureSolaire * 60) / 4 - 180;
  const lat = d.latitude * RAD;
  const dec = declinaison * RAD;
  const cosZ = Math.max(-1, Math.min(1, Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(angleHoraire * RAD)));
  const zenith = Math.acos(cosZ);
  const denominateur = Math.cos(lat) * Math.sin(zenith);
  let azimut: number | null;
  if (auPole(d.latitude) || Math.abs(denominateur) < 1e-12) azimut = null;
  else {
    const a = deg(Math.acos(Math.max(-1, Math.min(1, (Math.sin(lat) * Math.cos(zenith) - Math.sin(dec)) / denominateur))));
    azimut = angleHoraire > 0 ? modulo(a + 180, 360) : modulo(540 - a, 360);
  }
  const hauteur = 90 - deg(zenith);
  // Est, nord et haut d'après l'angle horaire : la direction existe toujours, même quand l'azimut n'existe pas.
  const est = -Math.cos(dec) * Math.sin(angleHoraire * RAD);
  const versNord = Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.cos(angleHoraire * RAD) * Math.sin(lat);
  const n = (d.nord ?? 0) * RAD;
  const direction = { x: est * Math.cos(n) + versNord * Math.sin(n), y: versNord * Math.cos(n) - est * Math.sin(n), z: cosZ };
  return { hauteur, azimut, direction, heureSolaire, equationTemps, declinaison, legale };
}

// ——————————————————————————————————————————————————————————————— Course solaire et masques (n° 110)

/** Triangles monde (coordonnées, 3 par sommet) : la Planche les donne par `maillagesPlanche`. */
export interface MaillageMasques {
  readonly positions: readonly number[];
  readonly triangles: readonly number[];
}

/**
 * Masques vus du point, par tranche d'azimut **vrai** (`pas` degrés, tranche k = [k·pas, (k+1)·pas[) : intervalles de
 * hauteur couverts (degrés, réunis et triés) et, pour le contour, la plus haute hauteur couverte. Un objet en hauteur
 * (balcon, avancée) ne masque que son intervalle : le soleil peut passer dessous.
 */
export interface SilhouetteMasques {
  /** Intersection verticale exacte, même sans tranche échantillonnée. */
  readonly zenithMasque?: boolean;
  /** Les tranches du diagramme ne suffisent pas à trancher une tangence. */
  readonly porteurs?: {
    readonly nord: number;
    readonly normales: readonly Vec3[];
    readonly obstacles: SilhouetteMasques["intervalles"];
  };
  readonly pas: number;
  readonly hauteurs: readonly number[];
  readonly intervalles: readonly (readonly (readonly [number, number])[])[];
}

/** Pas angulaire de la silhouette (choix Fadi : 2°, lisible sur un diagramme de 300 px). */
export const PAS_SILHOUETTE = 2;
/** Pas de calcul des courses (minutes, choix Fadi). */
export const PAS_COURSE_MINUTES = 10;
/** Écart minimal au point d'observation (m) : la face où il est posé ne le masque pas. */
const ECART_POINT = 0.02;

/** Normale unitaire du triangle (a, b, c) si `q` est dessus (à ECART_POINT près), sinon `null`. */
function surTriangle(q: Vec3, p: readonly number[], a: number, b: number, c: number): Vec3 | null {
  const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!;
  const vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-12) return null;
  nx /= l;
  ny /= l;
  nz /= l;
  const wx = q.x - p[a]!, wy = q.y - p[a + 1]!, wz = q.z - p[a + 2]!;
  if (Math.abs(wx * nx + wy * ny + wz * nz) > ECART_POINT) return null;
  // Coordonnées barycentriques dans le plan du triangle, avec la même tolérance ramenée aux côtés.
  const uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz;
  const wu = wx * ux + wy * uy + wz * uz, wv = wx * vx + wy * vy + wz * vz;
  const d = uv * uv - uu * vv;
  const s = (uv * wv - vv * wu) / d;
  const t = (uv * wu - uu * wv) / d;
  const tol = ECART_POINT / Math.sqrt(Math.max(uu, vv));
  return s >= -tol && t >= -tol && s + t <= 1 + tol ? { x: nx, y: ny, z: nz } : null;
}

/**
 * Silhouette des masques vue du point : pour un azimut donné, le plus haut point d'un triangle plan se trouve sur son
 * bord ; les arêtes sont donc découpées assez finement (au plus un demi-pas d'azimut entre deux points) et chaque point
 * relève la hauteur de sa tranche. Les azimuts sont vrais (le nord du dessin est corrigé de `nord`).
 */
export function silhouetteMasques(point: Vec3, maillages: readonly MaillageMasques[], nord = 0, pas = PAS_SILHOUETTE): SilhouetteMasques {
  const n = Math.round(360 / pas);
  let zenithMasque = false;
  const normales: Vec3[] = [];
  const bruts: [number, number][][] = Array.from({ length: n }, () => []);
  const tranche = (azDessin: number) => Math.min(n - 1, Math.floor(modulo(azDessin - nord, 360) / pas));
  // Face où le point est posé (une fenêtre dans un mur) : elle ne se masque pas par ses arêtes mais par son plan, qui
  // cache tout le demi-espace situé derrière elle (normale sortante, sens des triangles).
  // Tracé historique des tranches du diagramme uniquement. Le jugement
  // géométrique de chaque rayon est effectué dans estMasque.
  const derriere = (nx: number, ny: number, nz: number) => {
    for (let k = 0; k < n; k++) {
      const a = (((k + 0.5) * pas + nord) * Math.PI) / 180; // azimut du dessin du milieu de la tranche
      const c = nx * Math.sin(a) + ny * Math.cos(a);
      if (c >= -1e-9) {
        // Devant une face tournée vers le bas (sous-face d'un surplomb), le plan ne cache que le haut du ciel.
        if (nz < -1e-9) bruts[k]!.push([deg(Math.atan(Math.max(0, c) / -nz)), 90]);
        continue;
      }
      bruts[k]!.push([0, nz <= 1e-9 ? 90 : deg(Math.atan(-c / nz))]);
    }
  };
  for (const m of maillages) {
    const p = m.positions;
    for (let t = 0; t + 2 < m.triangles.length; t += 3) {
      const ids = [m.triangles[t]! * 3, m.triangles[t + 1]! * 3, m.triangles[t + 2]! * 3] as const;
      const porteur = surTriangle(point, p, ids[0], ids[1], ids[2]);
      if (porteur) {
        // Au zénith, le produit scalaire avec la normale vaut sa composante Z.
        // Un rayon tangent (Z nul) ne pénètre pas dans le demi-espace masqué.
        zenithMasque ||= porteur.z < 0;
        normales.push(porteur);
        continue;
      }
      // Intervalle de hauteur du triangle dans chaque tranche : la coupe d'un triangle plan par le demi-plan vertical
      // d'un azimut est un segment dont les extrémités sont sur ses arêtes ; les arêtes, découpées finement, le bornent.
      const bornes = new Map<number, [number, number]>();
      const relever = (x: number, y: number, z: number) => {
        const dx = x - point.x;
        const dy = y - point.y;
        const horizontal = Math.hypot(dx, dy);
        if (horizontal < ECART_POINT) return;
        const h = deg(Math.atan2(z - point.z, horizontal));
        const k = tranche(deg(Math.atan2(dx, dy)));
        const b = bornes.get(k);
        if (!b) bornes.set(k, [h, h]);
        else {
          if (h < b[0]) b[0] = h;
          if (h > b[1]) b[1] = h;
        }
      };
      for (let k = 0; k < 3; k++) {
        const a = ids[k]!;
        const b = ids[(k + 1) % 3]!;
        const ax = p[a]!, ay = p[a + 1]!, az = p[a + 2]!;
        const bx = p[b]!, by = p[b + 1]!, bz = p[b + 2]!;
        // F17, lot 3 : découpage adaptatif. Un pas uniforme le long d'une longue arête vue de près sautait des tranches ;
        // ici le pas suit la distance horizontale au point (pas angulaire ≤ un quart de tranche) et reste ≤ 0,5 m.
        const lh = Math.hypot(bx - ax, by - ay);
        const l3 = Math.hypot(lh, bz - az);
        if (l3 < 1e-12) {
          relever(ax, ay, az);
          continue;
        }
        const angle = ((pas / 4) * Math.PI) / 180;
        let f = 0;
        for (let iter = 0; iter < 200000; iter++) {
          const x = ax + (bx - ax) * f;
          const y = ay + (by - ay) * f;
          relever(x, y, az + (bz - az) * f);
          if (f >= 1) break;
          const d = Math.max(ECART_POINT, Math.hypot(x - point.x, y - point.y));
          const pasAngle = lh > 1e-12 ? (d * angle) / lh : 1;
          f = Math.min(1, f + Math.max(1e-6, Math.min(0.5 / l3, pasAngle)));
        }
      }
      // Triangle au-dessus du point (auvent, plafond) : il couvre le zénith, son intérieur monte jusqu'à 90°.
      const zenith = dessus(point, p, ids[0], ids[1], ids[2]);
      zenithMasque ||= zenith;
      for (const [k, [lo, hi]] of bornes) {
        const haut = zenith ? 90 : hi;
        if (haut > 0) bruts[k]!.push([Math.max(0, lo), haut]);
      }
    }
  }
  // Réunion des intervalles de chaque tranche.
  const reunir = (liste: [number, number][]) => {
    const tries = [...liste].sort((x, y) => x[0] - y[0]);
    const sortie: [number, number][] = [];
    for (const [lo, hi] of tries) {
      const der = sortie[sortie.length - 1];
      if (der && lo <= der[1] + 1e-9) der[1] = Math.max(der[1], hi);
      else sortie.push([lo, hi]);
    }
    return sortie;
  };
  // Garder les obstacles distincts pour ne pas réintroduire la discrétisation
  // des faces porteuses lors du test du rayon exact.
  const porteurs = normales.length ? { nord, normales, obstacles: bruts.map(reunir) } : undefined;
  for (const { x, y, z } of normales) derriere(x, y, z);
  const intervalles = bruts.map(reunir);
  return { pas, zenithMasque, ...(porteurs ? { porteurs } : {}), hauteurs: intervalles.map((l) => (l.length ? l[l.length - 1]![1] : 0)), intervalles };
}

/** La verticale du point traverse le triangle au-dessus de lui. */
function dessus(q: Vec3, p: readonly number[], a: number, b: number, c: number): boolean {
  // Ordre canonique et trois aires orientées calculées séparément.
  // Le poids d’un point sur une arête ne dépend pas de 1 - l1 - l2.
  if (a > b) [a, b] = [b, a];
  if (b > c) [b, c] = [c, b];
  if (a > b) [a, b] = [b, a];
  const aire = (i: number, j: number) => {
    const u = (p[i]! - q.x) * (p[j + 1]! - q.y);
    const v = (p[i + 1]! - q.y) * (p[j]! - q.x);
    // Borne relative à l’arrondi des produits, sans marge en mètres.
    return Math.abs(u - v) <= 4 * Number.EPSILON * (Math.abs(u) + Math.abs(v)) ? 0 : u - v;
  };
  const wa = aire(b, c), wb = aire(c, a), wc = aire(a, b);
  if (Math.min(wa, wb, wc) < 0 && Math.max(wa, wb, wc) > 0) return false;
  const total = wa + wb + wc;
  if (total === 0) return false;
  return (wa * (p[a + 2]! - q.z) + wb * (p[b + 2]! - q.z) + wc * (p[c + 2]! - q.z)) / total > ECART_POINT;
}

/** Hauteur du masque à un azimut vrai (contour : la plus haute hauteur couverte). */
export const hauteurMasque = (s: SilhouetteMasques, azimut: number): number => s.hauteurs[Math.min(s.hauteurs.length - 1, Math.floor(modulo(azimut, 360) / s.pas))] ?? 0;

/** Le soleil à (azimut vrai, hauteur) est-il caché ? Il l'est s'il tombe dans un intervalle couvert de sa tranche. */
export function estMasque(s: SilhouetteMasques, azimut: number, hauteur: number): boolean {
  // À la verticale, toutes les tranches désignent le même rayon, même sur une arête.
  if (hauteur === 90) return s.zenithMasque ?? s.intervalles.some(tranche => tranche.some(([, hi]) => hi === 90));
  if (s.porteurs && hauteur >= 0 && hauteur < 90) {
    const a = (azimut + s.porteurs.nord) * RAD, h = hauteur * RAD;
    const x = Math.sin(a) * Math.cos(h), y = Math.cos(a) * Math.cos(h), z = Math.sin(h);
    // Vecteurs unitaires : marge d’arrondi du produit scalaire à la tangence.
    if (s.porteurs.normales.some(n => n.x * x + n.y * y + n.z * z < -8 * Number.EPSILON)) return true;
  }
  const obstacles = s.porteurs?.obstacles ?? s.intervalles;
  const liste = obstacles[Math.min(obstacles.length - 1, Math.floor(modulo(azimut, 360) / s.pas))] ?? [];
  return liste.some(([lo, hi]) => hauteur >= lo && hauteur < hi);
}

/**
 * Heure civile touchée par un changement d'heure : « sautee » (elle n'existe pas, aucun instant) ou « repetee » (elle
 * existe deux fois, deux instants). Le calcul le signale toujours avec son motif, jamais en silence.
 */
export type MotifHeureCivile = "sautee" | "repetee";
export interface ChangementHeureCivile { readonly mois: number; readonly jour: number; readonly heure: number; readonly motif: MotifHeureCivile }

/** Motif d'une heure civile d'après ses instants : `null` pour une heure ordinaire (un seul instant). */
export const motifHeureCivile = (instants: readonly unknown[]): MotifHeureCivile | null =>
  instants.length === 0 ? "sautee" : instants.length > 1 ? "repetee" : null;

export interface PointCourse {
  /** Heure (décimale) : légale si la course l'est, sinon solaire. */
  readonly heure: number;
  readonly azimut: number;
  readonly hauteur: number;
  readonly masque: boolean;
}

export interface CourseDuJour {
  /** Date retenue (mois, jour) : équinoxe de mars, solstices de juin et de décembre (dates conventionnelles du 21). */
  readonly mois: number;
  readonly jour: number;
  readonly points: readonly PointCourse[];
  /** Périodes masquées (heures de début et de fin). */
  readonly masquees: readonly { readonly de: number; readonly a: number }[];
  /** (F17, lot 2) `true` : la journée choisie au calendrier (date des Ombres), ajoutée aux trois dates fixes. */
  readonly choisie?: boolean;
}

export interface ResultatCourseSolaire {
  readonly point: Vec3;
  readonly legale: boolean;
  readonly silhouette: SilhouetteMasques;
  readonly courses: readonly CourseDuJour[];
  /** (F17) Heures civiles sautées (exclues) ou répétées (premier instant tracé), toujours signalées. */
  readonly changementsHeure?: readonly ChangementHeureCivile[];
}

/** Dates des trois courses (choix Fadi : le 21 de mars, juin et décembre, dates usuelles des diagrammes solaires). */
export const DATES_COURSES: readonly { readonly mois: number; readonly jour: number }[] = [
  { mois: 6, jour: 21 },
  { mois: 3, jour: 21 },
  { mois: 12, jour: 21 },
];

/**
 * Course solaire et masques depuis un point (n° 110). `decalage(mois, jour, heure)` rend le décalage du fuseau (minutes)
 * à cette date et à cette heure légale — il change avec l'heure d'été, le jour du changement compris (F17, lot R :
 * lu à chaque pas de temps, et non plus une fois par jour à midi) — ou `null` (heure solaire).
 */
export function courseSolaire(o: {
  readonly point: Vec3;
  readonly maillages: readonly MaillageMasques[];
  readonly annee: number;
  readonly latitude: number;
  readonly longitude?: number | null;
  readonly nord?: number;
  readonly decalage?: ((mois: number, jour: number, heure: number) => number | null) | null;
  /** (F17) Décalages de chaque instant d'une heure civile (table du serveur) ; prend le pas sur `decalage`. */
  readonly decalages?: ((mois: number, jour: number, heure: number) => readonly number[] | null) | null;
  /** (F17, lot 2) Journée choisie au calendrier, ajoutée en quatrième course si elle diffère des trois dates fixes. */
  readonly journee?: { readonly mois: number; readonly jour: number } | null;
}): ResultatCourseSolaire {
  const silhouette = silhouetteMasques(o.point, o.maillages, o.nord ?? 0);
  let legale = false;
  const changementsHeure: ChangementHeureCivile[] = [];
  const j = o.journee && !DATES_COURSES.some((d) => d.mois === o.journee!.mois && d.jour === o.journee!.jour) ? { ...o.journee, choisie: true } : null;
  const courses = [...DATES_COURSES.map((d) => ({ ...d, choisie: false })), ...(j ? [j] : [])].map(({ mois, jour, choisie }) => {
    const points: PointCourse[] = [];
    for (let minute = 0; minute <= 1440; minute += PAS_COURSE_MINUTES) {
      const heure = minute / 60;
      // (F17) Heure sautée : point exclu ; heure répétée : premier instant tracé (les points sont rangés par heure civile).
      // Les deux cas sont signalés avec leur motif.
      let dec: number | null;
      if (o.decalages) {
        const ds = o.decalages(mois, jour, heure);
        if (!ds) continue;
        const motif = motifHeureCivile(ds);
        if (motif) changementsHeure.push({ mois, jour, heure, motif });
        if (ds.length === 0) continue;
        dec = Math.max(...ds);
      } else dec = o.decalage?.(mois, jour, heure) ?? null;
      const s = positionSoleil({ annee: o.annee, mois, jour, heure, decalageMinutes: dec, latitude: o.latitude, longitude: o.longitude ?? null });
      legale = legale || s.legale;
      if (s.hauteur <= 0) continue;
      if (s.azimut === null) continue;
      points.push({ heure, azimut: s.azimut, hauteur: s.hauteur, masque: estMasque(silhouette, s.azimut, s.hauteur) });
    }
    const masquees: { de: number; a: number }[] = [];
    for (const p of points) {
      const der = masquees[masquees.length - 1];
      if (!p.masque) continue;
      if (der && Math.abs(der.a - p.heure) <= PAS_COURSE_MINUTES / 60 + 1e-9) der.a = p.heure;
      else masquees.push({ de: p.heure, a: p.heure });
    }
    return { mois, jour, points, masquees, ...(choisie ? { choisie: true } : {}) };
  });
  return { point: o.point, legale, silhouette, courses, ...(o.decalages ? { changementsHeure } : {}) };
}

/** Heure décimale écrite « 10 h 40 ». */
export function texteHeure(h: number): string {
  const total = Math.round(h * 60);
  const hh = Math.floor(total / 60) % 24;
  const mm = total % 60;
  return `${hh} h ${String(mm).padStart(2, "0")}`;
}
