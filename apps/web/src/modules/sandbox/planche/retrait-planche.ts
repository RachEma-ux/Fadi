/**
 * Fin d'une Planche retirée de l'appareil : retrait du serveur à la version connue, puis révocation de ses liens de
 * présentation (P.118 bis, revue B). Même fin pour « Supprimer » et pour un brouillon appliqué ou abandonné (relecture
 * du 25.12.2026 : un lien publié depuis un brouillon ne reste jamais ouvert sans le dire).
 * - `confirme` : le serveur a retiré la Planche (204, ou 404 déjà absente) et révoqué ses liens ;
 * - `presente` : 409 planche_presente, la Planche est sur le serveur (enregistrée ailleurs), ses liens restent actifs ;
 * - `sans-serveur` : pas de réponse confirmée, les liens peuvent rester actifs.
 */
export type IssueRetrait = "confirme" | "presente" | "sans-serveur";

export interface ActeursRetrait {
  /** Oublie la Planche dans la synchronisation ; rend la version connue du serveur (0 : jamais reçue). */
  readonly oublier: (id: string) => Promise<number>;
  readonly retirerServeur: (id: string, version: number) => Promise<boolean>;
  readonly revoquerLiens: (id: string) => Promise<unknown>;
  /** Le refus 409 planche_presente de la révocation. */
  readonly estPresente: (e: unknown) => boolean;
}

export async function retirerPlancheEtSesLiens(id: string, a: ActeursRetrait): Promise<IssueRetrait> {
  const versionServeur = await a.oublier(id);
  // Après un retrait du serveur, la révocation par l'identifiant passe aussi : elle consigne le retrait et couvre une
  // Planche que le serveur n'avait plus. Une Planche jamais reçue fait révoquer les siens ici (refusé, sans effet, si
  // une Planche du même identifiant y est).
  const revoquer = () => a.revoquerLiens(id).then(() => "confirme" as const, (e: unknown) => (a.estPresente(e) ? "presente" as const : "sans-serveur" as const));
  return versionServeur > 0
    ? a.retirerServeur(id, versionServeur).then((ok) => (ok ? revoquer() : "sans-serveur" as const), () => "sans-serveur" as const)
    : revoquer();
}
