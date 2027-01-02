import { z } from "zod";

/**
 * Point récepteur et obstacles d'une étude Studio 05, saisis par la personne pour savoir quand le soleil est caché.
 * Mètres vers l'est et vers le nord vrai depuis la position du site ; altitudes dans un seul repère vertical, nommé par la
 * personne. Un obstacle est un bloc droit : largeur, profondeur, rotation et deux altitudes. Aucune valeur n'est proposée.
 */
export const OBSTACLES_MAX = 50;
const distance = z.number().min(-10_000).max(10_000);
const altitude = z.number().min(-1_000).max(10_000);
const dimension = z.number().positive().max(10_000);

export const ObstacleSolaireSchema = z.strictObject({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  nom: z.string().trim().min(1).max(120),
  /** Centre du bloc. */
  est: distance,
  nord: distance,
  /** Le long de l'est et du nord avant la rotation, comptée en degrés depuis le nord, dans le sens horaire. */
  largeur: dimension,
  profondeur: dimension,
  rotation: z.number().min(0).lt(360),
  bas: altitude,
  haut: altitude,
}).refine(({ bas, haut }) => haut > bas);
export type ObstacleSolaire = z.infer<typeof ObstacleSolaireSchema>;

export const OmbresEtudeSchema = z.strictObject({
  repereVertical: z.string().trim().min(1).max(120),
  recepteur: z.strictObject({ est: distance, nord: distance, altitude }),
  obstacles: z.array(ObstacleSolaireSchema).max(OBSTACLES_MAX)
    .refine(liste => new Set(liste.map(({ id }) => id)).size === liste.length),
});
export type OmbresEtude = z.infer<typeof OmbresEtudeSchema>;
