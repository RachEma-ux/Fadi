/**
 * Exigences BIM de la Planche — import par l'administrateur (famille F16, lot 5, point 87 validé le 30.11.2026). Monté
 * dans `adminRouter`, donc derrière `requirePlatformRole("admin")` : 404 pour tout non-administrateur.
 *
 *   POST /admin/addons/exigences?essai=1  { ensemble, edition, source, fichier, contenu (octets CSV en base 64) }
 *                                         → 200 { exigences, classes, refus } : jugement seul, rien n'est écrit.
 *   POST /admin/addons/exigences          même corps → 201 { ensemble, refus } : fichier archivé tel quel avec
 *                                         l'ensemble, exigences rangées, journalisé (`admin.exigences.imported`).
 *                                         Refus entier → 400 { error: "invalid_file", motif: vide | en-tete |
 *                                         trop-de-lignes | aucune-exigence | ensemble-existant, detail }.
 *   GET  /admin/addons/exigences          { ensembles: [{ id, nom, edition, source, fichier, taille, empreinte, importeLe, exigences }] }
 *   GET  /admin/addons/exigences/:id      l'ensemble et son fichier archivé (octets en base 64) ; inconnu → 404.
 */
import express, { Router } from "express";
import { BORNES_ARCHIVE, estNomArchive, lireOctetsArchive } from "../../lib/sandbox-fichiers.js";
import { importerEnsemble, jugerEnsemble, lireEnteteEnsemble, lireFichierEnsemble, listerEnsembles } from "../../lib/sandbox-exigences.js";
import { clientIp } from "../../lib/audit.js";

export const adminExigencesRouter = Router();
const corps = express.json({ limit: BORNES_ARCHIVE.corps });

adminExigencesRouter.post("/addons/exigences", corps, async (req, res) => {
  const { essai } = req.query as Record<string, unknown>;
  if (essai !== undefined && essai !== "1") return void res.status(400).json({ error: "invalid_input", detail: "essai : 1" });
  const b = req.body as Record<string, unknown> | null;
  const entete = b && typeof b === "object" && !Object.keys(b).some((k) => !["ensemble", "edition", "source", "fichier", "contenu"].includes(k)) ? lireEnteteEnsemble(b) : null;
  if (!b || !entete || !estNomArchive(b["fichier"])) {
    return void res.status(400).json({ error: "invalid_input", detail: `{ ensemble, edition, source, fichier (${BORNES_ARCHIVE.nom} caractères au plus, sans chemin), contenu (base 64) }` });
  }
  const octets = lireOctetsArchive(b["contenu"]);
  if (!octets.ok) return void res.status(octets.statut).json({ error: octets.statut === 413 ? "too_large" : "invalid_input", detail: octets.detail });
  if (essai === "1") {
    const j = await jugerEnsemble(entete, new TextDecoder("utf-8").decode(octets.octets));
    if (!j.ok) return void res.status(400).json({ error: "invalid_file", motif: j.erreur, detail: j.detail });
    return void res.json({ exigences: j.exigences.length, classes: j.classes, refus: j.refus });
  }
  const r = await importerEnsemble(req.user!.id, entete, b["fichier"], octets.octets, clientIp(req));
  if (!r.ok) return void res.status(400).json({ error: "invalid_file", motif: r.erreur, detail: r.detail });
  res.status(201).json({ ensemble: r.ensemble, refus: r.refus });
});

adminExigencesRouter.get("/addons/exigences", async (_req, res) => {
  res.json({ ensembles: await listerEnsembles() });
});

adminExigencesRouter.get("/addons/exigences/:id", async (req, res) => {
  const e = await lireFichierEnsemble(String(req.params["id"]));
  if (!e) return void res.status(404).json({ error: "not_found" });
  res.json(e);
});
