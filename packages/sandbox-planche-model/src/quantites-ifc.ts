/**
 * Quantités du métré écrites dans l'export IFC (FAA-512) : une IfcElementQuantity par objet, aux noms de la norme
 * (Qto_…, ou « BaseQuantities » en IFC2X3). Seule une valeur que le métré évalue s'écrit ; un jeu de quantités reçu d'un
 * fichier reste tel quel, le nôtre ne s'y ajoute pas.
 */
import { lireChemin } from "./chemins.js";
import { dalleIntacte, dallesDuModele, surfaceDalle } from "./dalles.js";
import { gardeCorpsDuModele, gardeCorpsIntact } from "./garde-corps.js";
import type { Id, Modele } from "./geometrie-libre.js";
import { quantiteOccurrence, type MotifQuantiteClassee } from "./metre-classe.js";
import { inventorierOccurrencesMetrees, type MotifMetreBorne } from "./metres.js";
import { metresParois } from "./metres-parois.js";
import { dimensionsMurConservees, longueurAxe, mursDuModele } from "./murs.js";
import { jeuxProprietesDe } from "./proprietes-ifc.js";

/** Classes dont la norme (IFC4 ADD2 et IFC4X3) prévoit un volume net, avec le nom de leur jeu. Les autres n'ont rien à écrire. */
const JEUX: Readonly<Record<string, string>> = {
  IfcWall: "Qto_WallBaseQuantities", IfcSlab: "Qto_SlabBaseQuantities", IfcBeam: "Qto_BeamBaseQuantities",
  IfcColumn: "Qto_ColumnBaseQuantities", IfcPlate: "Qto_PlateBaseQuantities", IfcMember: "Qto_MemberBaseQuantities",
  IfcFooting: "Qto_FootingBaseQuantities", IfcStairFlight: "Qto_StairFlightBaseQuantities",
  IfcRampFlight: "Qto_RampFlightBaseQuantities", IfcBuildingElementProxy: "Qto_BuildingElementProxyQuantities",
};
/** Le jeu normalisé d'un garde-corps n'a qu'une longueur : pas de volume, et rien pour un IfcRailing sans fiche. */
const JEU_GARDE_CORPS = "Qto_RailingBaseQuantities";
export type TypeQuantiteIfc = "IFCQUANTITYLENGTH" | "IFCQUANTITYAREA" | "IFCQUANTITYVOLUME";
export interface QuantiteIfc { readonly nom: string; readonly type: TypeQuantiteIfc; readonly valeur: number }
export interface QuantitesMetreIfc {
  readonly jeux: ReadonlyMap<Id, { readonly nom: string; readonly quantites: readonly QuantiteIfc[] }>;
  /** Objets dont la classe a un volume net, sans volume évalué : rien n'est écrit à sa place. */
  readonly nonEvalues: readonly { readonly id: Id; readonly motif: MotifQuantiteClassee | MotifMetreBorne }[];
  /** Objets qui gardent le jeu de quantités reçu. */
  readonly recus: number;
}
const estJeuDeBase = (nom: string): boolean => /^(qto_.*|basequantities)$/i.test(nom.trim());

