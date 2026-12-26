/**
 * Famille F17 « Analyses », lot 6 (mission M6, D9-F9b-014) : irradiation solaire des faces depuis un fichier météo.
 *
 * Décision de Roch (29.11.2026, point 3) : l'irradiation ne se calcule **qu'à partir d'un fichier météo EPW sourcé** ;
 * sans fichier, ou sans sa source, elle est « non évaluée ». Aucune donnée climatique n'est dans le code : les
 * rayonnements viennent tous du fichier de l'utilisateur, lu tel quel (`lireEpw`).
 *
 * Calcul, pour chaque point de la grille du socle 0 (mêmes faces, même grille, même palette que le lot 3) :
 * - direct = Σ DNI × cos(incidence), aux heures où le soleil est levé, devant la face et hors des masques (silhouette
 *   des objets de la Planche, `silhouetteMasques` / `estMasque`) ;
 * - diffus du ciel, modèle **isotrope** : DHI × facteur de vue du ciel. Facteur `(1 + cos β) / 2` (ciel libre), ou
 *   (`ciel: "isotrope-masques"`) la même intégrale privée des directions masquées vues du point (mission M6 : « le
 *   masque donne aussi la part de ciel vue depuis chaque point ») ; sans masque, les deux sont égaux ;
 * - réfléchi par le sol = GHI × albédo × (1 − cos β) / 2, **seulement si l'albédo est saisi avec sa source** ; sinon
 *   « non évalué » (aucune valeur d'albédo par défaut).
 * Le soleil est pris au milieu de chaque heure du fichier (une ligne EPW donne l'énergie reçue pendant l'heure qui
 * finit à son heure, en heure normale du fuseau du fichier, sans heure d'été).
 *
 * Unités : rayonnements du fichier en Wh/m² (par heure) ; résultats en kWh/m² sur la période, kWh/m² par jour en
 * moyenne, kWh/m² par an seulement si la période couvre toute l'année du fichier (jamais d'extrapolation) ; énergie
 * reçue par une face en kWh. Le résultat est un **calcul** : conformité « non évaluée ».
 */
import { type FaceAnalyse, type LieuAnalyse, type PeriodeAnalyse, type PointAnalyse, type RefusGrille, grilleAnalyse } from "./analyse-solaire.js";
import { type MaillageMasques, PAS_SILHOUETTE, type SilhouetteMasques, auPole, estMasque, positionSoleil, rangDuJour, silhouetteMasques } from "./soleil-l5.js";
import { type Vec3, dot } from "./vecteur.js";

const RAD = Math.PI / 180;

// ——————————————————————————————————————————————————————————————— Lecture du fichier EPW

/** Nombre d'heures d'un fichier EPW annuel (365 jours × 24 h ; le format n'a pas de 29 février). */
export const HEURES_EPW = 8760;
/** Marque « valeur manquante » des rayonnements dans le format EPW (Wh/m²). */
export const MANQUANT_EPW = 9999;
/** Colonnes des rayonnements dans une ligne horaire EPW (0 = année) : global horizontal, direct normal, diffus horizontal. */
const COL_GHI = 13;
const COL_DNI = 14;
const COL_DHI = 15;

/** Lieu déclaré par l'en-tête `LOCATION` du fichier. */
export interface LieuMeteo {
  readonly nom: string;
  readonly region: string;
  readonly pays: string;
  /** Source déclarée **dans** le fichier (par exemple un nom de jeu de données) : ne remplace pas la source saisie. */
  readonly sourceFichier: string;
  readonly wmo: string;
  /** Degrés décimaux (nord et est positifs). */
  readonly latitude: number;
  readonly longitude: number;
  /** Fuseau de l'heure normale du fichier, en heures sur UTC (sans heure d'été). */
  readonly fuseau: number;
  /** Altitude (m). */
  readonly altitude: number;
}

/** Une heure du fichier : la ligne vaut pour l'heure qui finit à `heure` (1 à 24), heure normale du fichier. */
export interface HeureMeteo {
  readonly mois: number;
  readonly jour: number;
  readonly heure: number;
  /** Wh/m² reçus pendant l'heure. */
  readonly ghi: number;
  readonly dni: number;
  readonly dhi: number;
}

export interface FichierMeteo {
  readonly lieu: LieuMeteo;
  readonly heures: readonly HeureMeteo[];
}

