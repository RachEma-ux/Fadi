/**
 * F18 · import d'un schéma paramétrique depuis un fichier JSON.
 * Tout est vérifié avant le moindre effet : taille bornée, JSON lu sans réviseur, puis validation complète du schéma
 * (validerSchema : clés exactes, références, cycles, types, limites). Rien n'est exécuté : le script n'est compilé
 * qu'au moment où l'utilisateur demande l'aperçu ou l'application.
 */
import { validerSchema, type SchemaParametrique } from "./schema-parametrique.js";

/** Taille maximale d'un fichier de schéma importé, en octets (un schéma de 64 nœuds en tient largement moins). */
export const MAX_OCTETS_SCHEMA_IMPORT = 64 * 1024;
export type RefusImportSchema = "taille" | "json" | "forme" | "reference" | "cycle" | "type" | "limite" | "unite";
export type ImportSchema =
  | { readonly ok: true; readonly schema: SchemaParametrique; readonly renomme: boolean }
  | { readonly ok: false; readonly raison: RefusImportSchema; readonly noeud?: string };

const octets = (texte: string): number => new TextEncoder().encode(texte).length;

/** Lit un schéma importé. `ids` : identifiants déjà présents dans la Planche ; un identifiant pris reçoit un suffixe libre. */
export function lireSchemaImporte(texte: string, ids: readonly string[]): ImportSchema {
  if (texte.length > MAX_OCTETS_SCHEMA_IMPORT || octets(texte) > MAX_OCTETS_SCHEMA_IMPORT) return { ok: false, raison: "taille" };
  let brut: unknown;
  try { brut = JSON.parse(texte.charCodeAt(0) === 0xfeff ? texte.slice(1) : texte); } catch { return { ok: false, raison: "json" }; }
  const r = validerSchema(brut);
  if (!r.ok) return r;
  if (!ids.includes(r.schema.id)) return { ok: true, schema: r.schema, renomme: false };
  const racine = r.schema.id.slice(0, 32);
  let i = 2, id = `${racine}-${i}`;
  while (ids.includes(id)) id = `${racine}-${++i}`;
  const renomme = validerSchema({ ...r.schema, id });
  return renomme.ok ? { ok: true, schema: renomme.schema, renomme: true } : { ok: false, raison: "forme" };
}
