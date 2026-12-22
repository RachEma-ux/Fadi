import { creerTirage, type Graine } from "./variation.js";

/** Une hauteur bornée par face, ordonnée par identifiant pour un rejeu identique. */
export function proposerVariationFaces(ids: readonly string[], graine: Graine, hauteur: readonly [number, number]) {
  const faces = [...new Set(ids)].sort();
  if (!faces.length) return { ok: false, raison: "selection" } as const;
  if (faces.length > 2000) return { ok: false, raison: "plafond" } as const;
  if (!hauteur.every(Number.isFinite) || hauteur[0] > hauteur[1] || (typeof graine === "number" ? !Number.isFinite(graine) : !graine.trim())) {
    return { ok: false, raison: "reglages" } as const;
  }
  const hasard = creerTirage(graine);
  return { ok: true, faces, hauteurs: faces.map(() => hasard.entre(...hauteur)) } as const;
}
