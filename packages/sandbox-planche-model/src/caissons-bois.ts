/** Préparation pure d'un caisson orthogonal. Toutes les dimensions sont en mètres. */
import { repartition } from "./saisie-projet.js";

export type RepartitionCases =
  | { readonly mode: "egale"; readonly nombre: number }
  | { readonly mode: "pourcentages" | "cotes"; readonly valeurs: readonly number[] };

export interface CotesCaisson {
  readonly largeur: number;
  readonly hauteur: number;
  readonly profondeur: number;
  readonly epaisseur: number;
  readonly colonnes: RepartitionCases;
  readonly rangees: RepartitionCases;
  readonly assise?:
    | { readonly mode: "socle"; readonly hauteur: number; readonly retrait: number; readonly epaisseur: number }
    | { readonly mode: "pieds"; readonly hauteur: number; readonly retrait: number; readonly largeur: number; readonly profondeur: number };
  readonly fond:
    | { readonly mode: "rapporte"; readonly epaisseur: number }
    | { readonly mode: "rainure"; readonly epaisseur: number; readonly recul: number; readonly profondeurRainure: number };
  /**
   * Armoire (Skrine, maquette M2) : un aménagement par colonne, dans l'ordre des colonnes. Présent, il remplace les
   * rangées communes : les séparations vont du dessous au dessus et chaque colonne reçoit ses propres pièces.
   */
  readonly amenagements?: readonly AmenagementColonne[];
}

/**
 * Aménagement d'une colonne d'armoire. Toutes les cotes sont saisies ; rien n'est supposé.
 * - `etageres` : cases réparties sur la hauteur intérieure de la colonne, mêmes modes que les rangées du caisson.
 * - `penderie` : une étagère haute dont le dessous est à `hauteur` du dessus du bas, et une réservation de tringle sous
 *   elle (quincaillerie sans source qualifiée : « non évaluée », jamais un panneau).
 * - `tiroirs` : façades de `hauteurs` empilées depuis le bas, `jeu` autour de chaque façade, `jeuCoulisse` de chaque côté
 *   du caisson de tiroir (réservé aux coulisses, « non évaluées »), caisson de tiroir de `profondeur` derrière la façade.
 * - `vide` : aucune pièce intérieure.
 */
export type AmenagementColonne =
  | { readonly genre: "vide" }
  | { readonly genre: "etageres"; readonly cases: RepartitionCases }
  | { readonly genre: "penderie"; readonly hauteur: number }
  | { readonly genre: "tiroirs"; readonly hauteurs: readonly number[]; readonly jeu: number; readonly jeuCoulisse: number; readonly profondeur: number };

/** Réservation d'espace pour une quincaillerie non évaluée (tringle, paire de coulisses) : dessinée, jamais débitée. */
export interface ReservationCaisson {
  readonly genre: "tringle" | "coulisses";
  readonly colonne: number;
  /** Boîtes en repère local du caisson (une pour la tringle, deux pour une paire de coulisses). */
  readonly boites: readonly { readonly origine: readonly [number, number, number]; readonly cotes: readonly [number, number, number] }[];
}

export interface PanneauCaisson {
  readonly role: "joue-gauche" | "joue-droite" | "bas" | "haut" | "fond" | "etagere" | "separation" | "socle" | "pied" | "facade-tiroir" | "cote-tiroir" | "arriere-tiroir" | "fond-tiroir";
  /** Colonne d'armoire de la pièce intérieure (0 = la première), absente ailleurs. */
  readonly colonne?: number;
  /** Boîte en repère local du caisson, x largeur, y profondeur, z hauteur. */
  readonly origine: readonly [number, number, number];
  readonly cotes: readonly [number, number, number];
  /** Axe mince, pour préserver longueur, largeur et épaisseur du débit natif. */
  readonly axeEpaisseur: 0 | 1 | 2;
}

const EPS = 1e-7;
const positif = (n: number): boolean => Number.isFinite(n) && n > EPS;
const MAX_CASES = 20;

/** Le dernier compartiment absorbe l'arrondi numérique, jamais un écart de saisie. */
export function cotesCases(cote: number, epaisseur: number, r: RepartitionCases): readonly number[] | null {
  const n = r.mode === "egale" ? r.nombre : r.valeurs.length;
  if (!Number.isInteger(n) || n < 1 || n > MAX_CASES || !positif(cote) || !positif(epaisseur)) return null;
  const vide = cote - (n - 1) * epaisseur;
  if (!positif(vide)) return null;
  if (r.mode === "egale") {
    if (n === 1) return [vide];
    const { entraxe } = repartition(vide, "nombre", n + 1);
    return positif(entraxe) ? Array.from({ length: n }, () => entraxe) : null;
  }
  if (!r.valeurs.every(positif)) return null;
  const somme = r.valeurs.reduce((a, b) => a + b, 0);
  const attendu = r.mode === "pourcentages" ? 100 : vide;
  if (Math.abs(somme - attendu) > EPS) return null;
  const cotes = r.valeurs.map((x) => r.mode === "pourcentages" ? x * vide / 100 : x);
  cotes[n - 1] = vide - cotes.slice(0, -1).reduce((a, b) => a + b, 0);
  return cotes.every(positif) ? cotes : null;
}

