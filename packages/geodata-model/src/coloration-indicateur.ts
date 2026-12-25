import { classer, COULEUR_ABSENTE, legende, type EntreeLegende } from "./classification.js";
import { classesDuReglage, type ReglageClasses } from "./reglage-classes.js";
import type { ValeurIndicateur } from "./valeurs.js";
import { formatNombre, type LangueNombres } from "./mesures.js";
import type { ClassificationLue } from "./legende-lue.js";

/** Décimales des seuils : aucune à partir de 100, deux sinon, davantage si deux nombres voisins se liraient pareil. */
export function decimalesSeuils(seuils: readonly number[], presentes: readonly number[]): number {
  let d = seuils.every((s) => Math.abs(s) >= 100) ? 0 : 2;
  const min = presentes.reduce((m, x) => Math.min(m, x), Infinity), max = presentes.reduce((m, x) => Math.max(m, x), -Infinity);
  const nombres = [...new Set([...(min < max ? [min, max] : []), ...seuils])];
  while (d < 8 && new Set(nombres.map((x) => x.toFixed(d))).size < nombres.length) d++;
  return d;
}

/**
 * Coloration d'une couche selon l'indicateur actif (D-GD-55, levée partielle de D-GD-32 à la demande du maître d'ouvrage,
 * comme la carte « Prix Quartier » de FeenWay) : classes des valeurs **lues en base** (jamais estimées),
 * selon le réglage de la couche (D-GD-62 ; à défaut 5 quantiles, jaune à rouge), couleur grise pour une valeur absente (jamais zéro). Renvoie la couleur de chaque
 * code et les entrées de légende (bornes, effectifs) ; null si moins de deux valeurs présentes.
 */
export function colorationIndicateur(vs: ReadonlyMap<string, ValeurIndicateur>, unite: string | null, indicateurId = "", reglage?: ReglageClasses, langue: LangueNombres = "fr"): {
  couleurs: Map<string, string>; entrees: EntreeLegende[];
  /** P9 (champs additifs) : classification nommée (méthode, nombre effectif, palette) et classe de chaque code (L5). */
  classification: ClassificationLue; classeDe: Map<string, number | "absente">;
} | null {
  const liste = [...vs.values()];
  const classes = classesDuReglage(liste, indicateurId, reglage);
  if (!classes) return null;
  const { seuils, couleurs } = classes;
  const m = new Map<string, string>();
  const classeDe = new Map<string, number | "absente">();
  for (const [code, v] of vs) {
    const k = classer(v, seuils);
    classeDe.set(code, k);
    m.set(code, k === "absente" ? COULEUR_ABSENTE : couleurs[k]!);
  }
  const decimales = decimalesSeuils(seuils, []);
  const format = (x: number) => `${formatNombre(x, reglage ? decimales : Math.abs(x) >= 100 ? 0 : 2, langue)}${unite ? ` ${unite}` : ""}`;
  return {
    couleurs: m, entrees: legende(liste, seuils, couleurs, format).filter((e) => e.classe !== "absente" || e.effectif > 0),
    classification: { methode: classes.methode, classes: seuils.length + 1, palette: classes.palette, ...(classes.personnalisees ? { personnalisees: true as const } : {}), decision: reglage ? "D-GD-62" : "D-GD-55" }, classeDe,
  };
}
