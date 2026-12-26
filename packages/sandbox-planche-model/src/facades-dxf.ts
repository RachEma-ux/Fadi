/**
 * Les quatre façades en DXF à l'échelle réelle (FAA-440) : un fichier par façade, en mètres, un mètre du bâtiment pour un
 * mètre du fichier. Pur : ni React, ni DOM, ni modification du modèle.
 *
 * Mêmes axes, même repère et mêmes noms de fichier que la série à l'échelle du papier (`facades-communes.ts`), et comme
 * elle les seuls traits vus, sur les calques des feuilles (`dxf-feuilles.ts`, statut des travaux compris). Les coordonnées
 * sont celles de la vue, sans recentrage : l'altitude 0 du dessin est y = 0 sur les quatre fichiers, et x se mesure depuis
 * l'origine du dessin, vers la droite de la façade.
 */
import { ecrivainDxf, nomCalque } from "./dxf-feuilles.js";
import { type FacadeId, type ProvenanceRepere, axesFacades } from "./facades-communes.js";
import type { Modele } from "./geometrie-libre.js";
import { type P2, projeterPlan } from "./plan-vectoriel.js";
import { type Vec3, v3 } from "./vecteur.js";

export interface FacadeDxf {
  readonly id: FacadeId;
  readonly axeVue: Vec3;
  readonly fichier: string;
  readonly dxf: string;
  /** Étendue des traits écrits (m, repère de la vue). */
  readonly etendue: { readonly min: P2; readonly max: P2 };
}

export type ResultatFacadesDxf =
  | { readonly ok: true; readonly repere: ProvenanceRepere; readonly unite: "m"; readonly vues: readonly FacadeDxf[] }
  /** « vide » : aucun trait vu sur les façades nommées ; aucun fichier n'est rendu, même pour les autres. */
  | { readonly ok: false; readonly erreur: "vide"; readonly facades: readonly FacadeId[] };

/** Quatre fichiers DXF, ou un refus : jamais un fichier vide, jamais une série incomplète. */
export function dxfFacadesCommunes(m: Modele): ResultatFacadesDxf {
  const { repere, axes } = axesFacades(m);
  const projections = axes.map((a) => ({
    ...a,
    // Un trait vu en bout est un point : il n'a pas d'entité.
    traits: projeterPlan(m, { direction: a.axeVue, haut: v3(0, 0, 1) }, { plan: null }).traits.filter((t) => t.classe === "vu" && Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y) > 1e-6),
  }));
  const vides = projections.filter((p) => p.traits.length === 0).map((p) => p.id);
  if (vides.length) return { ok: false, erreur: "vide", facades: vides };
  const vues = projections.map(({ id, axeVue, nom, traits }): FacadeDxf => {
    const d = ecrivainDxf(6);
    const min = { x: Infinity, y: Infinity }, max = { x: -Infinity, y: -Infinity };
    for (const t of traits) {
      d.ligne(d.calque(nomCalque("FADI_VU", t.statut), "FADI_VU", t.statut), t.a, t.b);
      for (const p of [t.a, t.b]) {
        min.x = Math.min(min.x, p.x);
        min.y = Math.min(min.y, p.y);
        max.x = Math.max(max.x, p.x);
        max.y = Math.max(max.y, p.y);
      }
    }
    return { id, axeVue, fichier: `${nom}.dxf`, dxf: d.ecrire(), etendue: { min, max } };
  });
  return { ok: true, repere, unite: "m", vues };
}
