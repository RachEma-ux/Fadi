/**
 * Liens de consultation de la Planche du Sandbox (cas 4 du catalogue des extensions, étape 7d : D11-F18-018 ; maquette
 * `analyses/catalogue-extensions/cas-4/maquettes/etape-7-hote.png`, quart 7d).
 *
 * Routes du compte, montées sous `/sandbox/consultations` (compte connecté exigé, 401 sinon) :
 *
 *   GET  /                 → { liens: [{ jeton, nom, creeLe, echeance, mesure, revoqueLe }] } — liens du compte, du plus
 *                            récent au plus ancien (sans le dessin) : tous les liens actifs (révocables), et les 200
 *                            derniers liens révoqués ou échus ;
 *   POST /                 { nom, modele, echeance: "AAAA-MM-JJ" | null, mesure: booléen } → 201 { lien } — copie figée
 *                            du dessin (relu par `lireModelePlanche` : jamais cru sur parole), jeton aléatoire ;
 *                            forme fautive → 400 invalid_input (champ nommé) ; dessin de plus de 8 Mo → 413 ;
 *                            200 liens actifs déjà → 409 limite (la liste reste bornée et chaque lien actif révocable) ;
 *   POST /:jeton/revoquer  → { lien } — révoque (définitif) ; lien d'un autre compte ou inconnu → 404.
 *
 * Route publique, montée sous `/consultation/api` (sans compte) :
 *
 *   GET  /:jeton           → { nom, creeLe, mesure, modele } ; révoqué, échu (la veille de l'échéance passée, heure
 *                            suisse), inconnu ou d'un compte qui n'est pas actif → 404 { error: "indisponible" }, sans
 *                            dire lequel.
 *   GET  /:jeton/textures/:empreinte                → { texture } (F12, lot 5c) : état d'une texture servie par le
 *                            serveur, seulement si une matière du dessin figé l'emploie ;
 *   GET  /:jeton/textures/:empreinte/original       → l'original ; GET /:jeton/textures/:empreinte/derives/:niveau.:format
 *                            → un dérivé prêt. Lien indisponible ou texture absente du dessin → 404, sans dire lequel.
 *
 * Réponses jamais mises en cache ; aucune écriture n'est possible par le lien.
 */
import { randomBytes } from "node:crypto";
import express, { Router, type Response } from "express";
import { COPIE_HEURES_MAX, lireModelePlanche, sansRetoursC5 } from "@parcours/sandbox-planche-model";
import { pool } from "../db/client.js";
import { requireAuth } from "../middleware/require-auth.js";
import { ligneDerive, ligneOriginal, lireTextureRangee, EMPREINTE_TEXTURE } from "../lib/sandbox-textures.js";
import { DERIVE_TEXTURE, servirFichierTexture } from "./sandbox-textures.js";

/** Taille maximale du dessin figé (le corps JSON entier). */
export const LIMITE_CONSULTATION = "8mb";
const JOUR = /^(\d{4})-(\d{2})-(\d{2})$/;
/** Liens actifs au plus par compte ; liens inactifs listés au plus. */
export const LIENS_ACTIFS_MAX = 200;
const INACTIFS_LISTES = 200;
/** Lien actif : ni révoqué ni échu (heure suisse). */
const ACTIF = "revoque_le IS NULL AND (echeance IS NULL OR echeance >= (now() AT TIME ZONE 'Europe/Zurich')::date)";

const prive = (_req: unknown, res: Response, next: () => void) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
};

interface LigneConsultation {
  jeton: string;
  nom: string;
  cree_le: Date;
  echeance: string | null;
  mesure: boolean;
  revoque_le: Date | null;
  copie_jusqua: Date | null;
}
const lien = (l: LigneConsultation) => ({ jeton: l.jeton, nom: l.nom, creeLe: l.cree_le.toISOString(), echeance: l.echeance, mesure: l.mesure, revoqueLe: l.revoque_le ? l.revoque_le.toISOString() : null, copieJusqua: l.copie_jusqua ? l.copie_jusqua.toISOString() : null });
const COLONNES = "jeton, nom, cree_le, to_char(echeance, 'YYYY-MM-DD') AS echeance, mesure, revoque_le, copie_jusqua";

/** Date « AAAA-MM-JJ » réelle (pas de 31 février). */
function jourValide(v: string): boolean {
  const m = JOUR.exec(v);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === v;
}

