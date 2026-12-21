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

export const presentationsAdminApi = {
  provenanceNonEvaluee: async (): Promise<readonly PresentationProvenanceNonEvaluee[]> =>
    (await apiRequest<{ presentations: PresentationProvenanceNonEvaluee[] }>("/admin/addons/presentations/provenance")).presentations,
  revoquer: (jeton: string) => apiRequest<unknown>(`/admin/addons/presentations/${encodeURIComponent(jeton)}/revoquer`, { method: "POST", body: "{}" }),
};
