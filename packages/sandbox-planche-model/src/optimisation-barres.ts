/**
 * Débit des barres de profilés (C03-081). Pur : ni React, ni DOM.
 *
 * Les pièces de la liste de débit (`debit.ts`) sont placées sur des **barres brutes**, groupe par groupe : même
 * désignation, même section et même source (deux catalogues portant la même désignation ne partagent jamais une barre).
 * La **longueur de barre** de chaque groupe et le **trait de scie** sont saisis. Le trait est retiré entre deux pièces
 * voisines ; ce qui reste au bout de la barre est la chute, trait de la dernière coupe compris. Heuristique « première
 * barre qui convient », pièces de la plus longue à la plus courte : même entrée, même plan.
 *
 * Rien n'est supposé : sans longueur de barre, sans trait de scie, ou pour une pièce mise à l'échelle, le groupe est « non
 * évalué » et rien n'est placé. Les longueurs sont celles de la liste de débit, à l'axe : une coupe biaise demande plus de
 * matière, ce qui est signalé et jamais compté. Aucun prix, aucune chute réutilisée.
 */
import { type LigneDebit, piecesDuModele } from "./debit.js";
import type { Id, Modele } from "./geometrie-libre.js";
import type { SourceSection } from "./profiles.js";

const TOL = 1e-9;
/** Angle tenu pour nul (°), au pas du groupement de la liste de débit. */
const TOL_ANGLE = 1e-6;
/** Plafond de pièces d'un calcul, tous groupes réunis : au-delà, rien n'est placé. */
export const PIECES_BARRES_MAX = 2000;

/** Une pièce à débiter : une occurrence d'une ligne de la liste de débit. */
export interface PieceBarre {
  readonly repere: string | null;
  /** Longueur à l'axe (m), celle de la liste de débit. */
  readonly longueur: number;
  /** Angles de coupe des deux extrémités (°), le plus grand d'abord ; 0 = coupe droite. */
  readonly angles: readonly [number, number];
  /** Chemin d'occurrences depuis la racine (la pièce comprise). */
  readonly chemin: readonly Id[];
}

/** Pièce posée sur une barre ; `position` : distance du début de la barre au début de la pièce (m). */
export interface PiecePlaceeBarre extends PieceBarre {
  readonly position: number;
}

export interface BarreDebitee {
  readonly pieces: readonly PiecePlaceeBarre[];
  /** Longueur de barre moins les pièces et les traits entre elles (m) ; comprend le trait de la dernière coupe. */
  readonly chute: number;
}

export type MotifBarresNonEvaluees = "sans-longueur" | "longueur-invalide" | "sans-trait" | "trait-invalide" | "echelle" | "plafond";

/** Ce que le plan ne compte pas : coupes biaises, ou pièces recoupées par un profil. */
export type SignalementBarres = "biais" | "recoupee";

export interface DebitBarres {
  /** Clé du groupe (`cleGroupeBarres`), celle sous laquelle sa longueur de barre est saisie. */
  readonly cle: string;
  readonly designation: string;
  readonly source: SourceSection;
  /** Longueur de barre saisie (m), ou `null`. */
  readonly longueurBarre: number | null;
  /** `null` : le groupe est évalué ; sinon, rien n'est placé et le motif dit pourquoi. */
  readonly nonEvalue: MotifBarresNonEvaluees | null;
  /** Nombre de pièces du groupe, trop longues comprises. */
  readonly pieces: number;
  readonly barres: readonly BarreDebitee[];
  /** Pièces plus longues que la barre : à part, jamais placées ni coupées. */
  readonly tropLongues: readonly PieceBarre[];
  /** Chute totale (m, traits des dernières coupes compris : `NOTE_CHUTE_BARRES`) et taux (0 à 1) des barres placées ; `null` si rien n'est évalué ou placé. */
  readonly chute: number | null;
  readonly tauxChute: number | null;
  readonly signalements: readonly SignalementBarres[];
}

export interface OptionsBarres {
  /** Longueur de barre saisie (m) par clé de groupe ; une clé absente n'est pas saisie. */
  readonly longueurs: ReadonlyMap<string, number>;
  /** Trait de scie saisi (m) ; 0 est admis, `null` = non saisi. */
  readonly trait: number | null;
}

/**
 * Groupe d'une ligne de débit : désignation, section et source, les trois premiers termes de sa clé (`listeDebit`), sans la
 * longueur ni les angles.
 */
export function cleGroupeBarres(l: LigneDebit): string {
  return JSON.stringify((JSON.parse(l.cle) as unknown[]).slice(0, 3));
}

/** Motif en français, pour l'interface et les sorties. */
export function texteMotifBarres(m: MotifBarresNonEvaluees): string {
  switch (m) {
    case "sans-longueur":
      return "non évalué : longueur de barre non saisie";
    case "longueur-invalide":
      return "non évalué : longueur de barre nulle, négative ou illisible";
    case "sans-trait":
      return "non évalué : trait de scie non saisi";
    case "trait-invalide":
      return "non évalué : trait de scie négatif ou illisible";
    case "echelle":
      return "non évalué : pièce mise à l'échelle";
    case "plafond":
      return `non évalué : plus de ${PIECES_BARRES_MAX} pièces`;
  }
}

