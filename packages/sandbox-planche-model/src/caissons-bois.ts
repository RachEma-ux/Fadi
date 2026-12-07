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
}

export interface PanneauCaisson {
  readonly role: "joue-gauche" | "joue-droite" | "bas" | "haut" | "fond" | "etagere" | "separation" | "socle" | "pied";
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
  | { readonly ok: true; readonly panneaux: readonly PanneauCaisson[] }
  | { readonly ok: false; readonly motif: "cotes" | "fond" | "repartition" | "assise" };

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
  const rangees = cotesCases(h - 2 * e, e, c.rangees);
  if (!colonnes || !rangees) return { ok: false, motif: "repartition" };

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
  return { ok: true, panneaux };
}
