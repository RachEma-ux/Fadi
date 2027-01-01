/**
 * FAB-466 : appareils et câbles électriques de la Planche dans l'export IFC. Pur : ni React, ni DOM.
 *
 * La Planche ne connaît d'un appareil que son genre, sa place et, s'il vient d'un élément de bibliothèque, les dimensions
 * de sa plaque ; d'un câble, que son axe. Aucune profondeur ni section n'est supposée : un appareil est écrit avec sa place
 * sans corps, un câble avec son axe seulement. Le nom du genre va dans ObjectType ; le type prédéfini reste NOTDEFINED, sauf
 * pour un câble (CABLESEGMENT). Un appareil sans place (mur disparu ou raccourci) et ses câbles ne sont pas écrits : ils
 * sont comptés.
 *
 * IFC2X3 n'a pas d'occurrence par genre : on y écrit la classe générale (IfcFlowTerminal…) et son type (IfcOutletType…).
 */
import { positionAppareil } from "./appareils-electriques.js";
import { chaineIfc, guidIfc } from "./echanges-ifc.js";
import type { Id, Modele } from "./geometrie-libre.js";
import { mesurerLocal } from "./locaux.js";
import { niveauxTries } from "./niveaux.js";
import { circuits, type AppareilElectrique, type CableElectrique, type GenreAppareil } from "./reseaux-electriques.js";
import { cablesSansAppareil } from "./trace-cables.js";
import type { Vec3 } from "./vecteur.js";

/** Appareils et câbles écrits ; `ecartes` : appareils sans place et câbles qui y mènent, non écrits. */
export interface BilanElectriciteIfc { readonly appareils: number; readonly cables: number; readonly ecartes: number }

const LIBELLES: Readonly<Record<GenreAppareil, string>> = { prise: "Prise", interrupteur: "Interrupteur", "point-lumineux": "Point lumineux", luminaire: "Luminaire", tableau: "Tableau", boite: "Boîte" };
const CLASSES: Readonly<Record<GenreAppareil | "cable", { readonly ifc4: string; readonly ifc4x3?: string; readonly ifc2x3: string; readonly type2x3: string | null }>> = {
  prise: { ifc4: "IFCOUTLET", ifc2x3: "IFCFLOWTERMINAL", type2x3: "IFCOUTLETTYPE" },
  interrupteur: { ifc4: "IFCSWITCHINGDEVICE", ifc2x3: "IFCFLOWCONTROLLER", type2x3: "IFCSWITCHINGDEVICETYPE" },
  "point-lumineux": { ifc4: "IFCLIGHTFIXTURE", ifc2x3: "IFCFLOWTERMINAL", type2x3: "IFCLIGHTFIXTURETYPE" },
  luminaire: { ifc4: "IFCLIGHTFIXTURE", ifc2x3: "IFCFLOWTERMINAL", type2x3: "IFCLIGHTFIXTURETYPE" },
  // IFC4X3 remplace IfcElectricDistributionBoard par IfcDistributionBoard ; IFC2X3 a sa propre occurrence, sans type.
  tableau: { ifc4: "IFCELECTRICDISTRIBUTIONBOARD", ifc4x3: "IFCDISTRIBUTIONBOARD", ifc2x3: "IFCELECTRICDISTRIBUTIONPOINT", type2x3: null },
  boite: { ifc4: "IFCJUNCTIONBOX", ifc2x3: "IFCFLOWFITTING", type2x3: "IFCJUNCTIONBOXTYPE" },
  cable: { ifc4: "IFCCABLESEGMENT", ifc2x3: "IFCFLOWSEGMENT", type2x3: "IFCCABLESEGMENTTYPE" },
};

const parRepere = (a: AppareilElectrique, b: AppareilElectrique) => a.repere.localeCompare(b.repere, "fr", { numeric: true }) || (a.id < b.id ? -1 : 1);

