/**
 * Exigences BIM de la Planche (famille F16, lot 5, point 87 validé le 30.11.2026) : lecture. Interface ≠ base de
 * données : la Planche ne code aucune exigence ; elle lit ici les ensembles rangés en base depuis des fichiers sourcés
 * importés par l'administrateur (`routes/admin/exigences.ts`), puis copie celui qu'on choisit dans la Planche.
 *
 * Route montée sous `/sandbox/exigences` (compte connecté exigé, 401 sinon) :
 *
 *   GET / → 200 { ensembles: [{ nom, edition, source, exigences: [{ classe, jeu, propriete, table }] }] }
 */
import { Router } from "express";
import { requireAuth } from "../middleware/require-auth.js";
import { lireEnsembles } from "../lib/sandbox-exigences.js";

export const sandboxExigencesRouter = Router();
sandboxExigencesRouter.use(requireAuth);

sandboxExigencesRouter.get("/", async (_req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ ensembles: await lireEnsembles() });
});
