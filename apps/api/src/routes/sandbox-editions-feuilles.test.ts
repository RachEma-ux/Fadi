/** Recette DB-3, avec deux appareils du propriétaire et deux autres comptes. */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { ajouterFenetre, ajouterRectangle, creerFeuille, modeleVide, modifierFeuille, modifierFenetre, sha256Hex, v3 } from "@parcours/sandbox-planche-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });
async function compte(email: string) {
  const a = request.agent(app);
  const inscription = await inscrire(a, email, "correct-horse-battery");
  expect(inscription.status).toBe(201);
  return { a, id: (await pool.query<{ id: string }>("SELECT id FROM users WHERE email = $1", [email])).rows[0]!.id };
}
function feuilleA() {
  const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
  const fe = creerFeuille(m, { numero: "A01", nom: "Feuille privée" });
  if (!fe.ok) throw new Error(fe.erreur);
  const v = ajouterFenetre(fe.modele, fe.id, { scene: null, coupe: "aucune", echelle: 100, x: 22, y: 20 });
  if (!v.ok) throw new Error(v.erreur);
  const a = modifierFeuille(v.modele, fe.id, { indice: "A" });
  if (!a.ok) throw new Error(a.erreur);
  return { id: fe.id, vue: v.id, a: a.modele };
}

describe("C2 D6 : éditions privées de la feuille", () => {
  it("sépare préparation et émission, rejoue un appareil sans doublon et garde A lors de l'émission de B", async () => {
    const email = "d6-editions@example.com";
    const { a, id } = await compte(email);
    const autreAppareil = request.agent(app);
    expect((await autreAppareil.post("/auth/login").send({ email, password: "correct-horse-battery" })).status).toBe(200);
    const { id: feuille, vue, a: dessin } = feuilleA();
    const p = "/sandbox/planches/p1";
    const route = p + "/feuilles/" + feuille;
    const editions = route + "/editions";
    const acces = (jeton: string) => "/sandbox/planches/editions/" + jeton;
    const org = "c2-d6-org";
    const m = await compte("d6-membre@example.com");
    const ext = await compte("d6-exterieur@example.com");
    await pool.query("INSERT INTO organizations(id, name) VALUES ($1, $2)", [org, "Équipe D6"]);
    // Comme la recette Présentations, crée l’identité de la personne si le compte n’est pas encore lié.
    for (const [u, suffixe] of [[id, "a"], [m.id, "m"]] as const) {
      await pool.query("INSERT INTO people(id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", ["d6-personne-" + u, u]);
      const personne = (await pool.query<{ id: string }>("SELECT id FROM people WHERE user_id = $1", [u])).rows[0]?.id;
      if (!personne) throw new Error("Personne de test non créée : " + suffixe);
      await pool.query("INSERT INTO organization_memberships(id, organization_id, person_id, status) VALUES ($1, $2, $3, 'active')",
        ["d6-membre-" + suffixe, org, personne]);
    }
    expect((await a.put(p).send({ nom: "Planche test", modele: dessin, versionBase: 0, operations: [] })).body.version).toBe(1);
    expect((await a.get(editions)).body.editions).toEqual([]);
    const dem = { tentative: "tentative-A", indice: "A", version: 1, organisation: org };
    const rep = await Promise.all([a.post(editions).send(dem), autreAppareil.post(editions).send(dem)]);
    expect(rep.map((r) => r.status).sort()).toEqual([200, 201]);
    const A = rep[0]!.body;
    expect(rep[1]!.body).toEqual(A);
    const pdfA = await a.get(acces(A.jeton) + "/pdf");
    expect(Buffer.isBuffer(pdfA.body)).toBe(true);
    expect(sha256Hex(pdfA.body as Buffer)).toBe(A.sha256);
    expect((await request(app).get(acces(A.jeton) + "/fiche")).status).toBe(401);
    const hors = await ext.a.get(acces(A.jeton) + "/fiche");
    expect(hors.status).toBe(404);
    expect(hors.body).toEqual({ error: "edition_indisponible" });
    expect((await m.a.get(acces(A.jeton) + "/fiche")).status).toBe(200);
    expect((await m.a.post(acces(A.jeton) + "/visas").send({ decision: "vise", note: "Bon pour diffusion" })).status).toBe(201);
    expect((await m.a.post(acces(A.jeton) + "/visas").send({ decision: "a-revoir" })).status).toBe(409);

    const deplacee = modifierFenetre(dessin, feuille, vue, { x: 100, y: 32 });
    if (!deplacee.ok) throw new Error(deplacee.erreur);
    const fB = modifierFeuille(deplacee.modele, feuille, { indice: "B" });
    if (!fB.ok) throw new Error(fB.erreur);
    expect((await a.put(p).send({ nom: "Planche test", modele: fB.modele, versionBase: 1, operations: [] })).body.version).toBe(2);
    const B = await a.post(editions).send({ ...dem, version: 2, indice: "B", tentative: "tentative-B" });
    expect(B.status).toBe(201);
    expect(B.body.sha256).not.toBe(A.sha256);
    expect(B.body.courant).toBe(A.courant);
    expect((await a.get("/sandbox/planches/editions-courantes/" + A.courant)).body.jeton).toBe(B.body.jeton);
    expect((await a.get(acces(A.jeton) + "/pdf")).body).toEqual(pdfA.body);
    expect((await a.post(editions).send({ ...dem, indice: "B", version: 2 })).status).toBe(409);
    expect((await a.post(editions).send({ ...dem, indice: "B", version: 2, tentative: "autre-tentative-B" })).status).toBe(409);
    expect((await a.get(route + "/comparaison").query({ a: A.jeton, b: B.body.jeton })).body.comparaison.ecarts)
      .toMatchObject([{ genre: "modification", id: vue }]);
    await pool.query("UPDATE organization_memberships SET status = 'suspendue' WHERE id = $1", ["d6-membre-m"]);
    expect((await m.a.get(acces(A.jeton) + "/pdf")).status).toBe(404);
    expect((await m.a.get(acces(A.jeton) + "/visas")).status).toBe(404);
    expect((await a.post(acces(A.jeton) + "/revoquer")).status).toBe(204);
    expect((await a.get(acces(A.jeton) + "/pdf")).status).toBe(404);
    expect((await a.get(acces(B.body.jeton) + "/pdf")).status).toBe(200);
  });
});
