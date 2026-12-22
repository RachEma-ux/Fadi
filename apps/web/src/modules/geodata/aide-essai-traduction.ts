/**
 * Aide d'essai : textes d'un écran dont la traduction anglaise manque ou s'arrête à moitié (« Owner de publication »).
 * Un texte non traduit est rendu tel quel ; un texte à moitié traduit garde un mot-outil français.
 */
const MOTS_FRANCAIS = /(?<![\p{L}\p{N}-])(?:de|du|des|le|la|les|un|une|et|ou|au|aux|par|pour|sur|avec|dans|sans|est|sont|ne|pas|ce|cette|ces|qui|que|donnez|[dlnsqc]['’](?=\p{L}))(?![\p{L}\p{N}])/iu;

export const traductionsIncompletes = (traduire: (t: string) => string, textes: readonly string[]): string[] =>
  textes.filter((t) => { const anglais = traduire(t); return anglais === t || MOTS_FRANCAIS.test(anglais); }).map((t) => `${t} → ${traduire(t)}`);
