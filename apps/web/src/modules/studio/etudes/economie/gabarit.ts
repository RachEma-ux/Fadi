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
