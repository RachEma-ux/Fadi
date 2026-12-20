/**
 * Famille F17 « Analyses », lot 3 (D6-F9a-022, transféré du lot C3 du cas 4) : heures d'ensoleillement par face.
 *
 * Calcul : pour chaque point de la grille d'une face (socle du lot 0), la silhouette des masques vue du point est
 * calculée une fois (`silhouetteMasques`, objets de la Planche seulement) ; à chaque instant de la période où le soleil
 * est levé, le point est ensoleillé si le soleil est devant la face (direction · normale > 0) et hors des masques
 * (`estMasque`). Les heures ensoleillées du point sont la somme des temps représentés par ces instants.
 *
 * Unités : heures (h) sur la période, et heures par jour en moyenne (h/j) ; aires en m² ; angles en degrés.
 * Le résultat est un **calcul**, jamais une déclaration de conformité : aucune exigence n'est fournie par Fadi. Une
 * comparaison à un seuil n'est faite que si l'utilisateur saisit ce seuil **avec sa source** (`comparerSeuil`), et elle
 * est dite « comparaison au seuil saisi », pas « conforme ».
 */
import { type FaceAnalyse, type InstantAnalyse, type LieuAnalyse, type PeriodeAnalyse, type PointAnalyse, type RefusGrille, type RefusPeriode, grilleAnalyse, instantsPeriode } from "./analyse-solaire.js";
import { type MaillageMasques, PAS_SILHOUETTE, estMasque, silhouetteMasques } from "./soleil-l5.js";
import { dot } from "./vecteur.js";

/** Hypothèses écrites avec chaque résultat (légende, CSV). */
export const HYPOTHESES_ENSOLEILLEMENT: readonly string[] = Object.freeze([
  "Position du soleil : algorithme de la NOAA (d'après J. Meeus), hauteur géométrique sans réfraction atmosphérique.",
  `Masques : objets de la Planche seulement, silhouette par tranches d'azimut de ${PAS_SILHOUETTE}° vue de chaque point.`,
  "Relief lointain et bâtiments non modélisés : non évalués.",
  "Soleil pris au milieu de chaque pas de temps ; un jour calculé représente les jours jusqu'au suivant.",
  "Point ensoleillé : soleil au-dessus de l'horizon, devant la face (côté de sa normale) et hors des masques.",
]);

export type RefusEnsoleillement = "emplacement" | RefusGrille | RefusPeriode;

export interface DemandeEnsoleillement {
  readonly faces: readonly FaceAnalyse[];
  readonly maillages: readonly MaillageMasques[];
  readonly pas: number;
  readonly periode: PeriodeAnalyse;
  /** `null` : pas d'Emplacement déclaré, calcul refusé (aucune latitude devinée). */
  readonly lieu: LieuAnalyse | null;
}

export interface FaceEnsoleillee {
  readonly cle: string;
  readonly objet: string | null;
  /** Géométrie de la face effectivement lue, en coordonnées du modèle au départ du calcul. */
  readonly repere: Pick<FaceAnalyse, "exterieur" | "trous" | "normale">;
  /** Azimut de la normale (degrés depuis le nord vrai, sens horaire) ; `null` pour une face horizontale. */
  readonly orientation: number | null;
  /** Inclinaison de la face sur l'horizontale (0 = horizontale vers le haut, 90 = verticale). */
  readonly inclinaison: number;
  readonly aire: number;
  readonly points: number;
  /** Heures ensoleillées sur la période : moyenne pondérée par l'aire, plus petite et plus grande valeur d'un point. */
  readonly moyenne: number;
  readonly min: number;
  readonly max: number;
}

export interface ResultatEnsoleillement {
  readonly faces: readonly FaceEnsoleillee[];
  /** Heures ensoleillées de chaque point, face par face (même ordre que `faces`). */
  readonly valeurs: readonly (readonly number[])[];
  readonly grille: readonly (readonly PointAnalyse[])[];
  /** Pas de la grille en mètres utilisé pour chacun des points. */
  readonly pas: number;
  readonly periode: PeriodeAnalyse;
  /** Année du calcul, pour rattacher la période au calendrier utilisé. */
  readonly annee: number;
  /** Jours de la période (moyenne par jour = heures / jours) et jours effectivement calculés. */
  readonly jours: number;
  readonly joursCalcules: number;
  /** Heure légale (fuseau et longitude connus) ou heure solaire. */
  readonly legale: boolean;
  readonly hypotheses: readonly string[];
  /** Le calcul ne dit rien de la conformité : statut fixe, la comparaison éventuelle est à part. */
  readonly conformite: "non-evaluee";
}

