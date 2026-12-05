/**
 * Tables de classification de la Planche — administration (famille F16, lot 4, point 83 validé le 30.11.2026 ; maquette
 * `analyses/familles/F16-BIM/maquettes/f16-lot-4a-administration.png`). Routes réservées à l'administrateur de la
 * plateforme (404 sinon) : la table est jugée d'abord sans rien écrire, puis rangée après accord.
 */
import type { RefusLigneCode } from "@parcours/sandbox-planche-model";
import { apiRequest } from "./api";

export interface TableClassificationAdmin {
  readonly id: string;
  readonly nom: string;
  readonly edition: string;
  readonly source: string;
  readonly fichier: string;
  readonly taille: number;
  readonly empreinte: string;
  readonly importeLe: string;
  readonly codes: number;
}
export interface SaisieTable {
  readonly table: string;
  readonly edition: string;
  readonly source: string;
  readonly fichier: string;
  readonly contenu: string;
}
export interface EssaiTable {
  readonly codes: number;
  readonly niveaux: number;
  readonly refus: readonly RefusLigneCode[];
}

export const classificationsAdminApi = {
  tables: async (): Promise<readonly TableClassificationAdmin[]> => (await apiRequest<{ tables: TableClassificationAdmin[] }>("/admin/addons/classifications")).tables,
  essayer: (s: SaisieTable) => apiRequest<EssaiTable>("/admin/addons/classifications?essai=1", { method: "POST", body: JSON.stringify(s) }),
  importer: (s: SaisieTable) => apiRequest<{ table: TableClassificationAdmin; refus: readonly RefusLigneCode[]; niveaux: number }>("/admin/addons/classifications", { method: "POST", body: JSON.stringify(s) }),
  /** La table et son fichier archivé, octets en base 64. */
  table: (id: string) => apiRequest<TableClassificationAdmin & { contenu: string }>(`/admin/addons/classifications/${encodeURIComponent(id)}`),
};
