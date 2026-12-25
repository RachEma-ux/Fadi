/** Import de la Planche dans Studio (IP-1b) — intégration contre PostgreSQL : propriétaire seul, lecture seule, sans position. */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { ajouterRectangle, modeleVide, poserMurs, v3 } from "@parcours/sandbox-planche-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { STUDIO_CONTRAT_ENTETE } from "../lib/studio-contrats.js";
import { CONTRAT_PLANCHE_IMPORT, CONTRAT_PLANCHES_LISTER } from "./planches-studio.js";
import { inscrire } from "../test-helpers/inscription.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

async function compte(email: string) {
  const client = request.agent(app);
  expect((await inscrire(client, email, "correct-horse-battery")).status).toBe(201);
  return client;
}
function mur() {
  const r = poserMurs(ajouterRectangle(modeleVide(), v3(20, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele, [[v3(0, 0, 0), v3(5, 0, 0)]], { epaisseur: 0.2, hauteur: 3, reference: "axe" });
  if (!r.ok) throw new Error(r.erreur);
  return r.modele;
}

describe("Planches lues par Studio — /studio/api/planches", () => {
  it("liste et convertit la Planche de son propriétaire ; absente pour tout autre compte ; jamais modifiée", async () => {
    const a = await compte("ip1b-a@example.com"), b = await compte("ip1b-b@example.com");
    await a.put("/sandbox/planches/p1").send({ nom: "Maison", modele: mur(), versionBase: 0, operations: [] }).expect(200);
    await a.put("/sandbox/planches/p2").send({ nom: "Vide", modele: modeleVide(), versionBase: 0, operations: [] }).expect(200);
    const avant = (await a.get("/sandbox/planches/p1").expect(200)).body;

    await request(app).get("/studio/api/planches").expect(401);
    const liste = await a.get("/studio/api/planches").expect(200);
    expect(liste.headers["cache-control"]).toBe("private, no-store");
    expect(liste.body.planches.map((p: { id: string; vide: boolean; niveaux: number }) => [p.id, p.vide, p.niveaux]).sort()).toEqual([["p1", false, 0], ["p2", true, 0]]);

    expect(liste.headers[STUDIO_CONTRAT_ENTETE.toLowerCase()]).toBe(CONTRAT_PLANCHES_LISTER.id);
    expect(CONTRAT_PLANCHES_LISTER.reponse!.safeParse(liste.body).error).toBeUndefined();
    // Une version de contrat que la route ne sert pas est refusée avant toute lecture.
    await a.get("/studio/api/planches/p1/import").set(STUDIO_CONTRAT_ENTETE, "studio-api-planche-import/9").expect(400);

    const r = await a.get("/studio/api/planches/p1/import").expect(200);
    expect(r.headers[STUDIO_CONTRAT_ENTETE.toLowerCase()]).toBe(CONTRAT_PLANCHE_IMPORT.id);
    for (const id of ["p1", "p2"]) expect(CONTRAT_PLANCHE_IMPORT.reponse!.safeParse((await a.get(`/studio/api/planches/${id}/import`)).body).error, id).toBeUndefined();
    expect(r.headers["cache-control"]).toBe("private, no-store");
    expect(r.body).toMatchObject({ statut: "pret", convertisseur: "planche-studio/2", planche: { id: "p1", nom: "Maison", version: 1 }, objets: 1 });
    expect(r.body.empreinteSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(r.body.bilan.repris).toContainEqual({ code: "murs", nombre: 1 });
    expect((await a.get("/studio/api/planches/p2/import").expect(200)).body).toMatchObject({ statut: "refuse", motif: "vide" });
    expect((await a.get("/sandbox/planches/p1")).body).toEqual(avant);

    expect((await b.get("/studio/api/planches").expect(200)).body.planches).toEqual([]);
    const autre = await b.get("/studio/api/planches/p1/import").expect(404), absente = await a.get("/studio/api/planches/p9/import").expect(404);
    expect(autre.body).toEqual(absente.body);
    await a.get("/studio/api/planches/%20/import").expect(404);
  });
});
