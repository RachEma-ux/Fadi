/**
 * Nom saisi par l'utilisateur, montré tel quel (`translate="no"`). Un nom masqué par le serveur (« Nom non montré »,
 * lecteur sans droit d'export) ou retiré à l'impression (« Nom non imprimé ») n'est pas un nom saisi : c'est un texte
 * d'interface, que le traducteur doit convertir (contre-revue du 22.12.2026, P3).
 */
export const NOM_NON_MONTRE = "Nom non montré";
export const NOM_NON_IMPRIME = "Nom non imprimé";

export function translateNomSaisi(nom: string): "no" | undefined {
  return nom === NOM_NON_MONTRE || nom === NOM_NON_IMPRIME ? undefined : "no";
}
