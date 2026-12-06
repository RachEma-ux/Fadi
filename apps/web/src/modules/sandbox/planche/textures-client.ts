/**
 * Client des textures des matières (famille F12, lot 5c, repris de #699 ; maquette F12.4 validée par Roch le 5.12.2026). Seul appelant
 * de `/sandbox/textures` : l'image choisie y est rangée telle quelle (une fois par empreinte) avant que la Planche ne la
 * cite ; ses dérivés (vignette, 1K, 2K, 4K en WebP et KTX2) sont des tâches du Compute Engine, et la Planche n'en lit que
 * l'état et les fichiers prêts. Aucune image n'est fournie par Fadi.
 */
import { BORNES_ORIGINAL_TEXTURE, FORMATS_DERIVES, NIVEAUX_DERIVES, TYPES_ORIGINAL_TEXTURE, type EtatDerive, type FormatDerive, type NiveauDerive, type PixelsTexture } from "@parcours/sandbox-planche-model";

export const ADRESSE_TEXTURES = "/sandbox/textures";

export interface DeriveLu extends EtatDerive {
  readonly largeur: number;
  readonly hauteur: number;
}

export interface TextureLue {
  readonly empreinte: string;
  readonly nom: string;
  readonly type: string;
  readonly taille: number;
  readonly pixels: PixelsTexture;
  readonly derives: readonly DeriveLu[];
}

export type RefusDepot = { readonly refus: "type" | "trop-lourde" | "trop-grande" | "nom" | "reseau"; readonly message?: string };

const NIVEAUX: readonly string[] = NIVEAUX_DERIVES.map((n) => n.id);
const entier = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x >= 1;

/** Relit la réponse du serveur ; `null` si elle n'a pas la forme attendue. */
export function relireTexture(v: unknown): TextureLue | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  const p = o["pixels"] as Record<string, unknown> | undefined;
  if (typeof o["empreinte"] !== "string" || !/^[0-9a-f]{64}$/.test(o["empreinte"]) || typeof o["nom"] !== "string" || typeof o["type"] !== "string") return null;
  if (!p || !entier(p["largeur"]) || !entier(p["hauteur"]) || !Array.isArray(o["derives"])) return null;
  const derives: DeriveLu[] = [];
  for (const d of o["derives"] as unknown[]) {
    if (typeof d !== "object" || d === null) continue;
    const x = d as Record<string, unknown>;
    if (!NIVEAUX.includes(String(x["niveau"])) || !(FORMATS_DERIVES as readonly string[]).includes(String(x["format"]))) continue;
    if ((x["etat"] !== "pret" && x["etat"] !== "a-produire") || !entier(x["largeur"]) || !entier(x["hauteur"])) continue;
    derives.push({ niveau: x["niveau"] as NiveauDerive, format: x["format"] as FormatDerive, etat: x["etat"], largeur: x["largeur"], hauteur: x["hauteur"] });
  }
  return { empreinte: o["empreinte"], nom: o["nom"], type: o["type"], taille: Number(o["taille"]) || 0, pixels: { largeur: p["largeur"], hauteur: p["hauteur"] }, derives };
}

async function appel(chemin: string, init?: RequestInit): Promise<Response> {
  return fetch(`${ADRESSE_TEXTURES}${chemin}`, { credentials: "include", ...init });
}

/** Contrôles faits avant l'envoi (le serveur refait les siens d'après les octets). */
export function refusAvantEnvoi(f: { readonly type: string; readonly size: number }): RefusDepot | null {
  if (!(TYPES_ORIGINAL_TEXTURE as readonly string[]).includes(f.type)) return { refus: "type" };
  if (f.size > BORNES_ORIGINAL_TEXTURE.octets) return { refus: "trop-lourde" };
  return null;
}

/** Range l'original choisi ; rend la texture rangée (avec l'état de ses dérivés) ou le motif du refus. */
export async function deposerImage(f: File): Promise<TextureLue | RefusDepot> {
  const avant = refusAvantEnvoi(f);
  if (avant) return avant;
  try {
    const r = await appel("", { method: "POST", headers: { "Content-Type": "application/octet-stream", "X-Fadi-Nom": encodeURIComponent(f.name.slice(0, BORNES_ORIGINAL_TEXTURE.nomFichier)) }, body: f });
    const corps = (await r.json().catch(() => ({}))) as { texture?: unknown; message?: string };
    if (r.status === 415) return { refus: "type" };
    if (r.status === 413) return { refus: "trop-lourde" };
    if (r.status === 422) return { refus: "trop-grande", ...(corps.message ? { message: corps.message } : {}) };
    if (r.status === 400) return { refus: "nom" };
    const t = r.ok ? relireTexture(corps.texture) : null;
    return t ?? { refus: "reseau" };
  } catch {
    return { refus: "reseau" };
  }
}

/** État d'une texture rangée ; `null` hors ligne ou si l'image est inconnue du serveur. */
export async function lireTexture(empreinte: string): Promise<TextureLue | null> {
  try {
    const r = await appel(`/${empreinte}`);
    return r.ok ? relireTexture(((await r.json()) as { texture?: unknown }).texture) : null;
  } catch {
    return null;
  }
}

/** Adresse d'un dérivé prêt (chargée par le moteur 3D, gardée en cache par le navigateur : ses octets ne changent pas). */
export const adresseDerive = (empreinte: string, niveau: NiveauDerive, format: FormatDerive): string => `${ADRESSE_TEXTURES}/${empreinte}/derives/${niveau}.${format}`;
export const adresseOriginal = (empreinte: string): string => `${ADRESSE_TEXTURES}/${empreinte}/original`;

/** Dépose le fichier d'une tâche de dérivé (producteur de repli : ce navigateur). */
export async function deposerDerive(empreinte: string, niveau: NiveauDerive, format: FormatDerive, octets: Blob, producteur: string): Promise<boolean> {
  try {
    const r = await appel(`/${empreinte}/derives/${niveau}.${format}`, { method: "PUT", headers: { "Content-Type": "application/octet-stream", "X-Fadi-Producteur": producteur }, body: octets });
    return r.ok;
  } catch {
    return false;
  }
}

/** Octets de l'original (producteur de repli : ce navigateur) ; `null` hors ligne. */
export async function lireOriginal(empreinte: string): Promise<Blob | null> {
  try {
    const r = await appel(`/${empreinte}/original`);
    return r.ok ? await r.blob() : null;
  } catch {
    return null;
  }
}
