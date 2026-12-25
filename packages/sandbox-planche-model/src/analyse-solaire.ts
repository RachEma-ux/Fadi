/**
 * Famille F17 « Analyses », lot 0 : socle commun des analyses solaires (heures d'ensoleillement au lot 3, ombre sur les
 * voisins au lot 5, irradiation au lot 6).
 * - faces analysées, lues à tous les niveaux en coordonnées du modèle (`facesAnalyse`) ;
 * - grille de points posée sur chaque face, au pas choisi, avec un plafond annoncé (`grilleFace`, `grilleAnalyse`) ;
 * - période d'analyse (jours, heures, pas) et ses instants, chacun avec le temps qu'il représente (`instantsPeriode`) ;
 * - légende commune : cinq classes d'égale étendue, palette lisible par les daltoniens, la même que les Couleurs
 *   d'analyse de l'extension Contexte et analyses (`classesAnalyse`).
 * Tout est pur et découpable (générateurs) : l'interface fait tourner le calcul hors du fil principal, l'annule et ne
 * montre jamais un résultat partiel comme complet. Aucune donnée climatique, réglementaire ou de projet n'est ici.
 */
import { instantSolaireCivil, instantsSolairesCivils, type TableFuseauSolaire } from "./fuseau-solaire-utc.js";
import { type ChangementHeureCivile, motifHeureCivile, type MotifHeureCivile } from "./soleil-l5.js";
import { type Contexte, type Face, type Id, type Matrice4, type Modele, appliquer, composer, positionsFace, transformerNormale } from "./geometrie-libre.js";
import { auPole, dateDuRang, positionSoleil, rangDuJour } from "./soleil-l5.js";
import { type Vec3, cross, dot, len, normalize, scale, sub, add, v3 } from "./vecteur.js";

// ——————————————————————————————————————————————————————————————— Faces analysées

/** Face lue en coordonnées du modèle, à tous les niveaux (une face d'un composant posé deux fois apparaît deux fois). */
export interface FaceAnalyse {
  /** Clé stable : chemin d'occurrences puis identifiant de la face (« o3/o7/f12 », « f4 » à la racine). */
  readonly cle: string;
  readonly face: Id;
  readonly chemin: readonly Id[];
  /** Nom de l'objet le plus proche (occurrence ou définition), `null` à la racine. */
  readonly objet: string | null;
  readonly exterieur: readonly Vec3[];
  readonly trous: readonly (readonly Vec3[])[];
  /** Normale sortante unitaire. */
  readonly normale: Vec3;
  /** Aire (m²), trous déduits. */
  readonly aire: number;
}

const PROFONDEUR_MAX = 16;

/** Aire d'un contour plan (m²) : moitié de la norme de la somme des produits vectoriels. */
export function aireContourPlan(points: readonly Vec3[]): number {
  let s = v3(0, 0, 0);
  for (let i = 0; i < points.length; i++) s = add(s, cross(points[i]!, points[(i + 1) % points.length]!));
  return len(s) / 2;
}

/**
 * Faces visibles du modèle (masquées exclues, objets masqués exclus), en coordonnées du modèle. `cles` : seulement ces
 * faces (sélection), sinon toutes.
 */
export function facesAnalyse(m: Modele, cles?: ReadonlySet<string> | null): FaceAnalyse[] {
  const sortie: FaceAnalyse[] = [];
  const parcourir = (c: Contexte, M: Matrice4 | null, chemin: readonly Id[], objet: string | null, profondeur: number): void => {
    if (profondeur > PROFONDEUR_MAX) return;
    for (const f of Object.values(c.faces) as Face[]) {
      if (f.masquee) continue;
      const cle = [...chemin, f.id].join("/");
      if (cles && !cles.has(cle)) continue;
      const p = positionsFace(c, f);
      const T = (q: Vec3): Vec3 => (M ? appliquer(M, q) : q);
      const exterieur = p.exterieur.map(T);
      const trous = p.trous.map((t) => t.map(T));
      const aire = Math.max(0, aireContourPlan(exterieur) - trous.reduce((s, t) => s + aireContourPlan(t), 0));
      sortie.push({ cle, face: f.id, chemin, objet, exterieur, trous, normale: normalize(M ? transformerNormale(M, f.normale) : f.normale), aire });
    }
    for (const o of Object.values(c.occurrences)) {
      if (o.masquee) continue;
      const d = m.definitions[o.definition];
      if (d) parcourir(d.contenu, M ? composer(M, o.transformation) : o.transformation, [...chemin, o.id], o.nom ?? d.nom, profondeur + 1);
    }
  };
  parcourir(m.racine, null, [], null, 0);
  return sortie;
}

