/**
 * Client des Planches enregistrées sur le serveur (écart 7 de l'audit des extensions ; option A du maître d'ouvrage,
 * 29.11.2026). Seul appelant de `/sandbox/planches`. La copie du navigateur reste la première écrite ; celle du serveur
 * suit, avec la version sur laquelle le dessin a été fait. Le serveur relit le dessin et les opérations d'extension avec
 * les règles de ce navigateur (`lireEnregistrementPlanche`, `jugerOperationsDeclarees`) : elles sont d'abord appliquées
 * ici, pour ne pas envoyer ce qu'il refuserait.
 */
import { lireEnregistrementPlanche, lireModelePlanche, type Modele, type OperationDeclaree, type OperationRefusee } from "@parcours/sandbox-planche-model";

export const ADRESSE_PLANCHES = "/sandbox/planches";

/** Fiche d'une Planche sur le serveur. */
export interface PlancheServeur {
  readonly id: string;
  readonly nom: string;
  readonly version: number;
  readonly modifieLe: string;
}

export type IssueEnvoi =
  | { readonly genre: "enregistre"; readonly version: number; readonly modifieLe: string }
  /** Enregistrée ailleurs entre-temps (`serveur`), ou retirée du serveur (`null`) : rien n'a été écrit. */
  | { readonly genre: "conflit"; readonly serveur: PlancheServeur | null }
  /** Refus du serveur après relecture : champ fautif, ou opération d'extension refusée. */
  | { readonly genre: "refus"; readonly champ: string | null; readonly operation: OperationRefusee | null }
  | { readonly genre: "limite" }
  /** Serveur injoignable ou compte absent : la copie du navigateur fait foi, l'envoi sera repris. */
  | { readonly genre: "hors-ligne" };

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function lireFichePlanche(v: unknown): PlancheServeur | null {
  if (!estObjet(v)) return null;
  const { id, nom, version, modifieLe } = v;
  return typeof id === "string" && typeof nom === "string" && typeof version === "number" && Number.isInteger(version) && version >= 1 && typeof modifieLe === "string" ? { id, nom, version, modifieLe } : null;
}

async function appeler(adresse: string, init?: RequestInit): Promise<Response | null> {
  try {
    return await fetch(adresse, { credentials: "include", ...init });
  } catch {
    return null;
  }
}

/** Planches du compte sur le serveur ; `null` si la lecture a échoué. */
export async function listerPlanchesServeur(): Promise<readonly PlancheServeur[] | null> {
  const r = await appeler(ADRESSE_PLANCHES);
  if (!r?.ok) return null;
  const corps = (await r.json().catch(() => null)) as { planches?: unknown } | null;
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
  const corps = { nom, modele, versionBase, operations };
  const local = lireEnregistrementPlanche(JSON.parse(JSON.stringify(corps)));
  if (!local.ok) return { genre: "refus", champ: local.champ, operation: null };
  const r = await appeler(`${ADRESSE_PLANCHES}/${encodeURIComponent(id)}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
  if (!r) return { genre: "hors-ligne" };
  const rep: unknown = await r.json().catch(() => null);
  const b = estObjet(rep) ? rep : {};
  if (r.ok) {
    const f = lireFichePlanche(rep);
    return f ? { genre: "enregistre", version: f.version, modifieLe: f.modifieLe } : { genre: "hors-ligne" };
  }
  if (r.status === 409 && b["error"] === "conflit") return { genre: "conflit", serveur: lireFichePlanche(b["serveur"]) };
  if (r.status === 409 && b["error"] === "limite") return { genre: "limite" };
  if (r.status === 400 || r.status === 413) return { genre: "refus", champ: Array.isArray(b["champs"]) && typeof b["champs"][0] === "string" ? b["champs"][0] : r.status === 413 ? "modele" : null, operation: null };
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
