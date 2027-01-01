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
/** Le fichier est coupé ou abîmé : il se refuse aussi, mais ce n'est pas une question de taille. */
export class FichierIfcAbime extends LectureIfcRefusee {}
const IMBRICATION = "ses éléments sont imbriqués au-delà des bornes de lecture. Exportez-le à nouveau sans objets imbriqués.";

const entier = (n: number) => n.toLocaleString("fr-FR").replace(/\s/g, " ");
const SIMPLIFIER = "Exportez-le en plusieurs parties, ou avec une géométrie simplifiée.";
/** Triangles lus et limite ; `arret` : la lecture s'est arrêtée là, le fichier peut en compter davantage. */
export const TRIANGLES = (lus: number, max: number, arret = false) => `sa géométrie compte ${arret ? "au moins " : ""}${entier(lus)} triangles, objets répétés compris ; la limite est de ${entier(max)}. ${SIMPLIFIER}`;
const SOMMETS = (lus: number, max: number) => `sa géométrie compte au moins ${entier(lus)} sommets ; la limite est de ${entier(max)}. ${SIMPLIFIER}`;
const OUVERTURES = (max: number) => `un même élément porte plus de ${max} ouvertures. Exportez-le en plusieurs éléments, ou sans ces ouvertures.`;

const PRODUITS = (max: number) => `il contient plus de ${entier(max)} objets. Exportez-le en plusieurs parties.`;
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
/** Types qui portent les faces, et la liste qui les compte (nom, rang) : au moins un triangle par face. */
const FACES: Readonly<Record<string, readonly [type: number, liste: string, rang: number]>> = {
  IFCTRIANGULATEDFACESET: [WebIFC.IFCTRIANGULATEDFACESET, "CoordIndex", 3],
  IFCTRIANGULATEDIRREGULARNETWORK: [WebIFC.IFCTRIANGULATEDIRREGULARNETWORK, "CoordIndex", 3],
  IFCPOLYGONALFACESET: [WebIFC.IFCPOLYGONALFACESET, "Faces", 2],
  IFCCLOSEDSHELL: [WebIFC.IFCCLOSEDSHELL, "CfsFaces", 0],
  IFCOPENSHELL: [WebIFC.IFCOPENSHELL, "CfsFaces", 0],
  IFCCONNECTEDFACESET: [WebIFC.IFCCONNECTEDFACESET, "CfsFaces", 0],
};

/** Fin du texte entre apostrophes ou du commentaire qui commence en `i` ; `i` s'il n'y en a pas. */
function apresTexte(octets: Uint8Array, i: number): number {
  const c = octets[i], n = octets.length;
  if (c === 39) {
    const fin = octets.indexOf(39, i + 1);
    return fin < 0 ? n : fin + 1;
  }
  if (c !== 47 || octets[i + 1] !== 42) return i;
  for (i += 2; i < n && !(octets[i] === 42 && octets[i + 1] === 47);) i++;
  return i + 2;
}

/**
 * web-ifc lit sans rien dire le début d'un fichier coupé, et saute une ligne abîmée : un objet change alors de place sans un
 * mot. Dans les données, chaque instruction doit donc s'écrire `#n = …( … );`, jusqu'à leur fin.
 */
export function verifierInstructionsIfc(octets: Uint8Array): void {
  const n = octets.length;
  let i = 0, dansDonnees = false, lues = false;
  const blancs = () => {
    while (i < n) {
      if (octets[i]! <= 32) i++;
      else if (octets[i] === 47 && octets[i + 1] === 42) i = apresTexte(octets, i);
      else return;
    }
  };
  const mot = (): string => {
    const debut = i;
    while (i < n && i - debut < 80 && /[\w-]/.test(String.fromCharCode(octets[i]!))) i++;
    return String.fromCharCode(...octets.subarray(debut, i)).toUpperCase();
  };
  for (blancs(); i < n; blancs()) {
    if (octets[i] === 59) {
      i++;
      continue;
    }
    const entite = octets[i] === 35;
    let juste = true;
    if (dansDonnees && entite) {
      const debut = ++i;
      while (octets[i]! >= 48 && octets[i]! <= 57) i++;
      juste = i > debut;
      blancs();
      juste &&= octets[i++] === 61;
      blancs();
      mot();
      blancs();
      juste &&= octets[i] === 40;
    } else {
      const m = mot();
      if (dansDonnees) {
        blancs();
        if (i >= n) break;
        juste = m === "ENDSEC" && octets[i] === 59;
        dansDonnees = false;
        lues = true;
      } else if (m === "DATA") {
        dansDonnees = true;
        lues = false;
      }
    }
    // Jusqu'au « ; » : rien ne suit la dernière parenthèse, et aucune ne reste ouverte.
    let profondeur = 0, fermee = false;
    while (i < n && octets[i] !== 59) {
      const suite = apresTexte(octets, i);
      if (fermee && octets[i] !== 47 && octets[i]! > 32) juste = false;
      if (suite > i) {
        i = suite;
        continue;
      }
      const c = octets[i++];
      if (c === 40) profondeur++;
      else if (c === 41 && --profondeur === 0) fermee = true;
    }
    if (i >= n && (dansDonnees || !lues)) break;
    if ((entite && dansDonnees && !fermee) || !juste) throw new FichierIfcAbime("une de ses lignes est abîmée. Exportez-le ou téléchargez-le de nouveau.");
    i++;
  }
  if (!lues) throw new FichierIfcAbime("sa fin manque. Exportez-le ou téléchargez-le de nouveau.");
}

