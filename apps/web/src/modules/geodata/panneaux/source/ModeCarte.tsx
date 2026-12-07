import type { Composition } from "@parcours/geodata-model";
import type { CoucheRecue } from "../../client";
import { ajouterCouche } from "../../composition-ops";
import { couchesRetenuesPourPresentation, type CoucheReluePourPresentation, type ReferenceCoucheRetenue } from "./presentation-retenues";

type CouchePourCarte = CoucheReluePourPresentation & Pick<CoucheRecue, "styleDefaut">;

/** Composition de rendu pour le canevas hôte, à dériver de la composition native à chaque mise à jour. */
export function compositionModeCarte(
  compositionNative: Composition,
  retenues: readonly ReferenceCoucheRetenue[],
  couchesRelues: readonly CouchePourCarte[],
): Composition {
  const couches = couchesRetenuesPourPresentation(retenues, couchesRelues, "carte");
  let composition = compositionNative;
  for (const couche of couches) {
    composition = ajouterCouche(composition, couche.id, couche.version.id, couche.styleDefaut);
  }
  return composition;
}
