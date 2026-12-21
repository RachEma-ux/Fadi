/**
 * Présentations 3D publiées (cas 4, lot C2, étape 5, point 61) — intégration contre PostgreSQL : publication relue,
 * lecture réservée au propriétaire et aux membres actifs de ses organisations (jamais sans compte), révocation,
 * échéance, plafond des actives.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { FORMAT_PUBLICATION, ajouterRectangle, ambiancePubliee, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

async function compte(email: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, "correct-horse-battery");
  expect(r.status).toBe(201);
  const id = (await pool.query<{ id: string }>("SELECT id FROM users WHERE email = $1", [email])).rows[0]!.id;
  return { client, id };
}
const b64 = (n: number, v = 7) => Buffer.alloc(n, v).toString("base64");
const publication = (o: Record<string, unknown> = {}) => ({
  format: FORMAT_PUBLICATION,
  nom: " Maison exemple ",
  scenes: { complete: b64(120, 1), allegee: b64(60, 2) },
  ambiance: ambiancePubliee({ halo: false }),
  sons: { arrivee: { nom: "vent.wav", type: "audio/wav", donnees: `data:audio/wav;base64,${b64(30)}`, taille: 30, origine: "fichiers" } },
  soleil: { x: 0.3, y: -0.5, z: 0.8 },
  ...o,
});

/** Rend `id` membre actif de l'organisation `org` (sans passer par l'invitation). */
async function adherer(org: string, id: string) {
  await pool.query("INSERT INTO people (id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [`per_${id}`, id]);
  const personne = (await pool.query<{ id: string }>("SELECT id FROM people WHERE user_id = $1", [id])).rows[0]!.id;
  await pool.query("INSERT INTO organization_memberships (id, organization_id, person_id, role, status) VALUES ($1, $2, $3, 'membre', 'active')", [`orm_${id}`, org, personne]);
}

describe("Présentations publiées — /sandbox/presentations et /presentation/api", () => {
  it("publie une copie figée, réservée aux organisations du propriétaire, puis la révoque", async () => {
    const a = await compte("pres-a@example.com");
    const b = await compte("pres-b@example.com");
    const c = await compte("pres-c@example.com");
    expect((await a.client.get("/sandbox/presentations")).body).toEqual({ presentations: [], organisations: 0 });
    const p = await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null });
    expect(p.status).toBe(201);
    const jeton = p.body.presentation.jeton as string;
    expect(jeton).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(p.body.presentation).toMatchObject({ nom: "Maison exemple", echeance: null, revoqueLe: null, taille: 210 });
    // Sans compte : jamais lisible, et rien n'est dit du lien.
    const anonyme = await request(app).get(`/presentation/api/${jeton}`);
    expect(anonyme.status).toBe(401);
    expect(anonyme.body.error).toBe("connexion");
    expect(JSON.stringify(anonyme.body)).not.toContain("Maison");
    // Le propriétaire la lit, telle que publiée.
    const lu = await a.client.get(`/presentation/api/${jeton}`);
    expect(lu.status).toBe(200);
    expect(lu.headers["cache-control"]).toContain("no-store");
    expect(lu.body.publication).toEqual({ ...publication(), nom: "Maison exemple" });
    // Un compte connecté hors de ses organisations : indisponible.
    expect((await b.client.get(`/presentation/api/${jeton}`)).status).toBe(404);
    // Organisation commune : b la lit ; c, membre d'une autre organisation, non.
    const org = (await a.client.post("/organizations").send({ name: "Atelier A" })).body.organization.id as string;
    const autre = (await c.client.post("/organizations").send({ name: "Atelier C" })).body.organization.id as string;
    await adherer(org, b.id);
    expect((await a.client.get("/sandbox/presentations")).body.organisations).toBe(1);
    expect((await b.client.get(`/presentation/api/${jeton}`)).status).toBe(200);
    expect((await c.client.get(`/presentation/api/${jeton}`)).status).toBe(404);
    expect(autre).not.toBe(org);
    // Adhésion suspendue, puis organisation close : indisponible.
    await pool.query("UPDATE organization_memberships SET status = 'suspendue' WHERE id = $1", [`orm_${b.id}`]);
    expect((await b.client.get(`/presentation/api/${jeton}`)).status).toBe(404);
    await pool.query("UPDATE organization_memberships SET status = 'active' WHERE id = $1", [`orm_${b.id}`]);
    await pool.query("UPDATE organizations SET status = 'suspendue' WHERE id = $1", [org]);
    expect((await b.client.get(`/presentation/api/${jeton}`)).status).toBe(404);
    await pool.query("UPDATE organizations SET status = 'active' WHERE id = $1", [org]);
    // Révoquée : indisponible pour tous, sans dire pourquoi ; un autre compte ne peut pas la révoquer.
    expect((await b.client.post(`/sandbox/presentations/${jeton}/revoquer`).send({})).status).toBe(404);
    const r = await a.client.post(`/sandbox/presentations/${jeton}/revoquer`).send({});
    expect(r.body.presentation.revoqueLe).not.toBeNull();
    const q = await b.client.get(`/presentation/api/${jeton}`);
    expect(q.status).toBe(404);
    expect(q.body.error).toBe("indisponible");
    expect((await a.client.get(`/presentation/api/${jeton}`)).status).toBe(404);
  });

  it("champ fautif nommé, échéance, plafond des publications actives", async () => {
    const a = await compte("pres-d@example.com");
    expect((await a.client.post("/sandbox/presentations").send({ publication: publication({ nom: "" }) })).body.champs).toEqual(["publication.nom"]);
    expect((await a.client.post("/sandbox/presentations").send({ publication: publication({ scenes: { complete: "%%", allegee: b64(3) } }) })).body.champs).toEqual(["publication.scenes"]);
    expect((await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: "2026-02-31" })).body.champs).toEqual(["echeance"]);
    const passe = await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: "2020-01-01" });
    expect((await a.client.get(`/presentation/api/${passe.body.presentation.jeton}`)).status).toBe(404);
    const futur = await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: "2099-12-31" });
    expect((await a.client.get(`/presentation/api/${futur.body.presentation.jeton}`)).status).toBe(200);
    // 50 actives au plus (une active déjà : 49 de plus, puis refus).
    for (let i = 0; i < 49; i++) expect((await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null })).status).toBe(201);
    const refus = await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null });
    expect(refus.status).toBe(409);
    expect(refus.body.error).toBe("limite");
    // Les révoquées et échues restent listées.
    const liste = (await a.client.get("/sandbox/presentations")).body.presentations as { jeton: string }[];
    expect(liste).toHaveLength(51);
  });
  it("P.118 bis : supprimer une Planche révoque ses liens de présentation, et seulement les siens", async () => {
    const a = await compte("pres-e@example.com");
    const b = await compte("pres-f@example.com");
    const dessin = JSON.parse(JSON.stringify(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele));
    expect((await a.client.put("/sandbox/planches/p1").send({ nom: "Maison", modele: dessin, versionBase: 0, operations: [] })).status).toBe(200);
    const publier = async (c: typeof a, plancheId?: string) => {
      const r = await c.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null, ...(plancheId ? { plancheId } : {}) });
      expect(r.status).toBe(201);
      return r.body.presentation.jeton as string;
    };
    const lien1 = await publier(a, "p1");
    const lien2 = await publier(a, "p1");
    const autrePlanche = await publier(a, "p2");
    const sansPlanche = await publier(a);
    const autreCompte = await publier(b, "p1");
    expect((await a.client.post("/sandbox/presentations").send({ publication: publication(), plancheId: "a b" })).body.champs).toEqual(["plancheId"]);
    // Planche encore sur le serveur : la révocation par la Planche est refusée, rien ne change.
    const tot = await a.client.post("/sandbox/presentations/planches/p1/revoquer").send({});
    expect(tot.status).toBe(409);
    expect(tot.body.error).toBe("planche_presente");
    expect((await a.client.get(`/presentation/api/${lien1}`)).status).toBe(200);
    // Suppression de la Planche : ses deux liens tombent, les autres restent.
    expect((await a.client.delete("/sandbox/planches/p1?version=1")).status).toBe(204);
    for (const j of [lien1, lien2]) expect((await a.client.get(`/presentation/api/${j}`)).status).toBe(404);
    for (const j of [autrePlanche, sansPlanche]) expect((await a.client.get(`/presentation/api/${j}`)).status).toBe(200);
    expect((await b.client.get(`/presentation/api/${autreCompte}`)).status).toBe(200);
    const liste = (await a.client.get("/sandbox/presentations")).body.presentations as { jeton: string; revoqueLe: string | null }[];
    expect(liste.filter((p) => p.revoqueLe !== null).map((p) => p.jeton).sort()).toEqual([lien1, lien2].sort());
    // Planche jamais envoyée au serveur (supprimée de ce navigateur) : ses liens se révoquent par la Planche.
    const r = await a.client.post("/sandbox/presentations/planches/p2/revoquer").send({});
    expect(r.body).toEqual({ revoquees: 1 });
    expect((await a.client.get(`/presentation/api/${autrePlanche}`)).status).toBe(404);
    expect((await a.client.post("/sandbox/presentations/planches/p2/revoquer").send({})).body).toEqual({ revoquees: 0 });
    expect((await b.client.get(`/presentation/api/${autreCompte}`)).status).toBe(200);
  });
});
