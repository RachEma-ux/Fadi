/**
 * Fournisseurs de fonds de carte de la plateforme (T11-6) : client de `/admin/fournisseurs-carte` (T11-2). Aucune valeur
 * de secret n'est jamais relue : la clé saisie part dans le corps d'un PUT, puis la page l'oublie.
 * Revue de A (P1) : deux natures, selon le mode : la clé serveur (`cle-api`, relais) et le jeton navigateur
 * (`jeton-navigateur`, clé dérivée), posé seulement avec la confirmation de sa restriction d'origine.
 */
import { request } from "./api";

export type ModeFournisseur = "relais" | "cle-derivee";
export type NatureCle = "cle-api" | "jeton-navigateur";
export interface StyleCarte { id: string; libelle: string; modele: string }
export interface ConditionsFournisseur { relaisAutorise: boolean; exportAutorise: boolean; reference: string | null; justification: string | null }
export interface FicheFournisseur {
  id: string; nom: string; type: "maptiler" | "xyz"; mode: ModeFournisseur; actif: boolean; styles: StyleCarte[]; attribution: string;
  zoomMax: number | null; conditions: ConditionsFournisseur; revision: number; creeLe: string; modifieLe: string;
  secrets: { nature: NatureCle; present: boolean; poseLe: string | null; origineConfirmee: boolean }[]; natureCle: NatureCle;
  cleRequise: boolean; utilisable: boolean;
}
export type SaisieFournisseur = Omit<FicheFournisseur, "revision" | "creeLe" | "modifieLe" | "secrets" | "natureCle" | "cleRequise" | "utilisable">;
export type ResultatEssai = "valide" | "absente" | "refusee" | "interdite" | "invalide" | "indisponible" | "cle-absente" | "modele-non-admis";

const BASE = "/admin/fournisseurs-carte";
const id = (x: string) => encodeURIComponent(x);

export const fournisseursCarteApi = {
  lister: () => request<{ fournisseurs: FicheFournisseur[] }>(BASE),
  creer: (s: SaisieFournisseur) => request<{ fournisseur: FicheFournisseur }>(BASE, { method: "POST", body: JSON.stringify(s) }),
  remplacer: (s: SaisieFournisseur, revision: number) => request<{ fournisseur: FicheFournisseur }>(`${BASE}/${id(s.id)}`, { method: "PUT", body: JSON.stringify({ ...s, revision }) }),
  supprimer: (f: string) => request<void>(`${BASE}/${id(f)}`, { method: "DELETE" }),
  poserCle: (f: string, nature: NatureCle, valeur: string, origineRestreinte: boolean) =>
    request<void>(`${BASE}/${id(f)}/secrets/${nature}`, { method: "PUT", body: JSON.stringify(nature === "jeton-navigateur" ? { valeur, origineRestreinte } : { valeur }) }),
  retirerCle: (f: string, nature: NatureCle) => request<void>(`${BASE}/${id(f)}/secrets/${nature}`, { method: "DELETE" }),
  essayer: (f: string) => request<{ resultat: ResultatEssai }>(`${BASE}/${id(f)}/essai`, { method: "POST" }),
};

/** Texte du résultat d'un essai (une tuile 0/0/0 du premier style), sans détail amont. */
export const TEXTE_ESSAI: Record<ResultatEssai, string> = {
  valide: "tuile reçue.",
  absente: "le fournisseur n’a pas cette tuile.",
  refusee: "clé refusée.",
  interdite: "adresse du fournisseur refusée (adresse non publique).",
  invalide: "réponse du fournisseur invalide.",
  indisponible: "le fournisseur ne répond pas.",
  "cle-absente": "aucune clé n’est posée.",
  "modele-non-admis": "modèle d’adresse hors de la liste fermée de ce fournisseur.",
};

/** « 21.12.2026 » et « 22:41 », heure locale. */
export function dateHeure(iso: string): { date: string; heure: string } {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return { date: `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`, heure: `${p(d.getHours())}:${p(d.getMinutes())}` };
}
