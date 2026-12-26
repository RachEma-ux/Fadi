/** Relevé des caractères employés comme icônes dans le code de l'Atelier (réservé à l'essai `icones.test.ts`). */

/** Flèches : permises dans une phrase (« 3 → 4 », « ↑ ou Z »), refusées seules, en tête ou en fin de libellé. */
const FLECHE = "[\\u2190-\\u21FF\\u27F0-\\u27FF\\u2900-\\u297F\\u2B00-\\u2B11]";
/** Tout le reste des symboles : refusé partout, sauf ceux qui s'écrivent dans un texte (⌘, ⏎, ⌀, ✓, et □, le préfixe d'une cote de carré). */
const SYMBOLE = /(?![⌘⏎⌀✓□])[\u2139\u2217\u229E\u22A0-\u22BF\u2300-\u23FF\u2460-\u24FF\u2500-\u27BF\u2800-\u28FF\u2980-\u29FF\u2B12-\u2BFF\u{1F300}-\u{1FAFF}]/gu;
const SEULS = [
  new RegExp(`(["'\`>]|^)\\s*${FLECHE}+\\s*(["'\`<]|$)`, "gu"), // seule dans une chaîne, une balise ou une ligne
  new RegExp(`^${FLECHE}\\s+\\p{L}`, "gu"), // en tête d'une ligne de texte
  new RegExp(`^[^"'\`]*[\\p{L}\\d}]\\s+${FLECHE}$`, "gu"), // en fin d'une ligne de texte
  /["'`>][×»«]["'`<]/gu, // fermeture ou repli
];

export function compterSymboles(texte: string): number {
  const code = texte.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "");
  let n = [...code.matchAll(SYMBOLE)].length;
  for (const ligne of code.split("\n")) for (const r of SEULS) n += [...ligne.trim().matchAll(r)].length;
  return n;
}

/** Symboles qui restent dans la Planche de l'Atelier (second lot). Un compte ne peut que baisser. */
export const SYMBOLES_PLANCHE: Readonly<Record<string, number>> = {
  "nouveau/planche/BarreOutilsFlottante.tsx": 2,
  "nouveau/planche/BoutonOutils.tsx": 12,
  "nouveau/planche/Planche.tsx": 33,
  "nouveau/planche/barres-outils.ts": 3,
  "nouveau/planche/commandes-objets.ts": 20,
  "nouveau/planche/menu-planche.tsx": 1,
  "nouveau/planche/outils-planche.ts": 38,
  "nouveau/planche/panneau-debit.tsx": 2,
  "nouveau/planche/panneaux-objets.tsx": 14,
};
