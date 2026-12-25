/**
 * Ouvrages venus de la Planche (IP-4a) : libellés partagés par leur fiche, les quantités et le CSV. La classe affichée est
 * celle que la Planche déclare ; sans déclaration, « Classe non déclarée », jamais une classe proposée d'après le nom. Pur.
 */
import { STUDIO_SUPERPOSITION, type QuantitesOuvrages, type StudioSuperposition } from "@parcours/atelier-model";
import { citer, nombreEcran, NOMBRES } from "../../../lib/i18n";

const CLASSES: Readonly<Record<string, string>> = {
  IfcRailing: "Garde-corps", IfcCovering: "Revêtement", IfcPlate: "Panneau", IfcMember: "Élément linéaire", IfcBuildingElementProxy: "Objet générique", IfcColumn: "Poteau", IfcBeam: "Poutre",
  IfcFooting: "Fondation", IfcSlab: "Dalle", "IfcSlab.LANDING": "Palier", IfcWall: "Mur", IfcRoof: "Toiture", IfcStair: "Escalier", IfcRamp: "Rampe", IfcCurtainWall: "Façade rideau",
  IfcWallStandardCase: "Mur", IfcDoor: "Porte", IfcWindow: "Fenêtre", IfcStairFlight: "Volée d’escalier", IfcRampFlight: "Volée de rampe", IfcPile: "Pieu", IfcChimney: "Cheminée", IfcShadingDevice: "Brise-soleil",
  IfcBuildingElementPart: "Partie d’ouvrage", IfcElementAssembly: "Assemblage", IfcFurnishingElement: "Ameublement", IfcFurniture: "Meuble", IfcTransportElement: "Appareil de transport",
};
export const CLASSE_NON_DECLAREE = "Classe non déclarée";
/** Classe que personne n'a choisie à la main : la Planche l'a lue dans le fichier importé. */
export const CLASSE_LUE = "lue dans l’IFC";
export const CLASSE_SANS_LIBELLE = "Classe sans libellé";
export const libelleClasse = (classe: string | null): string => (classe === null ? CLASSE_NON_DECLAREE : CLASSES[classe] ?? CLASSE_SANS_LIBELLE);
/** Code tel que la Planche le déclare, à montrer dans les détails quand la classe n'a pas de libellé ; `null` : inutile. */
export const codeClasse = (classe: string | null): string | null => (classe === null || CLASSES[classe] ? null : classe);

/** Un nom du projet entre les guillemets de la langue affichée ; le nom, lui, ne se traduit jamais (`translate="no"`). */
export const entreGuillemets = (nom: string): string => citer(nom);

/** Volume montré dans un texte que la traduction ne relit pas (`translate="no"`) : écrit dans la langue de l'écran. */
const nombre = (v: number, d: number) => nombreEcran(v.toLocaleString(NOMBRES, { minimumFractionDigits: d, maximumFractionDigits: d }));
export const m3 = (v: number): string => `${nombre(v, 3)} m³`;
export const compteOuvrages = (n: number): string => (n > 1 ? `${n.toLocaleString(NOMBRES)} ouvrages` : "1 ouvrage");
export const compteSuperpositions = (n: number): string => (n > 1 ? `${n.toLocaleString(NOMBRES)} superpositions` : "1 superposition");

/** Seuils de la recherche, écrits à l'écran avec son résultat. */
export const seuilsSuperposition = (): string => {
  const S = STUDIO_SUPERPOSITION, pc = (v: number) => (v * 100).toLocaleString(NOMBRES, { maximumFractionDigits: 1 });
  return `Signalé à partir de ${(S.volumeMin * 1000).toLocaleString(NOMBRES)} dm³ communs et de ${pc(S.partMin)} % du plus petit des deux ouvrages ; dit « en entier » à ${pc(S.toleranceEntier)} % près.`;
};
export const nonEvaluees = (n: number): string => (n > 1 ? `Non évalué : ${n.toLocaleString(NOMBRES)} paires d’ouvrages voisins, au-delà du plafond de calcul.` : "Non évalué : 1 paire d’ouvrages voisins, au-delà du plafond de calcul.");

/** Superpositions qui touchent un ouvrage, avec l'autre ouvrage. */
export const superpositionsDe = (q: QuantitesOuvrages, id: string): { autre: string; s: StudioSuperposition }[] =>
  q.superpositions.filter((s) => s.a === id || s.b === id).map((s) => ({ autre: s.a === id ? s.b : s.a, s }));

/** « Superposé en entier » ne se dit que de deux volumes égaux ; sinon, qui contient l'autre, ou le volume commun. */
export function etendueVue(s: StudioSuperposition, volume: number, autre: number): string {
  if (s.etendue === "entier") return "Superposé en entier à";
  if (s.etendue === "partiel") return "Superposé en partie à";
  return volume <= autre ? "Entièrement dans" : "Contient entièrement";
}
