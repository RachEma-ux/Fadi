/** Signes sans dessin : Unicode en classe certains comme des lettres (U+3164, U+115F…) ; U+2800 est un braille vide. */
const SANS_DESSIN = /[\p{Default_Ignorable_Code_Point}\u2800]/gu;
/** Accents combinants et signes d'usage privé : gardés dans le texte, ils ne comptent pas comme des caractères lus. */
const NON_COMPTES = /[\p{M}\p{Co}]/gu;
/** Contrôle (la tabulation et les retours à la ligne restent permis), demi-caractère isolé et signes qui retournent le texte. */
const INTERDITS = /[^\P{Cc}\t\n\r]|\p{Cs}|[\u202a-\u202e\u2066-\u2069]/u;

/**
 * Motif écrit d'un geste d'administration, rogné, ou nul s'il manque. La longueur minimale se compte sur ce qui se lit :
 * sans signe invisible, une suite d'espaces valant une espace, avec au moins une lettre ou un chiffre.
 */
export function motifEcrit(m: unknown, min = 10, max = 500): string | null {
  const t = typeof m === "string" ? m.trim() : "";
  if (t.length > max || INTERDITS.test(t)) return null;
  const lisible = t.replace(SANS_DESSIN, "").replace(NON_COMPTES, "").replace(/\s+/g, " ").trim();
  return lisible.length >= min && /[\p{L}\p{N}]/u.test(lisible) ? t : null;
}
