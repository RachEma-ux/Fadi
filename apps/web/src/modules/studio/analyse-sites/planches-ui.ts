/** E44 (STU-166) · Les 34 planches de l'interface de Studio 05 (plan, annexe C) et l'écran que chacune décrit. */
import type { Onglet } from "./navigation";

export type VoletPresenter = "modes" | "vues" | "colorgram" | "recit";
export interface PlancheUi { readonly titre: string; readonly onglet: Onglet; readonly famille?: number; readonly volet?: VoletPresenter; readonly raccourcis?: true }

const analyser = (titre: string, famille?: number): PlancheUi => ({ titre, onglet: "analyser", famille });
const presenter = (titre: string, volet?: VoletPresenter): PlancheUi => ({ titre, onglet: "presenter", volet });

/** `famille` : rang de 0 à 15. La planche n'est qu'un renvoi : elle ne dit pas que la capacité est livrée. */
export const PLANCHES: readonly PlancheUi[] = [
  analyser("Le poste de travail commun"),
  { titre: "Cadrer une étude et ses périmètres", onglet: "cadrer" },
  { titre: "Choisir les références GeoData", onglet: "donnees" },
  { titre: "Qualifier une source et ses droits", onglet: "donnees" },
  { titre: "Distinguer état physique et visibilité", onglet: "donnees" },
  analyser("Choisir parmi les seize familles"),
  analyser("Parcellaire et géoréférencement", 1),
  analyser("Terrain, pentes et coupe mesurée", 2),
  analyser("Lire la morphologie du bâti", 3),
  analyser("Usages, végétation et paysage", 4),
  analyser("Ratios et origine des valeurs", 5),
  analyser("Mobilité et isochrones", 6),
  analyser("Équipements et services accessibles", 7),
  analyser("Trajectoires solaires", 8),
  analyser("Ombres, durées et irradiation", 9),
  analyser("Vent et écoulement local", 10),
  analyser("Climat, chaleur et confort", 10),
  analyser("Visibilité, façades et ciel", 10),
  analyser("Bruit et trafic : lire une estimation", 10),
  analyser("Eau et risques naturels", 11),
  analyser("Réglementation et enveloppe conditionnelle", 12),
  analyser("Implantation et Harmonie", 13),
  { titre: "Comparer les scénarios A, B et C", onglet: "comparer" },
  presenter("Choisir un mode de représentation", "modes"),
  presenter("Choisir parmi les neuf vues", "vues"),
  presenter("Éclater les couches et empiler les diagrammes", "vues"),
  presenter("Colorgram : palettes et affectations", "colorgram"),
  presenter("Présenter une séquence et ses preuves", "recit"),
  { titre: "Composer le rapport de site", onglet: "livrer" },
  { titre: "Exporter et préparer une maquette", onglet: "livrer" },
  { titre: "Publier et transmettre une révision", onglet: "livrer" },
  analyser("Suivre calculs, erreurs et révisions"),
  { titre: "Assistance et commandes contrôlées", onglet: "analyser", raccourcis: true },
  presenter("Écrans réduits et accessibilité"),
];

const plat = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr");
/** Recherche sans accents ni casse, sur le numéro, les titres (français et affiché) et l'onglet. */
export function chercherPlanches(requete: string, textes: (p: PlancheUi) => readonly string[]): { readonly numero: string; readonly planche: PlancheUi }[] {
  const mots = plat(requete).split(/\s+/).filter(Boolean);
  return PLANCHES.map((planche, i) => ({ numero: `P${String(i + 1).padStart(2, "0")}`, planche }))
    .filter(({ numero, planche }) => { const cible = plat([numero, ...textes(planche)].join(" ")); return mots.every((m) => cible.includes(m)); });
}