function aEcrire(m: Modele): { readonly appareils: readonly AppareilElectrique[]; readonly cables: readonly CableElectrique[]; readonly ecartes: number } {
  const tous = Object.values(m.annotations?.appareils ?? {});
  const appareils = tous.filter((a) => positionAppareil(m, a) !== null).sort(parRepere);
  const perdus = new Set(cablesSansAppareil(m).map((c) => c.id));
  const cables = Object.values(m.annotations?.cables ?? {}).filter((c) => !perdus.has(c.id)).sort((a, b) => a.id.localeCompare(b.id, "fr", { numeric: true }));
  return { appareils, cables, ecartes: tous.length - appareils.length + perdus.size };
}

export function bilanElectriciteIfc(m: Modele): BilanElectriciteIfc {
  const { appareils, cables, ecartes } = aEcrire(m);
  return { appareils: appareils.length, cables: cables.length, ecartes };
}

/** Niveau d'un appareil : celui de son mur, sinon de son local, sinon l'étage qui contient sa place. */
function niveauDe(m: Modele, a: AppareilElectrique, z: number): Id | null {
  const mur = a.support ? m.annotations?.murs?.[a.support] : undefined;
  const duMur = mur ? m.racine.occurrences[mur.occurrence]?.niveau : undefined;
  if (duMur) return duMur;
  const local = a.local ? m.annotations?.locaux?.[a.local] : undefined;
  const duLocal = local ? mesurerLocal(m, local).niveau?.id : undefined;
  return duLocal ?? niveauxTries(m).find((n) => n.altitude <= z + 1e-6 && n.altitude + n.hauteur > z + 1e-6)?.id ?? null;
}

export interface ContexteElectriciteIfc {
  readonly schema: "IFC2X3" | "IFC4" | "IFC4X3_ADD2";
  /** Écrit une entité et rend son numéro. */
  readonly e: (ligne: string) => number;
  readonly hist: string;
  /** Contexte géométrique du modèle, pour l'axe des câbles. */
  readonly contexte: number;
  readonly reel: (x: number, decimales?: number) => string;
  /** GlobalId déjà pris dans le fichier. */
  readonly pris: (gid: string) => boolean;
  /** Range un produit dans son étage ; `null` : dans le bâtiment. */
  readonly ranger: (niveau: Id | null, produit: number) => void;
}

export interface ElectriciteEcrite { readonly bilan: BilanElectriciteIfc; readonly globalIds: readonly string[]; readonly jeux: number }