export type RefusLecture = "illisible" | "lieu" | "heures" | "manquantes";

export interface RefusLectureEpw {
  readonly ok: false;
  readonly refus: RefusLecture;
  /** Précision lisible (ligne, nombre d'heures trouvées…), en français : l'interface compose son texte avec les champs. */
  readonly detail: string;
  /** Ligne du fichier en cause (1 = première), le cas échéant. */
  readonly ligne?: number;
  /** « heures » : nombre d'heures trouvées, ou rang (1 à 8 760) de la première heure hors d'ordre. */
  readonly trouvees?: number;
  readonly rang?: number;
  /** « manquantes » : date et heure de la ligne en cause. */
  readonly date?: { readonly mois: number; readonly jour: number; readonly heure: number };
}

const JOURS_MOIS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
const nombre = (s: string | undefined): number => (s === undefined || s.trim() === "" ? Number.NaN : Number(s.trim()));

/**
 * Lit un fichier EPW (texte). Refus motivés : pas d'en-tête `LOCATION` ou texte illisible ; lieu sans latitude,
 * longitude ou fuseau valides ; nombre d'heures différent de 8 760 ou heures hors d'ordre (1er janvier 1 h au
 * 31 décembre 24 h) ; un rayonnement manquant (9999), négatif ou illisible. Rien n'est complété ni deviné.
 */
export function lireEpw(texte: string): { readonly ok: true; readonly meteo: FichierMeteo } | RefusLectureEpw {
  if (typeof texte !== "string" || !texte.length) return { ok: false, refus: "illisible", detail: "fichier vide" };
  const lignes = texte.replace(/^﻿/, "").split(/\r?\n/);
  const iLieu = lignes.findIndex((l) => /^LOCATION\s*,/i.test(l.trim()));
  if (iLieu < 0) return { ok: false, refus: "illisible", detail: "en-tête LOCATION absent : ce n'est pas un fichier EPW" };
  const c = lignes[iLieu]!.split(",");
  const latitude = nombre(c[6]);
  const longitude = nombre(c[7]);
  const fuseau = nombre(c[8]);
  const altitude = nombre(c[9]);
  if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 && Math.abs(fuseau) <= 14)) return { ok: false, refus: "lieu", detail: "latitude, longitude ou fuseau illisibles dans LOCATION" };
  const lieu: LieuMeteo = { nom: (c[1] ?? "").trim(), region: (c[2] ?? "").trim(), pays: (c[3] ?? "").trim(), sourceFichier: (c[4] ?? "").trim(), wmo: (c[5] ?? "").trim(), latitude, longitude, fuseau, altitude: Number.isFinite(altitude) ? altitude : Number.NaN };
  // Lignes horaires : après l'en-tête, celles qui commencent par un nombre (l'année) et portent au moins les colonnes
  // des rayonnements. Les lignes d'en-tête suivantes (DESIGN CONDITIONS… DATA PERIODS) commencent par un mot.
  const heures: HeureMeteo[] = [];
  for (let i = iLieu + 1; i < lignes.length; i++) {
    const l = lignes[i]!.trim();
    if (!l || !/^-?\d/.test(l)) continue;
    const f = l.split(",");
    if (f.length <= COL_DHI) return { ok: false, refus: "illisible", detail: `ligne ${i + 1} : ${f.length} colonnes, ${COL_DHI + 1} au moins attendues`, ligne: i + 1 };
    const mois = nombre(f[1]);
    const jour = nombre(f[2]);
    const heure = nombre(f[3]);
    const ghi = nombre(f[COL_GHI]);
    const dni = nombre(f[COL_DNI]);
    const dhi = nombre(f[COL_DHI]);
    if (![mois, jour, heure].every(Number.isInteger)) return { ok: false, refus: "illisible", detail: `ligne ${i + 1} : date ou heure illisible`, ligne: i + 1 };
    for (const v of [ghi, dni, dhi]) {
      if (v === MANQUANT_EPW) return { ok: false, refus: "manquantes", detail: `ligne ${i + 1} (${jour}/${mois}, ${heure} h) : rayonnement manquant (9999)`, ligne: i + 1, date: { mois, jour, heure } };
      if (!Number.isFinite(v) || v < 0) return { ok: false, refus: "manquantes", detail: `ligne ${i + 1} (${jour}/${mois}, ${heure} h) : rayonnement illisible ou négatif`, ligne: i + 1, date: { mois, jour, heure } };
    }
    heures.push({ mois, jour, heure, ghi, dni, dhi });
  }
  if (heures.length !== HEURES_EPW) return { ok: false, refus: "heures", detail: `${heures.length} heures trouvées, ${HEURES_EPW} attendues`, trouvees: heures.length };
  // Ordre attendu : 1er janvier 1 h … 31 décembre 24 h, sans 29 février.
  let k = 0;
  for (let m = 1; m <= 12; m++)
    for (let j = 1; j <= JOURS_MOIS[m - 1]!; j++)
      for (let h = 1; h <= 24; h++, k++) {
        const x = heures[k]!;
        if (x.mois !== m || x.jour !== j || x.heure !== h) return { ok: false, refus: "heures", detail: `heure n° ${k + 1} : ${x.jour}/${x.mois} ${x.heure} h au lieu de ${j}/${m} ${h} h`, rang: k + 1 };
      }
  return { ok: true, meteo: { lieu, heures } };
}

