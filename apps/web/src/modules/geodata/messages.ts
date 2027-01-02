/** Libellés GeoData de la création d’une zone et de la place d’un site, traduits par le dictionnaire. */
export const MESSAGES_ZONE = {
  estOuest: "Côté est-ouest en mètres",
  nordSud: "Côté nord-sud en mètres",
  apercu: "Aperçu sur la carte, non enregistré.",
  voir: "Voir sur la carte",
  surface: (surface: string) => `Surface indicative : ${surface}`,
  rayonLu: (rayon: string) => `cercle, rayon ${rayon}`,
  cotesLues: (estOuest: string, nordSud: string) => `rectangle, ${estOuest} est-ouest par ${nordSud} nord-sud`,
} as const;

export const MESSAGES_PLACE_SITE = {
  echec: "Place des sites par rapport à vos zones d'étude : non évaluée.",
  reessayer: "Réessayer",
  sansZone: "Aucune zone d'étude à laquelle comparer ce site.",
  dedans: (nom: string) => `Dans la zone «\u00a0${nom}\u00a0».`,
  hors: (nom: string, distance: string) => `Hors de vos zones d'étude ; la plus proche est «\u00a0${nom}\u00a0», à ${distance}.`,
  partiel: (nom: string, part: string, autresZones: boolean) =>
    `En partie hors de la zone «\u00a0${nom}\u00a0» : ${part} % de sa surface en dehors${autresZones ? ", mais dans vos autres zones" : ""}.`,
  distanceSousMetre: "moins de 1 m",
  partSousUn: "moins de 1",
  partSuperieure: "plus de 99",
} as const;
