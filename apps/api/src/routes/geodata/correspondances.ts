/**
 * Tables de correspondance (CPT-328 / CPT-329, D-GD-29) : lecture seule d'un domaine de la liste fermée, chargé en base
 * depuis un fichier sourcé. Réservée à une personne connectée (`requireAuth` du routeur GeoData) ; sans contexte de
 * projet. Réponse bornée (`LIMITE_LECTURE` lignes), source de chaque ligne rendue telle qu'en base.
 *
 *   GET /correspondances?domaine=<domaine>
 *
 * Réponses : 400 (domaine absent ou hors liste), sinon `{ domaine, lignes }` (`lignes` vide : table non chargée).
 */
import { Router } from "express";
import { estDomaineCorrespondance } from "@parcours/geodata-model";
import { pool } from "../../db/client.js";
import { erreur } from "../../lib/geodata/acces.js";
import { lireCorrespondances } from "../../lib/geodata/correspondances.js";

export const correspondancesRouter = Router();

correspondancesRouter.get("/correspondances", async (req, res) => {
  const domaine = req.query["domaine"];
  if (!estDomaineCorrespondance(domaine)) { erreur(res, 400, "parametre_invalide", "Domaine de correspondance inconnu.", { champs: ["domaine"] }); return; }
  res.json({ domaine, lignes: await lireCorrespondances(pool, domaine) });
});
