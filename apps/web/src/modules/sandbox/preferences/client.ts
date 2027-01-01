/**
 * Client minimal des préférences d'outils du Sandbox (lot 5) : les seules requêtes serveur du Sandbox, sur la session
 * du compte — `GET` et `PUT /sandbox/preferences`, et (protocole des extensions, lot 3) `GET
 * /sandbox/preferences/extensions`, la liste des extensions installées sur la plateforme. Le test d'indépendance
 * n'autorise que ce fichier à appeler le serveur, et seulement ces adresses ; le client API général de Fadi n'est
 * jamais importé. Protocole des extensions 1.2 : `POST /sandbox/preferences/fichiers` range tel quel en base un fichier
 * de données ouvert par une extension (table de règles, bibliothèque de types) ; `GET
 * /sandbox/preferences/extensions/catalogue` et `PUT /sandbox/preferences/extensions/:id` lisent et règlent, pour la
 * recherche d'outil (Maj+S), les extensions ajoutées que le compte n'a pas activées (écart 2, 28 novembre 2026) ; `GET /sandbox/preferences/fichiers` et
 * `GET /sandbox/preferences/fichiers/:id` relisent les gabarits d'agence de la Planche (cas 2, lot 4).
 */
import { lireArchiveFichier, lireCatalogue, lireFichesPaquetsCompte, lirePaquetsInstalles, lirePreferencesSandbox, type FicheCatalogue, type FichePaquetCompte, type FichierLu, type IssueArchive, type PaquetExtension, type PreferencesSandbox } from "@parcours/sandbox-planche-model";

import { lireTableFuseauSolaire, type TableFuseauSolaire } from "../planche/fuseau-solaire-serveur";

export const ADRESSE_FUSEAU_SOLAIRE = "/sandbox/preferences/fuseau-solaire";
/**
 * Copie, sur cet appareil, de la dernière table d'heure légale reçue du serveur pour une zone et une année. Elle dit le
 * fuseau et l'année d'un projet : son préfixe est effacé au départ du compte (`lib/purge-stockage-compte.ts`).
 */
const cleCopieFuseau = (zone: string, annee: number) => `fadi-fuseau-solaire:${zone}:${annee}`;

/**
 * Table d'heure légale d'une zone pour une année, lue au serveur. Chaque réponse lisible est gardée telle quelle sur cet
 * appareil (CPT-073) : sans réseau, la dernière copie reçue est relue et contrôlée comme une réponse. Une réponse refusée
 * par le serveur n'est jamais remplacée par la copie ; rien n'est inventé quand aucune copie n'existe. `surCopie` est appelé
 * quand la table rendue est la copie : elle vaut le temps de la panne et se relit au serveur dès que possible. Une lecture
 * abandonnée par l'appelant ne rend rien (un délai dépassé, lui, est une panne).
 */
export async function lireFuseauSolaireServeur(zone: string, annee: number, signal?: AbortSignal, surCopie?: () => void): Promise<TableFuseauSolaire | null> {
  const query = new URLSearchParams({ zone, annee: String(annee) });
  let r: Response;
  try {
    r = await fetch(`${ADRESSE_FUSEAU_SOLAIRE}?${query}`, { credentials: "include", cache: "no-store", ...(signal ? { signal } : {}) });
  } catch {
    if (signal?.aborted && (signal.reason as { name?: unknown } | undefined)?.name !== "TimeoutError") return null;
    const copie = copieFuseau(zone, annee);
    if (copie) surCopie?.();
    return copie;
  }
  if (!r.ok) return null;
  try {
    const brute: unknown = await r.json();
    const table = lireTableFuseauSolaire(brute, zone);
    if (table) {
      try { globalThis.localStorage?.setItem(cleCopieFuseau(zone, annee), JSON.stringify(brute)); } catch { /* stockage indisponible */ }
    }
    return table;
  } catch {
    return null;
  }
}

function copieFuseau(zone: string, annee: number): TableFuseauSolaire | null {
  try {
    const texte = globalThis.localStorage?.getItem(cleCopieFuseau(zone, annee));
    return texte ? lireTableFuseauSolaire(JSON.parse(texte), zone) : null;
  } catch {
    return null;
  }
}

export const ADRESSE_PREFERENCES = "/sandbox/preferences";
export const ADRESSE_EXTENSIONS = "/sandbox/preferences/extensions";
export const ADRESSE_FICHIERS = "/sandbox/preferences/fichiers";

export interface PreferencesRecues {
  readonly preferences: PreferencesSandbox;
  /** Compte connecté (identifiant du serveur). */
  readonly compte: string;
  /** Date serveur du dernier enregistrement ; `null` si rien n'est enregistré. */
  readonly updatedAt: string | null;
  /** Catalogue des extensions tel que la plateforme le propose (état, réglage d'origine) ; relu avec tolérance. */
  readonly catalogue: readonly FicheCatalogue[];
}

