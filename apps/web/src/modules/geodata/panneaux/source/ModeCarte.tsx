import type { CoucheComposee, Composition } from "@parcours/geodata-model";
import type { CoucheRecue } from "../../client";
import { ajouterCouche } from "../../composition-ops";
import { couchesRetenuesPourPresentation, type CoucheReluePourPresentation, type ReferenceCoucheRetenue } from "./presentation-retenues";

type CouchePourCarte = CoucheReluePourPresentation & Pick<CoucheRecue, "styleDefaut">;

type TypeGeometrie = { readonly typeGeometrie?: CoucheRecue["typeGeometrie"] };
type EntreeNative = Pick<CoucheComposee, "coucheId" | "versionId" | "visible"> & { readonly opacite?: number };

/** À 0 % de remplissage, le moteur garde le contour d'une couche de polygones, opaque (G3-012) ; les autres types n'affichent rien. */
const contoursSeuls = (native: EntreeNative, couche: TypeGeometrie) => (native.opacite ?? 1) <= 0 && couche.typeGeometrie === "polygone";

/** Couches retenues rendues, dont seuls les contours se voient. */
export const couchesEnContoursSeuls = <Couche extends CoucheReluePourPresentation & TypeGeometrie>(
  natives: readonly EntreeNative[], retenues: readonly ReferenceCoucheRetenue[], couchesRelues: readonly Couche[],
): Couche[] => couchesRetenuesRenduesCarte(natives, retenues, couchesRelues).filter((couche) => {
  const native = natives.find((k) => k.coucheId === couche.id);
  return !!native && contoursSeuls(native, couche);
});

/**
 * Couples retenus que le mode Carte rendra réellement : une entrée native de la même couche, masquée ou dans une autre
 * version, est préservée telle quelle (choix de l'utilisateur), donc la version retenue n'y serait pas affichée.
 */
export function couchesRetenuesRenduesCarte<Couche extends CoucheReluePourPresentation & TypeGeometrie>(
  natives: readonly EntreeNative[],
  retenues: readonly ReferenceCoucheRetenue[],
  couchesRelues: readonly Couche[],
): Couche[] {
  return couchesRetenuesPourPresentation(retenues, couchesRelues, "carte").filter((couche) => {
    const native = natives.find((k) => k.coucheId === couche.id);
    // Une entrée native à 0 % d'opacité n'affiche rien (revue Codex C #832), sauf les contours d'une couche de polygones.
    return !native || (native.versionId === couche.version.id && native.visible && ((native.opacite ?? 1) > 0 || contoursSeuls(native, couche)));
  });
}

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
