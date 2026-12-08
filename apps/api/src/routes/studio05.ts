import { scenariosStudio05 } from "./studio05-scenarios.js";
import { Router } from "express";
import { z } from "zod";
import { lireConfiguration, type Configuration } from "@parcours/domain-model";
import { CatalogueGlobeSchema } from "@parcours/geodata-model";
import { capacites, espacePersonnel, introuvable, requete, transaction, VERSION_CONSULTABLE } from "../lib/geodata/acces.js";
import { requireAuth } from "../middleware/require-auth.js";

import { publications05 } from "./studio05-publications.js";

export const studio05Router = Router();
studio05Router.use(requireAuth);
studio05Router.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });
studio05Router.use(scenariosStudio05);
studio05Router.use(publications05);

const brouillon = z.custom<Configuration>(value => {
  try { lireConfiguration(value); return true; } catch { return false; }
});
const creation = z.strictObject({ configuration: brouillon, creationId: z.uuid().optional() });
const ecriture = z.strictObject({ configuration: brouillon, expectedRevision: z.int().positive().max(2147483646) });
const idValide = (valeur: string) => /^[1-9]\d{0,17}$/.test(valeur);

const lisible = ` JOIN geodata_versions v ON v.id=s.geodata_version_id JOIN geodata_fichiers f ON f.chemin=s.fichier_chemin
  WHERE f.retire_le IS NULL AND f.empreinte=s.catalogue->>'sha256Archive' AND ${VERSION_CONSULTABLE("v", "$1")}`;

async function selectionValide(configuration: Configuration, utilisateur: string) {
  const g = configuration.globe;
  if (!g || (!g.pays && !g.notice)) return true;
  if (!g.catalogue) return false;
  const espace = await espacePersonnel(utilisateur);
  const [row] = await requete(`SELECT s.catalogue FROM studio05_catalogues_versions s ${lisible} AND s.catalogue_id=$2 AND s.revision=$3`,
    [espace.id, g.catalogue.id, g.catalogue.revision]);
  if (!row) return false;
  const catalogue = CatalogueGlobeSchema.parse(row.catalogue);
  return (!g.pays || catalogue.pays.some(p => p.id === g.pays))
    && (!g.notice || catalogue.notices.some(n => n.id === g.notice && (!g.pays || n.paysId === g.pays) && n.categories.includes(g.categorie)));
}

studio05Router.get("/studies", async (req, res) => {
  const studies = await requete(`SELECT e.id, e.revision, v.configuration->'cadre'->>'nom' AS nom, v.enregistre_le
    FROM studio05_etudes e JOIN studio05_etudes_versions v ON v.etude_id=e.id AND v.revision=e.revision
    WHERE e.utilisateur_id=$1 AND NOT e.archivee ORDER BY e.id DESC`, [req.user!.id]);
  res.json({ studies });
});
studio05Router.post("/studies", async (req, res) => {
  const entree = creation.safeParse(req.body);
  if (!entree.success) { res.status(400).json({ error: "invalid_input" }); return; }
  if (!await selectionValide(entree.data.configuration, req.user!.id)) { res.status(422).json({ error: "invalid_catalogue_selection" }); return; }
  const etude = await transaction(async c => {
    const [row] = await requete<{id: string; revision: number}>(`INSERT INTO studio05_etudes (utilisateur_id,revision,creation_id) VALUES ($1,1,$2)
      ON CONFLICT(utilisateur_id,creation_id) DO NOTHING RETURNING id,revision`, [req.user!.id, entree.data.creationId ?? null], c);
    if (!row) {
      const [precedente] = await requete(`SELECT e.id,e.revision FROM studio05_etudes e JOIN studio05_etudes_versions v ON v.etude_id=e.id AND v.revision=1
        WHERE e.utilisateur_id=$1 AND e.creation_id=$2 AND NOT e.archivee AND e.revision=1 AND v.configuration=$3::jsonb`,
        [req.user!.id, entree.data.creationId, JSON.stringify(entree.data.configuration)], c);
      return precedente ? { status: 200, body: precedente } : { status: 409, body: { error: "revision_conflict" } };
    }
    await c.query("INSERT INTO studio05_etudes_versions(etude_id,revision,configuration) VALUES ($1,1,$2)", [row.id, entree.data.configuration]);
    return { status: 201, body: row };
  });
  res.status(etude.status).json(etude.body);
});
studio05Router.get(["/studies/:id", "/studies/:id/versions/:revision"], async (req, res) => {
  const { id, revision } = req.params;
  if (typeof id !== "string" || !idValide(id) || (revision !== undefined && (typeof revision !== "string" || !/^[1-9]\d{0,9}$/.test(revision) || Number(revision) > 2147483647))) return introuvable(res);
  const [row] = await requete(`SELECT e.id, v.revision, v.configuration FROM studio05_etudes e
    JOIN studio05_etudes_versions v ON v.etude_id=e.id AND v.revision=coalesce($3::integer,e.revision)
    WHERE e.id=$1 AND e.utilisateur_id=$2 AND NOT e.archivee`, [id, req.user!.id, revision ?? null]);
  if (!row) return introuvable(res);
  res.json(row);
});
studio05Router.put("/studies/:id", async (req, res) => {
  const entree = ecriture.safeParse(req.body);
  if (!idValide(req.params.id)) return introuvable(res);
  if (!entree.success) { res.status(400).json({ error: "invalid_input" }); return; }
  if (!await selectionValide(entree.data.configuration, req.user!.id)) { res.status(422).json({ error: "invalid_catalogue_selection" }); return; }
  const resultat = await transaction(async c => {
    const valeurs = [req.params.id, req.user!.id, entree.data.expectedRevision];
    const [row] = await requete<{id: string; revision: number}>(`UPDATE studio05_etudes SET revision=revision+1
      WHERE id=$1 AND utilisateur_id=$2 AND revision=$3 AND NOT archivee RETURNING id,revision`, valeurs, c);
    if (!row) {
      const [actuelle] = await requete("SELECT revision FROM studio05_etudes WHERE id=$1 AND utilisateur_id=$2 AND NOT archivee", valeurs.slice(0, 2), c);
      return actuelle ? { status: 409, body: { error: "revision_conflict", revision: actuelle.revision } } : { status: 404, body: { error: "not_found" } };
    }
    await c.query("INSERT INTO studio05_etudes_versions(etude_id, revision, configuration) VALUES ($1,$2,$3)", [row.id, row.revision, entree.data.configuration]);
    return { status: 200, body: row };
  });
  res.status(resultat.status).json(resultat.body);
});

