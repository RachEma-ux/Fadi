import type { TraitsExternes } from "@parcours/atelier-model";

/**
 * La feuille composée porte-t-elle le dessin enregistré ? `cleDessin` nomme ce dessin ; la clé d'une composition y ajoute
 * la révision, qui ne change que le cartouche. Une révision confirmée par le serveur ne désactive donc pas « Placer »
 * entre le choix d'une vue et le clic : les cadres, et les places libres qui s'en déduisent, sont les mêmes.
 */
export const compositionAJour = (cleDessin: string, cleComposee: string | null): boolean => cleComposee !== null && cleComposee.startsWith(`${cleDessin}:`);

/** Ce que dessinent les références externes, en une clé courte : un trait changé demande une nouvelle composition. */
export function cleExternes(externes: readonly TraitsExternes[] | undefined): string {
  if (!externes) return "-";
  let h = 2166136261;
  const meler = (texte: string) => { for (let i = 0; i < texte.length; i++) h = Math.imul(h ^ texte.charCodeAt(i), 16777619); };
  for (const { id, traits } of externes) {
    meler(`${id}|${traits ? traits.length : "?"}|`);
    for (const { a, b } of traits ?? []) meler(`${a.x},${a.y},${b.x},${b.y};`);
  }
  return `x${(h >>> 0).toString(36)}`;
}
