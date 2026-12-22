/**
 * Contenus du projet : client de `/projects/:id/contenus`. Rien de ce qu'il lit n'est gardé dans le navigateur
 * (`NON_PERSISTED_QUERIES`) : un contenu qu'on ne montre plus ne doit pas y survivre.
 */
import { apiRequest } from "../../lib/api";

export const GENRES = ["planche", "carte", "site", "presentation", "etude"] as const;
export type Genre = (typeof GENRES)[number];
export type GenreRattachable = Exclude<Genre, "etude">;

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
  readonly montre: boolean;
  readonly present: boolean;
}
export interface ContenusDuProjet {
  readonly role: string;
  readonly membres: number;
  readonly contenus: readonly Contenu[];
  /** Contenus d'autres comptes, non montrés : leur nombre seulement. */
  readonly prives: Readonly<Record<Genre, number>>;
}
export interface Candidat { readonly cible: string; readonly nom: string; readonly date: string | null; readonly nombre: number | null }

const racine = (projet: string) => `/projects/${encodeURIComponent(projet)}/contenus`;
const un = (projet: string, id: string) => `${racine(projet)}/${encodeURIComponent(id)}`;

export const lireContenus = (projet: string) => apiRequest<ContenusDuProjet>(racine(projet));
export const lireCandidats = (projet: string, genre: GenreRattachable) => apiRequest<{ candidats: Candidat[] }>(`${racine(projet)}/candidats?genre=${genre}`).then((r) => r.candidats);
export const rattacher = (projet: string, genre: Genre, cible: string) => apiRequest<void>(racine(projet), { method: "POST", body: JSON.stringify({ genre, cible }) });
export const detacher = (projet: string, id: string) => apiRequest<void>(un(projet, id), { method: "DELETE" });
