/**
 * `POST /contexte-point` { lon, lat } : contexte d'un point (B3), en lecture seule et sans migration.
 *
 * Une position consultée est une donnée personnelle : elle voyage dans le corps de la demande, jamais dans l'adresse (les
 * journaux d'accès gardent les adresses), n'est ni journalisée ni reprise dans la réponse ou un message d'erreur.
 */
import { Router } from "express";
import { z } from "zod";
import { pool } from "../../db/client.js";
import { erreur } from "../../lib/geodata/acces.js";
import { contextePoint } from "../../lib/geodata/contexte-point.js";

export const contextePointRouter = Router();

const point = z.strictObject({ lon: z.number().min(-180).max(180), lat: z.number().min(-90).max(90) });

contextePointRouter.post("/contexte-point", async (req, res) => {
  const p = point.safeParse(req.body);
  if (!p.success) return erreur(res, 400, "invalid_input", "Point lon/lat attendu.", { champs: ["lon", "lat"] });
  res.json(await contextePoint(pool, p.data.lon, p.data.lat));
});