/** Distance sur la sphère (km, rayon moyen de 6 371 km, formule de haversine) entre deux points (degrés). */
export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * RAD;
  const dLon = (lon2 - lon1) * RAD;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Écart proposé entre le lieu du fichier et l'Emplacement (km) : **proposition à valider** (maquette f17-lot6, point
 * à valider), réglable par l'utilisateur ; ce n'est pas une règle climatique.
 */
export const ECART_LIEU_PROPOSE_KM = 50;

// ——————————————————————————————————————————————————————————————— Demande, refus, hypothèses

/** Modèle du diffus : ciel isotrope libre (`(1 + cos β) / 2`), ou ciel isotrope privé des directions masquées. */
export type ModeleCiel = "isotrope" | "isotrope-masques";

/** Albédo du sol saisi par l'utilisateur, avec sa source : seul cas où le réfléchi est évalué. */
export interface AlbedoSaisi {
  readonly valeur: number;
  readonly source: string;
}

/** Période d'irradiation : jours compris (les heures et les pas du socle ne servent pas, le fichier est horaire). */
export type PeriodeIrradiation = Pick<PeriodeAnalyse, "du" | "au">;

export interface DemandeIrradiation {
  readonly faces: readonly FaceAnalyse[];
  readonly maillages: readonly MaillageMasques[];
  readonly pas: number;
  readonly periode: PeriodeIrradiation;
  /** Emplacement du projet (latitude **et** longitude exigées) ; `null` : refus. */
  readonly lieu: LieuAnalyse | null;
  /** Fichier lu par `lireEpw` ; `null` : irradiation non évaluée. */
  readonly meteo: FichierMeteo | null;
  /** Source du fichier saisie par l'utilisateur (fournisseur, jeu de données, licence) : obligatoire. */
  readonly source: string;
  /** Écart admis entre le lieu du fichier et l'Emplacement (km), réglé par l'utilisateur. */
  readonly ecartMaxKm: number;
  /** Albédo saisi avec sa source, ou `null` : réfléchi non évalué. */
  readonly albedo: AlbedoSaisi | null;
  readonly ciel: ModeleCiel;
}

export type RefusIrradiation = "emplacement" | "pole" | "meteo" | "source" | "ecart" | "albedo" | "dates" | RefusGrille;

export type IssueRefusIrradiation = { readonly ok: false; readonly refus: RefusIrradiation; readonly total?: number; readonly distanceKm?: number };

