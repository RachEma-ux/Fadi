/**
 * Brouillon de la Planche de Sandbox : le modèle de géométrie libre est conservé dans ce navigateur (IndexedDB via
 * `localStore`, table clé / valeur), sous une clé qui n'appartient qu'à Sandbox — aucune relation avec le brouillon de
 * la Planche de l'étape 10, aucun projet, rien envoyé au serveur. Lecture tolérante : un brouillon illisible est
 * ignoré (jamais une erreur bloquante).
 */
import { lireModelePlanche, type Modele } from "@parcours/sandbox-planche-model";
import { localStore } from "../../../lib/local-store";

export const FORMAT_BROUILLON = "sandbox-planche-brouillon/1";

export const CLE_BROUILLON = "sandbox-planche-brouillon";

export function serialiserBrouillon(modele: Modele, maintenant = new Date()): string {
  return JSON.stringify({ format: FORMAT_BROUILLON, enregistreA: maintenant.toISOString(), modele });
}

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Modèle d'un brouillon sérialisé, ou `null` s'il est absent, d'un autre format ou mal formé (lecture validée du noyau, lot 7). */
export function lireBrouillon(texte: string | null): Modele | null {
  if (!texte) return null;
  try {
    const brut: unknown = JSON.parse(texte);
    if (!estObjet(brut) || brut["format"] !== FORMAT_BROUILLON) return null;
    return lireModelePlanche(brut["modele"]);
  } catch {
    return null;
  }
}

/** Stockage local disponible dans ce navigateur (sinon le brouillon ne vit que dans la page). */
export const stockageDisponible = (): boolean => typeof indexedDB !== "undefined";

/** Clé du document d'une Planche : la Planche historique garde `CLE_BROUILLON`, les autres `CLE_BROUILLON/<id>`. */
export const cleDe = (id: string | null): string => (id === null || id === "brouillon" ? CLE_BROUILLON : `${CLE_BROUILLON}/${id}`);

/** `id` absent = brouillon d'origine (comportement antérieur). */
export async function chargerBrouillon(id: string | null = null): Promise<Modele | null> {
  const texte = await localStore.getValueChecked(cleDe(id));
  const modele = lireBrouillon(texte);
  if (texte !== null && modele === null) throw new Error("Brouillon local illisible : conservation non confirmée.");
  return modele;
}

export async function enregistrerBrouillon(modele: Modele, id: string | null = null): Promise<void> {
  await localStore.setValueChecked(cleDe(id), serialiserBrouillon(modele));
}

/**
 * Lot 7 (écart 7) : ce que ce navigateur sait du serveur, par Planche — la version sur laquelle le dessin local a été
 * fait (`versions`, 0 ou absente = jamais envoyée) et l'instant du dernier envoi accepté (`envois`), pour reprendre
 * à l'ouverture les Planches modifiées ici depuis. Lecture tolérante : une valeur illisible est ignorée.
 */
export const CLE_SERVEUR = "sandbox-planche-brouillon:serveur";
export interface SuiviServeur {
  readonly versions: Readonly<Record<string, number>>;
  readonly envois: Readonly<Record<string, string>>;
  /** (F19, lot 1) Empreinte du dernier nom et dessin acceptés par le serveur, par Planche. */
  readonly empreintes?: Readonly<Record<string, string>>;
}
export function lireSuiviServeur(texte: string | null): SuiviServeur {
  const versions: Record<string, number> = {};
  const envois: Record<string, string> = {};
  const empreintes: Record<string, string> = {};
  try {
    const brut: unknown = texte === null ? null : JSON.parse(texte);
    const o = typeof brut === "object" && brut !== null ? (brut as Record<string, unknown>) : {};
    for (const [k, v] of Object.entries(typeof o["versions"] === "object" && o["versions"] !== null ? (o["versions"] as Record<string, unknown>) : {})) if (typeof v === "number" && Number.isInteger(v) && v >= 1) versions[k] = v;
    for (const [k, v] of Object.entries(typeof o["envois"] === "object" && o["envois"] !== null ? (o["envois"] as Record<string, unknown>) : {})) if (typeof v === "string") envois[k] = v;
    for (const [k, v] of Object.entries(typeof o["empreintes"] === "object" && o["empreintes"] !== null ? (o["empreintes"] as Record<string, unknown>) : {})) if (typeof v === "string" && /^[0-9a-f]{64}$/.test(v)) empreintes[k] = v;
  } catch {
    // Illisible : comme jamais envoyé (le serveur refusera d'écraser, c'est un conflit, rien n'est perdu).
  }
  return { versions, envois, empreintes };
}
export async function chargerSuiviServeur(): Promise<SuiviServeur> {
  return lireSuiviServeur(await localStore.getValueChecked(CLE_SERVEUR));
}
export async function enregistrerSuiviServeur(s: SuiviServeur): Promise<void> {
  await localStore.setValueChecked(CLE_SERVEUR, JSON.stringify(s));
}

/**
 * Empreintes des dessins écrits par CET ONGLET et pas encore acceptés par le serveur, par Planche. Dans la mémoire de
 * l'onglet (`sessionStorage`) : elles survivent à un rechargement, et un autre onglet du même navigateur ne les voit pas
 * (son dessin doit rester un conflit). Absentes ou illisibles : le dialogue de conflit s'ouvre, comme avant.
 */
const cleEcrits = (id: string): string => `sandbox-planche-ecrits/${id}`;
export function lireEcritsOnglet(id: string): readonly string[] {
  try {
    const brut: unknown = JSON.parse(sessionStorage.getItem(cleEcrits(id)) ?? "[]");
    return Array.isArray(brut) ? brut.filter((x): x is string => typeof x === "string" && /^[0-9a-f]{64}$/.test(x)) : [];
  } catch {
    return [];
  }
}
export function ecrireEcritsOnglet(id: string, empreintes: readonly string[]): void {
  try {
    if (empreintes.length) sessionStorage.setItem(cleEcrits(id), JSON.stringify(empreintes));
    else sessionStorage.removeItem(cleEcrits(id));
  } catch {
    // Mémoire de l'onglet refusée ou pleine : rien n'est perdu, un envoi sans réponse ouvrira le dialogue.
  }
}
