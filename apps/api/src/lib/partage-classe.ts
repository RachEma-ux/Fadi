/**
 * Interrupteur du partage des estimatifs du métré classé (F11.4). Fermé : l'aperçu se calcule, rien ne se publie. Il
 * s'ouvre ici, dans un commit à part, après la relecture de sécurité ; aucune variable d'environnement ne l'ouvre.
 */
export const partageClasseOuvert = (): boolean => false;
