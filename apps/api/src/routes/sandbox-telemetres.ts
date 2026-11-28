/**
 * Profils des télémètres laser de la Planche du Sandbox (cas 4 du catalogue, lot C1, étape 3 : D1-F19-028). Interface ≠
 * base de données : le profil d'un appareil (identifiants Bluetooth, format de la trame, unité) est une donnée, rangée
 * en base (`sandbox_telemetres_profils`) depuis la documentation publiée par son fabricant ; la Planche le lit ici et
 * n'en code aucun. Table livrée vide : sans profil, aucun appareil n'est reconnu, et la Planche le dit.
 *
 * Route montée sous `/sandbox/telemetres` (compte connecté exigé, 401 sinon) :
 *
 *   GET /profils → 200 { profils: [{ id, fabricant, modele, prefixeNom, service, caracteristique, format, decalage, unite, source }] }
 */
import { Router } from "express";
import { pool } from "../db/client.js";
import { requireAuth } from "../middleware/require-auth.js";

interface Ligne {
  id: string;
  fabricant: string;
  modele: string;
  prefixe_nom: string;
  service: string;
  caracteristique: string;
  format: string;
  decalage: number;
  unite: string;
  source: string;
}

export const sandboxTelemetresRouter = Router();
sandboxTelemetresRouter.use(requireAuth);

sandboxTelemetresRouter.get("/profils", async (_req, res) => {
  const r = await pool.query<Ligne>(
    "SELECT id, fabricant, modele, prefixe_nom, service, caracteristique, format, decalage, unite, source FROM sandbox_telemetres_profils ORDER BY fabricant, modele, id",
  );
  res.setHeader("Cache-Control", "private, no-store");
  res.json({
    profils: r.rows.map((l) => ({ id: l.id, fabricant: l.fabricant, modele: l.modele, prefixeNom: l.prefixe_nom, service: l.service, caracteristique: l.caracteristique, format: l.format, decalage: l.decalage, unite: l.unite, source: l.source })),
  });
});