/** Hypothèses écrites avec chaque résultat (légende, panneau, CSV). */
export function hypothesesIrradiation(ciel: ModeleCiel, albedo: AlbedoSaisi | null): readonly string[] {
  return [
    "Rayonnements : fichier météo EPW fourni par l'utilisateur, valeurs horaires en Wh/m² (global horizontal, direct normal, diffus horizontal) lues telles quelles.",
    "Soleil pris au milieu de chaque heure du fichier, en heure normale de son fuseau (sans heure d'été) ; position NOAA (d'après J. Meeus), sans réfraction, calculée à l'Emplacement du projet.",
    "Direct : direct normal × cosinus de l'incidence, si le soleil est levé, devant la face et hors des masques.",
    ciel === "isotrope"
      ? "Diffus du ciel : modèle isotrope, diffus horizontal × (1 + cos β) / 2 (β : inclinaison de la face) ; masques non déduits du diffus."
      : `Diffus du ciel : modèle isotrope, diffus horizontal × part du ciel vue du point (intégrale pondérée par le cosinus, directions masquées déduites, tranches de ${PAS_SILHOUETTE}° d'azimut et de 0,5° de hauteur) ; ciel libre : (1 + cos β) / 2.`,
    albedo
      ? `Réfléchi par le sol : global horizontal × albédo ${String(albedo.valeur).replace(".", ",")} (source : ${albedo.source}) × (1 − cos β) / 2, sol supposé dégagé et uniforme.`
      : "Réfléchi par le sol : non évalué (aucun albédo saisi avec sa source) ; le total ne le comprend pas.",
    `Masques : objets de la Planche seulement, silhouette par tranches d'azimut de ${PAS_SILHOUETTE}° vue de chaque point ; relief lointain et bâtiments non modélisés : non évalués.`,
  ];
}

// ——————————————————————————————————————————————————————————————— Préparation

/** Heure retenue pour le calcul : soleil au milieu de l'heure, rayonnements du fichier. */
interface HeureCalcul {
  readonly direction: Vec3;
  readonly azimut: number;
  readonly hauteur: number;
  readonly dni: number;
}

export type PreparationIrradiation =
  | {
      readonly ok: true;
      readonly grille: readonly (readonly PointAnalyse[])[];
      readonly total: number;
      /** Heures où le soleil est levé (milieu de l'heure) et le direct normal non nul. */
      readonly directes: readonly HeureCalcul[];
      /** Sommes sur la période (Wh/m²) du diffus horizontal et du global horizontal. */
      readonly sommeDhi: number;
      readonly sommeGhi: number;
      readonly jours: number;
      readonly heures: number;
      readonly annee: boolean;
      readonly distanceKm: number;
    }
  | IssueRefusIrradiation;

const dateValide = (d: { mois: number; jour: number }) => Number.isInteger(d.mois) && Number.isInteger(d.jour) && d.mois >= 1 && d.mois <= 12 && d.jour >= 1 && d.jour <= JOURS_MOIS[d.mois - 1]!;
/** Rang du jour dans une année de 365 jours (celle du fichier EPW). */
const rang365 = (d: { mois: number; jour: number }) => rangDuJour(2001, d.mois, d.jour);

/** Vérifie les données (dans cet ordre : Emplacement, fichier, source, écart, albédo, dates, grille) et prépare les heures. */
export function preparerIrradiation(d: DemandeIrradiation): PreparationIrradiation {
  const l = d.lieu;
  if (!l || !Number.isFinite(l.latitude) || l.longitude === undefined || l.longitude === null || !Number.isFinite(l.longitude)) return { ok: false, refus: "emplacement" };
  if (auPole(l.latitude)) return { ok: false, refus: "pole" };
  if (!d.meteo) return { ok: false, refus: "meteo" };
  if (!d.source.trim()) return { ok: false, refus: "source" };
  const ecart = distanceKm(l.latitude, l.longitude, d.meteo.lieu.latitude, d.meteo.lieu.longitude);
  if (!(d.ecartMaxKm > 0) || ecart > d.ecartMaxKm) return { ok: false, refus: "ecart", distanceKm: ecart };
  if (d.albedo && (!d.albedo.source.trim() || !(d.albedo.valeur >= 0 && d.albedo.valeur <= 1))) return { ok: false, refus: "albedo" };
  if (!dateValide(d.periode.du) || !dateValide(d.periode.au)) return { ok: false, refus: "dates" };
  const g = grilleAnalyse(d.faces, d.pas);
  if (!g.ok) return g.total !== undefined ? { ok: false, refus: g.refus, total: g.total } : { ok: false, refus: g.refus };
  const r0 = rang365(d.periode.du);
  const r1 = rang365(d.periode.au);
  const dans = (r: number) => (r1 >= r0 ? r >= r0 && r <= r1 : r >= r0 || r <= r1);
  const jours = r1 >= r0 ? r1 - r0 + 1 : 365 - r0 + 1 + r1;
  const decalage = d.meteo.lieu.fuseau * 60;
  const directes: HeureCalcul[] = [];
  let sommeDhi = 0;
  let sommeGhi = 0;
  let heures = 0;
  for (const h of d.meteo.heures) {
    if (!dans(rang365(h))) continue;
    heures++;
    sommeDhi += h.dhi;
    sommeGhi += h.ghi;
    if (h.dni <= 0) continue;
    const s = positionSoleil({ annee: l.annee, mois: h.mois, jour: h.jour, heure: h.heure - 0.5, decalageMinutes: decalage, latitude: l.latitude, longitude: l.longitude, nord: l.nord ?? 0 });
    if (s.hauteur <= 0) continue;
    directes.push({ direction: s.direction, azimut: s.azimut ?? 0, hauteur: s.hauteur, dni: h.dni });
  }
  return { ok: true, grille: g.points, total: g.total, directes, sommeDhi, sommeGhi, jours, heures, annee: jours === 365, distanceKm: ecart };
}

