/**
 * Bornes de lecture d'un IFC reçu par le serveur, contrôlées avant tout calcul de géométrie.
 *
 * Des éléments IFC peuvent en contenir d'autres du même genre (objets répétés, découpes, courbes composées, listes de
 * matériaux). Le lecteur les déplie : ce contrôle compte ce que donnerait le dépliage, sans le faire, chaque élément
 * n'étant examiné qu'une fois. Au-delà des bornes, le fichier est refusé avec un motif lisible ; rien n'est tronqué.
 */
import type { LectureIfc } from "@parcours/atelier-model";
import * as WebIFC from "web-ifc";
import { poidsLectureIfc } from "./lectures-poids.js";

export const BORNES_IFC_SERVEUR = {
  /** Éléments dépliés d'un même objet. */
  elementsObjet: 50_000,
  /** Éléments dépliés de tout le fichier. */
  elementsFichier: 5_000_000,
  /** Triangles de tout le fichier, chaque produit compté avec ses objets répétés. */
  triangles: 1_000_000,
  /** Ouvertures d'un même élément : chacune se soustrait de lui. */
  ouverturesHote: 500,
  /** Objets de tout le fichier : au-delà, leur pose dépasse les lots d'un import. */
  produits: 29_900,
  /** Mémoire de la lecture une fois rendue et posée (Mo, estimée par `poidsLectureIfc`). */
  poids: 400,
  /** Éléments contenus les uns dans les autres. */
  profondeur: 500,
  /** Durée de lecture (ms), relevée entre deux objets ; un peu moins que le délai du lecteur, pour un motif précis. */
  duree: 14_000,
} as const;
export type BornesIfcServeur = { readonly [K in keyof typeof BORNES_IFC_SERVEUR]: number };

/** Fichier refusé par une borne ; `message` se lit tel quel à l'écran. */
export class LectureIfcRefusee extends Error {}
const IMBRICATION = "ses éléments sont imbriqués au-delà des bornes de lecture. Exportez-le à nouveau sans objets imbriqués.";

const TRIANGLES = (max: number) => `sa géométrie dépasse ${max.toLocaleString("fr-FR").replace(/\s/g, " ")} triangles, objets répétés compris. Exportez-le en plusieurs parties, ou avec une géométrie simplifiée.`;
const OUVERTURES = (max: number) => `un même élément porte plus de ${max} ouvertures. Exportez-le en plusieurs éléments, ou sans ces ouvertures.`;

const PRODUITS = (max: number) => `il contient plus de ${max.toLocaleString("fr-FR").replace(/\s/g, " ")} objets. Exportez-le en plusieurs parties.`;
const POIDS = "ses objets, leur géométrie et leurs propriétés dépassent ce qui se pose en une fois. Exportez-le en plusieurs parties, ou avec moins de propriétés.";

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
  WebIFC.IFCFACETEDBREP, WebIFC.IFCFACETEDBREPWITHVOIDS, WebIFC.IFCADVANCEDBREP, WebIFC.IFCADVANCEDBREPWITHVOIDS,
  WebIFC.IFCSHELLBASEDSURFACEMODEL, WebIFC.IFCFACEBASEDSURFACEMODEL,
];
/** Types qui portent les faces, et la liste qui les compte : au moins un triangle par face. */
const FACES: readonly (readonly [type: number, liste: string])[] = [
  [WebIFC.IFCTRIANGULATEDFACESET, "CoordIndex"], [WebIFC.IFCTRIANGULATEDIRREGULARNETWORK, "CoordIndex"], [WebIFC.IFCPOLYGONALFACESET, "Faces"],
  [WebIFC.IFCCLOSEDSHELL, "CfsFaces"], [WebIFC.IFCOPENSHELL, "CfsFaces"], [WebIFC.IFCCONNECTEDFACESET, "CfsFaces"],
];
const REFERENCE = 5;

/** Références portées par une ligne, listes comprises. */
function references(x: unknown, sortie: number[]): number[] {
  if (Array.isArray(x)) for (const y of x) references(y, sortie);
  else if (x && typeof x === "object" && (x as { type?: unknown }).type === REFERENCE) sortie.push(Number((x as { value?: unknown }).value));
  return sortie;
}