// ——————————————————————————————————————————————————————————————— Grille de points

/** Pas de la grille (m) : défaut, bornes. Choix Fadi, réglé dans la vue ou au champ Mesures. */
export const PAS_GRILLE_DEFAUT = 1;
export const PAS_GRILLE_MIN = 0.1;
export const PAS_GRILLE_MAX = 20;
/** Plafond de points d'une analyse (annoncé avant le calcul) : au-delà, refus motivé, jamais de troncature muette. */
export const MAX_POINTS_ANALYSE = 2000;

export interface PointAnalyse {
  readonly position: Vec3;
  /** Aire représentée par le point (m²) : aire de la face divisée par le nombre de ses points. */
  readonly aire: number;
}

/** Repère du plan de la face : origine, axes u et v unitaires et orthogonaux à la normale. */
function reperePlan(origine: Vec3, n: Vec3): { o: Vec3; u: Vec3; v: Vec3 } {
  const ref = Math.abs(n.z) < 0.9 ? v3(0, 0, 1) : v3(1, 0, 0);
  const u = normalize(cross(ref, n));
  return { o: origine, u, v: cross(n, u) };
}

function dansPolygone(x: number, y: number, poly: readonly (readonly [number, number])[]): boolean {
  let dedans = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
}

/**
 * Points posés sur la face, au centre des mailles carrées de côté `pas` (repère du plan de la face) qui tombent dans la
 * face et hors de ses trous. Une face plus petite qu'une maille reçoit un point, au centre de son contour s'il y tombe,
 * sinon au premier sommet. Chaque point porte l'aire qu'il représente. Au-delà de `limite` points, la pose s'arrête :
 * le résultat (limite + 1 points, aires nulles) ne sert qu'à constater le dépassement.
 */
