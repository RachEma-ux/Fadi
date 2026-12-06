/**
 * Famille F17 « Analyses », lots 1 et 2 (maquettes validées par le maître d'ouvrage le 29 novembre 2026, point 34) :
 * - lot 1 — étude solaire : les scènes d'une série de dates et d'heures, créées en un pas depuis la vue courante, puis
 *   exportées en série d'images (l'export est fait par l'interface) ;
 * - lot 2 — diagramme solaire 3D autour du point de base (origine du projet), lié à l'Emplacement : courses des
 *   21 juin, 21 mars, 21 décembre et d'une journée choisie, lignes des heures, points cardinaux sur le vrai nord, soleil
 *   du moment ; affichage seul, posé dans le modèle à la demande (groupe d'arêtes rangé sous une balise, un pas).
 * Calcul pur : la position du soleil vient de `positionSoleil` (algorithme de référence de la NOAA, cas 2 lot 5).
 */
import { type Id, type Modele, type Resultat, ajouterSegments, baliserOccurrences, definirDonneesOccurrence, grouperVide, modifierAnnotations } from "./geometrie-libre.js";
import { sha256Hex } from "./empreinte.js";
import { type ChangementHeureCivile, motifHeureCivile } from "./fuseau-solaire-utc.js";
import { signatureGroupe } from "./murs.js";
import { dateDuRang, positionSoleil, rangDuJour } from "./soleil-l5.js";
import type { Vec3 } from "./vecteur.js";

// ————————————————————————————————————————————————————————————— Lot 1 : étude solaire en scènes

/** Date d'une étude (mois 1–12, jour du mois). */
export interface DateEtude {
  readonly mois: number;
  readonly jour: number;
}

/** Dates proposées par défaut : équinoxe de printemps, solstice d'été, solstice d'hiver (dates conventionnelles). */
export const DATES_ETUDE_DEFAUT: readonly DateEtude[] = Object.freeze([
  { mois: 3, jour: 21 },
  { mois: 6, jour: 21 },
  { mois: 12, jour: 21 },
]);

/** Nombre maximal de scènes créées par une étude : au-delà, refus motivé (la liste des scènes resterait illisible). */
export const MAX_SCENES_ETUDE = 96;

export interface EntreeEtude {
  readonly mois: number;
  readonly jour: number;
  /** Heure légale (ou solaire sans fuseau), décimale. */
  readonly heure: number;
  /** Jour de l'année dans l'année de l'étude (1–366), tel que le garde une scène. */
  readonly rang: number;
}

export type RefusEtude = "dates" | "heures" | "pas" | "trop";

/** Heures de `de` à `a` (comprises) par `pas` (heures décimales) ; `null` si l'intervalle ou le pas est invalide. */
export function heuresEtude(de: number, a: number, pas: number): number[] | null {
  if (![de, a, pas].every(Number.isFinite) || de < 0 || a > 24 || de > a || !(pas > 0)) return null;
  const n = Math.floor((a - de) / pas + 1e-9);
  return Array.from({ length: n + 1 }, (_, i) => Math.round((de + i * pas) * 1e6) / 1e6);
}

const dateValide = (annee: number, d: DateEtude): boolean => {
  if (!Number.isInteger(d.mois) || !Number.isInteger(d.jour) || d.mois < 1 || d.mois > 12 || d.jour < 1) return false;
  return d.jour <= new Date(Date.UTC(annee, d.mois, 0)).getUTCDate();
};

/**
 * Plan d'une étude solaire : une entrée par date (dans l'ordre donné, doublons retirés) et par heure. Refus motivé : aucune
 * date valide, heures invalides, pas nul, ou plus de `MAX_SCENES_ETUDE` scènes.
 */
export function planEtudeSolaire(o: { readonly dates: readonly DateEtude[]; readonly de: number; readonly a: number; readonly pas: number; readonly annee: number }): { readonly ok: true; readonly entrees: readonly EntreeEtude[] } | { readonly ok: false; readonly refus: RefusEtude } {
  const vues = new Set<string>();
  const dates = o.dates.filter((d) => {
    const k = `${d.mois}-${d.jour}`;
    if (!dateValide(o.annee, d) || vues.has(k)) return false;
    vues.add(k);
    return true;
  });
  if (!dates.length) return { ok: false, refus: "dates" };
  if (!(o.pas > 0)) return { ok: false, refus: "pas" };
  const heures = heuresEtude(o.de, o.a, o.pas);
  if (!heures) return { ok: false, refus: "heures" };
  if (dates.length * heures.length > MAX_SCENES_ETUDE) return { ok: false, refus: "trop" };
  return { ok: true, entrees: dates.flatMap((d) => heures.map((heure) => ({ mois: d.mois, jour: d.jour, heure, rang: rangDuJour(o.annee, d.mois, d.jour) }))) };
}

