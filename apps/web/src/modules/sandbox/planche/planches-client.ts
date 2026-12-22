/**
 * Client des Planches enregistrées sur le serveur (écart 7 de l'audit des extensions ; option A du maître d'ouvrage,
 * 29.11.2026). Seul appelant de `/sandbox/planches`. La copie du navigateur reste la première écrite ; celle du serveur
 * suit, avec la version sur laquelle le dessin a été fait. Le serveur relit le dessin et les opérations d'extension avec
 * les règles de ce navigateur (`lireEnregistrementPlanche`, `jugerOperationsDeclarees`) : elles sont d'abord appliquées
 * ici, pour ne pas envoyer ce qu'il refuserait.
 */
import { BORNES_PLANCHE_SERVEUR, lireEnregistrementPlanche, lireInfosPlancheCompte, lireModelePlanche, lireRegistreCompte, registreCompte, type InfosPlancheCompte, type Modele, type OperationDeclaree, type OperationRefusee, type RegistreVersions } from "@parcours/sandbox-planche-model";

export const ADRESSE_PLANCHES = "/sandbox/planches";

/** Fiche d'une Planche sur le serveur. */
export interface PlancheServeur {
  readonly id: string;
  readonly nom: string;
  readonly version: number;
  readonly modifieLe: string;
  readonly incarnation?: string;
}

export type IssueEnvoi =
  | { readonly genre: "enregistre"; readonly version: number; readonly modifieLe: string; readonly incarnation?: string }
  /** Enregistrée ailleurs entre-temps (`serveur`), ou retirée du serveur (`null`) : rien n'a été écrit. */
  | { readonly genre: "conflit"; readonly serveur: PlancheServeur | null }
  /** Refus du serveur après relecture : champ fautif, ou opération d'extension refusée. */
  | { readonly genre: "refus"; readonly champ: string | null; readonly operation: OperationRefusee | null }
  /** Dessin refusé pour sa taille : octets de l'envoi, octets admis (`null` : refus sans limite dite). Rien n'est écrit. */
  | { readonly genre: "trop-lourd"; readonly octets: number; readonly limite: number | null }
  | { readonly genre: "limite" }
  /** Serveur injoignable ou compte absent : la copie du navigateur fait foi, l'envoi sera repris. */
  | { readonly genre: "hors-ligne" };

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function lireFichePlanche(v: unknown): PlancheServeur | null {
  if (!estObjet(v)) return null;
  const { id, nom, version, modifieLe, incarnation } = v;
  const edition = typeof incarnation === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(incarnation) ? { incarnation } : {};
  return typeof id === "string" && typeof nom === "string" && typeof version === "number" && Number.isInteger(version) && version >= 1 && typeof modifieLe === "string" ? { id, nom, version, modifieLe, ...edition } : null;
}

async function appeler(adresse: string, init?: RequestInit): Promise<Response | null> {
  try {
    return await fetch(adresse, { credentials: "include", ...init });
  } catch {
    return null;
  }
}

/** Octets admis par dessin, tels que le serveur les dit ; ceux de cette version tant qu'il ne les a pas dits. */
let octetsAdmis: number = BORNES_PLANCHE_SERVEUR.octets;
const lireLimite = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null);

/** Planches du compte sur le serveur ; `null` si la lecture a échoué. */
export async function listerPlanchesServeur(): Promise<readonly PlancheServeur[] | null> {
  const r = await appeler(ADRESSE_PLANCHES);
  if (!r?.ok) return null;
  const corps = (await r.json().catch(() => null)) as { planches?: unknown; octetsMax?: unknown } | null;
  octetsAdmis = lireLimite(corps?.octetsMax) ?? octetsAdmis;
  if (!corps || !Array.isArray(corps.planches)) return null;
  return corps.planches.map(lireFichePlanche).filter((p): p is PlancheServeur => p !== null);
}

/** Dessin d'une Planche du serveur, relu comme une Planche locale ; `null` si absent ou illisible. */
export async function lirePlancheServeur(id: string): Promise<(PlancheServeur & { readonly modele: Modele }) | null> {
  const r = await appeler(`${ADRESSE_PLANCHES}/${encodeURIComponent(id)}`);
  if (!r?.ok) return null;
  const corps: unknown = await r.json().catch(() => null);
  const fiche = lireFichePlanche(corps);
  const modele = estObjet(corps) ? lireModelePlanche(corps["modele"]) : null;
  return fiche && modele ? { ...fiche, modele } : null;
}