/** Erreur d'un appel : `statut` HTTP (0 = réseau indisponible). */
export class ErreurPreferences extends Error {
  constructor(readonly statut: number) {
    super(`Préférences du Sandbox : ${statut === 0 ? "réseau indisponible" : `réponse ${statut}`}`);
  }
}

async function appeler(init?: RequestInit): Promise<PreferencesRecues> {
  let r: Response;
  try {
    r = await fetch(ADRESSE_PREFERENCES, { credentials: "include", headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}) }, ...init });
  } catch {
    throw new ErreurPreferences(0);
  }
  if (!r.ok) throw new ErreurPreferences(r.status);
  const corps = (await r.json()) as Record<string, unknown>;
  const { updatedAt, compte, ...reste } = corps;
  if (typeof compte !== "string" || compte.length === 0) throw new ErreurPreferences(r.status);
  return { preferences: lirePreferencesSandbox({ profil: reste["profil"], barrePersonnelle: reste["barrePersonnelle"], favoris: reste["favoris"], regroupements: reste["regroupements"], extensions: reste["extensions"], scripts: reste["scripts"], ...(reste["recentes"] !== undefined ? { recentes: reste["recentes"] } : {}) }), compte, updatedAt: typeof updatedAt === "string" ? updatedAt : null, catalogue: lireCatalogue(reste["catalogue"]) };
}

export const lirePreferencesServeur = (): Promise<PreferencesRecues> => appeler();
export const enregistrerPreferencesServeur = (p: PreferencesSandbox): Promise<PreferencesRecues> =>
  appeler({ method: "PUT", body: JSON.stringify({ profil: p.profil, barrePersonnelle: p.barrePersonnelle, favoris: p.favoris, regroupements: p.regroupements, extensions: p.extensions, scripts: p.scripts, recentes: p.recentes }) });

/**
 * Extensions installées sur la plateforme : chaque paquet reçu repasse les règles d'import dans le navigateur
 * (`lirePaquetsInstalles`) ; un paquet qui ne les passe pas est écarté.
 */
export async function lireExtensionsServeur(): Promise<readonly PaquetExtension[]> {
  let r: Response;
  try {
    r = await fetch(ADRESSE_EXTENSIONS, { credentials: "include", headers: { Accept: "application/json" } });
  } catch {
    throw new ErreurPreferences(0);
  }
  if (!r.ok) throw new ErreurPreferences(r.status);
  return lirePaquetsInstalles(((await r.json()) as { extensions?: unknown }).extensions);
}

/** Preuve éphémère dédiée à l’action hôte Escaliers ; absence ou perte réseau = refus, jamais de cache. */
export async function lirePreuveEscaliersOfficiels(): Promise<string | null> {
  try {
    const r = await fetch(`${ADRESSE_EXTENSIONS}/escaliers/preuve`, { credentials: "include", cache: "no-store", headers: { Accept: "application/json" } });
    if (!r.ok) return null;
    const { empreinte } = await r.json() as { empreinte?: unknown };
    return typeof empreinte === "string" && /^[a-f0-9]{64}$/.test(empreinte) ? empreinte : null;
  } catch {
    return null;
  }
}

/** Fiches, sans code, des extensions ajoutées que la plateforme propose au compte, activées ou non. */
export async function lireCatalogueExtensionsServeur(): Promise<readonly FichePaquetCompte[]> {
  let r: Response;
  try {
    r = await fetch(`${ADRESSE_EXTENSIONS}/catalogue`, { credentials: "include", headers: { Accept: "application/json" } });
  } catch {
    throw new ErreurPreferences(0);
  }
  if (!r.ok) throw new ErreurPreferences(r.status);
  return lireFichesPaquetsCompte(((await r.json()) as { paquets?: unknown }).paquets);
}

/** Active (`true`) ou désactive une extension ajoutée pour le compte (identifiant `[a-z0-9-]`, sûr dans l'adresse) ; renvoie les fiches relues. */
export async function basculerExtensionAjouteeServeur(id: string, active: boolean): Promise<readonly FichePaquetCompte[]> {
  let r: Response;
  try {
    r = await fetch(`${ADRESSE_EXTENSIONS}/${id}`, { method: "PUT", credentials: "include", headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify({ installee: active }) });
  } catch {
    throw new ErreurPreferences(0);
  }
  if (!r.ok) throw new ErreurPreferences(r.status);
  return lireFichesPaquetsCompte(((await r.json()) as { paquets?: unknown }).paquets);
}

/**
 * (Protocole 1.2) Archive tel quel en base le fichier qu'une extension vient d'ouvrir. Jamais d'exception : un refus
 * rend son motif, que l'extension montre (connexion absente, extension inconnue de la plateforme, fichier trop lourd).
 */
