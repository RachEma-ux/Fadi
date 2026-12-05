/**
 * Tables de classification de la Planche — import par l'administrateur (famille F16, lot 4, point 83 validé le
 * 30.11.2026). Monté dans `adminRouter`, donc derrière `requirePlatformRole("admin")` : 404 pour tout non-administrateur.
 *
 *   POST /admin/addons/classifications?essai=1  { table, edition, source, fichier, contenu (octets CSV en base 64) }
 *                                               → 200 { codes, niveaux, refus } : jugement seul, rien n'est écrit.
 *   POST /admin/addons/classifications          même corps → 201 { table, refus, niveaux } : fichier archivé tel quel
 *                                               avec la table, codes rangés, journalisé (`admin.classification.imported`).
 *                                               Refus entier → 400 { error: "invalid_file", motif: vide | en-tete |
 *                                               trop-de-lignes | aucun-code | table-existante, detail }.
 *   GET  /admin/addons/classifications          { tables: [{ id, nom, edition, source, fichier, taille, empreinte, importeLe, codes }] }
 *   GET  /admin/addons/classifications/:id      la table et son fichier archivé (octets en base 64) ; inconnue → 404.
 */
import express, { Router } from "express";
import { BORNES_ARCHIVE, estNomArchive, lireOctetsArchive } from "../../lib/sandbox-fichiers.js";
import { importerTable, jugerTable, lireEnteteTable, lireFichierTable, listerTables } from "../../lib/sandbox-classifications.js";
import { clientIp } from "../../lib/audit.js";

export const adminClassificationsRouter = Router();
const corps = express.json({ limit: BORNES_ARCHIVE.corps });

adminClassificationsRouter.post("/addons/classifications", corps, async (req, res) => {
  const { essai } = req.query as Record<string, unknown>;
  if (essai !== undefined && essai !== "1") return void res.status(400).json({ error: "invalid_input", detail: "essai : 1" });
  const b = req.body as Record<string, unknown> | null;
  const entete = b && typeof b === "object" && !Object.keys(b).some((k) => !["table", "edition", "source", "fichier", "contenu"].includes(k)) ? lireEnteteTable(b) : null;
  if (!b || !entete || !estNomArchive(b["fichier"])) {
    return void res.status(400).json({ error: "invalid_input", detail: `{ table, edition, source, fichier (${BORNES_ARCHIVE.nom} caractères au plus, sans chemin), contenu (base 64) }` });
  }
  const octets = lireOctetsArchive(b["contenu"]);
  if (!octets.ok) return void res.status(octets.statut).json({ error: octets.statut === 413 ? "too_large" : "invalid_input", detail: octets.detail });
  if (essai === "1") {
    const j = await jugerTable(entete, new TextDecoder("utf-8").decode(octets.octets));
    if (!j.ok) return void res.status(400).json({ error: "invalid_file", motif: j.erreur, detail: j.detail });
    return void res.json({ codes: j.codes.length, niveaux: j.niveaux, refus: j.refus });
  }
  const r = await importerTable(req.user!.id, entete, b["fichier"], octets.octets, clientIp(req));
  if (!r.ok) return void res.status(400).json({ error: "invalid_file", motif: r.erreur, detail: r.detail });
  res.status(201).json({ table: r.table, refus: r.refus, niveaux: r.niveaux });
});

adminClassificationsRouter.get("/addons/classifications", async (_req, res) => {
  res.json({ tables: await listerTables() });
});

adminClassificationsRouter.get("/addons/classifications/:id", async (req, res) => {
  const t = await lireFichierTable(String(req.params["id"]));
  if (!t) return void res.status(404).json({ error: "not_found" });
  res.json(t);
});
