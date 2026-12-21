/**
 * ASP-L14 (Studio 05) : rattachement d'une étude de site à un projet (L14a, migration 0116).
 *
 * Décision de Roch (21.12.2026), reprise de Studio 06 : une étude de site ne se publie pour un projet et ne se
 * transmet au Parcours qu'une fois rattachée à ce projet. Le rattachement ne change pas le propriétaire de l'étude :
 * seul son auteur la modifie, comme avant (`analyse-sites-etudes.ts`). Il désigne le projet pour lequel ses révisions
 * seront publiées, et les droits de ce projet sont relus à chaque geste de publication ou de remise.
 *
 *   GET /studio05/api/studies/:id/rattachement   → { projet, lecture, ecriture, diffusion }
 *   PUT /studio05/api/studies/:id/rattachement   { projectId } → 200 { projet }
 *
 * Le rattachement se pose une fois, par le propriétaire de l'étude, avec le droit d'écriture sur le projet relu dans
 * la transaction ; un rattachement identique est rejoué en 200, un autre projet est refusé (409 attachment_immutable).
 */
import { drizzle } from "drizzle-orm/node-postgres";
import { Router } from "express";
import type { PoolClient } from "pg";
import { z } from "zod";
import * as schemaDb from "../db/schema.js";
import { audit, clientIp } from "../lib/audit.js";
import { erreur, introuvable, requete, transaction } from "../lib/geodata/acces.js";
import { accessAllows, loadProjectAccess, type ProjectNeed } from "../lib/owned-project.js";
import { requireAuth } from "../middleware/require-auth.js";

const idValide = (id: string) => /^[1-9]\d{0,17}$/.test(id);

/** Droit du compte sur le projet, relu dans la transaction de l'appelant quand `client` est fourni. */
export async function projetPermis05(projet: string, utilisateur: string, besoin: ProjectNeed, client?: PoolClient): Promise<boolean> {
  const acces = await loadProjectAccess(projet, utilisateur, client ? drizzle(client, { schema: schemaDb }) : undefined);
  return acces !== null && accessAllows(acces, besoin);
}

/** Journal d'administration dans la transaction de l'appelant. */
export async function tracer05(client: PoolClient, entree: Parameters<typeof audit>[1]): Promise<void> {
  await audit(drizzle(client, { schema: schemaDb }), entree);
}

export const studio05PublicationsRouter = Router();
studio05PublicationsRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});
studio05PublicationsRouter.use(requireAuth);

const rattachement = z.strictObject({ projectId: z.string().trim().min(1).max(200) });

studio05PublicationsRouter.get("/:id/rattachement", async (req, res) => {
  const { id } = req.params;
  if (!idValide(id)) return introuvable(res);
  const utilisateur = req.user!.id;
  const [e] = await requete<{ projet_id: string | null }>(
    "SELECT projet_id FROM studio05_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee", [id, utilisateur]);
  if (!e) return introuvable(res);
  if (e.projet_id === null) return res.json({ projet: null, lecture: false, ecriture: false, diffusion: false });
  // Le projet n'est nommé qu'à un compte qui le lit encore : sinon, l'étude reste rattachée mais le projet est masqué.
  const lecture = await projetPermis05(e.projet_id, utilisateur, "read");
  res.json({
    projet: lecture ? e.projet_id : null, rattachee: true, lecture,
    ecriture: lecture && await projetPermis05(e.projet_id, utilisateur, "write"),
    diffusion: lecture && await projetPermis05(e.projet_id, utilisateur, "publish"),
  });
});

studio05PublicationsRouter.put("/:id/rattachement", async (req, res) => {
  const { id } = req.params;
  if (!idValide(id)) return introuvable(res);
  const entree = rattachement.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Projet de rattachement invalide.");
  const utilisateur = req.user!.id;
  const projet = entree.data.projectId;
  const r = await transaction(async (ex) => {
    const [e] = await requete<{ projet_id: string | null; revision: number }>(
      "SELECT projet_id, revision FROM studio05_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee FOR UPDATE",
      [id, utilisateur], ex);
    if (!e) return { statut: 404 as const };
    if (e.projet_id !== null) return e.projet_id === projet ? { statut: 200 as const } : { statut: 409 as const };
    if (!await projetPermis05(projet, utilisateur, "write", ex)) return { statut: 422 as const };
    await ex.query("UPDATE studio05_etudes SET projet_id = $2 WHERE id = $1", [id, projet]);
    await tracer05(ex, {
      actorId: utilisateur, action: "studio05.study.attached", target: { type: "project", id: projet },
      metadata: { etude: id, revision: e.revision }, ip: clientIp(req),
    });
    return { statut: 200 as const };
  });
  if (r.statut === 404) return introuvable(res);
  if (r.statut === 409) return erreur(res, 409, "attachment_immutable", "Une étude rattachée à un projet le reste.");
  if (r.statut === 422) return erreur(res, 422, "project_not_accessible", "Le projet de rattachement n’est pas modifiable par ce compte.");
  res.json({ projet });
});