export const sandboxConsultationsRouter = Router();
sandboxConsultationsRouter.use(requireAuth);
sandboxConsultationsRouter.use(prive);
sandboxConsultationsRouter.use(express.json({ limit: LIMITE_CONSULTATION }));

sandboxConsultationsRouter.get("/", async (req, res) => {
  // Tous les liens actifs (bornés à LIENS_ACTIFS_MAX par la création) restent listés, donc révocables ; seuls les plus
  // anciens liens révoqués ou échus sortent de la liste.
  const r = await pool.query<LigneConsultation>(
    `SELECT * FROM (
       (SELECT ${COLONNES} FROM sandbox_consultations WHERE proprietaire_id = $1 AND ${ACTIF})
       UNION ALL
       (SELECT ${COLONNES} FROM sandbox_consultations WHERE proprietaire_id = $1 AND NOT (${ACTIF}) ORDER BY cree_le DESC LIMIT ${INACTIFS_LISTES})
     ) l ORDER BY cree_le DESC`,
    [req.user!.id],
  );
  res.json({ liens: r.rows.map(lien) });
});

sandboxConsultationsRouter.post("/", async (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const invalide = (champ: string, message: string) => void res.status(400).json({ error: "invalid_input", message, champs: [champ] });
  const nom = typeof b["nom"] === "string" ? b["nom"].trim() : "";
  if (nom.length < 1 || nom.length > 120) return invalide("nom", "Nom : 1 à 120 caractères.");
  if (typeof b["mesure"] !== "boolean") return invalide("mesure", "Mesure : permise ou non.");
  const heures = b["dureeHeures"] ?? null;
  const duree = typeof heures === "number" ? Math.floor(heures * 3600000) : null;
  if (heures !== null && (duree === null || !Number.isSafeInteger(duree) || duree <= 0 || !Number.isFinite(new Date(Date.now()+duree).getTime())))
    return invalide("dureeHeures", "Durée hors réseau invalide.");
  if (typeof heures === "number" && heures > COPIE_HEURES_MAX) return invalide("dureeHeures", `Durée hors réseau : ${COPIE_HEURES_MAX / 24} jours au plus.`);
  const echeance = b["echeance"] ?? null;
  if (echeance !== null && (typeof echeance !== "string" || !jourValide(echeance))) return invalide("echeance", "Échéance : une date AAAA-MM-JJ, ou aucune.");
  const dessin = lireModelePlanche(b["modele"]);
  const modele = dessin && sansRetoursC5(dessin);
  if (!modele) return invalide("modele", "Dessin illisible.");
  const actifs = await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM sandbox_consultations WHERE proprietaire_id = $1 AND ${ACTIF}`, [req.user!.id]);
  if ((actifs.rows[0]?.n ?? 0) >= LIENS_ACTIFS_MAX) return void res.status(409).json({ error: "limite", message: `${LIENS_ACTIFS_MAX} liens actifs au plus : révoquez-en un.` });
  const jeton = randomBytes(24).toString("base64url");
  const r = await pool.query<LigneConsultation>(
    `INSERT INTO sandbox_consultations (jeton, proprietaire_id, nom, modele, mesure, echeance, copie_jusqua)
       VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $7::bigint IS NULL THEN NULL ELSE
         LEAST(now() + $7::bigint * interval '1 millisecond',
               (($6::date + 1)::timestamp AT TIME ZONE 'Europe/Zurich')) END) RETURNING ${COLONNES}`,
    [jeton, req.user!.id, nom, JSON.stringify(modele), b["mesure"], echeance, duree],
  );
  res.status(201).json({ lien: lien(r.rows[0]!) });
});

sandboxConsultationsRouter.post("/:jeton/revoquer", async (req, res) => {
  const r = await pool.query<LigneConsultation>(
    `UPDATE sandbox_consultations SET revoque_le = COALESCE(revoque_le, now()) WHERE jeton = $1 AND proprietaire_id = $2 RETURNING ${COLONNES}`,
    [String(req.params["jeton"]), req.user!.id],
  );
  if (!r.rows[0]) return void res.status(404).json({ error: "not_found", message: "Lien introuvable." });
  res.json({ lien: lien(r.rows[0]) });
});

/** Route publique : un lien révoqué, échu ou inconnu répond de la même façon. */
export const consultationPubliqueRouter = Router();
consultationPubliqueRouter.use(prive);
consultationPubliqueRouter.get("/:jeton", async (req, res) => {
  const jeton = String(req.params["jeton"]);
  const indisponible = () => void res.status(404).json({ error: "indisponible", message: "Lien indisponible." });
  if (!/^[A-Za-z0-9_-]{32}$/.test(jeton)) return indisponible();
  const r = await pool.query<{ nom: string; cree_le: Date; mesure: boolean; modele: unknown; copie_jusqua: Date | null; maintenant: Date }>(
    `SELECT nom, cree_le, mesure, modele, copie_jusqua, now() AS maintenant FROM sandbox_consultations
      WHERE jeton = $1 AND ${ACTIF}
        AND EXISTS (SELECT 1 FROM users u WHERE u.id = proprietaire_id AND u.status = 'active' AND u.deletion_requested_at IS NULL)`,
    [jeton],
  );
  const l = r.rows[0];
  if (!l) return indisponible();
  // Les anciennes copies peuvent avoir été créées avant le filtrage au dépôt.
  const dessin=lireModelePlanche(l.modele);
  const modele=dessin && sansRetoursC5(dessin);
  if(!modele)return indisponible();
  res.setHeader("X-Robots-Tag", "noindex");
  res.json({ nom: l.nom, creeLe: l.cree_le.toISOString(), mesure: l.mesure, modele,
    copieJusqua: l.copie_jusqua?.toISOString() ?? null, maintenant: l.maintenant.toISOString() });
});

/**
 * (F12, lot 5c) Une texture trop grande pour voyager dans la Planche est servie par le serveur, derrière un compte. Par
 * un lien de consultation, la personne sans compte la reçoit aussi, mais seulement si une matière du dessin figé de ce
 * lien actif l'emploie : le jeton n'ouvre aucune autre image.
 */
async function textureDuLien(jeton: string, empreinte: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{32}$/.test(jeton) || !EMPREINTE_TEXTURE.test(empreinte)) return false;
  const r = await pool.query(
    `SELECT 1 FROM sandbox_consultations
      WHERE jeton = $1
        AND revoque_le IS NULL AND (echeance IS NULL OR echeance >= (now() AT TIME ZONE 'Europe/Zurich')::date)
        -- même condition que ACTIF, écrite en clair (garde BD-2.5 : aucune nouvelle interpolation SQL)
        AND EXISTS (SELECT 1 FROM users u WHERE u.id = proprietaire_id AND u.status = 'active' AND u.deletion_requested_at IS NULL)
        AND jsonb_typeof(modele->'annotations'->'materiaux') = 'object'
        AND EXISTS (SELECT 1 FROM jsonb_each(modele->'annotations'->'materiaux') m WHERE m.value->'texture'->>'empreinte' = $2)`,
    [jeton, empreinte],
  );
  return r.rowCount === 1;
}

const textureIndisponible = (res: Response) => void res.status(404).json({ error: "indisponible", message: "Lien indisponible." });

consultationPubliqueRouter.get("/:jeton/textures/:empreinte", async (req, res) => {
  const empreinte = String(req.params["empreinte"]);
  if (!(await textureDuLien(String(req.params["jeton"]), empreinte))) return textureIndisponible(res);
  const t = await lireTextureRangee(empreinte);
  if (!t) return textureIndisponible(res);
  res.setHeader("X-Robots-Tag", "noindex");
  res.json({ texture: t });
});

consultationPubliqueRouter.get("/:jeton/textures/:empreinte/original", async (req, res) => {
  const empreinte = String(req.params["empreinte"]);
  if (!(await textureDuLien(String(req.params["jeton"]), empreinte))) return textureIndisponible(res);
  await servirFichierTexture(res, await ligneOriginal(empreinte));
});

consultationPubliqueRouter.get("/:jeton/textures/:empreinte/derives/:fichier", async (req, res) => {
  const empreinte = String(req.params["empreinte"]);
  const m = DERIVE_TEXTURE.exec(String(req.params["fichier"]));
  if (!m || !(await textureDuLien(String(req.params["jeton"]), empreinte))) return textureIndisponible(res);
  await servirFichierTexture(res, await ligneDerive(empreinte, m[1]!, m[2]!));
});
