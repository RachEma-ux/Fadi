/**
 * Bibliothèque d'éléments de la Planche — administration (écart 8 de l'audit des extensions, 28.11.2026 ; maquette
 * `analyses/conformite-extensions/bibliotheque/maquette-bib-3-administration.png`). Routes réservées à l'administrateur
 * de la plateforme (404 sinon) : le fichier est jugé d'abord sans rien écrire, puis importé après accord.
 */
import type { ElementBibliotheque, MatiereBibliotheque, RefusLigne, RefusLigneMatiere, RefusLigneTeinte, TeinteNuancier } from "@parcours/sandbox-planche-model";
import { apiRequest } from "./api";

export interface FichierBibliothequeAdmin {
  readonly id: string;
  readonly nom: string;
  readonly taille: number;
  readonly empreinte: string;
  readonly importeLe: string;
  readonly elements: number;
}
export interface VersionPrise {
  readonly id: string;
  readonly version: number;
  readonly motif: "version-existante";
}
export interface EssaiBibliotheque {
  readonly nouveaux: readonly ElementBibliotheque[];
  readonly deja: readonly ElementBibliotheque[];
  readonly refus: readonly RefusLigne[];
  readonly versions: readonly VersionPrise[];
}

/** Octets d'un fichier en base 64, tels quels (aucune conversion de texte). */
export async function enBase64(f: Blob): Promise<string> {
  const octets = new Uint8Array(await f.arrayBuffer());
  let binaire = "";
  for (let i = 0; i < octets.length; i += 0x8000) binaire += String.fromCharCode(...octets.subarray(i, i + 0x8000));
  return btoa(binaire);
}

export const bibliothequeAdminApi = {
  fichiers: async (): Promise<readonly FichierBibliothequeAdmin[]> => (await apiRequest<{ fichiers: FichierBibliothequeAdmin[] }>("/admin/addons/bibliotheque/fichiers")).fichiers,
  essayer: (nom: string, contenu: string) => apiRequest<EssaiBibliotheque>("/admin/addons/bibliotheque?essai=1", { method: "POST", body: JSON.stringify({ nom, contenu }) }),
  importer: (nom: string, contenu: string) => apiRequest<{ fichier: FichierBibliothequeAdmin; ajoutes: number; deja: number }>("/admin/addons/bibliotheque", { method: "POST", body: JSON.stringify({ nom, contenu }) }),
  /** Le fichier archivé, octets en base 64. */
  fichier: (id: string) => apiRequest<FichierBibliothequeAdmin & { contenu: string }>(`/admin/addons/bibliotheque/fichiers/${encodeURIComponent(id)}`),
};

/** Motif d'un fichier refusé en entier (`invalid_file`), ou `null` si l'erreur est d'une autre nature. */
export function refusFichier(err: unknown): { readonly motif: string; readonly detail: string } | null {
  const corps = (err as { body?: unknown } | null)?.body as { error?: unknown; motif?: unknown; detail?: unknown } | null | undefined;
  return corps && corps.error === "invalid_file" && typeof corps.motif === "string" ? { motif: corps.motif, detail: typeof corps.detail === "string" ? corps.detail : "" } : null;
}

// --- Bibliothèque de matières (F12, lot 2 ; maquette `analyses/familles/F12-Matieres/maquettes/f12-lot2b-administration.png`) ---

export interface FichierMatieresAdmin {
  readonly id: string;
  readonly nom: string;
  readonly taille: number;
  readonly empreinte: string;
  readonly importeLe: string;
  readonly matieres: number;
}
/** (F12, lot 5a) Image jointe au fichier de matières : nom tel qu'écrit dans la colonne `image`, octets en base 64. */
export interface ImageJointe {
  readonly nom: string;
  readonly contenu: string;
}
export interface EssaiMatieres {
  readonly nouvelles: readonly MatiereBibliotheque[];
  readonly deja: readonly MatiereBibliotheque[];
  readonly refus: readonly RefusLigneMatiere[];
  readonly versions: readonly VersionPrise[];
}

export const matieresAdminApi = {
  fichiers: async (): Promise<readonly FichierMatieresAdmin[]> => (await apiRequest<{ fichiers: FichierMatieresAdmin[] }>("/admin/addons/bibliotheque-matieres/fichiers")).fichiers,
  /** (F12, lot 5a) `images` : images PNG ou JPEG nommées par la colonne `image` du fichier, envoyées avec lui. */
  essayer: (nom: string, contenu: string, images: readonly ImageJointe[] = []) => apiRequest<EssaiMatieres>("/admin/addons/bibliotheque-matieres?essai=1", { method: "POST", body: JSON.stringify({ nom, contenu, ...(images.length ? { images } : {}) }) }),
  importer: (nom: string, contenu: string, images: readonly ImageJointe[] = []) => apiRequest<{ fichier: FichierMatieresAdmin; ajoutees: number; deja: number }>("/admin/addons/bibliotheque-matieres", { method: "POST", body: JSON.stringify({ nom, contenu, ...(images.length ? { images } : {}) }) }),
};

// --- Nuanciers (F12, lot 3 ; maquette `analyses/familles/F12-Matieres/maquettes/f12-lot3d-administration.png`) ---

export interface FichierNuancierAdmin {
  readonly id: string;
  readonly nom: string;
  readonly taille: number;
  readonly empreinte: string;
  readonly importeLe: string;
  readonly teintes: number;
  readonly nuanciers: readonly string[];
}
export interface EssaiNuancier {
  readonly nouvelles: readonly TeinteNuancier[];
  readonly deja: readonly TeinteNuancier[];
  readonly refus: readonly RefusLigneTeinte[];
  readonly versions: readonly { readonly nuancier: string; readonly code: string; readonly version: number; readonly motif: "version-existante" }[];
}

export const nuanciersAdminApi = {
  fichiers: async (): Promise<readonly FichierNuancierAdmin[]> => (await apiRequest<{ fichiers: FichierNuancierAdmin[] }>("/admin/addons/nuanciers/fichiers")).fichiers,
  essayer: (nom: string, contenu: string) => apiRequest<EssaiNuancier>("/admin/addons/nuanciers?essai=1", { method: "POST", body: JSON.stringify({ nom, contenu }) }),
  importer: (nom: string, contenu: string) => apiRequest<{ fichier: FichierNuancierAdmin; ajoutees: number; deja: number }>("/admin/addons/nuanciers", { method: "POST", body: JSON.stringify({ nom, contenu }) }),
};