/** Signalement en français, pour l'interface et les sorties. */
export function texteSignalementBarres(s: SignalementBarres): string {
  return s === "biais" ? "longueur à l'axe, surlongueur de biais non comptée" : "longueur à l'axe, coupe par un profil non comptée";
}

/** À écrire à côté de toute chute rendue par ce calcul (écran, tableau, PDF). */
export const NOTE_CHUTE_BARRES = "la chute comprend le trait de la dernière coupe";

const texte = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Ordre de placement : la plus longue d'abord, puis le repère, les angles et le chemin, pour un plan toujours identique. */
const ordre = (a: PieceBarre, b: PieceBarre): number =>
  b.longueur - a.longueur ||
  (a.repere ?? "").localeCompare(b.repere ?? "", "fr", { numeric: true }) ||
  b.angles[0] - a.angles[0] ||
  b.angles[1] - a.angles[1] ||
  texte(a.chemin.join("/"), b.chemin.join("/"));

/** Place des pièces sur des barres identiques (première barre qui convient, un trait entre deux pièces). */
export function placerSurBarres(pieces: readonly PieceBarre[], longueurBarre: number, trait: number): { barres: BarreDebitee[]; tropLongues: PieceBarre[] } {
  const tropLongues: PieceBarre[] = [];
  const barres: { pieces: PiecePlaceeBarre[]; fin: number }[] = [];
  for (const p of [...pieces].sort(ordre)) {
    if (p.longueur > longueurBarre + TOL) {
      tropLongues.push(p);
      continue;
    }
    const b = barres.find((x) => x.fin + trait + p.longueur <= longueurBarre + TOL);
    if (b) {
      const position = b.fin + trait;
      b.pieces.push({ ...p, position });
      b.fin = position + p.longueur;
    } else barres.push({ pieces: [{ ...p, position: 0 }], fin: p.longueur });
  }
  return { barres: barres.map((b) => ({ pieces: b.pieces, chute: Math.max(0, longueurBarre - b.fin) })), tropLongues };
}

/**
 * Débit en barres de chaque groupe des lignes données (`listeDebit` du même modèle), dans l'ordre où les lignes les
 * présentent. Une ligne mise à l'échelle rend son groupe « non évalué » ; au-delà du plafond, aucun groupe n'est évalué.
 */
export function optimiserBarres(m: Modele, lignes: readonly LigneDebit[], o: OptionsBarres): DebitBarres[] {
  const reperes = new Map(piecesDuModele(m).map((p) => [p.chemin.join("/"), p.repere] as const));
  const groupes = new Map<string, LigneDebit[]>();
  for (const l of lignes) {
    const cle = cleGroupeBarres(l);
    const g = groupes.get(cle);
    if (g) g.push(l);
    else groupes.set(cle, [l]);
  }
  const total = lignes.reduce((s, l) => s + l.nombre, 0);
  const { trait } = o;
  return [...groupes].map(([cle, ls]): DebitBarres => {
    const l0 = ls[0] as LigneDebit;
    const longueurBarre = o.longueurs.get(cle) ?? null;
    const signalements: SignalementBarres[] = [];
    if (ls.some((l) => l.angles.some((a) => Math.abs(a) > TOL_ANGLE))) signalements.push("biais");
    if (ls.some((l) => l.motifMasse.genre === "recoupee")) signalements.push("recoupee");
    const base = { cle, designation: l0.designation, source: l0.source, longueurBarre, pieces: ls.reduce((s, l) => s + l.nombre, 0), signalements };
    const vide = (nonEvalue: MotifBarresNonEvaluees): DebitBarres => ({ ...base, nonEvalue, barres: [], tropLongues: [], chute: null, tauxChute: null });
    if (longueurBarre === null) return vide("sans-longueur");
    if (!Number.isFinite(longueurBarre) || longueurBarre <= 0) return vide("longueur-invalide");
    if (trait === null) return vide("sans-trait");
    if (!Number.isFinite(trait) || trait < 0) return vide("trait-invalide");
    if (ls.some((l) => l.miseAEchelle)) return vide("echelle");
    if (total > PIECES_BARRES_MAX) return vide("plafond");
    const pieces = ls.flatMap((l) => l.chemins.map((chemin): PieceBarre => ({ repere: reperes.get(chemin.join("/")) ?? null, longueur: l.longueurUnitaire, angles: l.angles, chemin })));
    const { barres, tropLongues } = placerSurBarres(pieces, longueurBarre, trait);
    const chute = barres.length ? barres.reduce((s, b) => s + b.chute, 0) : null;
    return { ...base, nonEvalue: null, barres, tropLongues, chute, tauxChute: chute === null ? null : chute / (barres.length * longueurBarre) };
  });
}