// ——————————————————————————————————————————————————————————————— Part du ciel vue (diffus isotrope)

/** Pas en hauteur de l'intégrale du ciel (degrés). */
const PAS_HAUTEUR_CIEL = 0.5;

/**
 * Table, pour une face (normale `n`, nord du dessin `nord`), des poids cumulés du ciel isotrope par tranche d'azimut
 * vrai : poids d'une direction = max(0, d · n) × cos h dh dφ / π. Sur le ciel libre, la somme vaut (1 + cos β) / 2.
 */
export function tableCiel(n: Vec3, nord = 0, pas = PAS_SILHOUETTE): { readonly pas: number; readonly cumuls: readonly Float64Array[]; readonly libre: number } {
  const tranches = Math.round(360 / pas);
  const nh = Math.round(90 / PAS_HAUTEUR_CIEL);
  const dphi = pas * RAD;
  const dh = PAS_HAUTEUR_CIEL * RAD;
  const cumuls: Float64Array[] = [];
  let libre = 0;
  for (let k = 0; k < tranches; k++) {
    const az = ((k + 0.5) * pas + nord) * RAD;
    const A = n.x * Math.sin(az) + n.y * Math.cos(az);
    const c = new Float64Array(nh + 1);
    for (let j = 0; j < nh; j++) {
      const h = (j + 0.5) * dh;
      const cosInc = A * Math.cos(h) + n.z * Math.sin(h);
      c[j + 1] = c[j]! + (Math.max(0, cosInc) * Math.cos(h) * dh * dphi) / Math.PI;
    }
    libre += c[nh]!;
    cumuls.push(c);
  }
  return { pas, cumuls, libre };
}

const cumulA = (c: Float64Array, hauteur: number): number => {
  const x = Math.max(0, Math.min(90, hauteur)) / PAS_HAUTEUR_CIEL;
  const j = Math.min(c.length - 2, Math.floor(x));
  return c[j]! + (c[j + 1]! - c[j]!) * (x - j);
};

/** Part du ciel vue du point (pondérée comme le diffus isotrope) : table de la face moins les intervalles masqués. */
export function partCielVue(t: ReturnType<typeof tableCiel>, s: SilhouetteMasques): number {
  let v = t.libre;
  for (let k = 0; k < t.cumuls.length; k++) {
    const c = t.cumuls[k]!;
    for (const [lo, hi] of s.intervalles[k] ?? []) v -= cumulA(c, hi) - cumulA(c, lo);
  }
  return Math.max(0, v);
}

// ——————————————————————————————————————————————————————————————— Calcul

export interface FaceIrradiee {
  readonly cle: string;
  readonly objet: string | null;
  readonly orientation: number | null;
  readonly inclinaison: number;
  readonly aire: number;
  readonly points: number;
  /** Total (direct + diffus du ciel + réfléchi s'il est évalué), kWh/m² sur la période : moyenne pondérée par l'aire, min, max. */
  readonly moyenne: number;
  readonly min: number;
  readonly max: number;
  /** Parts moyennes (kWh/m² sur la période) ; `reflechi` : `null` si non évalué. */
  readonly direct: number;
  readonly diffus: number;
  readonly reflechi: number | null;
  /** Énergie reçue par la face sur la période (kWh) = moyenne × aire. */
  readonly energie: number;
  /** Part du direct perdue par les masques (0 à 1) ; `null` si la face ne reçoit aucun direct possible. */
  readonly partMasquee: number | null;
}

