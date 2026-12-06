/**
 * Client de la bibliothèque de matières (famille F12, lot 2). Seul appelant de `/sandbox/bibliotheque/matieres` : les
 * matières sont des données de la base, lues ici et relues avec les règles du modèle de la Planche ; la Planche n'en code
 * aucune. La dernière liste lue est gardée dans le navigateur pour le hors-ligne (« gardée une fois consultée ») : sans
 * réseau, la Planche la montre et le dit.
 */
import { lireMatiereBibliotheque, matieresAJour, type MatiereBibliotheque } from "@parcours/sandbox-planche-model";

export const ADRESSE_MATIERES = "/sandbox/bibliotheque/matieres";
const CLE_HORS_LIGNE = "fadi.sandbox.bibliotheque-matieres";

/** Fichier d'où vient une matière, tel que le serveur l'a archivé. */
export interface FichierMatiere {
  readonly id: string;
  readonly nom: string;
  readonly importeLe: string;
}
export type MatiereLue = MatiereBibliotheque & { readonly fichier: FichierMatiere | null };
export type LectureMatieres = { readonly matieres: readonly MatiereLue[]; readonly horsLigne: boolean };

const lireFichier = (v: unknown): FichierMatiere | null => {
  if (typeof v !== "object" || v === null) return null;
  const { id, nom, importeLe } = v as Record<string, unknown>;
  return typeof id === "string" && typeof nom === "string" && typeof importeLe === "string" ? { id, nom, importeLe } : null;
};

/** Relit une liste brute (réponse de l'API ou copie hors ligne) : seules les matières qui passent les règles restent. */
export function relireMatieres(brutes: unknown): readonly MatiereLue[] | null {
  if (!Array.isArray(brutes)) return null;
  const lues: MatiereLue[] = [];
  for (const brut of brutes) {
    if (typeof brut !== "object" || brut === null) continue;
    const { fichier, ...reste } = brut as Record<string, unknown>;
    const x = lireMatiereBibliotheque(reste);
    if (x) lues.push({ ...x, fichier: lireFichier(fichier) });
  }
  const ajour = new Set(matieresAJour(lues).map((x) => `${x.id}@${x.version}`));
  return lues.filter((x) => ajour.has(`${x.id}@${x.version}`)).sort((a, b) => a.categorie.localeCompare(b.categorie, "fr") || a.nom.localeCompare(b.nom, "fr"));
}

function garder(brutes: unknown): void {
  try {
    globalThis.localStorage?.setItem(CLE_HORS_LIGNE, JSON.stringify(brutes));
  } catch {
    /* stockage indisponible : rien n'est gardé */
  }
}
function copieHorsLigne(): readonly MatiereLue[] | null {
  try {
    const t = globalThis.localStorage?.getItem(CLE_HORS_LIGNE);
    return t ? relireMatieres(JSON.parse(t)) : null;
  } catch {
    return null;
  }
}

/** Matières à jour rangées en base ; sans réseau, la dernière copie gardée ; `null` si rien n'est lisible. */
export async function lireBibliothequeMatieres(): Promise<LectureMatieres | null> {
  try {
    const r = await fetch(ADRESSE_MATIERES, { credentials: "include" });
    if (!r.ok) throw new Error(String(r.status));
    const corps = (await r.json()) as { matieres?: unknown };
    const lues = relireMatieres(corps.matieres);
    if (!lues) throw new Error("corps");
    garder(corps.matieres);
    return { matieres: lues, horsLigne: false };
  } catch {
    const copie = copieHorsLigne();
    return copie ? { matieres: copie, horsLigne: true } : null;
  }
}

// --- (F12, lot 5a) Images des textures -------------------------------------------------------------------------------

export const adresseTexture = (empreinte: string): string => `/sandbox/bibliotheque/textures/${empreinte}`;
const CACHE_TEXTURES = "fadi-sandbox-textures";

/** Empreinte SHA-256 (hexadécimal) d'octets, par l'API Web Crypto. */
async function sha256(octets: ArrayBuffer): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", octets));
  return Array.from(h, (x) => x.toString(16).padStart(2, "0")).join("");
}

/**
 * Image d'une texture de la bibliothèque, en data URI, par son empreinte : lue sur le serveur (puis gardée pour le hors
 * ligne) ou dans la copie gardée. L'empreinte des octets reçus est contrôlée ; `null` si l'image est illisible.
 */
export async function imageTextureBibliotheque(empreinte: string): Promise<string | null> {
  if (!/^[0-9a-f]{64}$/.test(empreinte)) return null;
  const adresse = adresseTexture(empreinte);
  let cache: Cache | null = null;
  try {
    cache = (await globalThis.caches?.open(CACHE_TEXTURES)) ?? null;
  } catch {
    cache = null;
  }
  let reponse: Response | undefined;
  try {
    reponse = (await cache?.match(adresse)) ?? undefined;
  } catch {
    reponse = undefined;
  }
  if (!reponse) {
    try {
      const r = await fetch(adresse, { credentials: "include" });
      if (!r.ok) return null;
      reponse = r;
      try {
        await cache?.put(adresse, r.clone());
      } catch {
        /* stockage indisponible : rien n'est gardé */
      }
    } catch {
      return null;
    }
  }
  const type = reponse.headers.get("content-type")?.split(";")[0]?.trim();
  if (type !== "image/png" && type !== "image/jpeg") return null;
  const octets = await reponse.arrayBuffer();
  if ((await sha256(octets)) !== empreinte) return null;
  let binaire = "";
  const o = new Uint8Array(octets);
  for (let i = 0; i < o.length; i += 0x8000) binaire += String.fromCharCode(...o.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(binaire)}`;
}
