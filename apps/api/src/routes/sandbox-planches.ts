/**
 * Planches du Sandbox enregistrées sur le serveur (écart 7 de l'audit des extensions ; option A retenue par le maître
 * d'ouvrage le 29.11.2026) : les Planches du compte, privées, chacune avec un numéro de version. La copie du navigateur
 * reste la première écrite ; le serveur en garde une seconde, relue avant d'écrire. Interface ≠ base de données : la
 * table `sandbox_planches` ne contient que ce que le compte a dessiné.
 *
 * Routes du compte, montées sous `/sandbox/planches` (compte connecté exigé, 401 sinon ; jamais mises en cache) :
 *
 *   GET    /       → { planches: [{ id, nom, version, modifieLe, taille }] } — Planches du compte, sans le dessin ;
 *   GET    /:id    → { id, nom, version, modifieLe, modele } ; absente → 404 ;
 *   PUT    /:id    { nom, modele, versionBase, operations } → { id, nom, version, modifieLe } :
 *                  - forme fautive ou dessin illisible (`lireModelePlanche`, la lecture du navigateur) → 400 invalid_input,
 *                    champ nommé ; dessin de plus de 8 Mo → 413 ;
 *                  - opération d'une extension non installée pour le compte, ou sans la permission « modifier le
 *                    modèle » (`jugerOperationsDeclarees`) → 422 operation_refusee, opération et motif nommés ;
 *                  - version du serveur différente de `versionBase` (enregistrée ailleurs entre-temps, ou retirée) →
 *                    409 conflit, avec la version du serveur ; rien n'est écrit ;
 *                  - 50 Planches déjà et celle-ci nouvelle → 409 limite ;
 *                  sinon la version avance de 1 ; rien n'est écrit à moitié ;
 *   DELETE /:id?version=N → 204 ; version différente → 409 conflit ; absente → 404.
 */
import express, { Router, type Response } from "express";
import { BORNES_PLANCHE_SERVEUR, IDENTIFIANT_PLANCHE, jugerOperationsDeclarees, lireEnregistrementPlanche } from "@parcours/sandbox-planche-model";
import { pool } from "../db/client.js";
import { requireAuth } from "../middleware/require-auth.js";
import { lireLignesPaquets } from "../lib/addon-paquets-lecture.js";
import { paquetsDuCompte } from "../lib/addon-paquets.js";
import { choixPaquetsDe } from "./sandbox-preferences.js";

/** Taille maximale d'un enregistrement (le corps JSON entier), comme le lien de consultation. */
export const LIMITE_PLANCHE = "8mb";

const prive = (_req: unknown, res: Response, next: () => void) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
};

interface LignePlanche {
  id: string;
  nom: string;
  version: number;
  modifie_le: Date;
  taille: number;
}
const fiche = (l: LignePlanche) => ({ id: l.id, nom: l.nom, version: l.version, modifieLe: l.modifie_le.toISOString(), taille: l.taille });
const COLONNES = "id, nom, version, modifie_le, taille";

export const sandboxPlanchesRouter = Router();
sandboxPlanchesRouter.use(requireAuth);
sandboxPlanchesRouter.use(prive);
sandboxPlanchesRouter.use(express.json({ limit: LIMITE_PLANCHE }));

const introuvable = (res: Response) => void res.status(404).json({ error: "not_found", message: "Planche introuvable." });

sandboxPlanchesRouter.get("/", async (req, res) => {
  const r = await pool.query<LignePlanche>(`SELECT ${COLONNES} FROM sandbox_planches WHERE proprietaire_id = $1 ORDER BY modifie_le DESC, id`, [req.user!.id]);
  res.json({ planches: r.rows.map(fiche) });
});

sandboxPlanchesRouter.get("/:id", async (req, res) => {
  const id = String(req.params["id"]);
  if (!IDENTIFIANT_PLANCHE.test(id)) return introuvable(res);
  const r = await pool.query<LignePlanche & { modele: unknown }>(`SELECT ${COLONNES}, modele FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2`, [req.user!.id, id]);
  const l = r.rows[0];
  if (!l) return introuvable(res);
  res.json({ ...fiche(l), modele: l.modele });
});

