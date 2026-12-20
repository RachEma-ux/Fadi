/** Relectures liées aux deux identités du contexte appelant et à la portée courante de l’échange. */
export interface DroitsReferencesContrat<T> {
  /** Référence résolue avec les droits de l’auteur, ou null si absente ou interdite. */
  readonly auteur: (reference: Readonly<T>) => T | null;
  /** Référence résolue avec les droits du destinataire, ou null si absente ou interdite. */
  readonly destinataire: (reference: Readonly<T>) => T | null;
}

export function referencesReluesAvecDroits<T>(
  references: readonly T[],
  droits: DroitsReferencesContrat<T> | null,
  cle: (reference: T) => string,
): boolean {
  if (!droits) return false;
  return references.every((reference) => {
    const attendue = cle(reference);
    const auteur = droits.auteur(structuredClone(reference));
    if (!auteur || cle(auteur) !== attendue) return false;
    const destinataire = droits.destinataire(structuredClone(reference));
    return !!destinataire && cle(destinataire) === attendue;
  });
}