export interface ResultatIrradiation {
  readonly faces: readonly FaceIrradiee[];
  /** Total de chaque point (kWh/m² sur la période), face par face. */
  readonly valeurs: readonly (readonly number[])[];
  readonly grille: readonly (readonly PointAnalyse[])[];
  readonly periode: PeriodeIrradiation;
  readonly jours: number;
  readonly heures: number;
  /** La période couvre l'année du fichier : les valeurs sur la période sont aussi des valeurs par an. */
  readonly annee: boolean;
  readonly ciel: ModeleCiel;
  readonly albedo: AlbedoSaisi | null;
  readonly reflechiEvalue: boolean;
  readonly meteo: { readonly lieu: LieuMeteo; readonly source: string; readonly distanceKm: number };
  readonly hypotheses: readonly string[];
  readonly conformite: "non-evaluee";
}

export type IssueIrradiation = { readonly ok: true; readonly resultat: ResultatIrradiation } | IssueRefusIrradiation;

const orientationDe = (n: Vec3, nord: number): number | null => {
  if (Math.hypot(n.x, n.y) < 1e-6) return null;
  const a = Math.atan2(n.x, n.y) / RAD - nord;
  return ((a % 360) + 360) % 360;
};

/**
 * Calcul découpé (même contrat que le lot 3) : avancement après chaque point, puis le résultat complet ; jamais de
 * résultat partiel. Sans fichier météo, l'issue est le refus « meteo » : l'irradiation est « non évaluée ».
 */
export function* calculerIrradiation(d: DemandeIrradiation): Generator<{ readonly faits: number; readonly total: number }, IssueIrradiation, void> {
  const prep = preparerIrradiation(d);
  if (!prep.ok) return prep;
  const nord = d.lieu!.nord ?? 0;
  const valeurs: number[][] = [];
  const parts: { direct: number[]; diffus: number[]; reflechi: number[]; potentiel: number }[] = [];
  let faits = 0;
  for (let i = 0; i < d.faces.length; i++) {
    const f = d.faces[i]!;
    const cosBeta = Math.max(-1, Math.min(1, f.normale.z));
    const devant = prep.directes.map((t) => ({ t, c: dot(t.direction, f.normale) })).filter((x) => x.c > 1e-9);
    const potentiel = devant.reduce((s, x) => s + x.t.dni * x.c, 0);
    const table = d.ciel === "isotrope-masques" ? tableCiel(f.normale, nord) : null;
    const reflechi = d.albedo ? (prep.sommeGhi * d.albedo.valeur * (1 - cosBeta)) / 2 : 0;
    const liste: number[] = [];
    const p: (typeof parts)[number] = { direct: [], diffus: [], reflechi: [], potentiel: potentiel / 1000 };
    for (const pt of prep.grille[i]!) {
      const s = silhouetteMasques(pt.position, d.maillages, nord);
      let direct = 0;
      for (const x of devant) if (!estMasque(s, x.t.azimut, x.t.hauteur)) direct += x.t.dni * x.c;
      const ciel = table ? partCielVue(table, s) : (1 + cosBeta) / 2;
      const diffus = prep.sommeDhi * ciel;
      p.direct.push(direct / 1000);
      p.diffus.push(diffus / 1000);
      p.reflechi.push(reflechi / 1000);
      liste.push((direct + diffus + reflechi) / 1000);
      faits++;
      yield { faits, total: prep.total };
    }
    valeurs.push(liste);
    parts.push(p);
  }
  const moyenne = (pts: readonly PointAnalyse[], vs: readonly number[]) => {
    const aire = pts.reduce((s, q) => s + q.aire, 0);
    return aire > 0 ? pts.reduce((s, q, k) => s + q.aire * vs[k]!, 0) / aire : vs.reduce((s, v) => s + v, 0) / Math.max(1, vs.length);
  };
  const faces: FaceIrradiee[] = d.faces.map((f, i) => {
    const vs = valeurs[i]!;
    const pts = prep.grille[i]!;
    const p = parts[i]!;
    const m = moyenne(pts, vs);
    const direct = moyenne(pts, p.direct);
    return {
      cle: f.cle,
      objet: f.objet,
      orientation: orientationDe(f.normale, nord),
      inclinaison: Math.acos(Math.max(-1, Math.min(1, f.normale.z))) / RAD,
      aire: f.aire,
      points: vs.length,
      moyenne: m,
      min: vs.length ? Math.min(...vs) : 0,
      max: vs.length ? Math.max(...vs) : 0,
      direct,
      diffus: moyenne(pts, p.diffus),
      reflechi: d.albedo ? moyenne(pts, p.reflechi) : null,
      energie: m * f.aire,
      partMasquee: p.potentiel > 1e-12 ? Math.max(0, Math.min(1, 1 - direct / p.potentiel)) : null,
    };
  });
  return {
    ok: true,
    resultat: {
      faces,
      valeurs,
      grille: prep.grille,
      periode: d.periode,
      jours: prep.jours,
      heures: prep.heures,
      annee: prep.annee,
      ciel: d.ciel,
      albedo: d.albedo ? { valeur: d.albedo.valeur, source: d.albedo.source.trim() } : null,
      reflechiEvalue: !!d.albedo,
      meteo: { lieu: d.meteo!.lieu, source: d.source.trim(), distanceKm: prep.distanceKm },
      hypotheses: hypothesesIrradiation(d.ciel, d.albedo ? { valeur: d.albedo.valeur, source: d.albedo.source.trim() } : null),
      conformite: "non-evaluee",
    },
  };
}

