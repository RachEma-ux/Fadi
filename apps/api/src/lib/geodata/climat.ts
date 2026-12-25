import type { Executeur } from "./archive-fichiers.js";
import { bloquerSortie, dossierScientifique, type BesoinScientifique } from "./qualification-scientifique.js";

const pluies: BesoinScientifique = {
  id: "GL-CHIRPS", produit: "Série de précipitations pour les profils climatiques",
  edition: "Série homogène datée et version identifiée sans raccord implicite entre éditions",
  resolution: "Pas temporel du profil et grille native documentés avant interpolation",
  couverture: "Période de référence, masque, lacunes et emprise du profil",
  validation: "Porte Q de validation des cumuls par comparaison aux stations",
};
const observations: BesoinScientifique = {
  id: "MA-DGM", produit: "Observations de température de l’air, humidité et vent",
  edition: "Stations, révisions, périodes et historiques instrumentaux datés",
  resolution: "Fréquence, hauteur des instruments et durée d’intégration",
  couverture: "Implantation des capteurs, continuité, lacunes et représentativité",
  validation: "Validation des séries homogènes, étalonnage et contrôles croisés",
};
const atmosphere: BesoinScientifique = {
  id: "GL-ERA5", produit: "Température de l’air, humidité, vent et rayonnement synchronisés",
  edition: "Variables, niveaux, période et révision définitive de la réanalyse",
  resolution: "Maille native, pas temporel commun et hauteur de référence du vent",
  couverture: "Horodatages alignés, emprise et masques communs des composantes",
  validation: "Porte Q du domaine UTCI, température moyenne radiante et jeux étalons",
};
const surface: BesoinScientifique = {
  id: "GL-ERA5L", produit: "Champs terrestres pour le contrôle des conditions de surface",
  edition: "Édition terrestre datée et variables physiques identifiées",
  resolution: "Pas spatial natif et synchronisation des flux avec les observations",
  couverture: "Masque terrestre et périodes communes avec les stations",
  validation: "Porte Q de représentativité locale et compatibilité des échelles",
};
const scene: BesoinScientifique = {
  id: "GL-LANDSAT", produit: "Scène thermique de surface avec masque de qualité",
  edition: "Identifiant de scène, collection, niveau de traitement et date d’acquisition",
  resolution: "Résolution thermique native et méthode de rééchantillonnage",
  couverture: "Nuages, ombres, zones urbaines et témoin rural comparable à la même date",
  validation: "Porte Q du contraste de surface et des incertitudes de la scène",
};

export const CLE_PLUIE = "chirps-mar-precipitations-2024";

/** Les précipitations archivées restent un contexte documentaire. Pas de
 * conversion d'une température de surface en température de l'air. */
export async function blocagesClimat(ex: Executeur, versionPluie: string | null) {
  const dossier = await dossierScientifique(ex, [pluies, observations, atmosphere, surface, scene].map(b => b.id),
    CLE_PLUIE, versionPluie);
  return {
    contextePluie: dossier.edition,
    profils: bloquerSortie(dossier, "Un cumul annuel ne fournit ni profil temporel ni normale thermique.",
      [pluies, observations]),
    utci: bloquerSortie(dossier, "Entrées thermiques simultanées et domaine de validité UTCI non qualifiés.",
      [observations, atmosphere, surface]),
    ilots: bloquerSortie(dossier, "Aucune comparaison urbaine et rurale validée pour la surface ou l’air.", [
      scene,
      { ...observations, produit: "Mesures simultanées de température de l’air en sites urbain et rural",
        couverture: "Paire de sites comparables, périodes diurnes et nocturnes communes",
        validation: "Porte Q des sites de référence et de la comparaison des températures de l’air" },
    ]),
  };
}
