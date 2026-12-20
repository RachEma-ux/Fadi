/**
 * Voie B, lot B5-b : jobs Studio sous bail sur la base jetable attestée de la CI (DB-3) — prise courte avec bail et
 * jeton, issue écrite par le détenteur, idempotence par `requestId`, reprise des jobs interrompus (échec « interrompu »,
 * sans relance), `SKIP LOCKED`.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { STUDIO_CONTRACT, type StudioEnvelope } from "@parcours/atelier-model";
import { eq, sql } from "drizzle-orm";
import request from "supertest";
import { createApp } from "../app.js";
import { db, pool } from "../db/client.js";
import { studioJobs } from "../db/schema.js";
import { inscrire } from "../test-helpers/inscription.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { reprendreJobsStudioInterrompus } from "./studio-jobs.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

async function etudeDeTest(courriel: string) {
  const compte = request.agent(app);
  const inscription = await inscrire(compte, courriel, "correct-horse-battery");
  expect(inscription.status).toBe(201);
  const projet = await compte.post("/projects").send({ code: "P.B5B", name: "Jobs sous bail" });
  expect(projet.status).toBe(201);
  const projectId = projet.body.id as string;
  const etude = await compte.post(`/projects/${projectId}/studio/studies`).send({ name: "Étude" });
  expect(etude.status).toBe(201);
  return {
    compte, acteur: inscription.body.id as string, projectId, studyId: etude.body.study.id as string, variantId: etude.body.variant.id as string,
    revisionId: etude.body.variant.headRevisionId as string,
    variante: `/projects/${projectId}/studio/studies/${etude.body.study.id as string}/variants/${etude.body.variant.id as string}`,
  };
}
const lot = (id: string, baseRevisionId: string, y: number): StudioEnvelope => ({
  contractVersion: STUDIO_CONTRACT, requestId: id, baseRevisionId,
  commands: [{ toolId: "studio.dessin.ligne", params: { id, type: "line", start: { x: 0, y }, end: { x: 1, y } } }],
});
const ligne = async (id: string) => (await db.select().from(studioJobs).where(eq(studioJobs.id, id)))[0]!;

describe("B5-b — jobs Studio sous bail sur base réelle", () => {
  it("essai pris sous bail : issue écrite, bail rendu, une prise ; rejeu du requestId sans recalcul ; contenu différent refusé", async () => {
    const e = await etudeDeTest("b5b-essai@example.test");
    const essai = await e.compte.post(`${e.variante}/essais`).send(lot("b5b-essai", e.revisionId, 0));
    expect(essai.status).toBe(201);
    expect(essai.body).toMatchObject({ status: "termine", sourceRevisionId: e.revisionId, result: { schema: "studio-essai/1", valideSur: e.revisionId } });
    expect(await ligne(essai.body.id as string)).toMatchObject({ status: "termine", tentatives: 1, bailJeton: null, bailExpireLe: null });

    const rejeu = await e.compte.post(`${e.variante}/essais`).send(lot("b5b-essai", e.revisionId, 0));
    expect(rejeu.status).toBe(201);
    expect(rejeu.body).toEqual(essai.body);
    expect(await db.select({ id: studioJobs.id }).from(studioJobs).where(eq(studioJobs.projectId, e.projectId))).toHaveLength(1);

    const conflit = await e.compte.post(`${e.variante}/essais`).send(lot("b5b-essai", e.revisionId, 5));
    expect(conflit.status).toBe(409);
    expect(conflit.body).toMatchObject({ error: "request_conflict" });

    // Le rejeu vaut même après que la tête a avancé : le job connu est rendu, la portée reste sa révision.
    const avance = await e.compte.post(`${e.variante}/commands`).send(lot("b5b-tete", e.revisionId, 1));
    expect(avance.status).toBe(200);
    expect((await e.compte.post(`${e.variante}/essais`).send(lot("b5b-essai", e.revisionId, 0))).body).toEqual(essai.body);
    const perime = await e.compte.post(`${e.variante}/essais`).send(lot("b5b-autre", e.revisionId, 2));
    expect(perime.status).toBe(409);
    expect(perime.body).toMatchObject({ error: "stale_revision" });
  });

  it("reprise : un essai au bail échu passe en échec « interrompu », un bail vivant et une ligne verrouillée ne sont pas touchés", async () => {
    const e = await etudeDeTest("b5b-reprise@example.test");
    const enCalcul = {
      projectId: e.projectId, studyId: e.studyId, variantId: e.variantId, sourceRevisionId: e.revisionId, kind: "essai-commandes", status: "en-calcul",
      createdBy: e.acteur, tentatives: 1,
    } satisfies Omit<typeof studioJobs.$inferInsert, "id">;
    await db.insert(studioJobs).values([
      { ...enCalcul, id: "b5b-echu", bailJeton: "jeton-perdu", bailExpireLe: sql`now() - interval '1 minute'` },
      { ...enCalcul, id: "b5b-vivant", bailJeton: "jeton-vivant", bailExpireLe: sql`now() + interval '5 minutes'` },
      { ...enCalcul, id: "b5b-verrouille", bailJeton: "jeton-tenu", bailExpireLe: sql`now() - interval '1 minute'` },
    ]);
    const detenteur = await pool.connect();
    try {
      await detenteur.query("BEGIN");
      await detenteur.query("SELECT id FROM studio_jobs WHERE id = 'b5b-verrouille' FOR UPDATE");
      expect(await reprendreJobsStudioInterrompus()).toBe(1);
    } finally {
      await detenteur.query("ROLLBACK").finally(() => detenteur.release());
    }
    expect(await ligne("b5b-echu")).toMatchObject({
      status: "echec", bailJeton: null, bailExpireLe: null, tentatives: 1,
      result: { schema: "studio-essai/1", baseRevisionId: e.revisionId, erreur: { error: "interrompu" } },
    });
    expect((await ligne("b5b-echu")).finishedAt).not.toBeNull();
    expect(await ligne("b5b-vivant")).toMatchObject({ status: "en-calcul", bailJeton: "jeton-vivant" });
    expect(await ligne("b5b-verrouille")).toMatchObject({ status: "en-calcul" });
    // Passage suivant : la ligne libérée est reprise, aucune autre ; un troisième passage ne trouve plus rien.
    expect(await reprendreJobsStudioInterrompus()).toBe(1);
    expect(await reprendreJobsStudioInterrompus()).toBe(0);

    // Un détenteur revenu après la reprise n'écrit plus d'issue : son jeton ne tient plus le bail.
    const tardif = await db.update(studioJobs).set({ status: "termine" })
      .where(sql`${studioJobs.id} = 'b5b-echu' AND ${studioJobs.status} = 'en-calcul' AND ${studioJobs.bailJeton} = 'jeton-perdu'`).returning({ id: studioJobs.id });
    expect(tardif).toEqual([]);
  });

  it("idempotence d'un essai interrompu : le rejeu rend l'échec « interrompu » sans nouvelle prise", async () => {
    const e = await etudeDeTest("b5b-rejeu-interrompu@example.test");
    const essai = await e.compte.post(`${e.variante}/essais`).send(lot("b5b-coupe", e.revisionId, 0));
    expect(essai.status).toBe(201);
    const id = essai.body.id as string;
    // Simule un arrêt pendant le calcul : le job redevient « en-calcul » avec un bail échu.
    await db.update(studioJobs).set({ status: "en-calcul", result: null, finishedAt: null, bailJeton: "jeton-du-mort", bailExpireLe: sql`now() - interval '1 second'` }).where(eq(studioJobs.id, id));
    expect(await reprendreJobsStudioInterrompus()).toBe(1);
    const rejeu = await e.compte.post(`${e.variante}/essais`).send(lot("b5b-coupe", e.revisionId, 0));
    expect(rejeu.status).toBe(201);
    expect(rejeu.body).toMatchObject({ id, status: "echec", result: { erreur: { error: "interrompu" } } });
    expect(await ligne(id)).toMatchObject({ tentatives: 1 });
    const confirmation = await e.compte.post(`${e.variante}/essais/${id}/confirmer`);
    expect(confirmation.status).toBe(409);
    expect(confirmation.body).toMatchObject({ error: "essai_echec" });
  });
});