/** Envoie un enregistrement fait sur `versionBase` (0 = absente du serveur). */
export async function envoyerPlanche(id: string, nom: string, modele: Modele, versionBase: number, operations: readonly OperationDeclaree[]): Promise<IssueEnvoi> {
  // Un seul texte : contrôlé tel que le serveur le relira, puis envoyé tel quel (le dessin n'est sérialisé qu'une fois).
  const texte = JSON.stringify({ nom, modele, versionBase, operations });
  const local = lireEnregistrementPlanche(JSON.parse(texte));
  if (!local.ok) return { genre: "refus", champ: local.champ, operation: null };
  // Pesé avant l'envoi : un dessin que le serveur refusera pour sa taille ne monte pas à chaque enregistrement.
  const envoi = new Blob([texte], { type: "application/json" });
  if (envoi.size > octetsAdmis) return { genre: "trop-lourd", octets: envoi.size, limite: octetsAdmis };
  const r = await appeler(`${ADRESSE_PLANCHES}/${encodeURIComponent(id)}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: envoi });
  if (!r) return { genre: "hors-ligne" };
  const rep: unknown = await r.json().catch(() => null);
  const b = estObjet(rep) ? rep : {};
  if (r.ok) {
    const f = lireFichePlanche(rep);
    return f ? { genre: "enregistre", version: f.version, modifieLe: f.modifieLe, ...(f.incarnation ? { incarnation: f.incarnation } : {}) } : { genre: "hors-ligne" };
  }
  if (r.status === 409 && b["error"] === "conflit") return { genre: "conflit", serveur: lireFichePlanche(b["serveur"]) };
  if (r.status === 409 && b["error"] === "limite") return { genre: "limite" };
  if (r.status === 413) {
    // Une limite que le dessin ne dépasse pas n'explique pas le refus (relais devant le serveur) : elle n'est pas montrée.
    const limite = lireLimite(b["limite"]);
    octetsAdmis = limite ?? octetsAdmis;
    return { genre: "trop-lourd", octets: envoi.size, limite: limite !== null && envoi.size > limite ? limite : null };
  }
  if (r.status === 400) return { genre: "refus", champ: Array.isArray(b["champs"]) && typeof b["champs"][0] === "string" ? b["champs"][0] : null, operation: null };
  if (r.status === 422 && estObjet(b["operation"])) {
    const o = b["operation"];
    if (typeof o["extension"] === "string" && typeof o["nom"] === "string" && (o["motif"] === "extension-non-installee" || o["motif"] === "permission-refusee")) return { genre: "refus", champ: null, operation: { extension: o["extension"], nom: o["nom"], motif: o["motif"] } };
  }
  return { genre: "hors-ligne" };
}

/** Retire une Planche du serveur à la version connue ; `true` si elle n'y est plus. */
export async function retirerPlancheServeur(id: string, version: number): Promise<boolean> {
  const r = await appeler(`${ADRESSE_PLANCHES}/${encodeURIComponent(id)}?version=${version}`, { method: "DELETE" });
  return r !== null && (r.status === 204 || r.status === 404);
}

/** (F19, jalons sur le compte) Ce qui suit la Planche sur le serveur en plus de son dessin. */
export interface VersionsServeur {
  /** `null` : jamais envoyées. */
  readonly infos: InfosPlancheCompte | null;
  readonly registre: RegistreVersions;
  /** Identifiants des jalons dont le contenu est rangé sur le serveur. */
  readonly jalons: readonly string[];
}

const lireVersions = (v: unknown): VersionsServeur | null => {
  if (!estObjet(v)) return null;
  const registre = lireRegistreCompte(v["registre"]);
  if (!registre || !Array.isArray(v["jalons"])) return null;
  const infos = v["infos"] === null ? null : lireInfosPlancheCompte(v["infos"]);
  // Informations présentes mais illisibles : « non lu », jamais « aucune ».
  if (v["infos"] !== null && !infos) return null;
  return { infos, registre, jalons: v["jalons"].filter((x): x is string => typeof x === "string") };
};
const adresseVersions = (id: string) => `${ADRESSE_PLANCHES}/${encodeURIComponent(id)}/versions`;
const adresseJalon = (id: string, jalon: string) => `${ADRESSE_PLANCHES}/${encodeURIComponent(id)}/jalons/${encodeURIComponent(jalon)}`;

/** Informations et registre de la Planche sur le serveur ; `null` si elle n'y est pas ou si la lecture a échoué. */
export async function lireVersionsServeur(id: string): Promise<VersionsServeur | null> {
  const r = await appeler(adresseVersions(id));
  return r?.ok ? lireVersions(await r.json().catch(() => null)) : null;
}

/**
 * Envoie informations et registre ; le serveur répond avec ce qu'il a réuni. `base` : informations déjà lues du compte,
 * `null` si jamais lues (rien ne peut alors s'y effacer). `null` : Planche absente ou hors ligne.
 */
export async function envoyerVersionsServeur(id: string, infos: InfosPlancheCompte, base: InfosPlancheCompte | null, registre: RegistreVersions): Promise<VersionsServeur | null> {
  const r = await appeler(adresseVersions(id), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ infos, base, registre: registreCompte(registre) }) });
  return r?.ok ? lireVersions(await r.json().catch(() => null)) : null;
}

/**
 * Sort du contenu d'un jalon : `range` sur le compte ; `taille` ou `refus`, il ne peut pas l'être ; `attente`, rien n'est
 * confirmé et l'envoi sera repris ; `ailleurs`, son contenu n'est ni sur le compte ni dans ce navigateur.
 */
export type SortJalon = "range" | "taille" | "refus" | "attente" | "ailleurs";

/** Range le contenu figé d'un jalon ; pesé avant l'envoi, un contenu trop lourd ne monte pas à chaque enregistrement. */
export async function envoyerJalonServeur(id: string, jalon: string, contenu: string): Promise<Exclude<SortJalon, "ailleurs">> {
  if (new Blob([contenu]).size > octetsAdmis) return "taille";
  const r = await appeler(adresseJalon(id, jalon), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contenu }) });
  if (!r) return "attente";
  if (r.status === 200 || r.status === 201) return "range";
  return r.status === 413 ? "taille" : r.status === 400 ? "refus" : "attente";
}

/** Contenu figé d'un jalon rangé sur le serveur (à contrôler par son empreinte) ; `null` sinon. */
export async function lireJalonServeur(id: string, jalon: string): Promise<string | null> {
  const r = await appeler(adresseJalon(id, jalon));
  if (!r?.ok) return null;
  const v: unknown = await r.json().catch(() => null);
  return estObjet(v) && typeof v["contenu"] === "string" ? v["contenu"] : null;
}

export interface EditionFeuilleServeur {
  readonly jeton: string;
  readonly courant: string;
  readonly nom: string;
  readonly indice: string;
  readonly version: number;
  readonly sha256: string;
  readonly creeLe: string;
  readonly revoqueLe: string | null;
}
export const baseEditions = (id: string, feuille: string) => `${ADRESSE_PLANCHES}/${encodeURIComponent(id)}/feuilles/${encodeURIComponent(feuille)}`;
export const adresseEdition = (jeton: string) => `${ADRESSE_PLANCHES}/editions/${encodeURIComponent(jeton)}`;
export const adresseCourante = (jeton: string) => `${ADRESSE_PLANCHES}/editions-courantes/${encodeURIComponent(jeton)}`;
export const adresseOrganisationsEdition = `${ADRESSE_PLANCHES}/editions-organisations`;
/**
 * (C2, D6) Requête des éditions de feuille (panneau Éditions, page de consultation) : passe par le client des planches,
 * seul module autorisé à appeler le serveur sous /sandbox/planches. Rejette comme `fetch` si le réseau échoue.
 */
export async function requeteEdition(adresse: string, init?: RequestInit): Promise<Response> {
  if (!adresse.startsWith(`${ADRESSE_PLANCHES}/`)) throw new TypeError("Adresse hors des planches.");
  const r = await appeler(adresse, init);
  if (!r) throw new TypeError("Échec du réseau.");
  return r;
}

/** Seules les opérations d'émission du projet peuvent emprunter ce raccord. */
export async function requeteEmission(
  projet: string,
  cible: { piece: string; operation: "decisions" | "archive" } | null,
  init?: RequestInit,
): Promise<Response> {
  const segment = /^[a-zA-Z0-9_-]+$/;
  if (!segment.test(projet) || (cible && (!segment.test(cible.piece) || !["decisions", "archive"].includes(cible.operation)))) {
    throw new TypeError("Adresse d'émission invalide.");
  }
  const chemin = `${ADRESSE_PLANCHES}/emissions/projets/${projet}` + (cible ? `/${cible.piece}/${cible.operation}` : "");
  const r = await appeler(chemin, { ...init, cache: "no-store", redirect: "error" });
  if (!r) throw new TypeError("Échec du réseau.");
  return r;
}
