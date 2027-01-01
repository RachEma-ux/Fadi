/**
 * Écran « Copie du terrain » (☰ › Administration GeoData) : opérations pures. Le serveur copie les fichiers calculés du
 * terrain dans un second stockage quand son réglage le demande ; l'écran dit où en est cette copie et nomme les fichiers en
 * défaut. Lecture seule : chaque fichier est relu par le serveur à la passe suivante.
 */
import { nombreFr } from "./jeu-contexte-ops";

export interface FichierEnDefaut { readonly cle: string; readonly motif: string; readonly detail: string | null }
export interface EtatCopieRecu {
  readonly active: boolean;
  readonly etat: {
    readonly depuis: string; readonly enDefaut: boolean; readonly panne: string | null; readonly attendus: number;
    readonly effacementsRefuses: number; readonly nombre: number; readonly fichiers: readonly FichierEnDefaut[];
  } | null;
}

export const MOTIFS_COPIE: Readonly<Record<string, string>> = {
  illisible: "Illisible sur le disque du serveur",
  introuvable: "Introuvable sur le disque et dans la copie",
  "a-rapatrier": "Perdu sur le disque, présent dans la copie",
  altere: "Différent de l'empreinte enregistrée, jamais copié",
  "trop-gros": "Trop gros pour être copié en une fois",
  "trop-lent": "Trop long à copier en une passe",
  refuse: "Refusé par le stockage de la copie",
};
export const motifCopie = (m: string): string => MOTIFS_COPIE[m] ?? "Non évalué";

/** Fichiers nommés, rangés par motif dit : l'ordre de la table, puis « Non évalué » ; aucun groupe vide. */
export function parMotif(fichiers: readonly FichierEnDefaut[]): readonly { readonly titre: string; readonly fichiers: readonly FichierEnDefaut[] }[] {
  return [...Object.values(MOTIFS_COPIE), motifCopie("")].map((titre) => ({ titre, fichiers: fichiers.filter((f) => motifCopie(f.motif) === titre) }))
    .filter((g) => g.fichiers.length > 0);
}
export const resumeMotif = (n: number): string => (n === 1 ? "1 fichier nommé" : `${nombreFr(n)} fichiers nommés`);

/** Date et heure du dernier changement d'état ; illisible → `null`. */
export function instantFr(d: string): string | null {
  const t = Date.parse(d);
  return Number.isNaN(t) ? null : new Date(t).toLocaleString("fr-CH", { timeZone: "Europe/Zurich", dateStyle: "short", timeStyle: "short" });
}

/** Ce que dit l'écran, une phrase par constat. */
export function phrasesCopie({ active, etat }: EtatCopieRecu): readonly string[] {
  if (!active) return ["La copie n'est pas activée sur ce serveur."];
  if (!etat) return ["La copie est activée. Aucune passe complète n'a encore été consignée."];
  const phrases: string[] = [];
  if (!etat.enDefaut) phrases.push("Aucun fichier en défaut.");
  if (etat.panne !== null) phrases.push("Le stockage de la copie ne répond pas ou refuse l'accès.");
  if (etat.nombre > 0) phrases.push(etat.nombre === 1 ? "1 fichier en défaut." : `${nombreFr(etat.nombre)} fichiers en défaut.`);
  if (etat.effacementsRefuses > 0) phrases.push("Des exports expirés n'ont pas pu être effacés de la copie.");
  if (etat.enDefaut) phrases.push("Le serveur essaie de nouveau à chaque passe.");
  return phrases;
}
export const phraseReste = (nombre: number, montres: number): string | null => {
  const n = nombre - montres;
  return n <= 0 ? null : n === 1 ? "1 autre fichier en défaut n'est pas montré." : `${nombreFr(n)} autres fichiers en défaut ne sont pas montrés.`;
};
