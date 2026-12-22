/**
 * Planches du Sandbox enregistrées sur le serveur (écart 7 de l'audit des extensions ; option A retenue par le maître
 * d'ouvrage le 29.11.2026 : les Planches du compte, privées, sur le serveur, la copie du navigateur gardée). Module pur,
 * appelé par le navigateur avant l'envoi et par le serveur avant d'écrire : mêmes règles des deux côtés.
 *
 *  - un enregistrement porte le nom, le dessin, la version sur laquelle il a été fait (`versionBase`, 0 = nouvelle sur
 *    le serveur) et les opérations d'extension appliquées depuis cette version ;
 *  - le dessin est relu par `lireModelePlanche` (la lecture qui ouvre une Planche dans le navigateur) ; illisible =
 *    refusé, rien n'est écrit ;
 *  - chaque opération d'extension déclarée est jugée contre les extensions installées pour le compte : extension
 *    absente, ou sans la permission qui sert `operation.valider` (« modifier le modèle ») = refusée, avec son nom.
 */
import type { Modele } from "./geometrie-libre.js";
import { lireModelePlanche } from "./delta.js";
import { jugerDemandeExtension, type FicheExtension } from "./protocole-extensions.js";

export const BORNES_PLANCHE_SERVEUR = {
  /** Identifiant d'une Planche (celui de l'index du navigateur). */
  identifiant: 64,
  nom: 120,
  /** Opérations d'extension déclarées dans un enregistrement. */
  operations: 500,
  nomOperation: 200,
  /** Planches par compte : celui de l'index du navigateur (`PLANCHES_MAX`). */
  planches: 50,
  /** Octets du dessin d'une Planche (son texte JSON, UTF-8) : 16 Mo. Voir `limiteDessin`. */
  octets: 16 * 1024 * 1024,
  /** Octets de ce qui accompagne le dessin dans un envoi (nom, version, opérations) : 512 Ko. */
  enveloppe: 512 * 1024,
} as const;

/**
 * Octets admis pour le dessin d'une Planche. Un dessin déjà gardé plus lourd (`taille`, limite abaissée depuis) garde sa
 * propre taille pour limite : baisser la limite ne rend jamais un dessin non enregistrable.
 */
export const limiteDessin = (taille?: number): number => Math.max(BORNES_PLANCHE_SERVEUR.octets, taille ?? 0);

export const IDENTIFIANT_PLANCHE = /^[A-Za-z0-9_-]{1,64}$/;

/** Opération d'une extension appliquée à la Planche (nom donné par l'extension). */
export interface OperationDeclaree {
  readonly extension: string;
  readonly nom: string;
}

export interface EnregistrementPlanche {
  readonly nom: string;
  readonly modele: Modele;
  /** Version du serveur sur laquelle le dessin a été fait ; 0 = Planche encore absente du serveur. */
  readonly versionBase: number;
  readonly operations: readonly OperationDeclaree[];
}

export type ChampEnregistrement = "nom" | "modele" | "versionBase" | "operations";

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Lecture stricte d'un enregistrement reçu ; le champ fautif est nommé. */
export function lireEnregistrementPlanche(brut: unknown): { readonly ok: true; readonly enregistrement: EnregistrementPlanche } | { readonly ok: false; readonly champ: ChampEnregistrement } {
  if (!estObjet(brut)) return { ok: false, champ: "modele" };
  const nom = typeof brut["nom"] === "string" ? brut["nom"].trim() : "";
  if (nom.length > BORNES_PLANCHE_SERVEUR.nom) return { ok: false, champ: "nom" };
  const vb = brut["versionBase"];
  if (typeof vb !== "number" || !Number.isInteger(vb) || vb < 0) return { ok: false, champ: "versionBase" };
  const ops = brut["operations"] ?? [];
  if (!Array.isArray(ops) || ops.length > BORNES_PLANCHE_SERVEUR.operations) return { ok: false, champ: "operations" };
  const operations: OperationDeclaree[] = [];
  for (const o of ops) {
    if (!estObjet(o) || typeof o["extension"] !== "string" || typeof o["nom"] !== "string") return { ok: false, champ: "operations" };
    if (!o["extension"] || o["extension"].length > BORNES_PLANCHE_SERVEUR.identifiant || o["nom"].length > BORNES_PLANCHE_SERVEUR.nomOperation) return { ok: false, champ: "operations" };
    operations.push({ extension: o["extension"], nom: o["nom"] });
  }
  const modele = lireModelePlanche(brut["modele"]);
  if (!modele) return { ok: false, champ: "modele" };
  return { ok: true, enregistrement: { nom, modele, versionBase: vb, operations } };
}

export type MotifOperationRefusee = "extension-non-installee" | "permission-refusee";

export interface OperationRefusee extends OperationDeclaree {
  readonly motif: MotifOperationRefusee;
}

/**
 * Juge les opérations déclarées contre les fiches des extensions installées pour le compte : la règle qui sert
 * `operation.valider` dans le navigateur (`jugerDemandeExtension`). Rend la première refusée, ou `null`.
 */
export function jugerOperationsDeclarees(operations: readonly OperationDeclaree[], installees: readonly Pick<FicheExtension, "id" | "permissions">[]): OperationRefusee | null {
  const fiches = new Map(installees.map((f) => [f.id, f] as const));
  for (const o of operations) {
    const fiche = fiches.get(o.extension);
    if (!fiche) return { ...o, motif: "extension-non-installee" };
    if (!jugerDemandeExtension(fiche, "operation.valider").ok) return { ...o, motif: "permission-refusee" };
  }
  return null;
}
