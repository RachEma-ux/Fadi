/**
 * T12-2 · jeux de contexte contre PostgreSQL (DB-3) : création, révision attendue (409), PUT du corps lu, et règle R1 de
 * la suppression d'un site privé — le centre des jeux d'origine « site » est effacé en base (déclencheur de 0127), le jeu
 * et ses couches restent, révision + 1 ; la suppression d'un compte qui a un site et un tel jeu aboutit toujours.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";
import { JEUX_CONTEXTE_MAX_PAR_ESPACE } from "@parcours/geodata-model";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

const SITES = "/geodata/api/sites";
const JEUX = "/geodata/api/contexte/jeux";
const carre = (x: number, y: number) => ({ repere: "geographic", type: "Polygon", coordinates: [[[x, y], [x + 0.001, y], [x + 0.001, y + 0.001], [x, y + 0.001], [x, y]]] });
// Couche OpenStreetMap lue à l'emprise : comptée dans le cache, jamais auprès du fournisseur (aucune maille lue : « non évalué »).
const voirie = { coucheId: "osm-emprise-voirie", versionId: "osm-emprise-voirie-lecture", plafond: 500, filtre: null };
const jeu = (origineCentre: "site" | "vue") => ({
  nom: "Voirie autour du site", gabaritId: null, centre: { repere: "geographic", longitude: 6.6325, latitude: 46.5195 },
  origineCentre, coteM: 600, couches: [voirie],
});

async function compte(email: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, "correct-horse-battery");
  expect(r.status).toBe(201);
  return client;
}
async function siteActif(a: ReturnType<typeof request.agent>) {
  const s = await a.post(SITES).send({ nom: "Site P", origine: "dessin", geometrie: carre(6.632, 46.519) });
  expect(s.status).toBe(201);
  expect((await a.post(`${SITES}/${s.body.id}/activer`)).status).toBe(200);
  return s.body.id as string;
}

describe("GeoData — jeux de contexte (T12-2)", () => {
  it("crée un jeu en UUIDv7, refuse une révision périmée (409) et accepte le corps tel que GET le rend", async () => {
    const a = await compte("jeu-a@example.com");
    const c = await a.post(JEUX).send(jeu("vue"));
    expect(c.status).toBe(201);
    expect(c.body.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(c.body).toMatchObject({ revision: 1, couches: [voirie], motifCentre: null });
    const lu = (await a.get(`${JEUX}/${c.body.id}`)).body;
    const m = await a.put(`${JEUX}/${c.body.id}`).send({ ...lu, nom: "Voirie", revisionAttendue: 1 });
    expect(m.status).toBe(200);
    expect(m.body.revision).toBe(2);
    expect((await a.put(`${JEUX}/${c.body.id}`).send({ ...jeu("vue"), revisionAttendue: 1 })).status).toBe(409);
    const etat = (await a.get(`${JEUX}/${c.body.id}/etat`)).body;
    expect(etat.couches[0].etat).toMatchObject({ etat: "non-evaluee", motif: "maille-non-lue" });
  });

  it("refuse un jeu d'origine « site » sans site privé actif", async () => {
    const a = await compte("jeu-b@example.com");
    const r = await a.post(JEUX).send(jeu("site"));
    expect(r.status).toBe(400);
    expect(r.body.motifs).toEqual(["site-introuvable"]);
  });

  it("R1 : site supprimé seul → centre illisible, jeu et couches gardés, révision + 1 ; un centre de vue n'est pas touché", async () => {
    const a = await compte("jeu-c@example.com");
    const site = await siteActif(a);
    const duSite = await a.post(JEUX).send(jeu("site"));
    expect(duSite.status).toBe(201);
    const deVue = await a.post(JEUX).send({ ...jeu("vue"), nom: "Vue" });
    expect(deVue.status).toBe(201);
    expect((await a.delete(`${SITES}/${site}`)).status).toBe(204);
    const apres = await a.get(`${JEUX}/${duSite.body.id}`);
    expect(apres.status).toBe(200);
    expect(apres.body).toMatchObject({ centre: null, motifCentre: "site-supprime", revision: 2, couches: [voirie], nom: "Voirie autour du site" });
    const [ligne] = (await pool.query("SELECT centre IS NULL AS vide, site_id FROM geodata_jeux_contexte WHERE id = $1", [duSite.body.id])).rows;
    expect(ligne).toEqual({ vide: true, site_id: null });
    const etat = (await a.get(`${JEUX}/${duSite.body.id}/etat`)).body;
    expect(etat.emprise).toBeNull();
    expect(etat.couches[0].etat).toMatchObject({ etat: "non-evaluee", motif: "site-supprime" });
    expect((await a.get(`${JEUX}/${deVue.body.id}`)).body).toMatchObject({ revision: 1, motifCentre: null, centre: { repere: "geographic" } });
    const journal = (await pool.query("SELECT details FROM geodata_journal WHERE action = 'site.supprime' AND ressource = $1", [site])).rows;
    expect(journal[0].details).toEqual({ jeuxContexteRecentres: 1 });
  });

  it("R1 : la suppression d'un compte qui a un site privé et un jeu d'origine « site » aboutit", async () => {
    const a = await compte("jeu-d@example.com");
    await siteActif(a);
    const j = await a.post(JEUX).send(jeu("site"));
    expect(j.status).toBe(201);
    const [u] = (await pool.query("SELECT id FROM users WHERE lower(email) = 'jeu-d@example.com'")).rows;
    await pool.query("DELETE FROM users WHERE id = $1", [u.id]);
    expect((await pool.query("SELECT count(*)::int AS n FROM geodata_jeux_contexte WHERE id = $1", [j.body.id])).rows[0].n).toBe(0);
    expect((await pool.query("SELECT count(*)::int AS n FROM geodata_jeux_contexte_couches WHERE jeu_id = $1", [j.body.id])).rows[0].n).toBe(0);
  });

  it("plafond de 200 jeux par espace : la création au-delà est refusée (409 quota), la liste reste bornée", async () => {
    const a = await compte("jeu-e@example.com");
    const espace = (await a.get("/geodata/api/espace")).body.espace.id as string;
    const [u] = (await pool.query("SELECT id FROM users WHERE lower(email) = 'jeu-e@example.com'")).rows;
    await pool.query(`INSERT INTO geodata_jeux_contexte (id, espace_id, proprietaire_id, nom, centre, origine_centre, cote_m)
      SELECT gen_random_uuid(), $1, $2, 'J' || n, ST_SetSRID(ST_MakePoint(6.6, 46.5), 4326), 'vue', 500 FROM generate_series(1, $3::int) n`,
      [espace, u.id, JEUX_CONTEXTE_MAX_PAR_ESPACE]);
    const r = await a.post(JEUX).send(jeu("vue"));
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ error: "quota", motifs: ["plafond-de-jeux"] });
    expect((await a.get(JEUX)).body.jeux).toHaveLength(JEUX_CONTEXTE_MAX_PAR_ESPACE);
  });

  it("gabarit archivé : refusé pour un nouveau jeu, gardé par le jeu qui le désignait ; gabarit inconnu refusé", async () => {
    const a = await compte("jeu-f@example.com");
    const g = "01941f2a-7c00-7abc-8def-0123456789aa";
    await pool.query(`INSERT INTO geodata_gabarits_contexte (id, nom, couches, cote_defaut_m, cote_max_m)
      VALUES ($1, 'Voirie', '[{"propriete":"highway","geometrie":"ligne","plafond":500}]', 600, 1000)`, [g]);
    const avant = await a.post(JEUX).send({ ...jeu("vue"), gabaritId: g });
    expect(avant.status).toBe(201);
    await pool.query("UPDATE geodata_gabarits_contexte SET etat = 'archive', revision = revision + 1 WHERE id = $1", [g]);
    const nouveau = await a.post(JEUX).send({ ...jeu("vue"), gabaritId: g });
    expect(nouveau.status).toBe(400);
    expect(nouveau.body.motifs).toEqual(["gabarit-archive"]);
    const garde = await a.put(`${JEUX}/${avant.body.id}`).send({ ...jeu("vue"), gabaritId: g, nom: "Voirie gardée", revisionAttendue: 1 });
    expect(garde.status).toBe(200);
    const inconnu = await a.post(JEUX).send({ ...jeu("vue"), gabaritId: "01941f2a-7c00-7abc-8def-0123456789ab" });
    expect(inconnu.status).toBe(400);
    expect(inconnu.body.motifs).toEqual(["gabarit-introuvable"]);
  });

  it("R1 : un PUT renvoyé tel que lu garde le site d'origine ; la suppression de ce site efface toujours le centre", async () => {
    const a = await compte("jeu-g@example.com");
    const siteA = await siteActif(a);
    const j = await a.post(JEUX).send(jeu("site"));
    expect(j.status).toBe(201);
    const siteB = await a.post(SITES).send({ nom: "Site B", origine: "dessin", geometrie: carre(7.1, 46.9) });
    expect((await a.post(`${SITES}/${siteB.body.id}/activer`)).status).toBe(200);
    const lu = (await a.get(`${JEUX}/${j.body.id}`)).body;
    const m = await a.put(`${JEUX}/${j.body.id}`).send({ ...lu, revisionAttendue: lu.revision });
    expect(m.status).toBe(200);
    expect((await pool.query("SELECT site_id FROM geodata_jeux_contexte WHERE id = $1", [j.body.id])).rows[0].site_id).toBe(siteA);
    expect((await a.delete(`${SITES}/${siteA}`)).status).toBe(204);
    expect((await a.get(`${JEUX}/${j.body.id}`)).body).toMatchObject({ centre: null, motifCentre: "site-supprime", revision: 3 });
  });
});
