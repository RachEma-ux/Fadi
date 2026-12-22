/**
 * Bornes de lecture d'un IFC reçu par le serveur, contrôlées avant tout calcul de géométrie.
 *
 * Des éléments IFC peuvent en contenir d'autres du même genre (objets répétés, découpes, courbes composées, listes de
 * matériaux). Le lecteur les déplie : ce contrôle compte ce que donnerait le dépliage, sans le faire, chaque élément
 * n'étant examiné qu'une fois. Au-delà des bornes, le fichier est refusé avec un motif lisible ; rien n'est tronqué.
 */
import * as WebIFC from "web-ifc";

export const BORNES_IFC_SERVEUR = {
  /** Éléments dépliés d'un même objet. */
  elementsObjet: 50_000,
  /** Éléments dépliés de tout le fichier. */
  elementsFichier: 5_000_000,
  /** Éléments contenus les uns dans les autres. */
  profondeur: 500,
  /** Durée de lecture (ms), relevée entre deux objets ; un peu moins que le délai du travailleur, pour un motif précis. */
  duree: 14_000,
} as const;
export type BornesIfcServeur = { readonly [K in keyof typeof BORNES_IFC_SERVEUR]: number };

/** Fichier refusé par une borne ; `message` se lit tel quel à l'écran. */
export class LectureIfcRefusee extends Error {}
const IMBRICATION = "ses éléments sont imbriqués au-delà des bornes de lecture. Exportez-le à nouveau sans objets imbriqués.";

/** Types qui peuvent en contenir d'autres, et ceux qui y mènent. */
const TYPES = [
  WebIFC.IFCPRODUCTDEFINITIONSHAPE, WebIFC.IFCSHAPEREPRESENTATION, WebIFC.IFCREPRESENTATIONMAP, WebIFC.IFCMAPPEDITEM,
  WebIFC.IFCBOOLEANRESULT, WebIFC.IFCBOOLEANCLIPPINGRESULT, WebIFC.IFCCSGSOLID, WebIFC.IFCGEOMETRICSET, WebIFC.IFCGEOMETRICCURVESET,
  WebIFC.IFCEXTRUDEDAREASOLID, WebIFC.IFCEXTRUDEDAREASOLIDTAPERED, WebIFC.IFCREVOLVEDAREASOLID, WebIFC.IFCREVOLVEDAREASOLIDTAPERED,
  WebIFC.IFCSWEPTDISKSOLID, WebIFC.IFCSWEPTDISKSOLIDPOLYGONAL, WebIFC.IFCFIXEDREFERENCESWEPTAREASOLID, WebIFC.IFCSURFACECURVESWEPTAREASOLID,
  WebIFC.IFCARBITRARYCLOSEDPROFILEDEF, WebIFC.IFCARBITRARYPROFILEDEFWITHVOIDS, WebIFC.IFCARBITRARYOPENPROFILEDEF, WebIFC.IFCCENTERLINEPROFILEDEF,
  WebIFC.IFCDERIVEDPROFILEDEF, WebIFC.IFCMIRROREDPROFILEDEF, WebIFC.IFCCOMPOSITEPROFILEDEF,
  WebIFC.IFCCOMPOSITECURVE, WebIFC.IFCCOMPOSITECURVEONSURFACE, WebIFC.IFCBOUNDARYCURVE, WebIFC.IFCOUTERBOUNDARYCURVE, WebIFC.IFCCOMPOSITECURVESEGMENT,
  WebIFC.IFCREPARAMETRISEDCOMPOSITECURVESEGMENT, WebIFC.IFCTRIMMEDCURVE, WebIFC.IFCOFFSETCURVE2D, WebIFC.IFCOFFSETCURVE3D, WebIFC.IFCGRADIENTCURVE,
  WebIFC.IFCSEGMENTEDREFERENCECURVE, WebIFC.IFCCURVESEGMENT, WebIFC.IFCMATERIALLIST,
];
const REFERENCE = 5;

/** Références portées par une ligne, listes comprises. */
function references(x: unknown, sortie: number[]): number[] {
  if (Array.isArray(x)) for (const y of x) references(y, sortie);
  else if (x && typeof x === "object" && (x as { type?: unknown }).type === REFERENCE) sortie.push(Number((x as { value?: unknown }).value));
  return sortie;
}

/** Refuse un fichier dont le dépliage dépasse les bornes, ou dont un élément se contient lui-même. */
export function controlerImbricationsIfc(api: WebIFC.IfcAPI, modele: number, bornes: BornesIfcServeur = BORNES_IFC_SERVEUR): void {
  const enfants = new Map<number, number[]>(), formes: number[] = [];
  for (const type of TYPES) {
    const v = api.GetLineIDsWithType(modele, type);
    for (let i = 0; i < v.size(); i++) {
      const id = v.get(i);
      enfants.set(id, references(Object.values(api.GetLine(modele, id) as object), []));
      if (type === WebIFC.IFCPRODUCTDEFINITIONSHAPE) formes.push(id);
    }
  }
  const poids = new Map<number, { readonly n: number; readonly p: number }>(), ouverts = new Set<number>();
  for (const racine of enfants.keys()) {
    const pile = [racine];
    while (pile.length) {
      const id = pile[pile.length - 1]!;
      if (poids.has(id)) {
        pile.pop();
        continue;
      }
      const suite = enfants.get(id)!;
      if (!ouverts.has(id)) {
        ouverts.add(id);
        for (const e of suite) {
          if (!enfants.has(e) || poids.has(e)) continue;
          if (ouverts.has(e)) throw new LectureIfcRefusee(IMBRICATION);
          pile.push(e);
        }
        continue;
      }
      let n = 1, p = 0;
      for (const e of suite) {
        const x = poids.get(e);
        n += x?.n ?? 1;
        p = Math.max(p, x?.p ?? 0);
      }
      if (n > bornes.elementsObjet || p + 1 > bornes.profondeur) throw new LectureIfcRefusee(IMBRICATION);
      poids.set(id, { n, p: p + 1 });
      ouverts.delete(id);
      pile.pop();
    }
  }
  if (formes.reduce((s, id) => s + poids.get(id)!.n, 0) > bornes.elementsFichier) throw new LectureIfcRefusee(IMBRICATION);
}

/** Relevé du temps d'une lecture : lève un refus lisible quand la durée admise est passée. */
export function minuterieIfc(duree: number = BORNES_IFC_SERVEUR.duree, horloge: () => number = Date.now): () => void {
  const debut = horloge();
  return () => {
    if (horloge() - debut > duree) throw new LectureIfcRefusee(`sa lecture dépasse ${Math.round(duree / 1000)} secondes. Exportez-le en plusieurs parties, ou avec une géométrie simplifiée.`);
  };
}
