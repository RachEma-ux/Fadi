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
const retrait = cible.pick({ expectedRevision: true });
const verrou = { status: 423, body: { error: "locked" } };
const absent = { status: 404, body: { error: "not_found" } };
const conflit = { status: 409, body: { error: "study_link_conflict" } };
const refus = { status: 403, body: { error: "project_access_unavailable" } };
const resume = ({ id, code, name }: typeof projects.$inferSelect) => ({ id, code, name });

async function rattachement(id: string, utilisateur: string, demande?: z.infer<typeof cible> | z.infer<typeof retrait>) {
  if (!/^[1-9]\d{0,17}$/.test(id)) return absent;
  const detacher = demande && !("projectId" in demande);
  return db.transaction(async tx => {
    const { rows: [etude] } = await tx.execute<{ revision: number; project_id: string | null }>(sql`
      SELECT revision, project_id FROM studio05_etudes
       WHERE id = ${id} AND utilisateur_id = ${utilisateur} AND NOT archivee
       ${detacher ? sql`FOR UPDATE NOWAIT` : demande ? sql`FOR UPDATE` : sql`FOR SHARE`}`);
    if (!etude) return absent;
    const { revision, project_id: lie } = etude;
    if (demande) {
      if (revision !== demande.expectedRevision) return conflit;
      const projectId = "projectId" in demande ? demande.projectId : lie;
      if (projectId === null || (lie !== null && lie !== projectId)) return conflit;
      // Stabiliser le projet et son verrou d'édition avant la relecture des droits effectifs.
      await tx.execute(sql`SELECT id FROM projects WHERE id = ${projectId} FOR SHARE`);
      const acces = await loadProjectAccess(projectId, utilisateur, tx);
      // Après révocation, le propriétaire de l’étude peut retirer son seul lien local.
      const lisible = acces && !projectAccessRefusal(acces, utilisateur, "read");
      if (lisible) {
        const obstacle = projectAccessRefusal(acces, utilisateur, "write");
        if (obstacle) return obstacle.status === 423 ? verrou : refus;
      }
      if (!detacher && (!acces || !lisible)) return refus;
      if (!detacher && lie === projectId) {
        return { status: 200, body: { revision, project: resume(acces!) } };
      }
      // La tête doit toujours désigner une version scellée. Reprendre les sources dans
      // leur ordre d’origine, sans inscrire l’identité du projet dans l’historique.
      const suivante = revision + 1;
      const copie = await tx.execute(sql`
        INSERT INTO studio05_etudes_versions (etude_id, revision, requete_id, configuration, nombre_sources)
        SELECT etude_id, ${suivante}, gen_random_uuid(), configuration, nombre_sources
          FROM studio05_etudes_versions WHERE etude_id = ${id} AND revision = ${revision}`);
      if (copie.rowCount !== 1) return conflit;
      await tx.execute(sql`
        INSERT INTO studio05_etudes_sources (etude_id, revision, position, version_id, empreinte)
        SELECT etude_id, ${suivante}, position, version_id, empreinte
          FROM studio05_etudes_sources WHERE etude_id = ${id} AND revision = ${revision}`);
      await tx.execute(sql`UPDATE studio05_etudes SET project_id = ${detacher ? null : projectId}, revision = ${suivante}
        WHERE id = ${id} AND utilisateur_id = ${utilisateur}`);
      return { status: 200, body: { revision: suivante, project: detacher ? null : resume(acces!) } };
    }
    if (lie !== null) {
      const acces = await loadProjectAccess(lie, utilisateur, tx);
      if (!acces || projectAccessRefusal(acces, utilisateur, "read")) {
        return { status: 200, body: { revision, project: { indisponible: true }, choices: [] } };
      }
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

projetEtude.delete(chemin, async (req, res) => {
  const entree = retrait.safeParse(req.body);
  if (!entree.success) return void res.status(400).json({ error: "invalid_input" });
  try {
    const r = await rattachement(req.params.id, req.user!.id, entree.data);
    res.status(r.status).json(r.body);
  } catch (erreur) {
    // PostgreSQL lock_not_available, éventuellement encapsulé par Drizzle.
    const cause = erreur instanceof Error ? erreur.cause ?? erreur : erreur;
    if (!(cause instanceof Error && "code" in cause && cause.code === "55P03")) throw erreur;
    res.status(verrou.status).json(verrou.body);
  }
});
