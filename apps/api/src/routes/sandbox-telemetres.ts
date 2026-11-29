/**
 * Profils des télémètres laser de la Planche du Sandbox (cas 4 du catalogue, lot C1, étape 3 : D1-F19-028 ; toute marque,
 * maquettes c1-etape-3c et 3d validées le 28.11.2026). Interface ≠ base de données : le profil d'un appareil (identifiants
 * Bluetooth, format de la trame, unité) est une donnée, rangée en base (`sandbox_telemetres_profils`) avec sa source :
 * documentation du fabricant, apprentissage sur l'appareil (deux tirs) ou saisie depuis sa notice. Les services Bluetooth
 * que le navigateur doit ouvrir pour lire un appareil sans profil sont aussi des données (`sandbox_telemetres_services`),
 * complétées au fil des appareils. Tables livrées vides ; la Planche n'en code aucune valeur.
 *
 * Route montée sous `/sandbox/telemetres` (compte connecté exigé, 401 sinon) :
 *
 *   GET    /profils      → 200 { profils: [{ id, fabricant, modele, prefixeNom, service, caracteristique, format, decalage, unite, source, origine }] }
 *   POST   /profils      { fabricant?, modele, prefixeNom, service, caracteristique, format, decalage, unite, origine: "appris" | "saisi" }
 *                        → 201 { profil } ; la source est écrite par le serveur (« appris sur l'appareil, le JJ.MM.AAAA »…)
 *   DELETE /profils/:id  → 204 (profil appris ou saisi seulement ; un profil du fabricant n'est pas oublié d'ici : 403)
 *   GET    /services     → 200 { services: [{ service, source }] }
 *   POST   /services     { service } → 201 { service, source } (saisi depuis la notice d'un appareil)
 */
import { randomUUID } from "node:crypto";
import { Router } from "express";
import { FORMATS_TRAME, UNITES_TRAME, estProfilTelemetre } from "@parcours/sandbox-planche-model";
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
  origine: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const COLONNES = "id, fabricant, modele, prefixe_nom, service, caracteristique, format, decalage, unite, source, origine";
const versProfil = (l: Ligne) => ({ id: l.id, fabricant: l.fabricant, modele: l.modele, prefixeNom: l.prefixe_nom, service: l.service, caracteristique: l.caracteristique, format: l.format, decalage: l.decalage, unite: l.unite, source: l.source, origine: l.origine });
// Date du jour en heure suisse (« 28.11.2026 »), comme dans les maquettes.
const jour = () => new Intl.DateTimeFormat("fr-CH", { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date());

export const sandboxTelemetresRouter = Router();
sandboxTelemetresRouter.use(requireAuth);
sandboxTelemetresRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});

sandboxTelemetresRouter.get("/profils", async (_req, res) => {
  const r = await pool.query<Ligne>(`SELECT ${COLONNES} FROM sandbox_telemetres_profils ORDER BY fabricant, modele, id`);
  res.json({ profils: r.rows.map(versProfil) });
});

sandboxTelemetresRouter.post("/profils", async (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const origine = b["origine"];
  if (origine !== "appris" && origine !== "saisi") return void res.status(400).json({ erreur: "origine : « appris » ou « saisi »" });
  const source = origine === "appris" ? `appris sur l'appareil, le ${jour()}` : `saisi depuis la notice de l'appareil, le ${jour()}`;
  const profil = {
    id: randomUUID(),
    fabricant: typeof b["fabricant"] === "string" && b["fabricant"].trim() ? b["fabricant"].trim() : "non renseigné",
    modele: typeof b["modele"] === "string" ? b["modele"].trim() : "",
    prefixeNom: typeof b["prefixeNom"] === "string" ? b["prefixeNom"].trim() : "",
    service: typeof b["service"] === "string" ? b["service"].toLowerCase() : "",
    caracteristique: typeof b["caracteristique"] === "string" ? b["caracteristique"].toLowerCase() : "",
    format: b["format"],
    decalage: b["decalage"],
    unite: b["unite"],
    source,
  };
  if (!estProfilTelemetre(profil)) return void res.status(400).json({ erreur: `profil incomplet ou mal formé (formats : ${FORMATS_TRAME.join(", ")} ; unités : ${Object.keys(UNITES_TRAME).join(", ")})` });
  const r = await pool.query<Ligne>(
    `INSERT INTO sandbox_telemetres_profils (id, fabricant, modele, prefixe_nom, service, caracteristique, format, decalage, unite, source, origine) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING ${COLONNES}`,
    [profil.id, profil.fabricant, profil.modele, profil.prefixeNom, profil.service, profil.caracteristique, profil.format, profil.decalage, profil.unite, profil.source, origine],
  );
  res.status(201).json({ profil: versProfil(r.rows[0]!) });
});

sandboxTelemetresRouter.delete("/profils/:id", async (req, res) => {
  const id = String(req.params["id"] ?? "");
  const r = await pool.query<{ origine: string }>("SELECT origine FROM sandbox_telemetres_profils WHERE id = $1", [id]);
  if (!r.rows[0]) return void res.status(404).json({ erreur: "profil inconnu" });
  if (r.rows[0].origine === "fabricant") return void res.status(403).json({ erreur: "un profil du fabricant ne s'oublie pas depuis la Planche" });
  await pool.query("DELETE FROM sandbox_telemetres_profils WHERE id = $1", [id]);
  res.status(204).end();
});

sandboxTelemetresRouter.get("/services", async (_req, res) => {
  const r = await pool.query<{ service: string; source: string }>("SELECT service, source FROM sandbox_telemetres_services ORDER BY service");
  res.json({ services: r.rows });
});

sandboxTelemetresRouter.post("/services", async (req, res) => {
  const s = typeof req.body?.service === "string" ? req.body.service.trim().toLowerCase() : "";
  if (!UUID.test(s)) return void res.status(400).json({ erreur: "service : identifiant Bluetooth complet attendu (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx)" });
  const source = `saisi depuis la notice d'un appareil, le ${jour()}`;
  const r = await pool.query<{ service: string; source: string }>(
    "INSERT INTO sandbox_telemetres_services (service, source) VALUES ($1, $2) ON CONFLICT (service) DO UPDATE SET service = EXCLUDED.service RETURNING service, source",
    [s, source],
  );
  res.status(201).json(r.rows[0]);
});