/** Heure décimale écrite « 13:00 » (minute arrondie). */
export function texteHeureEtude(h: number): string {
  const m = Math.round(h * 60);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

// ————————————————————————————————————————————————————————————— Lot 2 : diagramme solaire 3D

/** Rayon par défaut du diagramme (m) et bornes acceptées. */
export const RAYON_DIAGRAMME_DEFAUT = 25;
export const RAYON_DIAGRAMME_MIN = 1;
export const RAYON_DIAGRAMME_MAX = 5000;
/** Pas de calcul des courses (minutes) et des heures tracées (heures). */
export const PAS_DIAGRAMME_MINUTES = 10;
export const PAS_HEURES_DIAGRAMME = 2;

export interface CourseDiagramme {
  readonly mois: number;
  readonly jour: number;
  /** `true` : la journée choisie au calendrier (date des Ombres). */
  readonly choisie: boolean;
  /** Points de la course au-dessus de l'horizon, sur la voûte de rayon donné (monde). */
  readonly points: readonly Vec3[];
}

export const CLE_PROVENANCE_SOL = "c2-d7-diagramme-solaire";
export function empreinteDiagrammeSolaire(m: Modele, occurrence: Id): string | null {
  const o = m.racine.occurrences[occurrence];
  const c = o && m.definitions[o.definition]?.contenu;
  const signature = signatureGroupe(m, occurrence);
  if (!c || !signature) return null;
  const traits = Object.values(c.aretes).map(a => [a.a, a.b].sort().join(":")).sort();
  return sha256Hex(JSON.stringify([signature, traits]));
}
export interface ProvenanceDiagrammeSolaire {
  readonly annee: number; readonly mois: number; readonly jour: number; readonly heure: number;
  readonly latitude: number; readonly longitude: number | null; readonly nord: number;
  readonly decalageMinutes: number | null;
  readonly fuseau?: string;
  readonly tzdata?: string;
  readonly instantUtc?: number;
}
export interface DiagrammeSolaire3D {
  /** Entrée exacte du moment du diagramme natif, uniquement quand une date/heure a été calculée. */
  readonly provenance?: ProvenanceDiagrammeSolaire;
  readonly centre: Vec3;
  readonly rayon: number;
  readonly courses: readonly CourseDiagramme[];
  /** Lignes des heures (même heure d'une date à l'autre, du 21 décembre au 21 juin), avec leur étiquette. */
  readonly heures: readonly { readonly heure: number; readonly points: readonly Vec3[]; readonly etiquette: Vec3 }[];
  /** Points cardinaux sur le cercle d'horizon, calés sur le vrai nord. */
  readonly cardinaux: readonly { readonly nom: "N" | "E" | "S" | "O"; readonly point: Vec3 }[];
  /** Soleil du moment (date et heure des Ombres), s'il est levé. */
  readonly soleil: Vec3 | null;
  /** `true` : heure légale (fuseau et longitude connus) ; sinon heure solaire. */
  readonly legale: boolean;
  /** (F17) Heures civiles sautées (points exclus) ou répétées (deux instants) rencontrées, toujours signalées. */
  readonly changementsHeure?: readonly ChangementHeureCivile[];
}

/** Les trois courses fixes du diagramme, comme la course solaire depuis un point (cas 2, lot 5). */
export const DATES_DIAGRAMME: readonly DateEtude[] = Object.freeze([
  { mois: 6, jour: 21 },
  { mois: 3, jour: 21 },
  { mois: 12, jour: 21 },
]);

/**
 * Diagramme solaire 3D : courses sur la voûte (hémisphère de rayon `rayon` centré en `centre`), lignes des heures paires,
 * points cardinaux sur le vrai nord, soleil du moment. `decalage(mois, jour)` donne le décalage du fuseau (minutes) à
 * cette date, ou `null` (heure solaire). La journée choisie n'est ajoutée que si elle diffère des trois dates fixes.
 */
export function diagrammeSolaire3D(o: {
  readonly centre?: Vec3;
  readonly rayon: number;
  readonly annee: number;
  readonly latitude: number;
  readonly longitude?: number | null;
  readonly nord?: number;
  readonly decalage?: ((mois: number, jour: number, heure: number) => number | null) | null;
  /**
   * (F17) Décalages de chaque instant d'une heure civile (table du serveur) : `[]` heure sautée, deux valeurs heure
   * répétée. Prend le pas sur `decalage`. `null` = non résolu (l'appelant refuse le diagramme).
   */
  readonly decalages?: ((mois: number, jour: number, heure: number) => readonly number[] | null) | null;
  /** Date et heure des Ombres (rang du jour dans l'année, heure décimale). */
  readonly moment?: { readonly jour: number; readonly heure: number } | null;
  /** Ajouter la date des Ombres comme quatrième course. */
  readonly journeeChoisie?: boolean;
}): DiagrammeSolaire3D {
  const centre = o.centre ?? { x: 0, y: 0, z: 0 };
  const r = Math.min(RAYON_DIAGRAMME_MAX, Math.max(RAYON_DIAGRAMME_MIN, o.rayon));
  const nord = o.nord ?? 0;
  let legale = false;
  const surVoute = (d: Vec3): Vec3 => ({ x: centre.x + d.x * r, y: centre.y + d.y * r, z: centre.z + d.z * r });
  const changementsHeure: ChangementHeureCivile[] = [];
  /**
   * Positions du soleil à une heure civile, dans l'ordre du temps universel. Avec `decalages` (F17, table du serveur) :
   * une heure sautée n'en donne aucune, une heure répétée en donne deux, et chacune est signalée avec son motif.
   */
  const positions = (mois: number, jour: number, heure: number) => {
    const ds = o.decalages ? o.decalages(mois, jour, heure) : [o.decalage?.(mois, jour, heure) ?? null];
    if (!ds) return [];
    if (o.decalages) {
      const motif = motifHeureCivile(ds);
      if (motif) changementsHeure.push({ mois, jour, heure, motif });
    }
    return ds.map((d) => {
      const s = positionSoleil({ annee: o.annee, mois, jour, heure, decalageMinutes: d, latitude: o.latitude, longitude: o.longitude ?? null, nord });
      legale = legale || s.legale;
      return { s, ut: heure * 60 - (d ?? 0) };
    }).sort((a, b) => a.ut - b.ut);
  };
  const course = (mois: number, jour: number, choisie: boolean): CourseDiagramme => {
    const pts: { p: Vec3; ut: number }[] = [];
    for (let m = 0; m <= 1440; m += PAS_DIAGRAMME_MINUTES) {
      for (const { s, ut } of positions(mois, jour, m / 60)) if (s.hauteur > 0) pts.push({ p: surVoute(s.direction), ut });
    }
    // Les deux instants d'une heure répétée restent sur la course, dans l'ordre du temps universel.
    return { mois, jour, choisie, points: (o.decalages ? pts.sort((a, b) => a.ut - b.ut) : pts).map((x) => x.p) };
  };
  const courses = DATES_DIAGRAMME.map((d) => course(d.mois, d.jour, false));
  const choisie = o.journeeChoisie && o.moment ? dateDuRang(o.annee, o.moment.jour) : null;
  if (choisie && !DATES_DIAGRAMME.some((d) => d.mois === choisie.mois && d.jour === choisie.jour)) courses.push(course(choisie.mois, choisie.jour, true));
  // Lignes des heures : le 21 de chaque mois du solstice d'hiver au solstice d'été (l'autre moitié de l'année se superpose).
  const mois = [12, 1, 2, 3, 4, 5, 6];
  const heures: { heure: number; points: Vec3[]; etiquette: Vec3 }[] = [];
  for (let h = 0; h <= 24; h += PAS_HEURES_DIAGRAMME) {
    const pts: Vec3[] = [];
    let etiquette: Vec3 | null = null;
    for (const mo of mois) {
      // Ligne d'heure : une heure répétée prend son premier instant (le second est signalé).
      const s = positions(mo, 21, h)[0]?.s;
      if (!s || s.hauteur <= 0) continue;
      const p = surVoute(s.direction);
      pts.push(p);
      if (mo === 6) etiquette = p;
    }
    if (pts.length >= 2 && etiquette) heures.push({ heure: h, points: pts, etiquette });
  }
  const cardinal = (angle: number): Vec3 => {
    const a = ((angle + nord) * Math.PI) / 180;
    return { x: centre.x + Math.sin(a) * r, y: centre.y + Math.cos(a) * r, z: centre.z };
  };
  const cardinaux = (["N", "E", "S", "O"] as const).map((nom, i) => ({ nom, point: cardinal(i * 90) }));
  let soleil: Vec3 | null = null;
  let provenance: ProvenanceDiagrammeSolaire | undefined;
  if (o.moment) {
    const d = dateDuRang(o.annee, o.moment.jour);
    const ds = o.decalages ? o.decalages(d.mois, d.jour, o.moment.heure) : [o.decalage?.(d.mois, d.jour, o.moment.heure) ?? null];
    // Moment sur une heure sautée ou répétée : pas de soleil ni de provenance (l'instant n'est pas unique), signalé.
    if (ds && o.decalages && ds.length !== 1) changementsHeure.push({ mois: d.mois, jour: d.jour, heure: o.moment.heure, motif: motifHeureCivile(ds)! });
    if (ds && ds.length === 1) {
      const decalage = ds[0] ?? null;
      const s = positionSoleil({ annee: o.annee, mois: d.mois, jour: d.jour, heure: o.moment.heure,
        decalageMinutes: decalage, latitude: o.latitude, longitude: o.longitude ?? null, nord });
      legale = legale || s.legale;
      provenance = { annee: o.annee, mois: d.mois, jour: d.jour, heure: o.moment.heure,
        latitude: o.latitude, longitude: o.longitude ?? null, nord, decalageMinutes: s.legale ? decalage : null };
      if (s.hauteur > 0) soleil = surVoute(s.direction);
    }
  }
  return { centre, rayon: r, courses, heures, cardinaux, soleil, legale, changementsHeure, ...(provenance ? { provenance } : {}) };
}

/** Nom de la balise et du groupe posés dans le modèle (données du projet, non traduites). */
export const NOM_BALISE_ETUDE_SOLAIRE = "Étude solaire";
export const NOM_GROUPE_DIAGRAMME = "Diagramme solaire";
export const COULEUR_BALISE_ETUDE_SOLAIRE = "#d97706";

/** Segments du diagramme (courses et lignes des heures), tels qu'ils sont posés dans le modèle. */
export function segmentsDiagramme(d: DiagrammeSolaire3D): [Vec3, Vec3][] {
  const s: [Vec3, Vec3][] = [];
  const polyligne = (pts: readonly Vec3[]) => {
    for (let i = 1; i < pts.length; i++) s.push([pts[i - 1]!, pts[i]!]);
  };
  for (const c of d.courses) polyligne(c.points);
  for (const h of d.heures) polyligne(h.points);
  // Traits des points cardinaux, du centre vers l'horizon (le nord se reconnaît à sa place sur la voûte).
  for (const c of d.cardinaux) s.push([d.centre, c.point]);
  return s;
}

/**
 * Pose le diagramme dans le modèle (un pas) : un groupe « Diagramme solaire » d'arêtes à la racine, rangé sous la balise
 * « Étude solaire » (créée si elle n'existe pas). Rend l'occurrence du groupe.
 */
export function poserDiagrammeSolaire(m: Modele, d: DiagrammeSolaire3D): Resultat & { readonly occurrence: Id } {
  const segments = segmentsDiagramme(d);
  if (!segments.length) throw new RangeError("Diagramme vide : le soleil ne se lève pas à cette latitude pour ces dates.");
  let balise = Object.values(m.annotations?.balises ?? {}).find((b) => b.nom === NOM_BALISE_ETUDE_SOLAIRE)?.id;
  let modele = m;
  if (!balise) {
    const r = modifierAnnotations(m, (a, id) => {
      const k = id("b");
      a.balises[k] = { id: k, nom: NOM_BALISE_ETUDE_SOLAIRE, couleur: COULEUR_BALISE_ETUDE_SOLAIRE, visible: true };
      return k;
    });
    modele = r.modele;
    balise = r.extra;
  }
  const g = grouperVide(modele, { nom: NOM_GROUPE_DIAGRAMME });
  const avecAretes = ajouterSegments(g.modele, segments, { dans: g.occurrence });
  const r = baliserOccurrences(avecAretes.modele, [g.occurrence], balise);
  const signature = d.provenance && empreinteDiagrammeSolaire(r.modele, g.occurrence);
  const modeleDocumente = signature ? definirDonneesOccurrence(r.modele, g.occurrence, {
    [CLE_PROVENANCE_SOL]: { ...d.provenance, signature },
  }).modele : r.modele;
  return { modele: modeleDocumente, rapport: r.rapport, occurrence: g.occurrence };
}
