/**
 * Client des nuanciers (famille F12, lot 3, validation 98). Seul appelant de `/sandbox/bibliotheque/nuanciers` : les
 * teintes sont des données de la base, chargées par l'administrateur, lues ici et relues avec les règles du modèle de la
 * Planche ; la Planche n'en code aucune (RAL et NCS sont sous licence). La dernière liste lue est gardée dans le
 * navigateur pour le hors-ligne : sans réseau, la Planche la montre et le dit.
 */
import { lireTeinteNuancier, teintesAJour, type TeinteNuancier } from "@parcours/sandbox-planche-model";

export const ADRESSE_NUANCIERS = "/sandbox/bibliotheque/nuanciers";
const CLE_HORS_LIGNE = "fadi.sandbox.nuanciers";

/** Fichier d'où vient une teinte, tel que le serveur l'a archivé. */
export interface FichierTeinte {
  readonly id: string;
  readonly nom: string;
  readonly importeLe: string;
}
export type TeinteLue = TeinteNuancier & { readonly fichier: FichierTeinte | null };
export type LectureNuanciers = { readonly teintes: readonly TeinteLue[]; readonly horsLigne: boolean };

const lireFichier = (v: unknown): FichierTeinte | null => {
  if (typeof v !== "object" || v === null) return null;
  const { id, nom, importeLe } = v as Record<string, unknown>;
  return typeof id === "string" && typeof nom === "string" && typeof importeLe === "string" ? { id, nom, importeLe } : null;
};

/** Relit une liste brute (réponse de l'API ou copie hors ligne) : seules les teintes qui passent les règles restent. */
export function relireTeintes(brutes: unknown): readonly TeinteLue[] | null {
  if (!Array.isArray(brutes)) return null;
  const lues: TeinteLue[] = [];
  for (const brut of brutes) {
    if (typeof brut !== "object" || brut === null) continue;
    const { fichier, ...reste } = brut as Record<string, unknown>;
    const x = lireTeinteNuancier(reste);
    if (x) lues.push({ ...x, fichier: lireFichier(fichier) });
  }
  // teintesAJour garde les objets reçus (avec leur fichier) : la version la plus haute de chaque code, rangée.
  return teintesAJour(lues) as readonly TeinteLue[];
}

function garder(brutes: unknown): void {
  try {
    globalThis.localStorage?.setItem(CLE_HORS_LIGNE, JSON.stringify(brutes));
  } catch {
    /* stockage indisponible : rien n'est gardé */
  }
}
function copieHorsLigne(): readonly TeinteLue[] | null {
  try {
    const t = globalThis.localStorage?.getItem(CLE_HORS_LIGNE);
    return t ? relireTeintes(JSON.parse(t)) : null;
  } catch {
    return null;
  }
}

/** Teintes à jour rangées en base ; sans réseau, la dernière copie gardée ; `null` si rien n'est lisible. */
export async function lireNuanciers(): Promise<LectureNuanciers | null> {
  try {
    const r = await fetch(ADRESSE_NUANCIERS, { credentials: "include" });
    if (!r.ok) throw new Error(String(r.status));
    const corps = (await r.json()) as { teintes?: unknown };
    const lues = relireTeintes(corps.teintes);
    if (!lues) throw new Error("corps");
    garder(corps.teintes);
    return { teintes: lues, horsLigne: false };
  } catch {
    const copie = copieHorsLigne();
    return copie ? { teintes: copie, horsLigne: true } : null;
  }
}
