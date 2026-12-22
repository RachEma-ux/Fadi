/**
 * Textes de la section « Statistiques du recensement » (B4). Pur : aucune requête, aucun DOM. Une mesure absente est
 * « Non évaluée », avec sa raison ; elle n'est jamais écrite zéro.
 */
import type { ControleNiveau, StatistiquesTerritoire } from "@parcours/geodata-model";

const NOMBRES = "fr-FR";
const entier = (n: number) => n.toLocaleString(NOMBRES, { maximumFractionDigits: 0 });
/** Une décimale ; une mesure positive trop petite n'est pas arrondie à zéro. */
const decimale = (x: number) => (x > 0 && x < 0.1 ? "moins de 0,1" : x.toLocaleString(NOMBRES, { maximumFractionDigits: 1 }));
/** Français : singulier jusqu'à 1 compris. */
const accorder = (n: number, un: string, plusieurs: string) => `${entier(n)} ${n > 1 ? plusieurs : un}`;
export const habitants = (n: number) => accorder(n, "habitant", "habitants");

const RAISONS_DENSITE = {
  "sans-valeur": "Non évaluée : la population de ce territoire n'est pas publiée.",
  "sans-contour": "Non évaluée : aucun contour utilisable en base pour ce territoire.",
  "contour-incomplet": "Non évaluée : le contour en base ne couvre pas tout le territoire.",
} as const;
const RAISONS_PART = {
  "sans-valeur": "Non évaluée : la population de ce territoire n'est pas publiée.",
  "sans-total": "Non évaluée : le total du pays n'est pas disponible en base.",
  "non-comparable": "Non évaluée : les deux populations ne sont pas comparables.",
} as const;
const RAISONS_EVOLUTION = {
  "un-seul-recensement": "Non évaluée : un seul recensement est en base.",
  "sans-reference": "Non évaluée : aucun recensement antérieur n'est en base pour ce territoire.",
  "non-comparable": "Non évaluée : le recensement antérieur n'est pas comparable.",
  "sans-valeur": "Non évaluée : une des deux populations n'est pas publiée.",
} as const;
export const CONTROLE_ABSENT = "Non évalué : un niveau du recensement manque en base ou ses valeurs sont incohérentes.";

export const texteDensite = ({ densite: d }: StatistiquesTerritoire) =>
  d.mesure.valeur !== null ? `${decimale(d.mesure.valeur)} hab./km²` : RAISONS_DENSITE[d.raison ?? "sans-contour"];
export const textePart = ({ part: d }: StatistiquesTerritoire) =>
  d.mesure.valeur !== null ? `${decimale(d.mesure.valeur)} %` : RAISONS_PART[d.raison ?? "sans-total"];
export function texteEvolution({ evolution: d }: StatistiquesTerritoire): string {
  if (d.mesure.valeur === null || !d.depuis) return RAISONS_EVOLUTION[d.raison ?? "sans-reference"];
  const taux = d.mesure.valeur.toLocaleString(NOMBRES, { maximumFractionDigits: 1, signDisplay: "exceptZero" });
  return `${taux} % par rapport au ${d.depuis}`;
}

/** Résumé d'une ligne, lu sans déplier la section. */
export const resumeStatistiques = (s: StatistiquesTerritoire): string => [
  s.densite.mesure.valeur !== null ? texteDensite(s) : "Densité non évaluée",
  s.part.mesure.valeur !== null ? `${textePart(s)} du pays` : "Part du pays non évaluée",
].join(" · ");

export const NOMS_NIVEAUX = { regions: "Régions", provinces: "Provinces et préfectures", communes: "Communes" } as const;
const SANS_VALEUR = {
  regions: ["région sans valeur", "régions sans valeur"],
  provinces: ["province ou préfecture sans valeur", "provinces ou préfectures sans valeur"],
  communes: ["commune sans valeur", "communes sans valeur"],
} as const;

/** Constat d'un niveau, en morceaux : somme connue, écart au pays, unités sans valeur. */
export function constatNiveau(n: ControleNiveau): string[] {
  if (n.etat === "vide") return ["Aucune unité en base"];
  const [un, plusieurs] = SANS_VALEUR[n.niveau];
  return [
    habitants(n.population),
    n.ecart === 0 ? "égal au total du pays" : `${habitants(Math.abs(n.ecart))} de ${n.ecart > 0 ? "moins" : "plus"} que le pays`,
    ...(n.sansValeur > 0 ? [accorder(n.sansValeur, un, plusieurs)] : []),
  ];
}
