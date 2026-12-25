import { LANGUE } from "../../../lib/i18n";

/** Étape Cadrer en anglais : « Frame ». Le dictionnaire commun traduit « Cadrer » par « Fit », le bouton de la Planche. */
export const LIBELLE_CADRER = LANGUE === "en" ? "Frame" : "Cadrer";
export const onglets = {
  "globe-map": "Globe-Map",
  cadrer: LIBELLE_CADRER,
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
export function adresseAnalyse(onglet: Onglet = "globe-map") {
  return onglet === "globe-map"
    ? "/studio/analyse-sites"
    : "/studio/analyse-sites?onglet=" + onglet;
}
