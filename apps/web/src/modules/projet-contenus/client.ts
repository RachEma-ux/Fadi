/**
 * Contenus du projet : client de `/projects/:id/contenus`. Rien de ce qu'il lit n'est gardé dans le navigateur
 * (`NON_PERSISTED_QUERIES`) : un contenu qu'on ne montre plus ne doit pas y survivre.
 */
import type { ObjetSitue, PublicationPresentation } from "@parcours/sandbox-planche-model";
import { apiRequest } from "../../lib/api";

export const GENRES = ["planche", "carte", "site", "presentation", "etude"] as const;
export type Genre = (typeof GENRES)[number];
export type GenreRattachable = Exclude<Genre, "etude">;

/** Objets de la Planche dont un texte porte des coordonnées, nombres masqués ; donnés à l'auteur seulement. */
export interface ACorriger { readonly objets?: readonly ObjetSitue[]; readonly autres?: number }

export interface Contenu {
  readonly id: string;
  readonly genre: Genre;
  /** Identifiant du contenu chez son auteur ; `null` pour celui d'un autre. */
  readonly cible: string | null;
  readonly nom: string;
  readonly date: string | null;
  /** Couches d'une carte, révision d'une étude, 1 si l'altitude de référence d'un site est déclarée. */
  readonly nombre: number | null;
  readonly mien: boolean;
  /** Nom affiché de l'auteur, pour un contenu montré par un autre ; vide s'il n'en a pas déclaré. */
  readonly auteur: string;
  readonly montre: boolean;
  /** Personnes avec qui l'auteur le partage nommément ; 0 pour un contenu d'un autre. */
  readonly partages: number;
  readonly present: boolean;
  /** Date à laquelle le propriétaire du projet a détaché ce contenu ; `null` sinon. Dite à l'auteur seulement. */
  readonly detacheLe: string | null;
  readonly refus: ({ readonly motif: string; readonly message: string } & ACorriger) | null;
}
export interface ContenusDuProjet {
  readonly role: string;
  readonly membres: number;
  readonly contenus: readonly Contenu[];
  /** Contenus d'autres comptes, non montrés : leur nombre seulement. */
  readonly prives: Readonly<Record<Genre, number>>;
}
export interface Candidat { readonly cible: string; readonly nom: string; readonly date: string | null; readonly nombre: number | null }
export interface ApercuMembre {
  readonly empechement: ({ readonly code: string; readonly message: string } & ACorriger) | null;
  /** Sons laissés de côté : leur format ne se nettoie pas sûrement de ses métadonnées. */
  readonly sonsRetires: readonly string[];
  /** Faces sans groupe retirées avec un terrain éclaté parmi elles. */
  readonly facesRetirees: number;
  readonly situees: readonly { readonly titre: string; readonly km: number | null }[];
  readonly privees: number;
}

export interface MembreDuPartage { readonly compte: string; readonly nom: string; readonly role: string; readonly accordeLe: string | null }
/** À qui l'auteur partage sa carte dans un projet ; `ailleurs` : ses autres projets, `personnes` vaut `null` si tous les membres la voient. */
export interface PartageDeCarte extends Pick<ApercuMembre, "empechement" | "situees" | "privees"> {
  readonly membres: readonly MembreDuPartage[];
  readonly tous: boolean;
  readonly ailleurs: readonly { readonly projet: string; readonly personnes: number | null }[];
}

const racine = (projet: string) => `/projects/${encodeURIComponent(projet)}/contenus`;
const un = (projet: string, id: string) => `${racine(projet)}/${encodeURIComponent(id)}`;

export const lireContenus = (projet: string) => apiRequest<ContenusDuProjet>(racine(projet));
export const lireCandidats = (projet: string, genre: GenreRattachable) => apiRequest<{ candidats: Candidat[] }>(`${racine(projet)}/candidats?genre=${genre}`).then((r) => r.candidats);
export const rattacher = (projet: string, genre: Genre, cible: string) => apiRequest<void>(racine(projet), { method: "POST", body: JSON.stringify({ genre, cible }) });
export const detacher = (projet: string, id: string) => apiRequest<void>(un(projet, id), { method: "DELETE" });
export const lireApercu = (projet: string, id: string) => apiRequest<ApercuMembre>(`${un(projet, id)}/apercu`);
export const montrer = (projet: string, id: string, oui: boolean) => apiRequest<void>(`${un(projet, id)}/montre`, { method: "PUT", body: JSON.stringify({ montre: oui }) });

const partage = (projet: string, compte: string) => `${racine(projet)}/partage/${encodeURIComponent(compte)}`;
export const lirePartage = (projet: string, carte: string) => apiRequest<PartageDeCarte>(`${racine(projet)}/partage?carte=${encodeURIComponent(carte)}`);
export const partagerCarte = (projet: string, carte: string, compte: string) => apiRequest<void>(partage(projet, compte), { method: "PUT", body: JSON.stringify({ carte }) });
export const retirerPartage = (projet: string, carte: string, compte: string) => apiRequest<void>(`${partage(projet, compte)}?carte=${encodeURIComponent(carte)}`, { method: "DELETE" });

export const lireEtat = (projet: string, id: string) => apiRequest<void>(`${un(projet, id)}/etat`).then(() => true);
export const lirePlancheMontree = (projet: string, id: string) => apiRequest<{ nom: string; version: number; modifieLe: string; modele: unknown }>(`${un(projet, id)}/planche`);
export const lireCarteMontree = (projet: string, id: string) => apiRequest<{ nom: string; fragment: string }>(`${un(projet, id)}/carte`);
export const lirePresentationMontree = (projet: string, id: string) => apiRequest<{ nom: string; creeLe: string; publication: PublicationPresentation }>(`${un(projet, id)}/presentation`);
