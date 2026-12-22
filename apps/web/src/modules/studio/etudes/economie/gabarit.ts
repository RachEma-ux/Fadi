/**
 * Revues B et D #881 : remplit un gabarit « {0} … {1} » en une seule passe. Une valeur saisie (nom, unité, libellé)
 * est insérée telle quelle : ni motif « $& » interprété, ni « {1} » saisi remplacé à son tour par la valeur suivante.
 */
export function gabarit(modele: string, ...valeurs: readonly (string | number)[]): string {
  return modele.replace(/\{(\d+)\}/g, (motif, i: string) => {
    const v = valeurs[Number(i)];
    return v === undefined ? motif : String(v);
  });
}

/** Accord d'un nombre : `une` au singulier, `n` au pluriel. */
export type Accord = { readonly une: string; readonly n: string };
/** En français, 0 et 1 sont au singulier ; en anglais, 1 seulement. */
export const estAuSingulier = (n: number, langue: "fr" | "en") => langue === "fr" ? n < 2 : n === 1;
/** « 1 poste », « 3 postes » : en français, 0 et 1 s'accordent au singulier ; en anglais, 1 seulement. */
export function accorder(c: Accord, n: number, langue: "fr" | "en"): string {
  return gabarit(estAuSingulier(n, langue) ? c.une : c.n, n);
}
