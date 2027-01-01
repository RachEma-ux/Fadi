export const onglets = {
  "globe-map": "Globe-Map",
  cadrer: "Cadrer",
  donnees: "Données",
  analyser: "Analyser",
  comparer: "Comparer",
  presenter: "Présenter",
  livrer: "Livrer",
} as const;
export type Onglet = keyof typeof onglets;
export function estOnglet(valeur: string): valeur is Onglet {
  return Object.hasOwn(onglets, valeur);
}
/** `/studio/analyse-sites?onglet=cadrer&etude=<id>` : étude enregistrée à ouvrir à l'arrivée. */
export const PARAMETRE_ETUDE = "etude";
export function adresseAnalyse(onglet: Onglet = "globe-map") {
  return onglet === "globe-map"
    ? "/studio/analyse-sites"
    : "/studio/analyse-sites?onglet=" + onglet;
}
