/** Texte d'une source rendu tel quel, ou `null` s'il est absent ou fait seulement d'espaces : l'écran dit alors qu'il manque. */
export const texteDocumente = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