export type PlanCaisson =
  | { readonly ok: true; readonly panneaux: readonly PanneauCaisson[]; readonly reservations: readonly ReservationCaisson[] }
  | { readonly ok: false; readonly motif: "cotes" | "fond" | "repartition" | "assise" | "amenagement"; readonly colonne?: number };

/** Calcule les pièces avant de toucher au modèle. Le fond rapporté fait partie du hors-tout. */
export function planCaisson(c: CotesCaisson): PlanCaisson {
  const { largeur: l, hauteur: h, profondeur: p, epaisseur: e, fond } = c;
  if (![l, h, p, e].every(positif) || !positif(l - 2 * e) || !positif(h - 2 * e)) return { ok: false, motif: "cotes" };
  if (!positif(fond.epaisseur)) return { ok: false, motif: "fond" };
  const corps = fond.mode === "rapporte" ? p - fond.epaisseur : p;
  const utile = fond.mode === "rapporte" ? corps : p - fond.epaisseur - fond.recul;
  const prise = fond.mode === "rapporte" ? e : fond.profondeurRainure;
  if (!positif(utile) || (fond.mode === "rainure" &&
    (!positif(fond.recul) || !positif(prise) || !positif(e - prise)))) return { ok: false, motif: "fond" };

  const colonnes = cotesCases(l - 2 * e, e, c.colonnes);
  const rangees = c.amenagements ? [h - 2 * e] : cotesCases(h - 2 * e, e, c.rangees);
  if (!colonnes || !rangees) return { ok: false, motif: "repartition" };
  if (c.amenagements && c.amenagements.length !== colonnes.length) return { ok: false, motif: "amenagement" };

  const panneaux: PanneauCaisson[] = [
    { role: "joue-gauche", origine: [0, 0, 0], cotes: [e, corps, h], axeEpaisseur: 0 },
    { role: "joue-droite", origine: [l - e, 0, 0], cotes: [e, corps, h], axeEpaisseur: 0 },
    { role: "bas", origine: [e, 0, 0], cotes: [l - 2 * e, corps, e], axeEpaisseur: 2 },
    { role: "haut", origine: [e, 0, h - e], cotes: [l - 2 * e, corps, e], axeEpaisseur: 2 },
    { role: "fond", origine: [e - prise, utile, e - prise], cotes: [l - 2 * (e - prise), fond.epaisseur, h - 2 * (e - prise)], axeEpaisseur: 1 },
  ];
  let z = e;
  for (const [i, hauteur] of rangees.entries()) {
    let x = e;
    for (const largeur of colonnes.slice(0, -1)) {
      x += largeur;
      panneaux.push({ role: "separation", origine: [x, 0, z], cotes: [e, utile, hauteur], axeEpaisseur: 0 });
      x += e;
    }
    z += hauteur;
    if (i < rangees.length - 1) {
      panneaux.push({ role: "etagere", origine: [e, 0, z], cotes: [l - 2 * e, utile, e], axeEpaisseur: 2 });
      z += e;
    }
  }
  const reservations: ReservationCaisson[] = [];
  if (c.amenagements) {
    let x = e;
    for (const [i, a] of c.amenagements.entries()) {
      const r = planColonne(a, i, x, colonnes[i]!, h - 2 * e, e, utile, fond.epaisseur);
      if (!r) return { ok: false, motif: "amenagement", colonne: i };
      panneaux.push(...r.panneaux);
      reservations.push(...r.reservations);
      x += colonnes[i]! + e;
    }
  }
  const assise = c.assise;
  if (assise) {
    const { hauteur, retrait } = assise;
    if (!positif(hauteur) || !Number.isFinite(retrait) || retrait < 0) return { ok: false, motif: "assise" };
    const L = l - 2 * retrait, P = corps - 2 * retrait;
    if (assise.mode === "socle") {
      const eSocle = assise.epaisseur;
      if (!positif(eSocle) || !positif(L - 2 * eSocle) || !positif(P - 2 * eSocle)) return { ok: false, motif: "assise" };
      for (const localY of [0, P - eSocle]) panneaux.push({
        role: "socle", origine: [retrait, retrait + localY, -hauteur], cotes: [L, eSocle, hauteur], axeEpaisseur: 1,
      });
      for (const localX of [0, L - eSocle]) panneaux.push({
        role: "socle", origine: [retrait + localX, retrait + eSocle, -hauteur], cotes: [eSocle, P - 2 * eSocle, hauteur], axeEpaisseur: 0,
      });
    } else {
      const lPied = assise.largeur, pPied = assise.profondeur;
      if (!positif(lPied) || !positif(pPied) || !positif(L - 2 * lPied) || !positif(P - 2 * pPied)) return { ok: false, motif: "assise" };
      for (const localX of [0, L - lPied]) for (const localY of [0, P - pPied]) panneaux.push({
        role: "pied", origine: [retrait + localX, retrait + localY, -hauteur], cotes: [lPied, pPied, hauteur], axeEpaisseur: 2,
      });
    }
  }
  return { ok: true, panneaux, reservations };
}

