/**
 * Catalogue de sources du globe de Studio 05 (ASP-L16-1, migration 0139). Le contenu vient d'un fichier livré avec les
 * sources GeoData, archivé tel quel (`geodata_fichiers`) puis rangé ici par révision. Une révision rangée ne change plus :
 * une étude qui l'a choisie la relit toujours. Une base sans fichier reste vide, sans catalogue de secours.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Pool, PoolClient } from "pg";
import { ContenuCatalogueGlobeSchema, type CatalogueGlobe } from "@parcours/geodata-model";

type Executeur = Pick<PoolClient, "query"> | Pick<Pool, "query">;

/** Chemin du catalogue dans le dossier des sources livrées (et dans `geodata_fichiers`). */
export const CHEMIN_CATALOGUE_GLOBE = "registre/studio05-catalogue-globe.json";

export type BilanCatalogueGlobe =
  | { readonly etat: "absent" }
  | { readonly etat: "charge" | "inchange"; readonly id: string; readonly revision: string; readonly notices: number };

/**
 * Range la révision du fichier livré ; la relancer ne crée rien. Un contenu différent sous une révision déjà rangée est
 * refusé : la correction porte une nouvelle révision.
 */
export async function chargerCatalogueGlobe(ex: Executeur, dossier: string): Promise<BilanCatalogueGlobe> {
  const fichier = join(dossier, CHEMIN_CATALOGUE_GLOBE);
  if (!existsSync(fichier)) return { etat: "absent" };
  const octets = readFileSync(fichier);
  const catalogue: CatalogueGlobe = {
    ...ContenuCatalogueGlobeSchema.parse(JSON.parse(octets.toString("utf8"))),
    sha256Archive: createHash("sha256").update(octets).digest("hex"),
  };
  const { id, revision } = catalogue.reference.catalogue;
  const bilan = { id, revision, notices: catalogue.notices.length };
  const ajout = await ex.query(
    `INSERT INTO studio05_catalogues (catalogue_id, revision, empreinte, catalogue) VALUES ($1, $2, $3, $4)
     ON CONFLICT (catalogue_id, revision) DO NOTHING RETURNING catalogue_id`,
    [id, revision, catalogue.sha256Archive, JSON.stringify(catalogue)]);
  if (ajout.rows.length > 0) return { etat: "charge", ...bilan };
  const { rows } = await ex.query<{ empreinte: string }>("SELECT empreinte FROM studio05_catalogues WHERE catalogue_id = $1 AND revision = $2", [id, revision]);
  if (rows[0]?.empreinte !== catalogue.sha256Archive) throw new Error(`Catalogue du globe ${id} : la révision ${revision} est déjà rangée avec un autre contenu ; donnez une nouvelle révision.`);
  return { etat: "inchange", ...bilan };
}

export function ligneBilanCatalogueGlobe(b: BilanCatalogueGlobe): string {
  if (b.etat === "absent") return "Catalogue du globe : aucun fichier livré.";
  return `Catalogue du globe ${b.id}, révision ${b.revision} : ${b.notices} source${b.notices > 1 ? "s" : ""}, ${b.etat === "charge" ? "rangée" : "déjà en base"}.`;
}

/** Ne garde que les notices des sources données, avec les pays et producteurs qu'elles citent. */
export function restreindreCatalogue(catalogue: CatalogueGlobe, sources: ReadonlySet<string>): CatalogueGlobe {
  const notices = catalogue.notices.filter((n) => sources.has(n.id));
  const pays = new Set(notices.map((n) => n.paysId));
  const fournisseurs = new Set(notices.map((n) => n.fournisseurId));
  return { ...catalogue, notices, pays: catalogue.pays.filter((p) => pays.has(p.id)), fournisseurs: catalogue.fournisseurs.filter((f) => fournisseurs.has(f.id)) };
}
