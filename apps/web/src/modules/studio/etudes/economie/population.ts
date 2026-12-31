/**
 * PLA-151 : reprise d'une population légale publiée par GeoData dans le diagnostic d'une étude. Pur : ni React ni DOM.
 *
 * Une reprise ajoute le territoire, ceux qui le contiennent (sans valeur, pour qu'une somme ne compte pas deux fois les
 * mêmes habitants) et l'indicateur observé avec sa source versionnée. Une estimation n'est jamais reprise ici : elle
 * décrit une cellule, pas un territoire. Une valeur absente reste absente et ne se reprend pas.
 */
import type { DiagnosticTerritorial, Indicateur, Territoire } from "@parcours/domain-model";
import { lireCouverture, NIVEAUX_POPULATION, type JeuPopulation, type NiveauPopulation, type RecherchePopulationRecue, type UnitePopulation } from "@parcours/geodata-model";
import { identifiantLibre } from "./estimation";
import type { SourceVue } from "./donnees-etude";
import { gabarit } from "./gabarit";
import { MESSAGES_POPULATION as M } from "./messages";

const objet = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const texte = (x: unknown): x is string => typeof x === "string" && x.trim() !== "";
const estNiveau = (x: unknown): x is NiveauPopulation => typeof x === "string" && Object.hasOwn(NIVEAUX_POPULATION, x);

/** Lecture tolérante : une unité illisible est écartée, un effectif qui n'est pas un entier positif devient absent. */
export function lireRecherche(x: unknown): RecherchePopulationRecue {
  if (!objet(x) || !Array.isArray(x["jeux"]) || !Array.isArray(x["unites"])) throw new Error("Réponse de population illisible");
  const unites = x["unites"].flatMap((u): UnitePopulation[] => {
    if (!objet(u) || !estNiveau(u["niveau"]) || !texte(u["code"]) || !texte(u["nom"]) || !texte(u["periode"]) || !texte(u["unite"])
      || !texte(u["definition"]) || !texte(u["versionId"]) || !Array.isArray(u["ancetres"])) return [];
    const p = u["population"];
    const connue = typeof p === "number" && Number.isSafeInteger(p) && p >= 0;
    return [{ ...(u as unknown as UnitePopulation), population: connue ? p : null, motifAbsence: connue ? null : (u as unknown as UnitePopulation).motifAbsence ?? "non-evaluee" }];
  });
  return { jeux: x["jeux"] as JeuPopulation[], unites, tronque: x["tronque"] === true, couverture: lireCouverture(x["couverture"]) };
}

/** Source publiée qui porte cette unité ; null si son jeu n'est pas publié. */
export function sourceDeUnite(u: UnitePopulation, jeux: readonly JeuPopulation[]): SourceVue | null {
  const s = jeux.find((j) => j.etat === "publie" && j.source?.id === u.versionId)?.source;
  if (!s) return null;
  return {
    id: s.id, revision: s.revision, titre: s.titre, fournisseur: s.fournisseur, version: s.version, periode: s.periode,
    licence: s.licence, attribution: s.attribution, droits: s.droits, disponible: true, motif: null, usage: null,
  };
}

const idTerritoire = (u: { niveau: NiveauPopulation; code: string }) => `population-${u.niveau}-${u.code}`;

export const dejaReprise = (d: DiagnosticTerritorial, u: UnitePopulation) =>
  d.indicateurs.some((i) => i.territoire === idTerritoire(u) && i.definition === u.definition && i.periode === u.periode);

/** Diagnostic complété par la population d'une unité ; inchangé si elle est absente, déjà reprise ou sans source. */
export function reprendrePopulation(d: DiagnosticTerritorial, u: UnitePopulation, source: SourceVue | null): DiagnosticTerritorial {
  if (u.population === null || source === null || dejaReprise(d, u)) return d;
  const chaine = [u, ...u.ancetres];
  const connus = new Set(d.territoires.map((t) => t.id));
  const ajoutes = chaine.flatMap((t, rang): Territoire[] => {
    if (connus.has(idTerritoire(t))) return [];
    const parent = chaine[rang + 1];
    return [{
      id: idTerritoire(t), nom: t.nom, role: "unite-statistique", decoupage: gabarit(M.decoupage, NIVEAUX_POPULATION[t.niveau], u.periode, t.code),
      ...(parent ? { inclusDans: idTerritoire(parent) } : {}),
    }];
  });
  const indicateur: Indicateur = {
    id: identifiantLibre(d.indicateurs.map((i) => i.id), "i"), definition: u.definition, territoire: idTerritoire(u), periode: u.periode, nature: "effectif",
    valeur: {
      etat: "observee", valeur: u.population, unite: u.unite, periode: u.periode,
      source: { id: source.id, revision: source.revision, ...(source.titre ? { titre: source.titre } : {}) },
    },
  };
  return { ...d, territoires: [...d.territoires, ...ajoutes], indicateurs: [...d.indicateurs, indicateur] };
}