/** Octets en base 64, par tranches (une seule chaîne de 800 000 caractères dépasserait la pile d'arguments). */
export function enBase64(octets: Uint8Array): string {
  let binaire = "";
  for (let i = 0; i < octets.length; i += 0x8000) binaire += String.fromCharCode(...octets.subarray(i, i + 0x8000));
  return btoa(binaire);
}

/** Les octets d'origine du fichier (sinon son texte encodé en UTF-8) sont envoyés tels quels, en base 64. */
export async function archiverFichierExtension(extension: string, fichier: FichierLu, octets?: Uint8Array, source?: string): Promise<IssueArchive> {
  let r: Response;
  try {
    const contenu = enBase64(octets ?? new TextEncoder().encode(fichier.texte));
    // (F17, lot 6) La source saisie d'un fichier météo est rangée avec lui (obligatoire pour `planche-meteo`).
    r = await fetch(ADRESSE_FICHIERS, { method: "POST", credentials: "include", headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify({ extension, nom: fichier.nom, contenu, ...(source !== undefined ? { source } : {}) }) });
  } catch {
    return { ok: false, motif: "reseau" };
  }
  if (r.status === 401) return { ok: false, motif: "connexion" };
  if (r.status === 404) return { ok: false, motif: "extension_inconnue" };
  if (r.status === 413) return { ok: false, motif: "trop_lourd" };
  if (!r.ok) return { ok: false, motif: "serveur" };
  const archive = lireArchiveFichier(((await r.json().catch(() => null)) as { archive?: unknown } | null)?.archive);
  return archive ? { ok: true, archive } : { ok: false, motif: "illisible" };
}

/** Fichier rangé en base, tel que la liste le rend (cas 2, lot 4 : gabarits d'agence de la Planche). */
export interface ArchiveListee {
  readonly id: string;
  readonly nom: string;
  readonly empreinte: string;
  readonly ajouteLe: string;
}

/** (Cas 2, lot 4) Fichiers rangés en base pour ce compte sous un identifiant ; liste vide si le serveur ne répond pas. */
export async function listerFichiersArchives(extension: string): Promise<readonly ArchiveListee[]> {
  if (!/^[a-z0-9-]{1,40}$/.test(extension)) return [];
  try {
    const r = await fetch(`${ADRESSE_FICHIERS}?extension=${extension}`, { credentials: "include", headers: { Accept: "application/json" } });
    if (!r.ok) return [];
    const corps = (await r.json().catch(() => null)) as { archives?: unknown } | null;
    if (!Array.isArray(corps?.archives)) return [];
    return corps.archives.flatMap((a: unknown) => {
      const x = a as Record<string, unknown> | null;
      return x && typeof x["id"] === "string" && typeof x["nom"] === "string" && typeof x["empreinte"] === "string" && typeof x["ajouteLe"] === "string" ? [{ id: x["id"], nom: x["nom"], empreinte: x["empreinte"], ajouteLe: x["ajouteLe"] }] : [];
    });
  } catch {
    return [];
  }
}

/** (Cas 2, lot 4) Texte d'un fichier rangé en base, ou `null`. */
export async function lireFichierArchive(id: string): Promise<string | null> {
  if (!/^[\w-]{1,80}$/.test(id)) return null;
  try {
    const r = await fetch(`${ADRESSE_FICHIERS}/${id}`, { credentials: "include", headers: { Accept: "application/json" } });
    if (!r.ok) return null;
    const corps = (await r.json().catch(() => null)) as { texte?: unknown } | null;
    return typeof corps?.texte === "string" ? corps.texte : null;
  } catch {
    return null;
  }
}

export const ADRESSE_PROFILS_IMPRESSION = "/sandbox/preferences/profils-impression";

/** Transport du compte, distinct des préférences d'outils réécrites en bloc. */
export async function appelerProfilsImpression(
  compte: string, methode: "GET" | "PUT" | "DELETE", donnees?: unknown, signal?: AbortSignal,
): Promise<unknown> {
  const requete = methode === "DELETE" ? "?" + new URLSearchParams({ nom: String(donnees) }) : "";
  let r: Response;
  try {
    r = await fetch(`${ADRESSE_PROFILS_IMPRESSION}${requete}`, {
      method: methode,
      credentials: "include", cache: "no-store",
      headers: { Accept: "application/json", "X-Fadi-Compte-Affiche": encodeURIComponent(compte), ...(methode === "PUT" ? { "Content-Type": "application/json" } : {}) },
      ...(methode === "PUT" ? { body: JSON.stringify(donnees) } : {}),
      ...(signal ? { signal } : {}),
    });
  } catch {
    throw new ErreurPreferences(0);
  }
  if (!r.ok) throw new ErreurPreferences(r.status);
  return r.json();
}
