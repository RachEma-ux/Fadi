/**
 * Écriture des unités de Studio 06. Pur. La donnée reste « m2 », « XTS/m3 » ; l'écran lit « m² », « XTS/m³ ».
 * Un seul endroit pour toute l'étude : tout affichage d'une unité passe par `uniteAffichee`.
 */
const lettre = "[\\p{L}\\p{N}]";
const ECRITES = new RegExp(`(?<!${lettre})(\\p{L}{0,2}m)([23])(?!${lettre})`, "gu");
const LUES = new RegExp(`(?<!${lettre})(\\p{L}{0,2}m)([²³])(?!${lettre})`, "gu");

/** « m2 » se lit « m² », « XTS/m3 » se lit « XTS/m³ » ; toute autre unité est rendue telle qu'elle est enregistrée. */
export const uniteAffichee = (unite: string): string => unite.replace(ECRITES, (_x, m: string, n: string) => m + (n === "2" ? "²" : "³"));

/** Unité saisie, rendue à l'écriture enregistrée : « m² » et « m2 » sont une même unité, jamais deux. */
export const uniteEnregistree = (unite: string): string => unite.replace(LUES, (_x, m: string, n: string) => m + (n === "²" ? "2" : "3"));
