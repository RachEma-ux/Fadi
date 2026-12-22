/**
 * Suppression d'un projet, contre PostgreSQL : le registre couvre la base migrée, le travail d'un autre compte bloque,
 * et un projet du seul propriétaire part avec sa trace au journal.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { db, pool } from "../db/client.js";
import { inscrire } from "../test-helpers/inscription.js";
import { partagerEnBase, retirerPartageEnBase } from "../test-helpers/partage.js";
import { supprimerProjetConfirme } from "../test-helpers/suppression.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { CITENT_SANS_CLE, SORTS } from "./projet-suppression-tables.js";
import { nonDeclares, tablesEnCascade } from "./projet-suppression.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

async function compte(nom: string) {
  const client = request.agent(app);
  const r = await inscrire(client, `${nom}@example.com`, "correct-horse-battery");
  expect(r.status).toBe(201);
  return { client, id: r.body.id as string };
}
async function projet(client: Awaited<ReturnType<typeof compte>>["client"], code = "P.SUP") {
  const r = await client.post("/projects").send({ code, name: "À supprimer" });
  expect(r.status).toBe(201);
  return r.body.id as string;
}
const codes = (r: request.Response) => (r.body.blocages as { code: string }[]).map((b) => b.code);
const existe = async (id: string) => (await pool.query("SELECT 1 FROM projects WHERE id = $1", [id])).rowCount === 1;

describe("registre et base migrée", () => {
  it("toute table et toute colonne de compte effacées en cascade sont déclarées, et chaque chemin existe", async () => {
    const cascade = await tablesEnCascade(db);
    expect(cascade.length).toBeGreaterThan(90);
    expect(nonDeclares(cascade)).toEqual([]);
    expect(Object.keys(SORTS).filter((t) => !cascade.some((c) => c.table === t))).toEqual([]);
    expect(nonDeclares([{ table: "table_neuve", comptes: [] }, { table: "studio_jobs", comptes: ["created_by", "relu_par"] }])).toEqual(["table_neuve", "studio_jobs.relu_par"]);
  });

  it("toute table qui cite un projet sans clé étrangère est nommée", async () => {
    const { rows } = await pool.query<{ t: string }>(`
      SELECT DISTINCT c.table_schema || '.' || c.table_name AS t FROM information_schema.columns c JOIN information_schema.tables b USING (table_schema, table_name)
       WHERE b.table_type = 'BASE TABLE' AND c.table_schema IN ('public', 'admin', 'auth') AND c.column_name IN ('project_id', 'projet_id')
         AND NOT EXISTS (SELECT 1 FROM pg_constraint k JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = ANY (k.conkey)
                          WHERE k.contype = 'f' AND k.confrelid = 'public.projects'::regclass AND a.attname = c.column_name
                            AND k.conrelid = format('%I.%I', c.table_schema, c.table_name)::regclass)`);
    expect(rows.map((r) => r.t).filter((t) => !CITENT_SANS_CLE[t])).toEqual([]);
  });
});

describe("suppression par le propriétaire", () => {
  it("efface un projet sans autre auteur, coupe le lien de son site et écrit des nombres au journal", async () => {
    const a = await compte("sup-seul"), id = await projet(a.client);
    await pool.query("INSERT INTO sites_projet (id, proprietaire_id, nom) VALUES ('site_sup', $1, 'Site')", [a.id]);
    await pool.query("INSERT INTO sites_liens (site_id, genre, cible) VALUES ('site_sup', 'projet', $1)", [id]);
    const vu = await a.client.get(`/projects/${id}/suppression`);
    expect(vu.status).toBe(200);
    expect(vu.body).toMatchObject({ possible: true, blocages: [], membres: 0 });

    expect((await a.client.delete(`/projects/${id}`)).status).toBe(400);
    expect((await a.client.delete(`/projects/${id}`).send({ code: "AUTRE", empreinte: vu.body.empreinte })).body.error).toBe("code_different");
    expect((await a.client.delete(`/projects/${id}`).send({ code: "P.SUP", empreinte: "0".repeat(64) })).body.error).toBe("projet_modifie");
    expect(await existe(id)).toBe(true);

    expect((await a.client.delete(`/projects/${id}`).send({ code: "P.SUP", empreinte: vu.body.empreinte })).status).toBe(204);
    expect(await existe(id)).toBe(false);
    expect((await pool.query("SELECT count(*)::int AS n FROM sites_liens WHERE genre = 'projet' AND cible = $1", [id])).rows[0].n).toBe(0);
    const { rows } = await pool.query("SELECT actor_id, metadata FROM admin.audit_log WHERE action = 'project.deleted' AND target_id = $1", [id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].actor_id).toBe(a.id);
    expect(Object.values(rows[0].metadata).every((v) => typeof v === "number")).toBe(true);
  });

  it("un lecteur qui n'a rien écrit ne bloque pas ; un commentaire de sa main bloque, même son accès retiré et son compte anonymisé", async () => {
    const a = await compte("sup-hote"), b = await compte("sup-lecteur"), id = await projet(a.client);
    await partagerEnBase(id, b.id, "lecteur", { invitedBy: a.id });
    const avant = await a.client.get(`/projects/${id}/suppression`);
    expect(avant.body).toMatchObject({ possible: true, membres: 1 });
    expect((await b.client.get(`/projects/${id}/suppression`)).status).toBe(403);

    expect((await b.client.post(`/projects/${id}/collaboration/comments`).send({ body: "À revoir", stepNumber: 8 })).status).toBe(201);
    // La liste vue avant le commentaire ne vaut plus.
    const refus = await a.client.delete(`/projects/${id}`).send({ code: "P.SUP", empreinte: avant.body.empreinte });
    expect([refus.status, refus.body.error]).toEqual([409, "travail_signe"]);
    expect(JSON.stringify(refus.body)).not.toContain("sup-lecteur");

    expect(await retirerPartageEnBase(id, b.id)).toBe(true);
    await pool.query("UPDATE users SET status = 'closed', deleted_at = now(), email = $2 WHERE id = $1", [b.id, `anonyme-${b.id}@invalide.example`]);
    expect((await supprimerProjetConfirme(a.client, id)).status).toBe(409);
    expect(await existe(id)).toBe(true);
  });

  it("un éditeur bloque, même parti sans avoir rien signé ou devenu lecteur", async () => {
    const a = await compte("sup-hote2"), b = await compte("sup-editeur"), [parti, change] = [await projet(a.client, "P.A"), await projet(a.client, "P.B")];
    for (const id of [parti, change]) await partagerEnBase(id, b.id, "editeur", { invitedBy: a.id });
    expect(await retirerPartageEnBase(parti, b.id)).toBe(true);
    expect((await a.client.patch(`/projects/${change}/members/${b.id}`).send({ role: "lecteur" })).status).toBe(200);
    for (const id of [parti, change]) {
      expect(codes(await a.client.get(`/projects/${id}/suppression`))).toEqual(["autre_editeur"]);
      expect((await supprimerProjetConfirme(a.client, id)).status).toBe(409);
      expect(await existe(id)).toBe(true);
    }
  });

  it("une table absente du registre rend la suppression impossible", async () => {
    const a = await compte("sup-inconnue"), id = await projet(a.client);
    const registre = SORTS as Record<string, unknown>, sort = registre["step_files"];
    delete registre["step_files"];
    try {
      expect(codes(await a.client.get(`/projects/${id}/suppression`))).toEqual(["controle_illisible"]);
      expect((await supprimerProjetConfirme(a.client, id)).status).toBe(409);
      expect(await existe(id)).toBe(true);
    } finally {
      registre["step_files"] = sort;
    }
    expect((await supprimerProjetConfirme(a.client, id)).status).toBe(204);
  });
});
