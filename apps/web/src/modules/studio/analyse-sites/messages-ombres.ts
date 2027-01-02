import type { MotifOmbres } from "./ombres";
import type { MotifVue, Trait } from "./vues-resultat";

export const PERIODES = { instant: "Instant choisi", journee: "Journée type", annee: "Période annuelle" } as const;
export type Periode = keyof typeof PERIODES;

export const MESSAGES_OMBRES = {
  ajouter: "Ajouter un obstacle",
  altitudeRecepteur: "Altitude du récepteur (m)",
  annee: "Tableau de l’année",
  azimut: "Azimut (°)",
  bas: "Altitude du bas (m)",
  cachee: "Course cachée par un obstacle",
  cacheePar: "Soleil caché à cet instant par :",
  douzeMois: "{0} · douze mois",
  dureeSoleil: "Soleil au-dessus de l’horizon plat",
  empreintes: "Empreintes des obstacles, puis du récepteur",
  est: "Vers l’est (m)",
  exposition: "Exposition",
  haut: "Altitude du haut (m)",
  hauteur: "Hauteur (°)",
  exemple: "Jour de l’année montré en exemple :",
  heureLocale: "Heure locale",
  hypotheseObstacles: "Obstacles saisis par vous, non relevés ; terrain supposé plat. Le résultat ne vaut que dans ces conditions.",
  journee: "Tableau de la journée",
  largeur: "Largeur (m)",
  legende: "Légende",
  limite: "Cinquante obstacles au plus.",
  mois: "Mois",
  nom: "Nom",
  nonSaisi: "Non saisi",
  nordEnHaut: "Nord en haut",
  nordOuest: "Mètres depuis la position du site : vers l’est et vers le nord vrai, négatifs vers l’ouest et vers le sud.",
  nordMetres: "Vers le nord (m)",
  obstacle: "Obstacle {0}",
  obstacles: "Obstacles",
  orientation: "Regard vers (° depuis le nord)",
  periode: "Période",
  profondeur: "Profondeur (m)",
  recepteur: "Point récepteur",
  repere: "Repère vertical",
  repereAide: "Le même pour le récepteur et les obstacles, par exemple celui de votre relevé.",
  representation: "Vue du résultat : {0}",
  rotation: "Rotation (° depuis le nord)",
  surAnnee: "sur l’année",
  surJournee: "sur la journée",
  supprimer: "Retirer cet obstacle",
  visible: "Soleil visible",
  visibleInstant: "À cet instant, le soleil est visible depuis le point récepteur.",
  oui: "oui",
  non: "non",
} as const;

export const MOTIFS_OMBRES: Readonly<Record<MotifOmbres, string>> = {
  incomplet: "Non évalué : complétez le repère vertical, le récepteur et chaque obstacle.",
  hauteur: "Non évalué : l’altitude du haut doit dépasser celle du bas.",
  dedans: "Non évalué : le point récepteur est à l’intérieur de cet obstacle.",
};

export const MOTIFS_VUE: Readonly<Record<MotifVue, string>> = {
  obstacles: "Cette vue montre des obstacles : saisissez-en un dans « Ombres et exposition ».",
  soleil: "Cette vue coupe la scène vers le soleil : prenez « Instant choisi » et une heure où il est levé.",
  contour: "Ce contour est plat : cette vue ne montrerait rien de plus.",
  contourPerspective: "Ce contour n’a ni altitude ni point de vue : choisissez Plan 2D ou Axonométrie.",
  valeurs: "Ce résultat est une suite de valeurs, sans géométrie à dessiner : il reste affiché tel quel.",
  profil: "Ce résultat est un profil de terrain : choisissez Coupe ou Plan 2D.",
  champ: "Ce champ est une carte sans altitude : choisissez Plan 2D.",
};

export const LEGENDE: Partial<Record<Trait, string>> = {
  course: "Course du soleil",
  cachee: MESSAGES_OMBRES.cachee,
  soleil: "Soleil à l’instant choisi",
  recepteur: "Point récepteur",
  mur: "Obstacle",
  transparent: "Obstacle",
  coupe: "Obstacle coupé",
  ombre: "Ombre au niveau du récepteur",
};
