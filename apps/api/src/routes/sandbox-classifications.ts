/**
 * Tables de classification de la Planche (famille F16, lot 4, point 83 validé le 30.11.2026) : recherche. Interface ≠
 * base de données : la Planche ne code aucune table ; elle cherche ici dans les tables rangées en base depuis des
 * fichiers sourcés importés par l'administrateur (`routes/admin/classifications.ts`). Sans table, la recherche le dit.
 *
 * Route montée sous `/sandbox/classifications` (compte connecté exigé, 401 sinon) :
 *
 *   GET /?q=texte → 200 { tables, resultats: [{ table, edition, source, code, libelle, niveau }] } — par code (début) ou
 *                   libellé (contient), sans casse ; texte trop long → 400.
 */
import { Router } from "express";
import { requireAuth } from "../middleware/require-auth.js";
import { BORNES_RECHERCHE, chercherCodes } from "../lib/sandbox-classifications.js";

export const sandboxClassificationsRouter = Router();
sandboxClassificationsRouter.use(requireAuth);

sandboxClassificationsRouter.get("/", async (req, res) => {
  const q = req.query["q"];
  if (q !== undefined && (typeof q !== "string" || q.length > BORNES_RECHERCHE.texte)) return void res.status(400).json({ error: "invalid_input", detail: `q : ${BORNES_RECHERCHE.texte} caractères au plus` });
  res.setHeader("Cache-Control", "private, no-store");
  res.json(await chercherCodes(q ?? ""));
});