/** Pièces d'une colonne d'armoire : `x` bord gauche intérieur, `w` largeur, `H` hauteur intérieure (au-dessus du bas). */
function planColonne(
  a: AmenagementColonne, colonne: number, x: number, w: number, H: number, e: number, utile: number, eFond: number,
): { readonly panneaux: readonly PanneauCaisson[]; readonly reservations: readonly ReservationCaisson[] } | null {
  const panneaux: PanneauCaisson[] = [];
  const reservations: ReservationCaisson[] = [];
  if (a.genre === "vide") return { panneaux, reservations };
  if (a.genre === "etageres") {
    const cases = cotesCases(H, e, a.cases);
    if (!cases) return null;
    let z = e;
    for (const hauteur of cases.slice(0, -1)) {
      z += hauteur;
      panneaux.push({ role: "etagere", colonne, origine: [x, 0, z], cotes: [w, utile, e], axeEpaisseur: 2 });
      z += e;
    }
    return { panneaux, reservations };
  }
  if (a.genre === "penderie") {
    if (!positif(a.hauteur) || !positif(H - a.hauteur - e)) return null;
    panneaux.push({ role: "etagere", colonne, origine: [x, 0, e + a.hauteur], cotes: [w, utile, e], axeEpaisseur: 2 });
    // Espace de la tringle : toute la largeur de la colonne, une épaisseur sous l'étagère, à mi-profondeur utile. Il
    // marque l'emplacement réservé, pas une tringle : sa référence et sa fixation ne sont pas évaluées.
    reservations.push({ genre: "tringle", colonne, boites: [{ origine: [x, utile / 2 - e / 2, e + a.hauteur - e], cotes: [w, e, e] }] });
    return { panneaux, reservations };
  }
  const { hauteurs, jeu, jeuCoulisse: jc, profondeur: p } = a;
  if (hauteurs.length < 1 || hauteurs.length > 20 || !hauteurs.every(positif) || !Number.isFinite(jeu) || jeu < 0 || !positif(jc) || !positif(p)) return null;
  const total = hauteurs.reduce((s, x) => s + x, 0);
  const lf = w - 2 * jeu, lb = w - 2 * jc;
  if (total > H + EPS || !positif(lf) || !positif(lb - 2 * e) || !positif(p - e) || e + p > utile + EPS || !positif(eFond)) return null;
  let z = e;
  for (const hf of hauteurs) {
    const hb = hf - 2 * jeu;
    if (!positif(hb) || !positif(hb - eFond)) return null;
    const z0 = z + jeu;
    panneaux.push({ role: "facade-tiroir", colonne, origine: [x + jeu, 0, z0], cotes: [lf, e, hb], axeEpaisseur: 1 });
    const xb = x + jc;
    panneaux.push({ role: "fond-tiroir", colonne, origine: [xb + e, e, z0], cotes: [lb - 2 * e, p - e, eFond], axeEpaisseur: 2 });
    panneaux.push({ role: "cote-tiroir", colonne, origine: [xb, e, z0], cotes: [e, p, hb], axeEpaisseur: 0 });
    panneaux.push({ role: "cote-tiroir", colonne, origine: [xb + lb - e, e, z0], cotes: [e, p, hb], axeEpaisseur: 0 });
    panneaux.push({ role: "arriere-tiroir", colonne, origine: [xb + e, e + p - e, z0 + eFond], cotes: [lb - 2 * e, e, hb - eFond], axeEpaisseur: 1 });
    reservations.push({ genre: "coulisses", colonne, boites: [
      { origine: [x, e, z0], cotes: [jc, p, hb] },
      { origine: [x + w - jc, e, z0], cotes: [jc, p, hb] },
    ] });
    z += hf;
  }
  return { panneaux, reservations };
}

/**
 * Contrôles d'une armoire, signalés et jamais corrigés : somme des colonnes saisies en cotes contre la largeur
 * intérieure (écart en m), et cases plus basses qu'une hauteur utile minimale saisie.
 */
export function controlesArmoire(c: CotesCaisson, hauteurUtileMin: number | null): { readonly ecartColonnes: number | null; readonly casesBasses: readonly { readonly colonne: number; readonly hauteur: number }[] } {
  const vide = c.largeur - 2 * c.epaisseur - (c.colonnes.mode === "egale" ? c.colonnes.nombre - 1 : c.colonnes.valeurs.length - 1) * c.epaisseur;
  const ecartColonnes = c.colonnes.mode === "cotes" && Number.isFinite(vide) ? c.colonnes.valeurs.reduce((a, b) => a + b, 0) - vide : null;
  const casesBasses: { colonne: number; hauteur: number }[] = [];
  if (hauteurUtileMin !== null && positif(hauteurUtileMin))
    for (const [i, a] of (c.amenagements ?? []).entries()) {
      if (a.genre !== "etageres") continue;
      for (const hauteur of cotesCases(c.hauteur - 2 * c.epaisseur, c.epaisseur, a.cases) ?? []) if (hauteur < hauteurUtileMin - EPS) casesBasses.push({ colonne: i, hauteur });
    }
  return { ecartColonnes, casesBasses };
}
