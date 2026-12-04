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
