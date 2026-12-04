/**
 * F02, lot 4 (point 80) : réglages Dépouille et Direction communs à Pousser/Tirer et à Épaissir — barre d'options,
 * axe imposé ramené au contexte d'édition, aperçu de toutes les faces, consignes.
 */
import { type Id, type Modele, appliquer, contexte, matriceMonde } from "../geometrie-libre.js";
import { type DirectionPousser, type ReglagesPousser, DIRECTIONS_POUSSER, ERREUR_DEPOUILLE_VALEUR, lireDepouille, planPousser } from "../pousser-etendu-f02.js";
import { type Vec3, dot, len, normalize, scale, v3 } from "../vecteur.js";
import type { Apercu } from "./commun-formes.js";
import { VECTEUR_AXE, vecteurLocal } from "./commun-modif.js";
import type { ContexteOutil, OptionOutil } from "./machine.js";

export interface EtatEtendu {
  /** Dépouille en degrés (0 = parois droites). */
  readonly depouille: number;
  /** Direction choisie dans la barre d'options ; `null` : d'office (normale moyenne sur des faces adoucies, sinon normale). */
  readonly direction: DirectionPousser | null;
}

const estAxe = (d: DirectionPousser): d is "x" | "y" | "z" => d === "x" || d === "y" || d === "z";

/** Axe imposé, monde (repère de dessin actif s'il y en a un). */
export function axeMonde(ctx: ContexteOutil, d: "x" | "y" | "z"): Vec3 {
  return ctx.repere ? normalize(ctx.repere[d]) : VECTEUR_AXE[d];
}

/** Réglages du modèle, axe ramené au contexte d'édition. */
export function reglagesDe(e: EtatEtendu, effective: DirectionPousser, ctx: ContexteOutil): ReglagesPousser {
  return { depouille: e.depouille, direction: effective, ...(estAxe(effective) ? { axe: normalize(vecteurLocal(ctx, axeMonde(ctx, effective))) } : {}) };
}

/**
 * Direction monde le long de laquelle la distance est mesurée (curseur, saisie) : l'axe imposé orienté du côté de la
 * normale de la face cliquée, sinon cette normale ; `null` si l'axe est parallèle à la face.
 */
export function directionMesure(normale: Vec3, effective: DirectionPousser, ctx: ContexteOutil): Vec3 | null {
  if (!estAxe(effective)) return normale;
  const d = axeMonde(ctx, effective);
  const k = dot(normale, d);
  return Math.abs(k) < 1e-6 ? null : scale(d, Math.sign(k));
}

/** Distance monde le long de `direction` (monde) exprimée dans le contexte d'édition (échelle uniforme). */
export function distanceContexte(ctx: ContexteOutil, direction: Vec3, d: number): number {
  return d * len(vecteurLocal(ctx, normalize(direction)));
}

/** Groupes « depouille » (champ, degrés) et « direction » de la barre d'options. */
export function optionsEtendu(e: EtatEtendu, effective: DirectionPousser, disponible: boolean, moyenne: boolean): OptionOutil[] {
  return [
    { id: "depouille", valeur: String(e.depouille), valeurs: [], champ: { unite: "°", disponible } },
    {
      id: "direction",
      valeur: effective,
      valeurs: DIRECTIONS_POUSSER.map((id) => ({ id, disponible: disponible && (id !== "moyenne" || moyenne) })),
    },
  ];
}

/** Réglage reçu de la barre d'options : nouvel état, erreur motivée, ou `null` si l'option n'est pas la sienne. */
export function configurerEtendu<E extends EtatEtendu & { readonly erreur: string | null }>(e: E, option: string, valeur: string): E | null {
  if (option === "depouille") {
    const a = lireDepouille(valeur);
    return a === null ? { ...e, erreur: ERREUR_DEPOUILLE_VALEUR } : { ...e, depouille: a, erreur: null };
  }
  if (option === "direction" && (DIRECTIONS_POUSSER as readonly string[]).includes(valeur)) return { ...e, direction: valeur as DirectionPousser, erreur: null };
  return null;
}

const NOMS_AXE: Readonly<Record<"x" | "y" | "z", string>> = { x: "rouge (X)", y: "vert (Y)", z: "bleu (Z)" };
const deg = (a: number, sep: "." | ",") => (Number.isInteger(a) ? String(a) : a.toFixed(1).replace(".", sep));

/** Phrases ajoutées à la consigne (séparées par « · », traduites une à une). */
export function consignesEtendu(e: EtatEtendu, effective: DirectionPousser, faces: number, sep: "." | ","): string[] {
  const r: string[] = [];
  if (faces > 1) r.push(`${faces} faces poussées ensemble : aperçu de toutes les faces.`);
  if (e.depouille !== 0) r.push(`Dépouille ${deg(e.depouille, sep)}° : parois inclinées vers l'intérieur (signe - : vers l'extérieur).`);
  if (estAxe(effective)) r.push(`Direction imposée : ${NOMS_AXE[effective]}.`);
  if (effective === "moyenne") r.push("Normale moyenne aux sommets : la surface décalée reste jointive.");
  return r;
}

/**
 * Aperçu monde de toutes les faces poussées (faces d'arrivée, arêtes de bord, montants) ; lève le refus motivé du
 * modèle si le réglage ne tient pas.
 */
export function apercuEtendu(m: Modele, faces: readonly Id[], distance: number, r: ReglagesPousser, ctx: ContexteOutil): Apercu {
  const nappes = planPousser(m, faces, distance, r, { ...(ctx.dans !== undefined ? { dans: ctx.dans } : {}), sep: ctx.separateurDecimal });
  const M = ctx.dans !== undefined ? matriceMonde(m, ctx.dans) : null;
  const W = (p: Vec3): Vec3 => (M ? appliquer(M, p) : p);
  const lignes: Vec3[][] = [];
  const aFaces: Vec3[][] = [];
  const trous: Vec3[][][] = [];
  for (const n of nappes) {
    const P = (s: Id): Vec3 => W(n.arrivee.get(s) as Vec3);
    for (const f of n.faces) {
      const face = contexteFace(m, f, ctx.dans);
      if (!face) continue;
      const boucles = [face.exterieur, ...face.trous];
      for (const b of boucles) lignes.push([...b.map(P), P(b[0] as Id)]);
      aFaces.push(face.exterieur.map(P));
      trous.push(face.trous.map((b) => b.map(P)));
      for (const b of boucles) for (const s of b) lignes.push([W(face.positions.get(s) as Vec3), P(s)]);
    }
  }
  return { lignes, faces: aFaces, trous };
}

function contexteFace(m: Modele, f: Id, dans: Id | undefined): { exterieur: readonly Id[]; trous: readonly (readonly Id[])[]; positions: Map<Id, Vec3> } | null {
  const c = contexte(m, dans);
  const face = c.faces[f];
  if (!face) return null;
  const positions = new Map<Id, Vec3>();
  for (const s of [face.exterieur, ...face.trous].flat()) positions.set(s, c.sommets[s]?.position ?? v3(0, 0, 0));
  return { exterieur: face.exterieur, trous: face.trous, positions };
}
