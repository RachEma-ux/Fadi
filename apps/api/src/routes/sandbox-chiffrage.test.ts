/** F11.6a : le garde DB-3 existant atteste la base jetable de ces recettes API. */
import { createHash } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";
import { partager } from "../test-helpers/partage.js";
import { supprimerProjetConfirme } from "../test-helpers/suppression.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });
const ENTETE = "code;libellé;unité;prix_unitaire;source\r\n";
const CSV = "\ufeff" + ENTETE + "A-01;Panneau;m²;9007199254740993,123456789012;Offre A\r\nB-02;Échantillon;pièce;0;Offre A\r\n";
const route = (id: string) => `/projects/${id}/sandbox/chiffrage/bordereaux`;

async function projet(email: string, code: string) {
  const a = request.agent(app);
  expect((await inscrire(a, email, "correct-horse-battery")).status).toBe(201);
  const r = await a.post("/projects").send({ code, name: `Chiffrage ${code}` });
  expect(r.status).toBe(201);
  return { a, id: r.body.id as string };
}

function importer(a: ReturnType<typeof request.agent>, url: string, contenu: string, date = "2026-12-19") {
  return a.post(url).query({ date, devise: "CHF" }).set("Content-Type", "text/csv").send(contenu);
}

describe("F11.6a : bordereaux immuables de la Planche", () => {
  it("importe atomiquement, conserve les décimaux et l'original, isole les projets et relit la révision antérieure", async () => {
    const p = await projet("chiffrage-a@example.com", "CHIF-A");
    const q = await projet("chiffrage-b@example.com", "CHIF-B");
    const url = route(p.id);
    expect((await request(app).get(url)).status).toBe(401);
    expect((await q.a.get(url)).status).toBe(404);
    expect((await importer(q.a, url, CSV)).status).toBe(404);
    expect((await p.a.get(url)).body).toEqual({ bordereaux: [], avant: null });
    expect((await importer(p.a, url, CSV, "2026-02-29")).body).toMatchObject({ error: "invalid_input", champ: "date" });
    const premiere = await importer(p.a, url, CSV);
    expect(premiere.status).toBe(201);
    const { revision, sha256 } = premiere.body.bordereau as { revision: string; sha256: string };
    expect(sha256).toBe(createHash("sha256").update(CSV).digest("hex"));
    const ancien = url + "/" + revision;
    expect((await p.a.get(ancien)).body.bordereau).toMatchObject({
      revision, date: "2026-12-19", devise: "CHF", nombreLignes: 2,
      prix: [{ code: "A-01", prixUnitaire: "9007199254740993.123456789012", unite: "m²" }, { code: "B-02", prixUnitaire: "0" }],
    });
    const original = await p.a.get(ancien + "/original");
    expect(original.status).toBe(200);
    expect(original.headers["content-disposition"]).toContain("attachment");
    expect(original.text).toBe(CSV);
    expect((await q.a.get(ancien + "/original")).status).toBe(404);
    expect((await q.a.get(route(q.id) + "/" + revision)).status).toBe(404);
    const rejet = await importer(p.a, url, ENTETE + "Q;Pièce;u;2;Offre\nR;Pièce;u;-6;Offre\n");
    expect(rejet.status).toBe(422);
    expect(rejet.body).toMatchObject({ motif: "prix", ligne: 3 });
    expect((await p.a.get(url)).body.bordereaux.map((b: { revision: string }) => b.revision)).toEqual([revision]);
    const suivante = await importer(p.a, url, ENTETE + "A-01;Panneau;m²;14,551;Offre B\r\n", "2026-12-20");
    expect(suivante.status).toBe(201);
    const rev2 = suivante.body.bordereau.revision as string;
    expect((await p.a.get(url)).body.bordereaux.map((b: { revision: string }) => b.revision)).toEqual([rev2, revision]);
    expect((await p.a.get(url).query({ avant: rev2 })).body.bordereaux.map((b: { revision: string }) => b.revision)).toEqual([revision]);
    expect((await p.a.get(ancien + "/original")).text).toBe(CSV);
    expect((await p.a.get(url + "/9223372036854775808")).status).toBe(404);
  });

  it("ouvre la lecture à un lecteur du projet sans lui donner l'import ni le CSV original, puis relit la suspension", async () => {
    const p = await projet("chiffrage-droits@example.com", "CHIF-D");
    const lecteur = await projet("chiffrage-lecteur@example.com", "CHIF-L");
    const url = route(p.id);
    const importee = await importer(p.a, url, CSV);
    expect(importee.status).toBe(201);
    expect((await partager(p.a, p.id, "chiffrage-lecteur@example.com", "lecteur")).status).toBe(201);
    const detail = url + "/" + importee.body.bordereau.revision;
    expect((await lecteur.a.get(detail)).status).toBe(200);
    expect((await lecteur.a.get(detail + "/original")).status).toBe(403);
    expect((await importer(lecteur.a, url, CSV)).status).toBe(403);
    const participation = (await pool.query<{ id: string }>(`SELECT pp.id FROM project_participations pp
      JOIN people pe ON pe.id = pp.person_id JOIN users u ON u.id = pe.user_id
      WHERE pp.project_id = $1 AND u.email = $2 AND pp.status = 'active'`,
      [p.id, "chiffrage-lecteur@example.com"])).rows[0]!.id;
    const suspension = await p.a.post(`/projects/${p.id}/participants/${participation}/status`).send({ change: "suspendre" });
    expect(suspension.status).toBe(200);
    expect((await lecteur.a.get(detail)).status).toBe(404);
  });

  it("protège la révision et ses prix côté SQL sans entraver la cascade normale du projet", async () => {
    const p = await projet("chiffrage-c@example.com", "CHIF-C");
    const cree = await importer(p.a, route(p.id), CSV);
    expect(cree.status).toBe(201);
    const rev = cree.body.bordereau.revision as string;
    for (const instruction of [
      "UPDATE sandbox_chiffrage_bordereaux SET devise = 'EUR' WHERE revision = $1",
      "DELETE FROM sandbox_chiffrage_bordereaux WHERE revision = $1",
      "UPDATE sandbox_chiffrage_prix SET prix_unitaire = 2 WHERE revision = $1",
      "DELETE FROM sandbox_chiffrage_prix WHERE revision = $1",
      "INSERT INTO sandbox_chiffrage_prix VALUES ($1, 2, 3, 'ajout', 'Ajout', 'm', 1, 'offre')",
    ]) await expect(pool.query(instruction, [rev])).rejects.toThrow();
    await expect(pool.query(`INSERT INTO sandbox_chiffrage_bordereaux (projet_id, date_source, devise, csv_original, sha256, nombre_lignes)
      VALUES ($1, '2026-12-19', 'CHF', $2, $3, 1)`, [p.id, Buffer.from(CSV), "a".repeat(64)])).rejects.toThrow();
    const retire = await supprimerProjetConfirme(p.a, p.id);
    expect([200, 204]).toContain(retire.status);
    expect((await pool.query("SELECT revision FROM sandbox_chiffrage_prix WHERE revision = $1", [rev])).rows).toEqual([]);
  });
});