sandboxPlanchesRouter.put("/:id", async (req, res) => {
  const id = String(req.params["id"]);
  if (!IDENTIFIANT_PLANCHE.test(id)) return void res.status(400).json({ error: "invalid_input", message: "Identifiant de Planche invalide.", champs: ["id"] });
  const lu = lireEnregistrementPlanche(req.body);
  if (!lu.ok) return void res.status(400).json({ error: "invalid_input", message: lu.champ === "modele" ? "Dessin illisible." : `Champ invalide : ${lu.champ}.`, champs: [lu.champ] });
  const e = lu.enregistrement;
  if (e.operations.length) {
    const installees = paquetsDuCompte(await lireLignesPaquets(), await choixPaquetsDe(req.user!.id)).map((p) => p.fiche);
    const refus = jugerOperationsDeclarees(e.operations, installees);
    if (refus) return void res.status(422).json({ error: "operation_refusee", message: "Opération d'extension refusée.", operation: refus });
  }
  const texte = JSON.stringify(e.modele);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Un enregistrement à la fois par compte : la version lue est celle qu'on remplace.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('sandbox_planches:' || $1))", [req.user!.id]);
    const avant = (await client.query<LignePlanche>(`SELECT ${COLONNES} FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2`, [req.user!.id, id])).rows[0];
    const versionServeur = avant?.version ?? 0;
    if (versionServeur !== e.versionBase) {
      await client.query("ROLLBACK");
      return void res.status(409).json({ error: "conflit", message: "La Planche a changé sur le serveur.", serveur: avant ? fiche(avant) : null });
    }
    // Même nom et même dessin que la version du serveur (réouverture de la Planche) : rien n'est écrit, la version reste.
    if (avant) {
      const meme = (await client.query<{ meme: boolean }>("SELECT (nom = $3 AND modele = $4::jsonb) AS meme FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [req.user!.id, id, e.nom, texte])).rows[0]?.meme === true;
      if (meme) {
        await client.query("ROLLBACK");
        return void res.json(fiche(avant));
      }
    }
    if (!avant) {
      const n = (await client.query<{ n: number }>("SELECT count(*)::int AS n FROM sandbox_planches WHERE proprietaire_id = $1", [req.user!.id])).rows[0]?.n ?? 0;
      if (n >= BORNES_PLANCHE_SERVEUR.planches) {
        await client.query("ROLLBACK");
        return void res.status(409).json({ error: "limite", message: `${BORNES_PLANCHE_SERVEUR.planches} Planches au plus par compte.` });
      }
    }
    const r = await client.query<LignePlanche>(
      `INSERT INTO sandbox_planches (proprietaire_id, id, nom, modele, version, taille, operations)
            VALUES ($1, $2, $3, $4::jsonb, 1, $5, $6::jsonb)
       ON CONFLICT (proprietaire_id, id) DO UPDATE
            SET nom = EXCLUDED.nom, modele = EXCLUDED.modele, version = sandbox_planches.version + 1, taille = EXCLUDED.taille,
                operations = EXCLUDED.operations, modifie_le = now()
       RETURNING ${COLONNES}`,
      [req.user!.id, id, e.nom, texte, Buffer.byteLength(texte), JSON.stringify(e.operations)],
    );
    await client.query("COMMIT");
    const l = r.rows[0]!;
    res.json({ id: l.id, nom: l.nom, version: l.version, modifieLe: l.modifie_le.toISOString() });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
});

sandboxPlanchesRouter.delete("/:id", async (req, res) => {
  const id = String(req.params["id"]);
  if (!IDENTIFIANT_PLANCHE.test(id)) return introuvable(res);
  const v = Number(req.query["version"]);
  if (!Number.isInteger(v) || v < 1) return void res.status(400).json({ error: "invalid_input", message: "Version attendue.", champs: ["version"] });
  const r = await pool.query<LignePlanche>(`DELETE FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2 AND version = $3 RETURNING ${COLONNES}`, [req.user!.id, id, v]);
  if (r.rows[0]) return void res.status(204).end();
  const l = (await pool.query<LignePlanche>(`SELECT ${COLONNES} FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2`, [req.user!.id, id])).rows[0];
  if (!l) return introuvable(res);
  res.status(409).json({ error: "conflit", message: "La Planche a changé sur le serveur.", serveur: fiche(l) });
});
