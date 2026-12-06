import { categorieDe, type Composition, type CoucheRangeable, type RangementCatalogue } from "@parcours/geodata-model";

export interface GroupeComposition { readonly id: string; readonly libelle: string; readonly coucheIds: readonly string[] }

/** Classement d'affichage : préserve l'ordre de la composition et n'utilise jamais le semis de catégories. */
export function groupesComposition(composition: Composition, couches: ReadonlyMap<string, CoucheRangeable>, rangement?: RangementCatalogue): GroupeComposition[] {
  if (!rangement) return [];
  const groupes = new Map<string, { id: string; libelle: string; coucheIds: string[] }>();
  for (const k of [...composition.couches].reverse()) {
    const couche = couches.get(k.coucheId);
    if (!couche) continue;
    const c = categorieDe(couche, rangement);
    const precedent = groupes.get(c.cle);
    if (precedent) precedent.coucheIds.push(k.coucheId);
    else groupes.set(c.cle, { id: c.cle, libelle: c.libelle, coucheIds: [k.coucheId] });
  }
  return [...groupes.values()];
}
