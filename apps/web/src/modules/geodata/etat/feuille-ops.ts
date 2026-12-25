/**
 * Feuille glissante de la fiche au téléphone (GWS-477) : trois hauteurs, et le choix de celle où la feuille se pose quand
 * le doigt la lâche. Pur : les mesures viennent du composant.
 */
export const CRANS_FEUILLE = ["apercu", "moitie", "pleine"] as const;
export type CranFeuille = (typeof CRANS_FEUILLE)[number];

/** Part de la hauteur disponible (au-dessus de la barre du bas). */
export const PARTS_FEUILLE: Readonly<Record<CranFeuille, number>> = { apercu: 0.3, moitie: 0.66, pleine: 1 };
export const LIBELLES_FEUILLE: Readonly<Record<CranFeuille, string>> = {
  apercu: "Hauteur de la fiche : aperçu", moitie: "Hauteur de la fiche : moitié", pleine: "Hauteur de la fiche : plein écran",
};

/** Geste vif, en part de hauteur par seconde : au-delà, la feuille suit le sens du geste. */
export const VITESSE_FEUILLE = 0.8;

export function cranVoisin(c: CranFeuille, sens: 1 | -1): CranFeuille {
  return CRANS_FEUILLE[Math.min(CRANS_FEUILLE.length - 1, Math.max(0, CRANS_FEUILLE.indexOf(c) + sens))]!;
}

/** Toucher la poignée : hauteur suivante, puis retour à l'aperçu depuis le plein écran. */
export const cranAuToucher = (c: CranFeuille): CranFeuille => (c === "pleine" ? "apercu" : cranVoisin(c, 1));

/** Où se pose la feuille lâchée à `part`, avec une vitesse positive vers le haut. */
export function cranALacher(part: number, vitesse: number): CranFeuille {
  const parPart = [...CRANS_FEUILLE];
  if (vitesse > VITESSE_FEUILLE) return parPart.find((c) => PARTS_FEUILLE[c] > part) ?? "pleine";
  if (vitesse < -VITESSE_FEUILLE) return parPart.reverse().find((c) => PARTS_FEUILLE[c] < part) ?? "apercu";
  return parPart.reduce((a, b) => (Math.abs(PARTS_FEUILLE[b] - part) < Math.abs(PARTS_FEUILLE[a] - part) ? b : a));
}

export const bornerPart = (part: number): number => Math.min(PARTS_FEUILLE.pleine, Math.max(PARTS_FEUILLE.apercu, part));
