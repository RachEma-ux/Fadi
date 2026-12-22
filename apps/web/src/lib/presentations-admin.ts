/**
 * Liens de présentation de provenance non évaluée — administration (P.118 bis, arbitrage du coordinateur sur la revue
 * B). Routes réservées à l'administrateur de la plateforme (404 sinon) : la liste, puis la révocation d'un lien à la main.
 */
import { apiRequest } from "./api";

export interface PresentationProvenanceNonEvaluee {
  readonly jeton: string;
  readonly nom: string;
  readonly creeLe: string;
  readonly echeance: string | null;
  readonly taille: number;
  readonly compte: { readonly id: string; readonly nom: string | null; readonly adresse: string };
}

/** Liste lue : au plus `limite` liens ; `tronquee` dit qu'il en reste d'autres, non affichés (revue de B). */
export interface ListeProvenanceNonEvaluee {
  readonly presentations: readonly PresentationProvenanceNonEvaluee[];
  readonly tronquee: boolean;
  readonly limite: number;
}

export const presentationsAdminApi = {
  provenanceNonEvaluee: (): Promise<ListeProvenanceNonEvaluee> =>
    apiRequest<ListeProvenanceNonEvaluee>("/admin/addons/presentations/provenance"),
  revoquer: (jeton: string) => apiRequest<unknown>(`/admin/addons/presentations/${encodeURIComponent(jeton)}/revoquer`, { method: "POST", body: "{}" }),
};