/** Calcul complet en une fois (tests, petites grilles). */
export function irradiation(d: DemandeIrradiation): IssueIrradiation {
  const g = calculerIrradiation(d);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}

// ——————————————————————————————————————————————————————————————— Export CSV

const nb = (v: number, n: number, sep: "." | ",") => v.toFixed(n).replace(".", sep);
const champ = (s: string) => (/[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/**
 * CSV (séparateur « ; », UTF-8), comme celui du lot 3 : lignes « # » (fichier météo et sa source, lieu et écart à
 * l'Emplacement, période, hypothèses, conformité non évaluée), puis une ligne par face.
 */
export function csvIrradiation(r: ResultatIrradiation, o: { readonly separateurDecimal?: "." | "," } = {}): string {
  const sep = o.separateurDecimal ?? ",";
  const date = (x: { mois: number; jour: number }) => `${String(x.jour).padStart(2, "0")}/${String(x.mois).padStart(2, "0")}`;
  const m = r.meteo.lieu;
  const lignes = [
    "# Irradiation solaire par face",
    `# Fichier météo : ${[m.nom, m.region, m.pays].filter(Boolean).join(", ")} (lat. ${nb(m.latitude, 3, sep)}, long. ${nb(m.longitude, 3, sep)}, UTC${m.fuseau >= 0 ? "+" : ""}${m.fuseau}), à ${nb(r.meteo.distanceKm, 1, sep)} km de l'Emplacement`,
    `# Source saisie : ${r.meteo.source}`,
    `# Période : du ${date(r.periode.du)} au ${date(r.periode.au)} (${r.jours} jours, ${r.heures} heures du fichier)${r.annee ? ", année complète : valeurs par an" : ""}`,
    ...r.hypotheses.map((h) => `# Hypothèse : ${h}`),
    "# Conformité : non évaluée (calcul seulement, aucune exigence appliquée).",
    ["face", "objet", "orientation (°)", "inclinaison (°)", "aire (m²)", "points", "total moyen (kWh/m²)", "total min (kWh/m²)", "total max (kWh/m²)", "direct (kWh/m²)", "diffus du ciel (kWh/m²)", "réfléchi (kWh/m²)", "par jour (kWh/m²/j)", "par an (kWh/m²/an)", "énergie reçue (kWh)", "part du direct masquée (%)"].join(";"),
    ...r.faces.map((f) =>
      [
        champ(f.cle),
        champ(f.objet ?? ""),
        f.orientation === null ? "" : nb(f.orientation, 0, sep),
        nb(f.inclinaison, 0, sep),
        nb(f.aire, 2, sep),
        String(f.points),
        nb(f.moyenne, 1, sep),
        nb(f.min, 1, sep),
        nb(f.max, 1, sep),
        nb(f.direct, 1, sep),
        nb(f.diffus, 1, sep),
        f.reflechi === null ? "non évalué" : nb(f.reflechi, 1, sep),
        nb(f.moyenne / r.jours, 2, sep),
        r.annee ? nb(f.moyenne, 1, sep) : "non évalué",
        nb(f.energie, 0, sep),
        f.partMasquee === null ? "" : nb(f.partMasquee * 100, 1, sep),
      ].join(";"),
    ),
  ];
  return `${lignes.join("\r\n")}\r\n`;
}
