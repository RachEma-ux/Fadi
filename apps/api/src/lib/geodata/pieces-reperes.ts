import type { DeclarationStatut } from "@parcours/geodata-model";
import { lireDeclarationEnregistree } from "@parcours/geodata-model";
import { lireArchivesDeclarees } from "./archives-publication.js";
import { requete, type Executeur } from "./acces.js";

const PIECES = "SELECT chemin, empreinte FROM geodata_fichiers WHERE chemin = ANY($1::text[]) AND retire_le IS NULL ORDER BY chemin";

const objet = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {});

/**
 * Déclarations de statut encore opposables, par version puis par indicateur (GDE-L08). Une déclaration peut citer la pièce
 * justificative qui la fonde, par son rôle dans l'inventaire des archives de la version : si cette pièce est retirée de
 * l'archive ou remplacée par d'autres octets, la déclaration ne vaut plus, sans toucher aux autres indicateurs ni à la
 * version. Une déclaration sans pièce citée vaut tant que la version est lisible.
 * Versions communes et qualifiées seulement, comme le catalogue des repères. `verrou` retient les pièces jusqu'à la fin de
 * la transaction (écriture seulement), dans l'ordre des chemins, le même qu'à la publication d'une version.
 */
export async function declarationsOpposables(ex: Executeur, versions: readonly string[], verrou = false):
  Promise<Map<string, Map<string, DeclarationStatut>>> {
  const lignes = await requete<{ id: string; annotations: unknown; archives: unknown }>(
    `SELECT id, controles->'annotations' AS annotations, controles->'archives' AS archives FROM geodata_versions
      WHERE id = ANY($1::text[]) AND espace_id IS NULL AND qualification = 'qualifiee' AND controles ? 'annotations'`, [[...new Set(versions)]], ex);
  const candidates = lignes.flatMap((v) => Object.entries(objet(v.annotations)).flatMap(([indicateur, valeur]) => {
    const declaration = lireDeclarationEnregistree(valeur);
    return declaration ? [{ version: v.id, indicateur, declaration, archives: v.archives }] : [];
  }));
  const piece = (c: (typeof candidates)[number]) => {
    try {
      const inventaire = lireArchivesDeclarees(c.archives);
      return Object.hasOwn(inventaire, c.declaration.piece!) ? inventaire[c.declaration.piece!] : undefined;
    } catch { return undefined; }
  };
  const citees = candidates.flatMap((c) => (c.declaration.piece === undefined ? [] : piece(c)?.fichier ?? []));
  const presentes = new Map(citees.length === 0 ? [] : (await requete<{ chemin: string; empreinte: string }>(
    verrou ? PIECES + " FOR SHARE" : PIECES, [[...new Set(citees)]], ex)).map((f) => [f.chemin, f.empreinte]));
  const opposables = new Map<string, Map<string, DeclarationStatut>>();
  for (const c of candidates) {
    if (c.declaration.piece !== undefined) {
      const p = piece(c);
      if (!p || presentes.get(p.fichier) !== p.empreinte) continue;
    }
    const deVersion = opposables.get(c.version) ?? new Map<string, DeclarationStatut>();
    opposables.set(c.version, deVersion.set(c.indicateur, c.declaration));
  }
  return opposables;
}
