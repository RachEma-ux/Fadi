/**
 * Catalogue de sources du globe de Studio 05 (ASP-L16-1), en lecture seule :
 *
 *   GET /studio05/api/catalogues                         → { versions }, de la plus récente à la plus ancienne
 *   GET /studio05/api/catalogues/actif                   → { catalogue } ; null avec son motif quand il n'y en a pas ;
 *                                                          `chargement` tant que l'import livre encore ses sources
 *   GET /studio05/api/catalogues/:id/versions/:revision  → la révision gardée par une étude, avec `retirees`, les sources
 *                                                          qui ne sont plus au catalogue ; 404 si elle n'existe pas
 */
import { Router } from "express";
import type { CatalogueGlobe, VersionCatalogueGlobe } from "@parcours/geodata-model";
import { espacePersonnel, introuvable, requete, VERSION_CONSULTABLE } from "../lib/geodata/acces.js";
import { restreindreCatalogue } from "../lib/studio05-catalogues.js";
import { etatImportAuto } from "../lib/geodata/import-auto.js";
import { requireAuth } from "../middleware/require-auth.js";

export const studio05CataloguesRouter = Router();
studio05CataloguesRouter.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });
studio05CataloguesRouter.use(requireAuth);

/** Sources communes encore publiées et consultables, parmi celles d'un catalogue. */
async function sourcesConsultables(utilisateur: string, catalogue: CatalogueGlobe): Promise<Set<string>> {
  const espace = await espacePersonnel(utilisateur);
  const lignes = await requete<{ cle: string }>(
    `SELECT DISTINCT s.cle FROM geodata_sources s JOIN geodata_versions v ON v.source_id = s.id
      WHERE s.cle = ANY($2::text[]) AND s.espace_id IS NULL AND v.espace_id IS NULL AND ${VERSION_CONSULTABLE("v", "$1")}`,
    [espace.id, catalogue.notices.map((n) => n.id)]);
  return new Set(lignes.map((s) => s.cle));
}

/** Versions gardées, sans leur contenu. */
studio05CataloguesRouter.get("/", async (_req, res) => {
  res.json({ versions: await requete<VersionCatalogueGlobe>(
    `SELECT catalogue_id AS id, revision, catalogue #>> '{reference,dateInstantane}' AS "instantaneDu", jsonb_array_length(catalogue -> 'notices') AS sources
       FROM studio05_catalogues ORDER BY import_ordre DESC LIMIT 100`) });
});

studio05CataloguesRouter.get("/actif", async (req, res) => {
  const [derniere] = await requete<{ catalogue: CatalogueGlobe }>("SELECT catalogue FROM studio05_catalogues ORDER BY import_ordre DESC LIMIT 1");
  const enCours = etatImportAuto().etat === "en-cours";
  if (!derniere) return res.json({ catalogue: null, motif: enCours ? "en_cours" : "aucun_import" });
  const catalogue = restreindreCatalogue(derniere.catalogue, await sourcesConsultables(req.user!.id, derniere.catalogue));
  const chargees = catalogue.notices.length, total = derniere.catalogue.notices.length;
  if (!chargees) return res.json({ catalogue: null, motif: enCours ? "en_cours" : "non_consultable" });
  // Pendant l'import, le catalogue n'a encore qu'une partie de ses sources : l'écran le dit.
  res.json(enCours && chargees < total ? { catalogue, chargement: { chargees, total } } : { catalogue });
});

/**
 * Révision telle qu'elle a été rangée : elle décrit des sources, elle ne donne accès à aucune. Une source retirée depuis
 * reste décrite, et `retirees` la nomme pour que l'écran le dise.
 */
studio05CataloguesRouter.get("/:id/versions/:revision", async (req, res) => {
  // PostgreSQL refuse le caractère nul dans un texte ; aucune révision n'en porte.
  if ([req.params.id, req.params.revision].some((v) => v.includes("\0"))) return introuvable(res);
  const [ligne] = await requete<{ catalogue: CatalogueGlobe }>(
    "SELECT catalogue FROM studio05_catalogues WHERE catalogue_id = $1 AND revision = $2", [req.params.id, req.params.revision]);
  if (!ligne) return introuvable(res);
  const consultables = await sourcesConsultables(req.user!.id, ligne.catalogue);
  res.json({ ...ligne.catalogue, retirees: ligne.catalogue.notices.map((n) => n.id).filter((id) => !consultables.has(id)) });
});