/** Refuse un fichier dont le dépliage dépasse les bornes, dont un élément se contient lui-même ou porte trop d'ouvertures. */
export function controlerImbricationsIfc(api: WebIFC.IfcAPI, modele: number, bornes: BornesIfcServeur = BORNES_IFC_SERVEUR): void {
  const enfants = new Map<number, number[]>(), faces = new Map<number, number>();
  for (const type of TYPES) {
    const v = api.GetLineIDsWithType(modele, type);
    for (let i = 0; i < v.size(); i++) {
      const id = v.get(i);
      enfants.set(id, references(Object.values(api.GetLine(modele, id) as object), []));
    }
  }
  for (const [type, liste] of FACES) {
    const v = api.GetLineIDsWithType(modele, type);
    for (let i = 0; i < v.size(); i++) {
      const lue = (api.GetLine(modele, v.get(i)) as Record<string, unknown>)[liste];
      faces.set(v.get(i), Array.isArray(lue) ? lue.length : 0);
    }
  }
  const poids = new Map<number, { readonly n: number; readonly p: number; readonly t: number }>(), ouverts = new Set<number>();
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
      let n = 1, p = 0, t = 0;
      for (const e of suite) {
        const x = poids.get(e);
        n += x?.n ?? 1;
        p = Math.max(p, x?.p ?? 0);
        t += x?.t ?? faces.get(e) ?? 0;
      }
      if (n > bornes.elementsObjet || p + 1 > bornes.profondeur) throw new LectureIfcRefusee(IMBRICATION);
      if (t > bornes.triangles) throw new LectureIfcRefusee(TRIANGLES(bornes.triangles));
      poids.set(id, { n, p: p + 1, t });
      ouverts.delete(id);
      pile.pop();
    }
  }
  // Plusieurs produits peuvent citer la même forme : chacun la reçoit en entier.
  let elements = 0, triangles = 0;
  const produits = api.GetLineIDsWithType(modele, WebIFC.IFCPRODUCT, true);
  for (let i = 0; i < produits.size(); i++) {
    const forme = references([(api.GetLine(modele, produits.get(i)) as { Representation?: unknown }).Representation], [])[0];
    const x = forme === undefined ? undefined : poids.get(forme);
    if (!x) continue;
    elements += x.n;
    triangles += x.t;
    if (elements > bornes.elementsFichier) throw new LectureIfcRefusee(IMBRICATION);
    if (triangles > bornes.triangles) throw new LectureIfcRefusee(TRIANGLES(bornes.triangles));
  }
  const ouvertures = new Map<number, number>(), vides = api.GetLineIDsWithType(modele, WebIFC.IFCRELVOIDSELEMENT);
  for (let i = 0; i < vides.size(); i++) {
    const hote = references([(api.GetLine(modele, vides.get(i)) as { RelatingBuildingElement?: unknown }).RelatingBuildingElement], [])[0];
    if (hote === undefined) continue;
    const n = (ouvertures.get(hote) ?? 0) + 1;
    if (n > bornes.ouverturesHote) throw new LectureIfcRefusee(OUVERTURES(bornes.ouverturesHote));
    ouvertures.set(hote, n);
  }
}

/** Compte les triangles et les sommets rendus par le moteur, avant de les copier : lève un refus lisible à la borne. */
export function compteurGeometrie(max: number = BORNES_IFC_SERVEUR.triangles): (sommets: number, triangles: number) => void {
  let s = 0, t = 0;
  return (sommets, triangles) => {
    s += sommets;
    t += triangles;
    // Des sommets sans triangle pèsent autant : trois au plus par triangle.
    if (t > max || s > 3 * max) throw new LectureIfcRefusee(TRIANGLES(max));
  };
}

/** Relevé du temps d'une lecture : lève un refus lisible quand la durée admise est passée. */
export function minuterieIfc(duree: number = BORNES_IFC_SERVEUR.duree, horloge: () => number = Date.now): () => void {
  const debut = horloge();
  return () => {
    if (horloge() - debut > duree) throw new LectureIfcRefusee(`sa lecture dépasse ${Math.round(duree / 1000)} secondes. Exportez-le en plusieurs parties, ou avec une géométrie simplifiée.`);
  };
}

/** Refuse une lecture trop lourde avant de la rendre à l'API ; rien n'est tronqué. */
export function controlerLectureIfc(l: LectureIfc, bornes: Pick<BornesIfcServeur, "produits" | "poids"> = BORNES_IFC_SERVEUR): LectureIfc {
  if (l.produits.length > bornes.produits) throw new LectureIfcRefusee(PRODUITS(bornes.produits));
  if (poidsLectureIfc(l) > bornes.poids) throw new LectureIfcRefusee(POIDS);
  return l;
}
