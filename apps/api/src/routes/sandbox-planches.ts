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
 *                    champ nommé ; dessin de plus de 16 Mo → 413 (`limiteDessin` : un dessin déjà gardé plus lourd
 *                    garde sa taille pour limite) ;
 *                  - opération d'une extension non installée pour le compte, ou sans la permission « modifier le
 *                    modèle » (`jugerOperationsDeclarees`) → 422 operation_refusee, opération et motif nommés ;
 *                  - version du serveur différente de `versionBase` (enregistrée ailleurs entre-temps, ou retirée) →
 *                    409 conflit, avec la version du serveur ; rien n'est écrit ;
 *                  - 50 Planches déjà et celle-ci nouvelle → 409 limite ;
 *                  sinon la version avance de 1 ; rien n'est écrit à moitié ; un dessin qui a perdu son site sans le dire
 *                  (onglet resté sur une ancienne version) en reçoit la mémoire (`garderMemoireSite`) ;
 *   DELETE /:id?version=N → 204 ; version différente → 409 conflit ; absente → 404.
 *
 * F19, jalons sur le compte (suite du lot 1, 30.11.2026) : ce qui suit la Planche en plus de son dessin. Planche absente
 * du compte → 404 (le navigateur renvoie après le premier enregistrement du dessin).
 *
 *   GET    /:id/versions → { infos, registre, jalons: [identifiants des contenus rangés], historique } ; rien encore →
 *                  infos `null`, registre vide ; contenu rangé illisible → 409 illisible (« non lu » n'est pas « vide ») ;
 *   PUT    /:id/versions { infos, registre, base } → même réponse : registre **réuni** avec celui du serveur
 *                  (`fusionnerRegistres`, l'envoi l'emporte pour une même entrée), informations réunies champ par champ
 *                  (`reunirInfosCompte`) : `base` = ce que le navigateur avait lu du compte, `null` ou absente = rien lu.
 *                  Une valeur connue ne s'efface que si elle a changé depuis cette base ; elle laisse alors sa trace dans
 *                  `historique` ; forme fautive → 400 ; contenu rangé illisible → 409 illisible, rien n'est écrit ;
 *   PUT    /:id/jalons/:jalon { contenu } → 201 rangé, 200 déjà rangé ; jalon absent du registre du serveur → 404 ;
 *                  contenu dont l'empreinte n'est pas celle du jalon, ou dessin illisible → 400 ; jamais réécrit ;
 *   GET    /:id/jalons/:jalon → { contenu } ; absent → 404.
 */
import { pontAgents } from "../lib/sandbox-agents-pont.js";
import express, { Router, type Request, type Response } from "express";
import { BORNES_PLANCHE_SERVEUR, IDENTIFIANT_PLANCHE, fusionnerRegistres, jugerOperationsDeclarees, limiteDessin, lireInfosPlancheCompte, lireRegistreCompte, lireTracesInfos, registreCompte, registreVide, reunirInfosCompte, tracerInfos, type InfosPlancheCompte, type Modele, type RegistreVersions, type TraceInfosCompte } from "@parcours/sandbox-planche-model";
import { pool } from "../db/client.js";
import { requireAuth } from "../middleware/require-auth.js";
import { pointsDuDessin, projetsAuSite, tracerProjets } from "../lib/position-projet.js";
import { lireLignesPaquets } from "../lib/addon-paquets-lecture.js";
import { paquetsDuCompte } from "../lib/addon-paquets.js";
import { choixPaquetsDe } from "./sandbox-preferences.js";
import { sandboxEditionsFeuillesRouter } from "./sandbox-editions-feuilles.js";
import { garderMemoireSite } from "../lib/planche-site-garde.js";
import { CORPS_LEGER, corpsPlanche, limiteCorpsPlanche } from "../lib/corps-planche.js";
import { LECTURE_MUETTE_MS, placeEnvoi } from "../lib/dessin-garde.js";
import { jusquAuBout, lireDessin } from "../lib/dessin-a-part.js";
import { emissionsC5 } from "../lib/planche-c3-c5-emission.js";

/** Limite du dessin d'une Planche du compte (`limiteDessin`) ; Planche absente : la limite commune. */
const limiteDe = async (req: Request, id: string): Promise<number> =>
  limiteDessin((await pool.query<{ taille: number }>("SELECT taille FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [req.user!.id, id])).rows[0]?.taille);
/** Un jalon porte le dessin entier en texte : chaque guillemet y compte double dans l'envoi. Le dessin garde sa limite. */
const corpsJalon = corpsPlanche(async (req) => 2 * (await limiteDe(req, String(req.params["id"]))) + 1024);

const prive = (_req: unknown, res: Response, next: () => void) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
};

interface LignePlanche {
  id: string;
  nom: string;
  version: number;
  modifie_le: Date;
  incarnation: string;
  taille: number;
}
const fiche = (l: LignePlanche) => ({ id: l.id, nom: l.nom, version: l.version, modifieLe: l.modifie_le.toISOString(), incarnation: l.incarnation, taille: l.taille });
const COLONNES = "id, nom, version, modifie_le, incarnation, taille";

export const sandboxPlanchesRouter = Router();
sandboxPlanchesRouter.use(requireAuth);
sandboxPlanchesRouter.use(prive);
sandboxPlanchesRouter.put("/:id/jalons/:jalon", corpsJalon);
sandboxPlanchesRouter.put("/:id", corpsPlanche(async (req) => limiteCorpsPlanche(await limiteDe(req, String(req.params["id"])))));
sandboxPlanchesRouter.use(express.json({ limit: "8mb" }));
sandboxPlanchesRouter.use(sandboxEditionsFeuillesRouter);
sandboxPlanchesRouter.use(emissionsC5);

const introuvable = (res: Response) => void res.status(404).json({ error: "not_found", message: "Planche introuvable." });

sandboxPlanchesRouter.get("/", async (req, res) => {
  const r = await pool.query<LignePlanche>(`SELECT ${COLONNES} FROM sandbox_planches WHERE proprietaire_id = $1 ORDER BY modifie_le DESC, id`, [req.user!.id]);
  res.json({ planches: r.rows.map(fiche) });
});

sandboxPlanchesRouter.get("/:id", async (req, res) => {
  const id = String(req.params["id"]);
  if (!IDENTIFIANT_PLANCHE.test(id)) return introuvable(res);
  // Le dessin part tel que la base le garde : un dessin lourd n'est ni relu ni réécrit par le serveur.
  // Seul un dessin lourd prend une place d'envoi : non lu par le client, il occuperait la mémoire du serveur.
  const taille = (await pool.query<{ taille: number }>("SELECT taille FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [req.user!.id, id])).rows[0]?.taille ?? 0;
  if (taille > CORPS_LEGER) {
    if (!placeEnvoi(req.user!.id, res)) return void res.status(429).set("Retry-After", "5").json({ error: "envois_en_cours", message: "Le serveur est très sollicité. Réessayez dans un instant." });
    res.setTimeout(LECTURE_MUETTE_MS, () => res.destroy());
  }
  const r = await pool.query<LignePlanche & { modele: string }>(`SELECT ${COLONNES}, modele::text AS modele FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2`, [req.user!.id, id]);
  const l = r.rows[0];
  if (!l) return introuvable(res);
  res.type("json").send(`${JSON.stringify(fiche(l)).slice(0, -1)},"modele":${l.modele}}`);
});

sandboxPlanchesRouter.put("/:id", jusquAuBout(async (req, res) => {
  const id = String(req.params["id"]);
  if (!IDENTIFIANT_PLANCHE.test(id)) return void res.status(400).json({ error: "invalid_input", message: "Identifiant de Planche invalide.", champs: ["id"] });
  const lu = await lireDessin(req, { genre: "enregistrement" });
  if (!lu.ok) return void res.status(400).json({ error: "invalid_input", message: lu.champ === "modele" ? "Dessin illisible." : `Champ invalide : ${lu.champ}.`, champs: [lu.champ] });
  const e = lu;
  if (e.operations.length) {
    const installees = paquetsDuCompte(await lireLignesPaquets(), await choixPaquetsDe(req.user!.id)).map((p) => p.fiche);
    const refus = jugerOperationsDeclarees(e.operations, installees);
    if (refus) return void res.status(422).json({ error: "operation_refusee", message: "Opération d'extension refusée.", operation: refus });
  }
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
    // Le dessin écrit est pesé ici, jamais l'envoi seul : au-delà de la limite, rien n'est écrit. Un dessin déjà gardé plus
    // lourd (limite abaissée depuis) peut rester à sa taille ou diminuer, pas grossir.
    if (e.dessin.octets > limiteDessin(avant?.taille)) {
      await client.query("ROLLBACK");
      return void res.status(413).json({ error: "payload_too_large", message: "Ce dessin est trop lourd pour être gardé sur le compte." });
    }
    // Mémoire du site : un vieil onglet ne l'efface pas en silence.
    const { texte, octets } = avant
      ? await garderMemoireSite(e, async () => (await client.query<{ modele: string }>("SELECT modele::text AS modele FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [req.user!.id, id])).rows[0]?.modele ?? null)
      : e.dessin;
    // Même nom et même dessin que la version du serveur (réouverture de la Planche) : rien n'est écrit, la version reste.
    // Comparés en texte, octet par octet : l'égalité de deux `jsonb` suit l'ordre alphabétique de la langue, bien plus lent.
    if (avant) {
      const meme = (await client.query<{ meme: boolean }>("SELECT (nom = $3 AND modele::text = ($4::jsonb)::text) AS meme FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [req.user!.id, id, e.nom, texte])).rows[0]?.meme === true;
      if (meme) {
        await client.query("ROLLBACK");
        return void res.json(fiche(avant));
      }
    }
    const deplacee = (await client.query("SELECT 1 FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2 AND planche_lieu(modele) = planche_lieu($3::jsonb)", [req.user!.id, id, texte])).rowCount === 0;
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
      [req.user!.id, id, e.nom, texte, octets, JSON.stringify(e.operations)],
    );
    // Nouvel emplacement : les projets de ce site sont gardés avec la Planche (migration 0145).
    if (deplacee) {
      const modele = JSON.parse(texte) as Modele;
      await tracerProjets(req.user!.id, id, modele, await projetsAuSite(req.user!.id, pointsDuDessin(modele)), client);
    }
    await client.query("COMMIT");
    const l = r.rows[0]!;
    res.json({ id: l.id, nom: l.nom, version: l.version, modifieLe: l.modifie_le.toISOString(), incarnation: l.incarnation });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}));

sandboxPlanchesRouter.delete("/:id", async (req, res) => {
  const id = String(req.params["id"]);
  if (!IDENTIFIANT_PLANCHE.test(id)) return introuvable(res);
  const v = Number(req.query["version"]);
  if (!Number.isInteger(v) || v < 1) return void res.status(400).json({ error: "invalid_input", message: "Version attendue.", champs: ["version"] });
  const compte = req.user!.id;
  const client = await pool.connect();
  let retire: LignePlanche | undefined;
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('sandbox_planches:' || $1))", [compte]);
    retire = (await client.query<LignePlanche>(`DELETE FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2 AND version = $3 RETURNING ${COLONNES}`, [compte, id, v])).rows[0];
    if (retire) await client.query(
      "UPDATE sandbox_agents_jetons SET revoque_le = now() WHERE proprietaire_id = $1 AND planche_id = $2 AND revoque_le IS NULL", [compte, id]);
    await client.query("COMMIT");
  } catch(e) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally { client.release(); }
  if (retire) {
    pontAgents.retirerIncarnation(compte, id, retire.incarnation);
    return void res.status(204).end();
  }
  const l = (await pool.query<LignePlanche>(`SELECT ${COLONNES} FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2`, [req.user!.id, id])).rows[0];
  if (!l) return introuvable(res);
  res.status(409).json({ error: "conflit", message: "La Planche a changé sur le serveur.", serveur: fiche(l) });
});

// --- F19, jalons sur le compte -------------------------------------------------------------------------------------

const presente = async (proprietaire: string, id: string): Promise<boolean> =>
  IDENTIFIANT_PLANCHE.test(id) && (await pool.query("SELECT 1 FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [proprietaire, id])).rowCount === 1;

interface VersionsRangees { infos: InfosPlancheCompte | null; registre: RegistreVersions; historique: TraceInfosCompte[] }
/** Ligne rangée relue ; absente → rien encore ; `null` = rangée mais illisible, jamais prise pour vide. L'historique est rangé avec les informations. */
function relireVersions(v: { infos: unknown; registre: unknown } | undefined): VersionsRangees | null {
  if (!v) return { infos: null, registre: registreVide(), historique: [] };
  const infos = lireInfosPlancheCompte(v.infos);
  const registre = lireRegistreCompte(v.registre);
  return infos && registre ? { infos, registre, historique: lireTracesInfos((v.infos as Record<string, unknown>)["historique"]) } : null;
}
const illisible = (res: Response) => void res.status(409).json({ error: "illisible", message: "Les informations rangées de la Planche sont illisibles ; rien n'est écrit." });

async function etatVersions(proprietaire: string, id: string): Promise<(VersionsRangees & { jalons: string[] }) | null> {
  const v = (await pool.query<{ infos: unknown; registre: unknown }>("SELECT infos, registre FROM sandbox_planches_versions WHERE proprietaire_id = $1 AND planche_id = $2", [proprietaire, id])).rows[0];
  const j = await pool.query<{ jalon_id: string }>("SELECT jalon_id FROM sandbox_planches_jalons WHERE proprietaire_id = $1 AND planche_id = $2 ORDER BY jalon_id", [proprietaire, id]);
  const lu = relireVersions(v);
  return lu && { ...lu, jalons: j.rows.map((x) => x.jalon_id) };
}
async function repondreVersions(res: Response, proprietaire: string, id: string): Promise<void> {
  const e = await etatVersions(proprietaire, id);
  if (!e) return illisible(res);
  res.json({ infos: e.infos, registre: registreCompte(e.registre), jalons: e.jalons, historique: e.historique });
}

sandboxPlanchesRouter.get("/:id/versions", async (req, res) => {
  const id = String(req.params["id"]);
  if (!(await presente(req.user!.id, id))) return introuvable(res);
  await repondreVersions(res, req.user!.id, id);
});

sandboxPlanchesRouter.put("/:id/versions", async (req, res) => {
  const id = String(req.params["id"]);
  const corps: unknown = req.body;
  const b = typeof corps === "object" && corps !== null ? (corps as Record<string, unknown>) : {};
  const infos = lireInfosPlancheCompte(b["infos"]);
  if (!infos) return void res.status(400).json({ error: "invalid_input", message: "Champ invalide : infos.", champs: ["infos"] });
  const base = b["base"] == null ? null : lireInfosPlancheCompte(b["base"]);
  if (b["base"] != null && !base) return void res.status(400).json({ error: "invalid_input", message: "Champ invalide : base.", champs: ["base"] });
  const registre = lireRegistreCompte(b["registre"]);
  if (!registre) return void res.status(400).json({ error: "invalid_input", message: "Champ invalide : registre.", champs: ["registre"] });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('sandbox_planches_versions:' || $1 || ':' || $2))", [req.user!.id, id]);
    if ((await client.query("SELECT 1 FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [req.user!.id, id])).rowCount !== 1) {
      await client.query("ROLLBACK");
      return introuvable(res);
    }
    const avant = relireVersions((await client.query<{ infos: unknown; registre: unknown }>("SELECT infos, registre FROM sandbox_planches_versions WHERE proprietaire_id = $1 AND planche_id = $2", [req.user!.id, id])).rows[0]);
    if (!avant) {
      await client.query("ROLLBACK");
      return illisible(res);
    }
    const reuni = fusionnerRegistres(registre, avant.registre);
    const reunies = reunirInfosCompte(avant.infos, infos, base);
    const historique = tracerInfos(avant.historique, avant.infos, reunies, new Date().toISOString());
    await client.query(
      `INSERT INTO sandbox_planches_versions (proprietaire_id, planche_id, infos, registre) VALUES ($1, $2, $3::jsonb, $4::jsonb)
       ON CONFLICT (proprietaire_id, planche_id) DO UPDATE SET infos = EXCLUDED.infos, registre = EXCLUDED.registre, modifie_le = now()`,
      [req.user!.id, id, JSON.stringify({ ...reunies, ...(historique.length ? { historique } : {}) }), JSON.stringify(registreCompte(reuni))],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
  await repondreVersions(res, req.user!.id, id);
});

sandboxPlanchesRouter.put("/:id/jalons/:jalon", jusquAuBout(async (req, res) => {
  const id = String(req.params["id"]);
  const jalonId = String(req.params["jalon"]);
  if (!(await presente(req.user!.id, id)) || !IDENTIFIANT_PLANCHE.test(jalonId)) return introuvable(res);
  const rangees = await etatVersions(req.user!.id, id);
  if (!rangees) return illisible(res);
  const jalon = rangees.registre.jalons.find((j) => j.id === jalonId);
  if (!jalon) return void res.status(404).json({ error: "not_found", message: "Jalon absent du registre." });
  const { octets, contenu } = await lireDessin(req, { genre: "jalon", jalon });
  if (octets > (await limiteDe(req, id))) return void res.status(413).json({ error: "payload_too_large", message: "Ce jalon est trop lourd pour être gardé sur le compte." });
  if (contenu === null) return void res.status(400).json({ error: "invalid_input", message: "Contenu du jalon refusé (empreinte ou dessin).", champs: ["contenu"] });
  const r = await pool.query(
    `INSERT INTO sandbox_planches_jalons (proprietaire_id, planche_id, jalon_id, empreinte, contenu, taille) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (proprietaire_id, planche_id, jalon_id) DO NOTHING`,
    [req.user!.id, id, jalonId, jalon.empreinte, contenu, octets],
  );
  res.status(r.rowCount === 1 ? 201 : 200).json({ jalon: jalonId, empreinte: jalon.empreinte });
}));

sandboxPlanchesRouter.get("/:id/jalons/:jalon", async (req, res) => {
  const id = String(req.params["id"]);
  const jalonId = String(req.params["jalon"]);
  if (!IDENTIFIANT_PLANCHE.test(id) || !IDENTIFIANT_PLANCHE.test(jalonId)) return introuvable(res);
  const l = (await pool.query<{ contenu: string }>("SELECT contenu FROM sandbox_planches_jalons WHERE proprietaire_id = $1 AND planche_id = $2 AND jalon_id = $3", [req.user!.id, id, jalonId])).rows[0];
  if (!l) return introuvable(res);
  res.json({ contenu: l.contenu });
});
