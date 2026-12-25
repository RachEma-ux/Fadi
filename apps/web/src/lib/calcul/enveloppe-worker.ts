/**
 * Enveloppe des messages reçus d'un Worker (EX-063, niveau 1) : objet à identifiant entier positif, portant exactement une
 * clé parmi `progression`, `valeur`, `erreur` ; progression `{ etape: texte, fait?: entier ≥ 0, total?: entier ≥ 0 }`,
 * erreur texte borné. Tout autre message est refusé. Primitive neutre du Compute Engine (ADR-COMPUTE-01, lot B2) : la
 * validation des valeurs par nature (niveau 2) appartient à l'hôte et est injectée (`OptionsHote.valider`).
 *
 * Pur : ni React, ni DOM.
 */

/** Taille maximale d'un message d'erreur venu d'un Worker (borne choisie par Fadi, au-delà : refusé). */
export const LONGUEUR_ERREUR_MAX = 2000;

/** Message d'une erreur, borné à ce que `lireEnveloppe` admet : un texte long ne coûte que sa demande. */
export function borneErreur(e: unknown): string {
  const texte = e instanceof Error ? String(e.message) : String(e);
  return texte.length <= LONGUEUR_ERREUR_MAX ? texte : `${texte.slice(0, LONGUEUR_ERREUR_MAX - 1)}…`;
}

export type EnveloppeLue =
  | { ok: true; id: number; type: "progression"; progression: { etape: string; fait?: number; total?: number } }
  | { ok: true; id: number; type: "valeur"; valeur: unknown }
  | { ok: true; id: number; type: "erreur"; erreur: string }
  | { ok: false; motif: string };

const objet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const entierPositif = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

/** Lit l'enveloppe d'un message de Worker ; `ok: false` = message refusé, jamais rattaché à une demande. */
export function lireEnveloppe(d: unknown): EnveloppeLue {
  if (!objet(d)) return { ok: false, motif: "message non objet" };
  if (!entierPositif(d.id) || d.id < 1) return { ok: false, motif: "identifiant invalide" };
  const cles = ["progression", "valeur", "erreur"].filter((k) => Object.hasOwn(d, k));
  const autres = Object.keys(d).filter((k) => k !== "id" && !cles.includes(k));
  if (cles.length !== 1 || autres.length > 0) return { ok: false, motif: "enveloppe ambiguë" };
  const id = d.id;
  if (cles[0] === "erreur") {
    return typeof d.erreur === "string" && d.erreur.length <= LONGUEUR_ERREUR_MAX ? { ok: true, id, type: "erreur", erreur: d.erreur } : { ok: false, motif: "erreur invalide" };
  }
  if (cles[0] === "progression") {
    const p = d.progression;
    if (!objet(p) || typeof p.etape !== "string" || p.etape.length > 80 || Object.keys(p).some((k) => !["etape", "fait", "total"].includes(k))) return { ok: false, motif: "progression invalide" };
    if ((p.fait !== undefined && !entierPositif(p.fait)) || (p.total !== undefined && !entierPositif(p.total))) return { ok: false, motif: "progression invalide" };
    return { ok: true, id, type: "progression", progression: { etape: p.etape, ...(p.fait !== undefined ? { fait: p.fait as number } : {}), ...(p.total !== undefined ? { total: p.total as number } : {}) } };
  }
  return { ok: true, id, type: "valeur", valeur: d.valeur };
}