export function ecrireElectriciteIfc(m: Modele, c: ContexteElectriciteIfc): ElectriciteEcrite {
  const { appareils, cables, ecartes } = aEcrire(m);
  const { e, hist, reel } = c;
  const ifc2x3 = c.schema === "IFC2X3";
  const globalIds: string[] = [];
  let jeux = 0;
  const refs = (ids: readonly number[]) => ids.map((x) => `#${x}`).join(",");
  const point = (p: Vec3, decimales = 6) => `(${reel(p.x, decimales)},${reel(p.y, decimales)},${reel(p.z, decimales)})`;
  const identite = (graine: string): string => {
    let gid = guidIfc(graine);
    for (let k = 0; c.pris(gid); k++) gid = guidIfc(`${graine}|${k}`);
    globalIds.push(gid);
    return gid;
  };
  const lier = (cle: string, produit: number, jeu: number) => {
    e(`IFCRELDEFINESBYPROPERTIES('${guidIfc(`definit-${cle}`)}',${hist},$,$,(#${produit}),#${jeu})`);
    jeux++;
  };
  /** Jeu de propriétés : une valeur non saisie n'est pas écrite. */
  const proprietes = (cle: string, nom: string, produit: number, valeurs: readonly (readonly [string, "IFCLABEL" | "IFCLENGTHMEASURE" | "IFCINTEGER", string | number | null])[]) => {
    const ps = valeurs.flatMap(([n, type, v]) => v === null || v === "" ? []
      : [e(`IFCPROPERTYSINGLEVALUE('${n}',$,${type}(${typeof v === "string" ? chaineIfc(v) : type === "IFCINTEGER" ? String(v) : reel(v, 9)}),$)`)]);
    if (ps.length > 0) lier(cle, produit, e(`IFCPROPERTYSET('${guidIfc(cle)}',${hist},'${nom}',$,(${refs(ps)}))`));
  };
  const types = new Map<GenreAppareil | "cable", number[]>();
  const membres = new Map<Id, number[]>();
  const circuitDe = (id: Id | null) => (id ? m.annotations?.circuits?.[id] ?? null : null);
  /** Écrit l'occurrence dans la classe de son genre et la range dans son étage et son circuit. */
  const produire = (genre: GenreAppareil | "cable", gid: string, nom: string, libelle: string, placement: string, forme: string, niveau: Id | null, circuit: Id | null): number => {
    const k = CLASSES[genre];
    const classe = ifc2x3 ? k.ifc2x3 : c.schema === "IFC4X3_ADD2" ? k.ifc4x3 ?? k.ifc4 : k.ifc4;
    const fin = ifc2x3 ? (genre === "tableau" ? ",.NOTDEFINED.,$" : "") : genre === "cable" ? ",.CABLESEGMENT." : ",.NOTDEFINED.";
    const produit = e(`${classe}('${gid}',${hist},${chaineIfc(nom)},$,${chaineIfc(libelle)},${placement},${forme},${chaineIfc(nom)}${fin})`);
    if (ifc2x3 && k.type2x3) types.set(genre, [...(types.get(genre) ?? []), produit]);
    if (circuitDe(circuit)) membres.set(circuit!, [...(membres.get(circuit!) ?? []), produit]);
    c.ranger(niveau, produit);
    return produit;
  };

  for (const a of appareils) {
    const pos = positionAppareil(m, a)!;
    // Hauteur non évaluée : l'appareil est écrit sans place plutôt qu'au sol. Z sort de la face, X suit sa largeur.
    const placement = a.hauteur === null ? "$"
      : `#${e(`IFCLOCALPLACEMENT($,#${e(`IFCAXIS2PLACEMENT3D(#${e(`IFCCARTESIANPOINT(${point(pos.centre)})`)},#${e(`IFCDIRECTION(${point(pos.normale, 12)})`)},#${e(`IFCDIRECTION(${point(pos.u, 12)})`)})`)})`)}`;
    const produit = produire(a.genre, identite(`appareil|${a.id}`), a.repere, LIBELLES[a.genre], placement, "$", niveauDe(m, a, pos.centre.z), a.circuit);
    proprietes(`electricite|${a.id}`, "Fadi_Electricite", produit, [
      ["Repere", "IFCLABEL", a.repere], ["Circuit", "IFCLABEL", circuitDe(a.circuit)?.nom ?? null],
      ["HauteurPose", "IFCLENGTHMEASURE", a.hauteur], ["HauteurDepuis", "IFCLABEL", a.hauteur === null ? null : a.reference === "fini" ? "sol fini" : "dalle brute"],
      ["Element", "IFCLABEL", a.element?.nom ?? null], ["ElementVersion", "IFCINTEGER", a.element?.version ?? null],
      ["LargeurPlaque", "IFCLENGTHMEASURE", a.element?.largeur ?? null], ["HauteurPlaque", "IFCLENGTHMEASURE", a.element?.hauteur ?? null],
    ]);
  }

  for (const x of cables) {
    const [de, vers] = [m.annotations!.appareils![x.depart]!, m.annotations!.appareils![x.arrivee]!];
    const nom = `${de.repere} - ${vers.repere}`;
    // Deux points confondus à l'écriture feraient un segment nul.
    const chemin = x.chemin.map((p) => point(p)).filter((p, i, tous) => i === 0 || p !== tous[i - 1]);
    const place = de.hauteur !== null && vers.hauteur !== null && chemin.length > 1;
    let forme = "$";
    let placement = "$";
    if (place) {
      const ligne = e(`IFCPOLYLINE((${refs(chemin.map((p) => e(`IFCCARTESIANPOINT(${p})`)))}))`);
      const axe = e(`IFCSHAPEREPRESENTATION(#${c.contexte},'Axis','Curve3D',(#${ligne}))`);
      forme = `#${e(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${axe}))`)}`;
      placement = `#${e(`IFCLOCALPLACEMENT($,#${e(`IFCAXIS2PLACEMENT3D(#${e("IFCCARTESIANPOINT((0.,0.,0.))")},$,$)`)})`)}`;
    }
    const produit = produire("cable", identite(`cable|${x.id}`), nom, "Câble", placement, forme, niveauDe(m, de, positionAppareil(m, de)!.centre.z), x.circuit);
    proprietes(`electricite|${x.id}`, "Fadi_Electricite", produit, [
      ["Circuit", "IFCLABEL", circuitDe(x.circuit)?.nom ?? null], ["DesignationCable", "IFCLABEL", circuitDe(x.circuit)?.cable ?? null],
      ["Depart", "IFCLABEL", de.repere], ["Arrivee", "IFCLABEL", vers.repere],
      ["RetombeePassage", "IFCLENGTHMEASURE", x.passage], ["Reserve", "IFCLENGTHMEASURE", x.reserve],
    ]);
    if (place) {
      const trace = x.chemin.reduce((s, p, i) => (i === 0 ? 0 : s + Math.hypot(p.x - x.chemin[i - 1]!.x, p.y - x.chemin[i - 1]!.y, p.z - x.chemin[i - 1]!.z)), 0);
      const q = e(`IFCQUANTITYLENGTH('Length',$,$,${reel(trace, 9)}${ifc2x3 ? "" : ",$"})`);
      lier(`longueur|${x.id}`, produit, e(`IFCELEMENTQUANTITY('${guidIfc(`longueur|${x.id}`)}',${hist},'${ifc2x3 ? "BaseQuantities" : "Qto_CableSegmentBaseQuantities"}',$,$,(#${q}))`));
    }
  }

  for (const [genre, produits] of types) {
    const nom = genre === "cable" ? "Câble" : LIBELLES[genre];
    const type = e(`${CLASSES[genre].type2x3}('${guidIfc(`type-electricite|${genre}`)}',${hist},${chaineIfc(nom)},$,$,$,$,$,$,${genre === "cable" ? ".CABLESEGMENT." : ".NOTDEFINED."})`);
    e(`IFCRELDEFINESBYTYPE('${guidIfc(`definit-type-electricite|${genre}`)}',${hist},$,$,(${refs(produits)}),#${type})`);
  }

  // Un circuit qui a au moins un produit écrit les regroupe ; son tableau et son câble saisis le suivent.
  for (const x of circuits(m)) {
    const siens = membres.get(x.id);
    if (!siens) continue;
    const gid = guidIfc(`circuit|${x.id}`);
    const circuit = e(ifc2x3 ? `IFCELECTRICALCIRCUIT('${gid}',${hist},${chaineIfc(x.nom)},$,$)` : `IFCDISTRIBUTIONCIRCUIT('${gid}',${hist},${chaineIfc(x.nom)},$,$,$,.ELECTRICAL.)`);
    e(`IFCRELASSIGNSTOGROUP('${guidIfc(`groupe-circuit|${x.id}`)}',${hist},$,$,(${refs(siens)}),$,#${circuit})`);
    proprietes(`electricite|${x.id}`, "Fadi_Circuit", circuit, [["Tableau", "IFCLABEL", x.tableau.trim() || null], ["DesignationCable", "IFCLABEL", x.cable]]);
  }
  return { bilan: { appareils: appareils.length, cables: cables.length, ecartes }, globalIds, jeux };
}
