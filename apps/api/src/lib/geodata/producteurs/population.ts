/**
 * Fiches « population » et « densité » : valeurs du recensement publié, à la commune entière. La densité reprend le calcul
 * territorial commun, qui refuse une commune au contour incomplet.
 */
import { rubrique, type ResultatAnalyse, type RubriqueAnalyse } from "@parcours/geodata-model";
import { statistiqueTerritoriale } from "../statistiques-territoriales.js";
import { communesDeLaZone, motifAbsence } from "./communes.js";
import { ferme, type Declaration, type Producteur } from "./contrat.js";

const POPULATION = { analyse: "population", methode: { id: "recensement-population-commune", version: "1" }, droits: ["calcul", "stockage"] } as const satisfies Declaration;
const DENSITE = { analyse: "densité", methode: { id: "geodata.densite-km2", version: "1" }, droits: ["calcul", "stockage"] } as const satisfies Declaration;

export const population: Producteur = { ...POPULATION, lire: async (l) => {
  const lues = await communesDeLaZone(l);
  if (typeof lues === "string") return ferme(POPULATION.analyse, lues);
  return { ...ferme(POPULATION.analyse, ""), methode: POPULATION.methode, portee: lues.portee, rubriques: lues.communes.map((c) => ({
    ...rubrique("population-legale", c.population, "personnes", [lues.source], motifAbsence(c.absence)), lieu: c.nom })) };
} };

export const densite: Producteur = { ...DENSITE, lire: async (l): Promise<ResultatAnalyse> => {
  const lues = await communesDeLaZone(l);
  if (typeof lues === "string") return ferme(DENSITE.analyse, lues);
  const rubriques: RubriqueAnalyse[] = [];
  for (const c of lues.communes) {
    // Édition commune seulement : aucun espace n'est nommé.
    const r = await statistiqueTerritoriale(l.ex, "", { operation: "densite-km2", zone: { ...lues.epingle, code: c.code } });
    const incoherente = r !== null && r.entrees[0]?.empreinte !== lues.source.empreinte;
    const valeur = r === null || incoherente ? null : r.mesure.valeur;
    rubriques.push({ ...rubrique("densite-population", valeur, r?.unite ?? null, [lues.source], motifAbsence(r?.mesure.motifAbsence ?? null)), lieu: c.nom });
  }
  return { ...ferme(DENSITE.analyse, ""), methode: DENSITE.methode, portee: lues.portee, rubriques };
} };
