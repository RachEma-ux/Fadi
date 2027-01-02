import type { Composition, DescriptionRaster, EntreeLegende } from "@parcours/geodata-model";
import { langueNombres } from "../nombres-affiches";
import { entreesCategories, entreesRaster, type Categorie } from "../composition-ops";

/** La coloration temporaire prime sur le style enregistré. Les effectifs de
 * classes ne sont pertinents que pour une classification d'indicateur. */
export function legendesEffectives<T extends { readonly entrees: readonly EntreeLegende[] }>(
  composition: Composition,
  colorations: ReadonlyMap<string, T>,
  categories: ReadonlyMap<string, readonly Categorie[]>,
  couches: ReadonlyMap<string, { readonly version: { readonly id: string }; readonly raster: DescriptionRaster | null }>,
) {
  return composition.couches.filter(couche => couche.visible).reverse().map(couche => {
    const { coucheId, versionId, opacite, style, dessin } = couche;
    const base = { coucheId, versionId, opacite, ...(dessin ? { dessin } : {}) };
    // MapLibre dessine les pixels avec la palette de la version figée.
    // Une coloration vectorielle encore en mémoire ne doit pas la remplacer.
    const source = couches.get(coucheId);
    if (source && source.version.id !== versionId) {
      return { ...base, mode: "version-indisponible" as const };
    }
    const coloration = style.mode === "raster" ? undefined : colorations.get(coucheId);
    if (coloration) return { ...base, mode: "indicateur" as const, coloration, entrees: coloration.entrees };
    switch (style.mode) {
      case "simple":
        return { ...base, mode: style.mode, couleur: style.couleur };
      case "categories": {
        const valeurs = categories.get(coucheId);
        return { ...base, mode: style.mode, entrees: valeurs ? entreesCategories(valeurs) : null };
      }
      case "raster": {
        const raster = source?.raster ?? null;
        return { ...base, mode: style.mode, raster, entrees: raster ? entreesRaster(raster, langueNombres()) : null };
      }
      case "thematique":
        // Les anciennes cartes conservent ce style même lorsqu'il n'est plus rendu.
        return { ...base, mode: "ancien" as const };
    }
  });
}

/** Nombre d'entrées montrées pour un calque ; un dégradé compte pour une, une légende inconnue rend `null`. */
export function nombreEntrees(legende: ReturnType<typeof legendesEffectives>[number]): number | null {
  switch (legende.mode) {
    case "version-indisponible": return null;
    case "simple":
    case "ancien": return 1;
    case "raster": return legende.raster ? legende.raster.classes?.length ?? 1 : null;
    case "indicateur":
    case "categories": return legende.entrees?.length ?? null;
  }
}

/** Total des entrées ; `null` dès qu'une légende est inconnue, jamais un total partiel présenté comme complet. */
export function totalEntrees(legendes: ReturnType<typeof legendesEffectives>): number | null {
  const nombres = legendes.map(nombreEntrees);
  return nombres.includes(null) ? null : nombres.reduce<number>((n, x) => n + x!, 0);
}
