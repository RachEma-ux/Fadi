import type { FenetreVue } from "./annotations.js";
import type { Modele } from "./geometrie-libre.js";
import { terrainSiteDe } from "./terrain-site.js";

/** Les identifiants pointent vers les versions exactes du relevé natif, jamais vers un jeu « courant ». */
export function versionsTerrainDocumentaire(m: Modele, w: FenetreVue): { readonly versions: readonly string[]; readonly occurrence: string } | null {
  if (w.scene || w.nature || w.coupe !== "aucune" || w.elevation) return null;
  const t = terrainSiteDe(m);
  if (!t) return null;
  const o = m.racine.occurrences[t.occurrence];
  if (!o?.verrouille || o.masquee || (o.balise &&
      (w.remplacements?.cachees?.includes(o.balise) || m.annotations?.balises[o.balise]?.visible === false))) return null;
  if (!Array.isArray(t.info.sources) || !t.info.sources.length || t.info.sources.length > 20) return null;
  const ids = new Set<string>();
  for (const s of t.info.sources) {
    if (!s || typeof s.versionId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(s.versionId)) return null;
    ids.add(s.versionId);
  }
  return {versions: [...ids].sort(), occurrence: t.occurrence};
}