studio05Router.post("/studies/:id/archive", async (req, res) => {
  const entree = z.strictObject({ expectedRevision: z.int().positive() }).safeParse(req.body);
  if (!idValide(req.params.id)) return introuvable(res);
  if (!entree.success) { res.status(400).json({ error: "invalid_input" }); return; }
  const [row] = await requete("UPDATE studio05_etudes SET archivee=true WHERE id=$1 AND utilisateur_id=$2 AND revision=$3 AND NOT archivee RETURNING id",
    [req.params.id, req.user!.id, entree.data.expectedRevision]);
  if (row) { res.sendStatus(204); return; }
  const [actuelle] = await requete("SELECT revision FROM studio05_etudes WHERE id=$1 AND utilisateur_id=$2 AND NOT archivee", [req.params.id, req.user!.id]);
  if (!actuelle) return introuvable(res);
  res.status(409).json({ error: "revision_conflict", revision: actuelle.revision });
});

const importCatalogue = z.strictObject({ catalogue: CatalogueGlobeSchema, versionGeoData: z.string().min(1), archive: z.string().min(1).max(200) });
studio05Router.get("/catalogues", async (req, res) => {
  const espace = await espacePersonnel(req.user!.id);
  const catalogues = await requete(`SELECT s.catalogue->'reference' AS reference FROM studio05_catalogues_versions s ${lisible} ORDER BY s.catalogue_id,s.revision`, [espace.id]);
  res.json({ catalogues: catalogues.map(c => c.reference) });
});
studio05Router.get("/catalogues/actif", async (req, res) => {
  const espace = await espacePersonnel(req.user!.id);
  const [actif] = await requete(`SELECT s.catalogue FROM studio05_catalogues_versions s ${lisible} ORDER BY s.import_ordre DESC LIMIT 1`, [espace.id]);
  res.json({ catalogue: actif?.catalogue ?? null });
});
studio05Router.get("/catalogues/:id/versions/:version", async (req, res) => {
  const espace = await espacePersonnel(req.user!.id);
  const [row] = await requete(`SELECT s.catalogue FROM studio05_catalogues_versions s ${lisible} AND s.catalogue_id=$2 AND s.revision=$3`, [espace.id, req.params.id, req.params.version]);
  if (!row) return introuvable(res);
  res.json(row.catalogue);
});
studio05Router.post("/catalogues", async (req, res) => {
  if (!(await capacites(req.user!.id)).has("organiser-catalogue")) { res.status(403).json({ error: "forbidden" }); return; }
  const entree = importCatalogue.safeParse(req.body);
  if (!entree.success) { res.status(400).json({ error: "invalid_input" }); return; }
  const { catalogue, versionGeoData, archive } = entree.data;
  const { id, revision } = catalogue.reference.catalogue;
  const espace = await espacePersonnel(req.user!.id);
  const resultat = await transaction(async c => {
    const [source] = await requete(`SELECT 1 FROM geodata_versions v JOIN geodata_fichiers f ON f.chemin=$2
      WHERE v.id=$3 AND v.espace_id IS NULL AND f.retire_le IS NULL AND f.empreinte=$4 AND v.droits->>'stockage'='autorise'
      AND ${VERSION_CONSULTABLE("v", "$1")} AND f.source_cle=(SELECT cle FROM geodata_sources WHERE id=v.source_id) FOR SHARE OF f,v`,
      [espace.id, archive, versionGeoData, catalogue.sha256Archive], c);
    if (!source) return 404;
    // Le chemin d’import courant peut être remplacé. La copie par empreinte garde les octets de cette version.
    const chemin = "studio05/catalogues/" + catalogue.sha256Archive;
    // Deux importeurs d'une même version prennent leur décision d'idempotence avant toute copie.
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [JSON.stringify([id,revision])]);
    const args = [id,revision,versionGeoData,chemin,JSON.stringify(catalogue)];
    const [existante] = await requete<{identique: boolean}>(`SELECT geodata_version_id=$3 AND fichier_chemin=$4 AND catalogue=$5::jsonb AS identique
      FROM studio05_catalogues_versions WHERE catalogue_id=$1 AND revision=$2`, args, c);
    if (existante) return existante.identique ? 200 : 409;
    await c.query(`INSERT INTO geodata_fichiers (chemin,role,source_cle,type_media,taille,empreinte,contenu)
      SELECT $1,role,source_cle,type_media,taille,empreinte,contenu FROM geodata_fichiers WHERE chemin=$2
      ON CONFLICT (chemin) DO NOTHING`, [chemin, archive]);
    await c.query(`INSERT INTO studio05_catalogues_versions(catalogue_id,revision,geodata_version_id,fichier_chemin,catalogue)
      VALUES ($1,$2,$3,$4,$5)`, args);
    return 201;
  });
  if (resultat === 404) return introuvable(res);
  if (resultat === 409) { res.status(409).json({ error: "immutable_version" }); return; }
  res.status(resultat).json(catalogue.reference);
});
