/**
 * Ouvrages venus de la Planche (IP-4a) : libellés partagés par leur fiche, les quantités et le CSV. La classe affichée est
 * celle que la Planche déclare ; sans déclaration, « Classe non déclarée », jamais une classe proposée d'après le nom. Pur.
 */
import { STUDIO_SUPERPOSITION, type QuantitesOuvrages, type StudioSuperposition } from "@parcours/atelier-model";
import { LOCALE } from "../../../lib/i18n";

const CLASSES: Readonly<Record<string, string>> = {
  IfcRailing: "Garde-corps", IfcCovering: "Revêtement", IfcPlate: "Panneau", IfcMember: "Élément linéaire", IfcBuildingElementProxy: "Objet générique", IfcColumn: "Poteau", IfcBeam: "Poutre",
  IfcFooting: "Fondation", IfcSlab: "Dalle", IfcWall: "Mur", IfcRoof: "Toiture", IfcStair: "Escalier", IfcRamp: "Rampe", IfcCurtainWall: "Façade rideau",
};
export const CLASSE_NON_DECLAREE = "Classe non déclarée";
/** Une classe sans libellé reste écrite telle que déclarée (« IfcTransportElement »). */
export const libelleClasse = (classe: string | null): string => (classe === null ? CLASSE_NON_DECLAREE : CLASSES[classe] ?? classe);

const nombre = (v: number, d: number) => v.toLocaleString(LOCALE, { minimumFractionDigits: d, maximumFractionDigits: d });
export const m3 = (v: number): string => `${nombre(v, 3)} m³`;
export const compteOuvrages = (n: number): string => (n > 1 ? `${n.toLocaleString(LOCALE)} ouvrages` : "1 ouvrage");
export const compteSuperpositions = (n: number): string => (n > 1 ? `${n.toLocaleString(LOCALE)} superpositions` : "1 superposition");

/** Seuils de la recherche, écrits à l'écran avec son résultat. */
export const seuilsSuperposition = (): string => {
  const S = STUDIO_SUPERPOSITION, pc = (v: number) => (v * 100).toLocaleString(LOCALE, { maximumFractionDigits: 1 });
  return `Signalé à partir de ${(S.volumeMin * 1000).toLocaleString(LOCALE)} dm³ communs et de ${pc(S.partMin)} % du plus petit des deux ouvrages ; dit « en entier » à ${pc(S.toleranceEntier)} % près.`;
};
export const nonEvaluees = (n: number): string => (n > 1 ? `Non évalué : ${n.toLocaleString(LOCALE)} paires d’ouvrages voisins, au-delà du plafond de calcul.` : "Non évalué : 1 paire d’ouvrages voisins, au-delà du plafond de calcul.");

/** Superpositions qui touchent un ouvrage, avec l'autre ouvrage. */
export const superpositionsDe = (q: QuantitesOuvrages, id: string): { autre: string; s: StudioSuperposition }[] =>
  q.superpositions.filter((s) => s.a === id || s.b === id).map((s) => ({ autre: s.a === id ? s.b : s.a, s }));

/** « Superposé en entier » ne se dit que de deux volumes égaux ; sinon, qui contient l'autre, ou le volume commun. */
export function etendueVue(s: StudioSuperposition, volume: number, autre: number): string {
  if (s.etendue === "entier") return "Superposé en entier à";
  if (s.etendue === "partiel") return "Superposé en partie à";
  return volume <= autre ? "Entièrement dans" : "Contient entièrement";
}
