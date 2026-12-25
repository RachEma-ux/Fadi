/**
 * La feuille composée porte-t-elle le dessin enregistré ? `cleDessin` nomme ce dessin ; la clé d'une composition y ajoute
 * la révision, qui ne change que le cartouche. Une révision confirmée par le serveur ne désactive donc pas « Placer »
 * entre le choix d'une vue et le clic : les cadres, et les places libres qui s'en déduisent, sont les mêmes.
 */
export const compositionAJour = (cleDessin: string, cleComposee: string | null): boolean => cleComposee !== null && cleComposee.startsWith(`${cleDessin}:`);