export type PreparationEnsoleillement =
  | { readonly ok: true; readonly grille: readonly (readonly PointAnalyse[])[]; readonly total: number; readonly instants: readonly InstantAnalyse[]; readonly jours: number; readonly joursCalcules: number; readonly legale: boolean }
  | { readonly ok: false; readonly refus: RefusEnsoleillement; readonly total?: number };

/** Vérifie les données et pose la grille et les instants ; refus motivé si elles sont insuffisantes. */
export function preparerEnsoleillement(d: DemandeEnsoleillement): PreparationEnsoleillement {
  if (!d.lieu || !Number.isFinite(d.lieu.latitude)) return { ok: false, refus: "emplacement" };
  const g = grilleAnalyse(d.faces, d.pas);
  if (!g.ok) return g.total !== undefined ? { ok: false, refus: g.refus, total: g.total } : { ok: false, refus: g.refus };
  const p = instantsPeriode(d.periode, d.lieu);
  if (!p.ok) return { ok: false, refus: p.refus };
  const legale = !!d.lieu.decalage && d.lieu.longitude !== undefined && d.lieu.longitude !== null;
  return { ok: true, grille: g.points, total: g.total, instants: p.instants, jours: p.jours, joursCalcules: p.calcules, legale };
}

const RAD = Math.PI / 180;
const orientationDe = (n: { x: number; y: number; z: number }, nord: number): number | null => {
  if (Math.hypot(n.x, n.y) < 1e-6) return null;
  const a = Math.atan2(n.x, n.y) / RAD - nord;
  return ((a % 360) + 360) % 360;
};

export const inclinaisonEnsoleillement = (normale: FaceAnalyse["normale"]): number =>
  Math.acos(Math.max(-1, Math.min(1, normale.z))) / RAD;

/** Résumé des durées d'une face. Chaque point pèse l'aire qu'il représente. */
export function resumerHeuresEnsoleillement(points: readonly PointAnalyse[], valeurs: readonly number[]): Pick<FaceEnsoleillee, "moyenne" | "min" | "max"> {
  const aire = points.reduce((s, p) => s + p.aire, 0);
  const moyenne = aire > 0
    ? points.reduce((s, p, i) => s + p.aire * valeurs[i]!, 0) / aire
    : valeurs.reduce((s, v) => s + v, 0) / Math.max(1, valeurs.length);
  return { moyenne, min: valeurs.length ? Math.min(...valeurs) : 0, max: valeurs.length ? Math.max(...valeurs) : 0 };
}

/** Avancement d'un calcul découpé : points faits sur le total. */
export interface AvancementEnsoleillement {
  readonly faits: number;
  readonly total: number;
}

/**
 * Calcul découpé : rend l'avancement après chaque point, puis le résultat. L'appelant (travailleur) peut s'arrêter à
 * tout moment ; un résultat n'existe qu'à la fin, jamais partiel.
 */
export function* calculerEnsoleillement(d: DemandeEnsoleillement): Generator<AvancementEnsoleillement, { readonly ok: true; readonly resultat: ResultatEnsoleillement } | { readonly ok: false; readonly refus: RefusEnsoleillement; readonly total?: number }, void> {
  // La grille, les instants et le résumé utilisent la même copie des faces et de la période.
  const facesCalculees = structuredClone(d.faces);
  const periode = structuredClone(d.periode);
  const lieu = d.lieu ? { ...d.lieu } : null;
  const pas = d.pas;
  const maillages = d.maillages.map((m) => ({ positions: [...m.positions], triangles: [...m.triangles] }));
  const prep = preparerEnsoleillement({ faces: facesCalculees, maillages, periode, lieu, pas });
  if (!prep.ok) return prep;
  const annee = lieu!.annee;
  const nord = lieu!.nord ?? 0;
  const valeurs: number[][] = [];
  let faits = 0;
  for (let i = 0; i < facesCalculees.length; i++) {
    const f = facesCalculees[i]!;
    // Instants où le soleil est devant la face : le même pour tous ses points (face plane).
    const devant = prep.instants.filter((t) => dot(t.direction, f.normale) > 1e-9);
    const liste: number[] = [];
    for (const p of prep.grille[i]!) {
      const s = silhouetteMasques(p.position, maillages, nord);
      let h = 0;
      for (const t of devant) if (!estMasque(s, t.azimut, t.hauteur)) h += t.heures;
      liste.push(h);
      faits++;
      yield { faits, total: prep.total };
    }
    valeurs.push(liste);
  }
  const faces: FaceEnsoleillee[] = facesCalculees.map((f, i) => {
    const vs = valeurs[i]!;
    return {
      cle: f.cle,
      objet: f.objet,
      repere: { exterieur: f.exterieur, trous: f.trous, normale: f.normale },
      orientation: orientationDe(f.normale, nord),
      inclinaison: inclinaisonEnsoleillement(f.normale),
      aire: f.aire,
      points: vs.length,
      ...resumerHeuresEnsoleillement(prep.grille[i]!, vs),
    };
  });
  return {
    ok: true,
    resultat: { faces, valeurs, grille: prep.grille, pas, periode, annee, jours: prep.jours, joursCalcules: prep.joursCalcules, legale: prep.legale, hypotheses: HYPOTHESES_ENSOLEILLEMENT, conformite: "non-evaluee" },
  };
}