/** Quantités à écrire pour des objets de la racine, avec la classe sous laquelle chacun s'écrit. */
export function quantitesMetreIfc(m: Modele, objets: Iterable<readonly [Id, string]>, ifc2x3: boolean): QuantitesMetreIfc {
  const jeux = new Map<Id, { nom: string; quantites: QuantiteIfc[] }>();
  const nonEvalues: { id: Id; motif: MotifQuantiteClassee | MotifMetreBorne }[] = [];
  let recus = 0;
  const voulus = new Map<Id, string>();
  const ecrits = new Map(objets);
  for (const [id, classe] of ecrits) {
    const occ = m.racine.occurrences[id];
    if (!occ || !Object.hasOwn(JEUX, classe)) continue;
    if (jeuxProprietesDe(m, occ.definition).some((j) => estJeuDeBase(j.nom) && j.proprietes.some((p) => p.valeur !== null))) recus++;
    else voulus.set(id, classe);
  }
  // Longueur suivie par la main courante ; sur une rive d'escalier ou de rampe, le chemin a pu changer depuis la pose.
  for (const g of gardeCorpsDuModele(m)) {
    if (ecrits.get(g.occurrence) !== "IfcRailing" || (g.chemin.genre !== "trace" && g.chemin.genre !== "rive") || !gardeCorpsIntact(m, g)) continue;
    const valeur = lireChemin(m, g.chemin)?.longueur;
    if (!valeur) continue;
    if (jeuxProprietesDe(m, m.racine.occurrences[g.occurrence]!.definition).some((j) => estJeuDeBase(j.nom) && j.proprietes.some((p) => p.valeur !== null))) recus++;
    else jeux.set(g.occurrence, { nom: ifc2x3 ? "BaseQuantities" : JEU_GARDE_CORPS, quantites: [{ nom: "Length", type: "IFCQUANTITYLENGTH", valeur }] });
  }
  if (voulus.size === 0) return { jeux, nonEvalues, recus };
  const poser = (id: Id, ...q: readonly (readonly [string, TypeQuantiteIfc, number | null])[]) => {
    const quantites = q.flatMap(([nom, type, valeur]) => (valeur !== null && Number.isFinite(valeur) && valeur > 0 ? [{ nom, type, valeur }] : []));
    if (quantites.length === 0) return;
    const jeu = jeux.get(id) ?? { nom: ifc2x3 ? "BaseQuantities" : JEUX[voulus.get(id)!]!, quantites: [] };
    jeu.quantites.push(...quantites);
    jeux.set(id, jeu);
  };
  // Mur natif intact : dimensions de l'axe et surfaces du métré des parois, baies déduites dans la surface nette.
  const murs = mursDuModele(m).filter((w) => voulus.get(w.occurrence) === "IfcWall");
  if (murs.length > 0) {
    const parois = new Map(metresParois(m, murs.map((w) => w.id)).parois.map((p) => [p.id, p]));
    for (const w of murs) {
      const p = parois.get(w.id);
      if (!p || p.brut === null || !dimensionsMurConservees(m, w)) continue;
      poser(w.occurrence, ["Length", "IFCQUANTITYLENGTH", longueurAxe(w)], ["Width", "IFCQUANTITYLENGTH", w.epaisseur], ["Height", "IFCQUANTITYLENGTH", w.hauteur],
        ["GrossSideArea", "IFCQUANTITYAREA", p.brut], ["NetSideArea", "IFCQUANTITYAREA", p.net]);
    }
  }
  // Dalle native intacte : épaisseur, aire du contour et aire hors trémies.
  for (const d of dallesDuModele(m)) {
    if (voulus.get(d.occurrence) !== "IfcSlab" || !dalleIntacte(m, d)) continue;
    poser(d.occurrence, ["Width", "IFCQUANTITYLENGTH", d.epaisseur],
      ["GrossArea", "IFCQUANTITYAREA", surfaceDalle({ contour: d.contour, tremies: [] })], ["NetArea", "IFCQUANTITYAREA", surfaceDalle(d)]);
  }
  const inv = inventorierOccurrencesMetrees(m, { portee: "selection", ids: [...voulus.keys()] });
  if (!inv.ok) return { jeux, nonEvalues: [...voulus.keys()].map((id) => ({ id, motif: inv.motif })), recus };
  for (const o of inv.objets) {
    if (o.chemin.length !== 1) continue;
    const v = quantiteOccurrence(o, "m³");
    if (v.quantite !== null && v.quantite > 0) poser(o.chemin[0]!, ["NetVolume", "IFCQUANTITYVOLUME", v.quantite]);
    else nonEvalues.push({ id: o.chemin[0]!, motif: v.motif ?? "grandeur-absente" });
  }
  return { jeux, nonEvalues, recus };
}
