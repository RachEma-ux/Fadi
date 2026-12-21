import { eq, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db } from "../db/client.js";
import { projectEffectiveAccess, projects } from "../db/schema.js";
import { activeLock, loadProjectAccess, projectAccessRefusal, roleAllows } from "../lib/owned-project.js";

// Monté après requireAuth et no-store. Aucune autorisation projet ne donne accès à l'étude.
export const projetEtude = Router();
const chemin = "/:id/project";
const cible = z.strictObject({
  projectId: z.string().trim().min(1).max(256),
  expectedRevision: z.int().positive().max(2147483647),
});
const absent = { status: 404, body: { error: "not_found" } };
const conflit = { status: 409, body: { error: "study_link_conflict" } };
const refus = { status: 403, body: { error: "project_access_unavailable" } };
const resume = ({ id, code, name }: typeof projects.$inferSelect) => ({ id, code, name });

async function rattachement(id: string, utilisateur: string, demande?: z.infer<typeof cible>) {
  if (!/^[1-9]\d{0,17}$/.test(id)) return absent;
  return db.transaction(async tx => {
    const { rows: [etude] } = await tx.execute<{ revision: number; project_id: string | null }>(sql`
      SELECT revision, project_id FROM studio05_etudes
       WHERE id = ${id} AND utilisateur_id = ${utilisateur} AND NOT archivee
       ${demande ? sql`FOR UPDATE` : sql`FOR SHARE`}`);
    if (!etude) return absent;
    const { revision, project_id: lie } = etude;
    if (demande) {
      const { projectId } = demande;
      if (revision !== demande.expectedRevision || (lie !== null && lie !== projectId)) return conflit;
      // Stabiliser le projet et son verrou d'édition avant la relecture des droits effectifs.
      await tx.execute(sql`SELECT id FROM projects WHERE id = ${projectId} FOR SHARE`);
      const acces = await loadProjectAccess(projectId, utilisateur, tx);
      const obstacle = projectAccessRefusal(acces, utilisateur, "write");
      if (obstacle?.status === 423) return { status: 423, body: { error: "locked" } };
      if (!acces || obstacle) return refus;
      if (lie === null) {
        await tx.execute(sql`UPDATE studio05_etudes SET project_id = ${projectId}
          WHERE id = ${id} AND utilisateur_id = ${utilisateur}`);
      }
      return { status: 200, body: { revision, project: resume(acces) } };
    }
    if (lie !== null) {
      const acces = await loadProjectAccess(lie, utilisateur, tx);
      if (!acces || projectAccessRefusal(acces, utilisateur, "read")) return refus;
      return { status: 200, body: { revision, project: resume(acces), choices: [] } };
    }
    const candidats = await tx.select({
      id: projects.id, code: projects.code, name: projects.name,
      editingLock: projects.editingLock, role: projectEffectiveAccess.role,
    }).from(projectEffectiveAccess).innerJoin(projects, eq(projects.id, projectEffectiveAccess.projectId))
      .where(eq(projectEffectiveAccess.userId, utilisateur)).orderBy(projects.name, projects.id);
    const choices = candidats.filter(p => {
      const verrou = activeLock(p);
      return roleAllows(p.role, "write") && (!verrou || verrou.userId === utilisateur);
    }).map(({ id, code, name }) => ({ id, code, name }));
    return { status: 200, body: { revision, project: null, choices } };
  });
}

projetEtude.get(chemin, async (req, res) => {
  const r = await rattachement(req.params.id, req.user!.id);
  res.status(r.status).json(r.body);
});
projetEtude.put(chemin, async (req, res) => {
  const entree = cible.safeParse(req.body);
  if (!entree.success) return void res.status(400).json({ error: "invalid_input" });
  const r = await rattachement(req.params.id, req.user!.id, entree.data);
  res.status(r.status).json(r.body);
});