/** Calcul complet en une fois (tests, petites grilles) : déroule le générateur. */
export function ensoleillement(d: DemandeEnsoleillement): { readonly ok: true; readonly resultat: ResultatEnsoleillement } | { readonly ok: false; readonly refus: RefusEnsoleillement; readonly total?: number } {
  const g = calculerEnsoleillement(d);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}

// ——————————————————————————————————————————————————————————————— Comparaison à un seuil saisi (distincte du calcul)

/** Seuil saisi par l'utilisateur : heures par jour en moyenne, avec sa source (texte réglementaire, programme, BET…). */
export interface SeuilEnsoleillement {
  readonly heuresParJour: number;
  readonly source: string;
}

export interface ComparaisonSeuil {
  /** Toujours « comparaison au seuil saisi » : jamais une déclaration de conformité. */
  readonly statut: "comparaison-seuil-saisi";
  readonly seuil: SeuilEnsoleillement;
  readonly faces: readonly { readonly cle: string; readonly heuresParJour: number; readonly atteint: boolean }[];
}

/** Compare la moyenne par jour de chaque face au seuil saisi ; refus sans source ou avec un seuil illisible. */
export function comparerSeuil(r: ResultatEnsoleillement, s: SeuilEnsoleillement): { readonly ok: true; readonly comparaison: ComparaisonSeuil } | { readonly ok: false; readonly refus: "source" | "seuil" } {
  if (!s.source.trim()) return { ok: false, refus: "source" };
  if (!(s.heuresParJour >= 0 && s.heuresParJour <= 24)) return { ok: false, refus: "seuil" };
  const seuil = { heuresParJour: s.heuresParJour, source: s.source.trim() };
  return { ok: true, comparaison: { statut: "comparaison-seuil-saisi", seuil, faces: r.faces.map((f) => ({ cle: f.cle, heuresParJour: f.moyenne / r.jours, atteint: f.moyenne / r.jours + 1e-9 >= s.heuresParJour })) } };
}

// ——————————————————————————————————————————————————————————————— Export CSV

const nombre = (v: number, d: number, sep: "." | ",") => v.toFixed(d).replace(".", sep);
const champ = (s: string) => (/[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/**
 * CSV (séparateur « ; », UTF-8) : en-tête de lignes « # » (période, heure légale ou solaire, hypothèses, conformité non
 * évaluée), puis une ligne par face : clé, objet, orientation, inclinaison, aire, points, heures moyennes, minimales et
 * maximales sur la période, heures par jour en moyenne.
 */
export function csvEnsoleillement(r: ResultatEnsoleillement, o: { readonly separateurDecimal?: "." | ","; readonly titre?: string } = {}): string {
  const sep = o.separateurDecimal ?? ",";
  const p = r.periode;
  const date = (d: { mois: number; jour: number }) => `${String(d.jour).padStart(2, "0")}/${String(d.mois).padStart(2, "0")}`;
  const heure = (h: number) => `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;
  const lignes = [
    `# ${o.titre ?? "Heures d'ensoleillement par face"}`,
    `# Période : du ${date(p.du)} au ${date(p.au)} (${r.jours} jours, un jour calculé tous les ${p.pasJours}), de ${heure(p.de)} à ${heure(p.a)} en heure ${r.legale ? "légale" : "solaire"}, pas de ${p.pasMinutes} min`,
    ...r.hypotheses.map((h) => `# Hypothèse : ${h}`),
    "# Conformité : non évaluée (calcul seulement, aucune exigence appliquée).",
    ["face", "objet", "orientation (°)", "inclinaison (°)", "aire (m²)", "points", "heures moyennes (h)", "heures min (h)", "heures max (h)", "heures par jour (h/j)"].join(";"),
    ...r.faces.map((f) =>
      [champ(f.cle), champ(f.objet ?? ""), f.orientation === null ? "" : nombre(f.orientation, 0, sep), nombre(f.inclinaison, 0, sep), nombre(f.aire, 2, sep), String(f.points), nombre(f.moyenne, 2, sep), nombre(f.min, 2, sep), nombre(f.max, 2, sep), nombre(f.moyenne / r.jours, 2, sep)].join(";"),
    ),
  ];
  return `${lignes.join("\r\n")}\r\n`;
}