/**
 * Faces de chaque élément qui en porte, comptées dans le texte du fichier. Les demander au moteur créerait un objet par
 * sommet de face : un seul maillage d'un million de triangles épuisait à lui seul la mémoire du lecteur.
 */
export function compterFacesIfc(octets: Uint8Array): Map<number, number> {
  const r = new Map<number, number>(), n = octets.length;
  let i = 0;
  /** Passe un texte entre apostrophes ou un commentaire commençant en `i`. */
  const passer = (): boolean => {
    const debut = i;
    i = apresTexte(octets, i);
    return i > debut;
  };
  const blancs = () => { while (i < n && (octets[i]! <= 32 || (octets[i] === 47 && passer()))) if (octets[i]! <= 32) i++; };
  const finInstruction = () => { while (i < n && octets[i] !== 59) if (!passer()) i++; i++; };
  while (i < n) {
    blancs();
    if (octets[i] !== 35) {
      finInstruction();
      continue;
    }
    let id = 0;
    for (i++; octets[i]! >= 48 && octets[i]! <= 57; i++) id = id * 10 + octets[i]! - 48;
    blancs();
    if (octets[i] === 61) i++;
    blancs();
    let nom = "";
    while (i < n && nom.length < 40 && octets[i] !== 40 && octets[i]! > 32 && octets[i] !== 47) nom += String.fromCharCode(octets[i++]!);
    blancs();
    const rang = Object.hasOwn(FACES, nom.toUpperCase()) ? FACES[nom.toUpperCase()]![2] : -1;
    if (rang < 0 || octets[i] !== 40) {
      finInstruction();
      continue;
    }
    // Éléments de la liste de ce rang : ses virgules, plus un si elle n'est pas vide.
    let profondeur = 0, argument = 0, virgules = 0, vide = true;
    for (; i < n && octets[i] !== 59;) {
      if (passer()) continue;
      const c = octets[i++]!;
      if (c === 40) profondeur++;
      else if (c === 41) profondeur--;
      else if (c === 44 && profondeur === 1) argument++;
      else if (argument === rang && c > 32 && c !== 44) vide = false;
      if (argument === rang && c === 44 && profondeur === 2) virgules++;
    }
    r.set(id, Math.max(r.get(id) ?? 0, vide ? 0 : virgules + 1));
  }
  return r;
}
const REFERENCE = 5;

/** Références portées par une ligne, listes comprises. */
function references(x: unknown, sortie: number[]): number[] {
  if (Array.isArray(x)) for (const y of x) references(y, sortie);
  else if (x && typeof x === "object" && (x as { type?: unknown }).type === REFERENCE) sortie.push(Number((x as { value?: unknown }).value));
  return sortie;
}

/** Refuse un fichier dont le dépliage dépasse les bornes, dont un élément se contient lui-même ou porte trop d'ouvertures. */
export function controlerImbricationsIfc(api: WebIFC.IfcAPI, modele: number, octets: Uint8Array, bornes: BornesIfcServeur = BORNES_IFC_SERVEUR): void {
  const enfants = new Map<number, number[]>(), faces = new Map<number, number>();
  for (const type of TYPES) {
    const v = api.GetLineIDsWithType(modele, type);
    for (let i = 0; i < v.size(); i++) {
      const id = v.get(i);
      enfants.set(id, references(Object.values(api.GetLine(modele, id) as object), []));
    }
  }
  const comptees = compterFacesIfc(octets);
  for (const [type, liste] of Object.values(FACES)) {
    const v = api.GetLineIDsWithType(modele, type);
    for (let i = 0; i < v.size(); i++) {
      const id = v.get(i), n = comptees.get(id);
      // Un élément que le moteur voit et que ce compte n'a pas vu se demande au moteur.
      const lue = n === undefined ? (api.GetLine(modele, id) as Record<string, unknown>)[liste] : null;
      faces.set(id, n ?? (Array.isArray(lue) ? lue.length : 0));
    }
  }
  let forme = 0;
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
      forme = Math.max(forme, t);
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
  }
  // Le nombre annoncé est celui de tout le fichier ; une forme que rien ne cite compte aussi.
  triangles = Math.max(triangles, forme);
  if (triangles > bornes.triangles) throw new LectureIfcRefusee(TRIANGLES(triangles, bornes.triangles));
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
    if (t > max) throw new LectureIfcRefusee(TRIANGLES(t, max, true));
    if (s > 3 * max) throw new LectureIfcRefusee(SOMMETS(s, 3 * max));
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