export function grilleFace(f: Pick<FaceAnalyse, "exterieur" | "trous" | "normale" | "aire">, pas: number, limite = Number.POSITIVE_INFINITY): PointAnalyse[] {
  if (f.exterieur.length < 3) return [];
  const R = reperePlan(f.exterieur[0]!, f.normale);
  const en2 = (q: Vec3): [number, number] => {
    const d = sub(q, R.o);
    return [dot(d, R.u), dot(d, R.v)];
  };
  const ext = f.exterieur.map(en2);
  const trous = f.trous.map((t) => t.map(en2));
  const dedans = (x: number, y: number) => dansPolygone(x, y, ext) && !trous.some((t) => dansPolygone(x, y, t));
  const xs = ext.map((q) => q[0]);
  const ys = ext.map((q) => q[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const pts: [number, number][] = [];
  // Balayage par lignes : chaque ligne de mailles coupe les contours (extérieur et trous, règle pair-impair) ; seuls les
  // centres compris dans les intervalles intérieurs sont parcourus. Le travail suit le nombre de points posés, pas la
  // boîte englobante (une face longue et mince en biais n'est plus parcourue maille à maille), et s'arrête au-delà de
  // `limite` (plafond annoncé).
  const anneaux = [ext, ...trous];
  for (let y = y0 + pas / 2; y < y1; y += pas) {
    const coupes: number[] = [];
    for (const a of anneaux)
      for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
        const [xi, yi] = a[i]!;
        const [xj, yj] = a[j]!;
        if (yi > y !== yj > y) coupes.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
      }
    coupes.sort((p, q) => p - q);
    for (let k = 0; k + 1 < coupes.length; k += 2) {
      const debut = Math.max(0, Math.ceil((coupes[k]! - x0 - pas / 2) / pas - 1e-9));
      for (let n = debut; ; n++) {
        const x = x0 + pas / 2 + n * pas;
        if (x >= coupes[k + 1]! || x >= x1) break;
        if (x <= coupes[k]!) continue;
        pts.push([x, y]);
        if (pts.length > limite) return pts.map(([u, v]) => ({ position: add(R.o, add(scale(R.u, u), scale(R.v, v))), aire: 0 }));
      }
    }
  }
  if (pts.length === 0) {
    const cx = xs.reduce((s, x) => s + x, 0) / xs.length;
    const cy = ys.reduce((s, y) => s + y, 0) / ys.length;
    pts.push(dedans(cx, cy) ? [cx, cy] : ext[0]!);
  }
  const aire = f.aire / pts.length;
  return pts.map(([x, y]) => ({ position: add(R.o, add(scale(R.u, x), scale(R.v, y))), aire }));
}

export type RefusGrille = "faces" | "pas" | "trop";

/** Grille de toutes les faces analysées ; refus motivé si aucune face, pas hors bornes ou plafond dépassé. */
export function grilleAnalyse(faces: readonly FaceAnalyse[], pas: number): { readonly ok: true; readonly points: readonly (readonly PointAnalyse[])[]; readonly total: number } | { readonly ok: false; readonly refus: RefusGrille; readonly total?: number } {
  if (!(pas >= PAS_GRILLE_MIN && pas <= PAS_GRILLE_MAX)) return { ok: false, refus: "pas" };
  if (faces.length === 0) return { ok: false, refus: "faces" };
  const points: PointAnalyse[][] = [];
  let total = 0;
  for (const f of faces) {
    // Plafond vérifié avant de poser les points d'une face entière : estimation par l'aire, puis compte exact.
    if (total + Math.ceil(f.aire / (pas * pas)) > MAX_POINTS_ANALYSE * 4) return { ok: false, refus: "trop", total: total + Math.ceil(f.aire / (pas * pas)) };
    const g = grilleFace(f, pas, MAX_POINTS_ANALYSE - total);
    if (total + g.length > MAX_POINTS_ANALYSE) {
      // Pose arrêtée au premier point en trop : le total annoncé est estimé par l'aire de cette face et des suivantes.
      const estime = faces.slice(points.length).reduce((s, h) => s + Math.ceil(h.aire / (pas * pas)), total);
      return { ok: false, refus: "trop", total: Math.max(estime, total + g.length) };
    }
    total += g.length;
    points.push(g);
  }
  return { ok: true, points, total };
}

// ——————————————————————————————————————————————————————————————— Période et instants

export interface PeriodeAnalyse {
  /** Premier et dernier jour compris (mois 1–12, jour du mois) ; le dernier peut précéder le premier (passage de l'an). */
  readonly du: { readonly mois: number; readonly jour: number };
  readonly au: { readonly mois: number; readonly jour: number };
  /** Un jour calculé tous les `pasJours` jours (1 à 31) ; chacun représente les jours qui le suivent jusqu'au suivant. */
  readonly pasJours: number;
  /** Heures de la journée (heure légale avec fuseau, sinon solaire), bornes comprises, 0 à 24. */
  readonly de: number;
  readonly a: number;
  /** Pas de temps (minutes, 5 à 60) : le soleil est pris au milieu de chaque pas. */
  readonly pasMinutes: number;
}

export const PERIODE_DEFAUT: PeriodeAnalyse = Object.freeze({ du: { mois: 12, jour: 21 }, au: { mois: 12, jour: 21 }, pasJours: 1, de: 0, a: 24, pasMinutes: 10 });
/** Plafond d'instants (jours calculés × pas de temps), annoncé avant le calcul. */
export const MAX_INSTANTS_ANALYSE = 20000;

export interface LieuAnalyse {
  readonly annee: number;
  readonly latitude: number;
  readonly longitude?: number | null;
  readonly nord?: number;
  /** Convention : table absente = mode antérieur/solaire, table null = temps légal non évalué. */
  readonly fuseauSolaire?: TableFuseauSolaire | null;
  /** Anciennes recettes et calculateurs : décalage quotidien, indépendant de la table F17. */
  readonly decalage?: ((mois: number, jour: number) => number | null) | null;
}

/** `undefined` indique un temps légal demandé mais non résolu, distinct du mode solaire (`null`). */
/** (F17) Motif d'une heure civile touchée par un changement d'heure (table du serveur seulement), sinon `null`. */
export function motifHeureAnalyse(l: LieuAnalyse, mois: number, jour: number, heure: number, annee = l.annee): MotifHeureCivile | null {
  if (!l.fuseauSolaire) return null;
  const civils = instantsSolairesCivils(l.fuseauSolaire, annee, mois, jour, heure);
  return civils ? motifHeureCivile(civils) : null;
}
export function decalageAnalyse(l: LieuAnalyse, mois: number, jour: number, heure: number, annee = l.annee): number | null | undefined {
  if (l.fuseauSolaire !== undefined) return l.fuseauSolaire ? instantSolaireCivil(l.fuseauSolaire, annee, mois, jour, heure)?.minutes : undefined;
  return l.decalage?.(mois, jour) ?? null;
}

/** Soleil levé à un instant de la période. `heures` : temps représenté (pas de temps × jours représentés), en heures. */
export interface InstantAnalyse {
  readonly rang: number;
  readonly heure: number;
  readonly azimut: number;
  readonly hauteur: number;
  /** Vers le soleil, repère du dessin (unitaire). */
  readonly direction: Vec3;
  readonly heures: number;
}

export type RefusPeriode = "dates" | "heures" | "pas" | "trop" | "fuseau" | "pole";

const dateValide = (annee: number, d: { mois: number; jour: number }) => Number.isInteger(d.mois) && Number.isInteger(d.jour) && d.mois >= 1 && d.mois <= 12 && d.jour >= 1 && dateDuRang(annee, rangDuJour(annee, d.mois, d.jour)).jour === d.jour;
const joursAnnee = (annee: number) => rangDuJour(annee, 12, 31);

/** Jours de la période, premier et dernier compris, avec passage de l'année si nécessaire. */
export function calendrierAnalyse(p: Pick<PeriodeAnalyse, "du" | "au">, annee: number): { readonly premier: number; readonly dansAnnee: number; readonly jours: number } | null {
  if (!dateValide(annee, p.du) || !dateValide(annee, p.au)) return null;
  const dansAnnee = joursAnnee(annee);
  const premier = rangDuJour(annee, p.du.mois, p.du.jour);
  const dernier = rangDuJour(annee, p.au.mois, p.au.jour);
  const jours = dernier >= premier ? dernier - premier + 1 : dansAnnee - premier + 1 + dernier;
  return { premier, dansAnnee, jours };
}

export const pasPeriodeValides = (p: Pick<PeriodeAnalyse, "pasJours" | "pasMinutes">): boolean =>
  Number.isInteger(p.pasJours) && p.pasJours >= 1 && p.pasJours <= 31 && p.pasMinutes >= 5 && p.pasMinutes <= 60;

/** Découpage d'une période déjà validée, avec le plafond avant filtrage des instants de soleil levé. */
export function decouperInstantsAnalyse(p: Pick<PeriodeAnalyse, "de" | "a" | "pasJours" | "pasMinutes">, jours: number): { readonly tranches: number; readonly calcules: number } | null {
  const pas = p.pasMinutes / 60;
  const tranches = Math.max(1, Math.round((p.a - p.de) / pas));
  const calcules = Math.ceil(jours / p.pasJours);
  return calcules * tranches > MAX_INSTANTS_ANALYSE ? null : { tranches, calcules };
}

/**
 * Instants de la période où le soleil est levé. Les jours calculés sont le premier, puis tous les `pasJours` ; chacun
 * pèse le nombre de jours qu'il représente (le dernier peut en représenter moins). `jours` = nombre de jours de la
 * période (pour une moyenne par jour).
 */
export function instantsPeriode(p: PeriodeAnalyse, l: LieuAnalyse): { readonly ok: true; readonly instants: readonly InstantAnalyse[]; readonly jours: number; readonly calcules: number; /** (F17) Heures sautées (exclues) ou répétées (comptées deux fois), toujours signalées. */ readonly changementsHeure: readonly ChangementHeureCivile[] } | { readonly ok: false; readonly refus: RefusPeriode } {
  if (auPole(l.latitude)) return { ok: false, refus: "pole" };
  const calendrier = calendrierAnalyse(p, l.annee);
  if (!calendrier) return { ok: false, refus: "dates" };
  if (!(p.de >= 0 && p.a <= 24 && p.de < p.a)) return { ok: false, refus: "heures" };
  if (!pasPeriodeValides(p)) return { ok: false, refus: "pas" };
  const { premier, dansAnnee, jours } = calendrier;
  const decoupage = decouperInstantsAnalyse(p, jours);
  if (!decoupage) return { ok: false, refus: "trop" };
  const { tranches, calcules } = decoupage;
  const instants: InstantAnalyse[] = [];
  const changementsHeure: ChangementHeureCivile[] = [];
  for (let k = 0; k < calcules; k++) {
    const rang = ((premier - 1 + k * p.pasJours) % dansAnnee) + 1;
    const poids = Math.min(p.pasJours, jours - k * p.pasJours);
    const { mois, jour } = dateDuRang(l.annee, rang);
    const anneeInstant = l.fuseauSolaire !== undefined && premier - 1 + k * p.pasJours >= dansAnnee ? l.annee + 1 : l.annee;
    const duree = (p.a - p.de) / tranches;
    for (let t = 0; t < tranches; t++) {
      const heure = p.de + (t + 0.5) * duree;
      // Temps légal (F17) : une heure civile sautée n'existe pas (aucun instant), une heure répétée existe deux fois.
      // Seule une table absente ou une heure hors de la table refuse la période.
      let decalages: readonly (number | null)[];
      if (l.fuseauSolaire !== undefined) {
        const civils = l.fuseauSolaire ? instantsSolairesCivils(l.fuseauSolaire, anneeInstant, mois, jour, heure) : null;
        if (!civils) return { ok: false, refus: "fuseau" };
        const motif = motifHeureCivile(civils);
        if (motif) changementsHeure.push({ mois, jour, heure, motif });
        decalages = civils.map((c) => c.minutes);
      } else decalages = [l.decalage?.(mois, jour) ?? null];
      for (const decalage of decalages) {
        const s = positionSoleil({ annee: anneeInstant, mois, jour, heure, decalageMinutes: decalage, latitude: l.latitude, longitude: l.longitude ?? null, nord: l.nord ?? 0 });
        if (s.hauteur <= 0) continue;
        instants.push({ rang, heure, azimut: s.azimut ?? 0, hauteur: s.hauteur, direction: s.direction, heures: duree * poids });
      }
    }
  }
  return { ok: true, instants, jours, calcules, changementsHeure };
}

// ——————————————————————————————————————————————————————————————— Légende commune

/** Palette séquentielle à cinq classes, lisible par les daltoniens (« viridis ») : celle des Couleurs d'analyse (#534). */
export const PALETTE_ANALYSE: readonly string[] = Object.freeze(["#440154", "#3b528b", "#21918c", "#5ec962", "#fde725"]);

export interface ClassesAnalyse {
  readonly min: number;
  readonly max: number;
  /** Étendue d'une classe (toutes égales). */
  readonly pas: number;
  /** Bornes basses des cinq classes, puis la borne haute. */
  readonly bornes: readonly number[];
  /** Nombre de valeurs par classe. */
  readonly compte: readonly number[];
}

/** Cinq classes d'égale étendue entre la plus petite et la plus grande valeur ; `null` sans valeur. */
export function classesAnalyse(valeurs: readonly number[]): ClassesAnalyse | null {
  const vs = valeurs.filter((v) => Number.isFinite(v));
  if (!vs.length) return null;
  const min = Math.min(...vs);
  const max = Math.max(...vs);
  const pas = (max - min) / PALETTE_ANALYSE.length || 1;
  const compte = PALETTE_ANALYSE.map(() => 0);
  for (const v of vs) compte[classeAnalyse(v, min, pas)]!++;
  return { min, max, pas, bornes: [...PALETTE_ANALYSE.map((_, k) => min + k * pas), min + PALETTE_ANALYSE.length * pas], compte };
}

/** Classe (0 à 4) d'une valeur. */
export const classeAnalyse = (v: number, min: number, pas: number): number => Math.max(0, Math.min(PALETTE_ANALYSE.length - 1, Math.floor((v - min) / pas + 1e-9)));
