/**
 * Exigences BIM de la Planche — administration (famille F16, lot 5, point 87 validé le 30.11.2026 ; maquette
 * `analyses/familles/F16-BIM/maquettes/f16-lot-5a-administration.png`). Routes réservées à l'administrateur de la
 * plateforme (404 sinon) : l'ensemble est jugé d'abord sans rien écrire, puis rangé après accord.
 */
import type { RefusLigneExigence } from "@parcours/sandbox-planche-model";
import { apiRequest } from "./api";

export interface EnsembleExigencesAdmin {
  readonly id: string;
  readonly nom: string;
  readonly edition: string;
  readonly source: string;
  readonly fichier: string;
  readonly taille: number;
  readonly empreinte: string;
  readonly importeLe: string;
  readonly exigences: number;
}
export interface SaisieEnsemble {
  readonly ensemble: string;
  readonly edition: string;
  readonly source: string;
  readonly fichier: string;
  readonly contenu: string;
}
export interface EssaiEnsemble {
  readonly exigences: number;
  readonly classes: number;
  readonly refus: readonly RefusLigneExigence[];
}

export const exigencesAdminApi = {
  ensembles: async (): Promise<readonly EnsembleExigencesAdmin[]> => (await apiRequest<{ ensembles: EnsembleExigencesAdmin[] }>("/admin/addons/exigences")).ensembles,
  essayer: (s: SaisieEnsemble) => apiRequest<EssaiEnsemble>("/admin/addons/exigences?essai=1", { method: "POST", body: JSON.stringify(s) }),
  importer: (s: SaisieEnsemble) => apiRequest<{ ensemble: EnsembleExigencesAdmin; refus: readonly RefusLigneExigence[] }>("/admin/addons/exigences", { method: "POST", body: JSON.stringify(s) }),
  /** L'ensemble et son fichier archivé, octets en base 64. */
  ensemble: (id: string) => apiRequest<EnsembleExigencesAdmin & { contenu: string }>(`/admin/addons/exigences/${encodeURIComponent(id)}`),
};
