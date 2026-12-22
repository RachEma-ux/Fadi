/**
 * Catalogue de sources du globe de Studio 05 (ASP-L16-1), en lecture seule :
 *
 *   GET /studio05/api/catalogues/actif                   → { catalogue } ; null avec son motif quand il n'y en a pas
 *   GET /studio05/api/catalogues/:id/versions/:revision  → la révision gardée par une étude, 404 si elle n'existe pas
 */
import { Router } from "express";
import type { CatalogueGlobe } from "@parcours/geodata-model";
import { espacePersonnel, introuvable, requete, VERSION_CONSULTABLE } from "../lib/geodata/acces.js";
import { restreindreCatalogue } from "../lib/studio05-catalogues.js";
import { requireAuth } from "../middleware/require-auth.js";

export const studio05CataloguesRouter = Router();
studio05CataloguesRouter.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });
studio05CataloguesRouter.use(requireAuth);

studio05CataloguesRouter.get("/actif", async (req, res) => {
  const [derniere] = await requete<{ catalogue: CatalogueGlobe }>("SELECT catalogue FROM studio05_catalogues ORDER BY import_ordre DESC LIMIT 1");
  if (!derniere) return res.json({ catalogue: null, motif: "aucun_import" });
  // Seules les sources communes encore publiées et consultables sont montrées.
  const espace = await espacePersonnel(req.user!.id);
  const consultables = await requete<{ cle: string }>(
    `SELECT DISTINCT s.cle FROM geodata_sources s JOIN geodata_versions v ON v.source_id = s.id
      WHERE s.cle = ANY($2::text[]) AND s.espace_id IS NULL AND v.espace_id IS NULL AND ${VERSION_CONSULTABLE("v", "$1")}`,
    [espace.id, derniere.catalogue.notices.map((n) => n.id)]);
  const catalogue = restreindreCatalogue(derniere.catalogue, new Set(consultables.map((s) => s.cle)));
  res.json(catalogue.notices.length > 0 ? { catalogue } : { catalogue: null, motif: "non_consultable" });
});

/** Révision telle qu'elle a été rangée : elle décrit des sources, elle ne donne accès à aucune. */
studio05CataloguesRouter.get("/:id/versions/:revision", async (req, res) => {
  const [ligne] = await requete<{ catalogue: CatalogueGlobe }>(
    "SELECT catalogue FROM studio05_catalogues WHERE catalogue_id = $1 AND revision = $2", [req.params.id, req.params.revision]);
  if (!ligne) return introuvable(res);
  res.json(ligne.catalogue);
});
