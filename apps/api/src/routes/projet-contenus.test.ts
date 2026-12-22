/**
 * Contenus du projet (`/projects/:id/contenus`) — intégration contre PostgreSQL : rattachement privé par défaut, lecture
 * du membre sans position ni nom privé, droits, coupure immédiate, contenu conservé après détachement.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { ajouterRectangle, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { inscrire } from "../test-helpers/inscription.js";
import { partagerEnBase, retirerPartageEnBase } from "../test-helpers/partage.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

async function compte(email: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, "correct-horse-battery");
  expect(r.status).toBe(201);
  return { client, id: r.body.id as string };
}
const LAT = 33.7654321;
const dessin = (texte = "Séjour") => ({
  ...JSON.parse(JSON.stringify(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele)),
  annotations: {
    guides: {}, cotes: {}, plansDeCoupe: {}, materiaux: {}, balises: {}, scenes: {},
    textes: { t: { id: "t", genre: "ecran", texte, ecran: { x: 0.5, y: 0.5 } } },
    reglages: { emplacement: { latitude: LAT, longitude: -7.1234567, nord: 0, lieu: "Lieu-Secret" } },
  },
});

async function projetPartage() {
  const a = await compte("contenus-a@example.com"), b = await compte("contenus-b@example.com");
  const p = await a.client.post("/projects").send({ code: "PC.1", name: "Contenus" });
  expect(p.status).toBe(201);
  const projet = p.body.id as string;
  await partagerEnBase(projet, b.id, "lecteur", { invitedBy: a.id });
  expect((await a.client.put("/sandbox/planches/p1").send({ nom: "Planche-Secrete", versionBase: 0, modele: dessin() })).status).toBeLessThan(300);
  const url = `/projects/${projet}/contenus`;
  expect((await a.client.post(url).send({ genre: "planche", cible: "p1" })).status).toBe(204);
  const id = (await a.client.get(url)).body.contenus[0].id as string;
  return { a, b, projet, url, id };
}

describe("Contenus du projet — API", () => {
  it("rattaché, un contenu reste privé : l'autre membre n'en lit que le nombre et ne peut rien y faire", async () => {
    const { b, url, id } = await projetPartage();
    const vu = await b.client.get(url);
    expect(vu.headers["cache-control"]).toBe("private, no-store");
    expect(vu.body).toMatchObject({ role: "lecteur", contenus: [], prives: { planche: 1, carte: 0, site: 0, presentation: 0, etude: 0 } });
    expect(vu.text).not.toContain("Secrete");
    expect((await b.client.get(`${url}/${id}/planche`)).status).toBe(404);
    expect((await b.client.get(`${url}/${id}/etat`)).status).toBe(404);
    expect((await b.client.delete(`${url}/${id}`)).status).toBe(404);
    expect((await b.client.post(url).send({ genre: "planche", cible: "p1" })).status).toBe(403);
    const tiers = await compte("contenus-c@example.com");
    expect((await tiers.client.get(url)).status).toBe(404);
  });

  it("montrée, la Planche est lue sans sa position ; cachée puis détachée, elle ne l'est plus et reste chez son auteur", async () => {
    const { a, b, url, id } = await projetPartage();
    const montre = (oui: boolean) => a.client.put(`${url}/${id}/montre`).send({ montre: oui });
    expect((await montre(true)).status).toBe(204);
    const lue = await b.client.get(`${url}/${id}/planche`);
    expect(lue.status).toBe(200);
    expect(Object.keys(lue.body.modele.racine.faces)).toHaveLength(1);
    for (const x of [String(LAT), "7.1234567", "Lieu-Secret", "emplacement"]) expect(lue.text).not.toContain(x);
    expect((await b.client.get(url)).body.contenus).toMatchObject([{ genre: "planche", cible: null, mien: false }]);
    expect((await b.client.get(`${url}/${id}/etat`)).status).toBe(204);
    expect((await b.client.put(`${url}/${id}/montre`).send({ montre: false })).status).toBe(404);

    expect((await montre(false)).status).toBe(204);
    expect((await b.client.get(`${url}/${id}/etat`)).status).toBe(404);
    expect((await montre(true)).status).toBe(204);
    expect((await a.client.delete(`${url}/${id}`)).status).toBe(204);
    expect((await b.client.get(`${url}/${id}/planche`)).status).toBe(404);
    expect((await a.client.get("/sandbox/planches/p1")).status).toBe(200);
  });

  it("une position que Fadi ne sait pas retirer empêche de montrer et ferme une Planche déjà montrée, sans être répétée", async () => {
    const { a, b, url, id } = await projetPartage();
    expect((await a.client.put(`${url}/${id}/montre`).send({ montre: true })).status).toBe(204);
    expect((await a.client.put("/sandbox/planches/p1").send({ nom: "Planche", versionBase: 1, modele: dessin(`Borne ${LAT}, -7.1234567`) })).status).toBe(200);
    const lue = await b.client.get(`${url}/${id}/planche`);
    expect(lue.status).toBe(409);
    expect(lue.body.motif).toBe("texte-coordonnees");
    expect(lue.text).not.toContain(String(LAT));
    expect((await b.client.get(url)).body.contenus[0].refus).toEqual({ motif: "texte-coordonnees", message: lue.body.message });
    expect((await a.client.get(url)).body.contenus[0].refus).toMatchObject({ motif: "texte-coordonnees", objets: [{ genre: "texte", texte: "Borne …, -…" }], autres: 0 });
    await a.client.put(`${url}/${id}/montre`).send({ montre: false });
    expect((await a.client.put(`${url}/${id}/montre`).send({ montre: true })).body).toMatchObject({ error: "non_montrable", code: "position" });
  });

  it("accès retiré : ni liste, ni contenu ; un auteur sans accès ne montre plus rien", async () => {
    const { a, b, projet, url, id } = await projetPartage();
    await a.client.put(`${url}/${id}/montre`).send({ montre: true });
    await retirerPartageEnBase(projet, b.id);
    expect((await b.client.get(`${url}/${id}/planche`)).status).toBe(404);
    await partagerEnBase(projet, b.id, "editeur", { invitedBy: a.id });
    expect((await b.client.put("/sandbox/planches/p2").send({ nom: "De B", versionBase: 0, modele: dessin() })).status).toBeLessThan(300);
    expect((await b.client.post(url).send({ genre: "planche", cible: "p2" })).status).toBe(204);
    expect((await a.client.get(url)).body.prives.planche).toBe(1);
    await retirerPartageEnBase(projet, b.id);
    expect((await a.client.get(url)).body.prives.planche).toBe(0);
  });
});
