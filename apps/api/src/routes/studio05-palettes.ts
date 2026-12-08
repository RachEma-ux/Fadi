import { Router } from "express";
import { z } from "zod";
import { requete, transaction } from "../lib/geodata/acces.js";

export const palettesPrivees05 = Router();
const hex = z.string().regex(/^#[a-f0-9]{6}$/i);
const palette = z.strictObject({
  id: z.uuid(), nom: z.string().trim().min(1).max(60),
  couleurs: z.strictObject({ Bâti: hex, Végétation: hex, Eau: hex, Voirie: hex }),
});
palettesPrivees05.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});

palettesPrivees05.get("/", async (req, res) => {
  const palettes = await requete("SELECT id,nom,couleurs FROM studio05_palettes_privees WHERE utilisateur_id=$1 ORDER BY cree_le,id", [req.user!.id]);
  res.json({ palettes });
});

palettesPrivees05.post("/", async (req, res) => {
  const lu = palette.safeParse(req.body);
  if (!lu.success) { res.status(400).json({ error: "invalid_input" }); return; }
  const { id, nom, couleurs } = lu.data;
  const utilisateur = req.user!.id;
  const reponse = await transaction(async client => {
    // Sérialise la limite de 20 entrées et les réessais d’un même appareil.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["studio05-palettes:" + utilisateur]);
    const [existante] = await requete(`SELECT (nom=$3 AND couleurs=$4::jsonb) AS identique
      FROM studio05_palettes_privees WHERE utilisateur_id=$1 AND id=$2`, [utilisateur,id,nom,JSON.stringify(couleurs)],client);
    if (existante) return existante.identique ? { status:200, body:lu.data } : { status:409, body:{ error:"creation_conflict" } };
    const [compte] = await requete("SELECT count(*)::int AS n FROM studio05_palettes_privees WHERE utilisateur_id=$1", [utilisateur], client);
    if (Number(compte?.n) >= 20) return { status:409, body:{ error:"palette_limit", message:"Les 20 palettes privées sont enregistrées." } };
    await client.query("INSERT INTO studio05_palettes_privees(utilisateur_id,id,nom,couleurs) VALUES($1,$2,$3,$4)", [utilisateur,id,nom,JSON.stringify(couleurs)]);
    return { status:201, body:lu.data };
  });
  res.status(reponse.status).json(reponse.body);
});
