/** F22.2 : profils de plateau personnels montés sous /sandbox/preferences. */
import { Router, type Request } from "express";
import { pool } from "../db/client.js";

type Profil = { nom: string; plateauMm: [number, number, number]; echelle: number; seuilMm: number };
type Ligne = { profils: Record<string, Profil> };
const maximum = 20;
const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const dimension = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0.000001 && v <= 1_000_000;

function nomValide(nom: unknown): string | null {
  if (typeof nom !== "string") return null;
  const propre = nom.normalize("NFC").trim();
  return propre.length > 0 && propre.length <= 60 && !/[\x00-\x1f\x7f]/.test(propre) && !/[\uD800-\uDFFF]/u.test(propre)
    ? propre : null;
}

function lireProfil(v: unknown): Profil | null {
  if (!objet(v) || Object.keys(v).some((k) => !["nom", "plateauMm", "echelle", "seuilMm"].includes(k))) return null;
  const nom = nomValide(v["nom"]);
  const a = v["plateauMm"];
  const echelle = v["echelle"], seuilMm = v["seuilMm"];
  if (!nom || !Array.isArray(a) || a.length !== 3 || !dimension(a[0]) || !dimension(a[1]) || !dimension(a[2]) || !dimension(echelle) || !dimension(seuilMm)) return null;
  return { nom, plateauMm: [a[0], a[1], a[2]], echelle, seuilMm };
}

const cle = (nom: string) => nom.toLocaleLowerCase("fr").normalize("NFC");
const profils = (ligne?: Ligne): Profil[] => Object.values(ligne?.profils ?? {}).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));

/** Le compte attendu, lectures comprises, évite une réponse ou une écriture si la session change après l'affichage.
 * En-tête distinct de `X-Fadi-Compte`, que la page pose sur toute écriture avec l'empreinte du compte. Il ne sélectionne jamais le propriétaire : les requêtes utilisent uniquement req.user. */
function compteActif(req: Request): string | null {
  const actif = req.user?.id;
  return actif && req.get("X-Fadi-Compte-Affiche") === encodeURIComponent(actif) ? actif : null;
}

export const sandboxProfilsImpressionRouter = Router();
sandboxProfilsImpressionRouter.get("/", async (req, res) => {
  const compte = compteActif(req);
  if (!compte) { res.status(409).json({ error: "compte_change" }); return; }
  const r = await pool.query<Ligne>("SELECT profils FROM sandbox_profils_impression WHERE proprietaire_id = $1", [compte]);
  res.json({ compte, profils: profils(r.rows[0]) });
});

sandboxProfilsImpressionRouter.put("/", async (req, res) => {
  const compte = compteActif(req);
  if (!compte) { res.status(409).json({ error: "compte_change" }); return; }
  const profil = lireProfil(req.body);
  if (!profil) { res.status(400).json({ error: "invalid_input" }); return; }
  // Verrou de la ligne de compte lors d'un upsert. Deux onglets ne réécrivent ni la liste lue ni les profils des autres :
  // un seul profil change ; la limite est réévaluée sur la ligne verrouillée.
  const r = await pool.query<Ligne>(
    `INSERT INTO sandbox_profils_impression (proprietaire_id, profils)
     VALUES ($1, jsonb_build_object($2::text, $3::jsonb))
     ON CONFLICT (proprietaire_id) DO UPDATE SET profils = sandbox_profils_impression.profils || EXCLUDED.profils
     WHERE sandbox_profils_impression.profils ? $2::text OR
       jsonb_array_length(jsonb_path_query_array(sandbox_profils_impression.profils, '$.*')) < $4
     RETURNING profils`,
    [compte, cle(profil.nom), JSON.stringify(profil), maximum],
  );
  if (!r.rows[0]) { res.status(409).json({ error: "trop_de_profils" }); return; }
  res.json({ compte, profils: profils(r.rows[0]) });
});

sandboxProfilsImpressionRouter.delete("/", async (req, res) => {
  const compte = compteActif(req);
  if (!compte) { res.status(409).json({ error: "compte_change" }); return; }
  const nom = nomValide(req.query["nom"]);
  if (!nom) { res.status(400).json({ error: "invalid_input" }); return; }
  const r = await pool.query<Ligne>(
    "UPDATE sandbox_profils_impression SET profils = profils - $2::text WHERE proprietaire_id = $1 RETURNING profils",
    [compte, cle(nom)],
  );
  res.json({ compte, profils: profils(r.rows[0]) });
});
