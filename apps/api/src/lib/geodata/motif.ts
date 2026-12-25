/**
 * Motif écrit d'un geste d'administration, rogné, ou nul s'il manque. Il contient au moins une lettre ou un chiffre :
 * une suite de signes invisibles se lirait comme un motif vide dans le journal.
 */
export function motifEcrit(m: unknown, min = 10, max = 500): string | null {
  const t = typeof m === "string" ? m.trim() : "";
  if (t.length < min || t.length > max) return null;
  return /[\p{L}\p{N}]/u.test(t) ? t : null;
}
