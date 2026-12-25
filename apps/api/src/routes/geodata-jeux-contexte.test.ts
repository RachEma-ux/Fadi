/**
 * T12-2 · jeux de contexte contre PostgreSQL (DB-3) : création, révision attendue (409), PUT du corps lu, et règle R1 de
 * la suppression d'un site privé — le centre des jeux d'origine « site » est effacé en base (déclencheur de 0127), le jeu
 * et ses couches restent, révision + 1 ; la suppression d'un compte qui a un site et un tel jeu aboutit toujours. Le centre
 * d'origine « site » est pris par le serveur ; le lien au site ne tombe qu'à un vrai déplacement, mesuré depuis le centre
 * d'origine du site (r1e).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";
import { bornageCarre, centreSite, COUCHES_OSM_EMPRISE, DROITS_IMPORT_PERSONNEL, JEUX_CONTEXTE_MAX_PAR_ESPACE, MAILLES_MAX_EMPRISE_OSM, maillesDeEmprise, type GeometrieSite, type ObjetOsm } from "@parcours/geodata-model";
import { stockagePg } from "../lib/geodata/osm-emprise-pg.js";
import { espacePersonnel } from "../lib/geodata/acces.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

const SITES = "/geodata/api/sites";
const JEUX = "/geodata/api/contexte/jeux";
const carre = (x: number, y: number) => ({ repere: "geographic", type: "Polygon", coordinates: [[[x, y], [x + 0.001, y], [x + 0.001, y + 0.001], [x, y + 0.001], [x, y]]] });
// Couche OpenStreetMap lue à l'emprise : comptée dans le cache, jamais auprès du fournisseur (aucune maille lue : « non évalué »).
const voirie = { coucheId: "osm-emprise-voirie", versionId: "osm-emprise-voirie-lecture", plafond: 500, filtre: null };
// Centre du site « Site P », calculé comme l'écran le calcule (le serveur refuse tout autre centre d'origine « site »).
const CS = centreSite(carre(6.632, 46.519) as unknown as GeometrieSite);
const jeu = (origineCentre: "site" | "vue") => ({
  nom: "Voirie autour du site", gabaritId: null, centre: { repere: "geographic", longitude: CS.lon, latitude: CS.lat },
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
  it("r1e : origine « site » avec un centre qui n'est pas celui du site actif → 400 site-change ; le centre écrit est celui du serveur", async () => {
    const a = await compte("jeu-h@example.com");
    const site = await siteActif(a);
    const faux = await a.post(JEUX).send({ ...jeu("site"), centre: { repere: "geographic", longitude: 6.7, latitude: 46.6 } });
    expect(faux.status).toBe(400);
    expect(faux.body.motifs).toEqual(["site-change"]);
    const j = await a.post(JEUX).send(jeu("site"));
    expect(j.status).toBe(201);
    const [l] = (await pool.query(`SELECT site_id, ST_Equals(centre, centre_site) AS egal FROM geodata_jeux_contexte WHERE id = $1`, [j.body.id])).rows;
    expect(l).toEqual({ site_id: site, egal: true });
    // La contrainte tient aussi hors du code : un centre écarté du centre d'origine du site lié est refusé par la base.
    // DB-3 masque les erreurs SQL en QUERY_FAILED : le SQLSTATE 23514 (check_violation) est vérifié en base.
    const client = await pool.connect();
    try {
      await client.query("SELECT set_config('fadi.temoin_jeu', $1, false)", [j.body.id]);
      await client.query(`DO $$
        DECLARE
          temoin uuid := current_setting('fadi.temoin_jeu')::uuid;
        BEGIN
          BEGIN
            UPDATE geodata_jeux_contexte SET centre = ST_SetSRID(ST_MakePoint(6.7, 46.6), 4326) WHERE id = temoin;
            RAISE EXCEPTION 'Centre écarté non refusé';
          EXCEPTION WHEN check_violation THEN NULL;
          END;
          BEGIN
            UPDATE geodata_jeux_contexte SET centre_site = NULL WHERE id = temoin;
            RAISE EXCEPTION 'Centre d''origine effacé non refusé';
          EXCEPTION WHEN check_violation THEN NULL;
          END;
        END $$;`);
    } finally {
      await client.query("SELECT set_config('fadi.temoin_jeu', '', false)");
      client.release();
    }
    const [apres] = (await pool.query(`SELECT ST_Equals(centre, centre_site) AS egal FROM geodata_jeux_contexte WHERE id = $1`, [j.body.id])).rows;
    expect(apres).toEqual({ egal: true });
  });

  it("r1e : « site » → « vue » sans déplacer le centre garde le lien ; la suppression du site efface encore ce centre", async () => {
    const a = await compte("jeu-i@example.com");
    const site = await siteActif(a);
    const j = await a.post(JEUX).send(jeu("site"));
    const m = await a.put(`${JEUX}/${j.body.id}`).send({ ...jeu("vue"), revisionAttendue: 1 });
    expect(m.status).toBe(200);
    expect((await pool.query("SELECT site_id FROM geodata_jeux_contexte WHERE id = $1", [j.body.id])).rows[0].site_id).toBe(site);
    expect((await a.delete(`${SITES}/${site}`)).status).toBe(204);
    expect((await a.get(`${JEUX}/${j.body.id}`)).body).toMatchObject({ centre: null, motifCentre: "site-supprime", revision: 3 });
  });

  it("r1e : un vrai déplacement coupe le lien ; en « site », un centre qui n'est pas celui du nouveau site actif est refusé", async () => {
    const a = await compte("jeu-j@example.com");
    const siteA = await siteActif(a);
    const j = await a.post(JEUX).send(jeu("site"));
    const siteB = await a.post(SITES).send({ nom: "Site B", origine: "dessin", geometrie: carre(7.1, 46.9) });
    expect((await a.post(`${SITES}/${siteB.body.id}/activer`)).status).toBe(200);
    const loin = { repere: "geographic", longitude: CS.lon + 0.01, latitude: CS.lat };
    const refus = await a.put(`${JEUX}/${j.body.id}`).send({ ...jeu("site"), centre: loin, revisionAttendue: 1 });
    expect(refus.status).toBe(400);
    expect(refus.body.motifs).toEqual(["site-change"]);
    const cB = centreSite(carre(7.1, 46.9) as unknown as GeometrieSite);
    const versB = await a.put(`${JEUX}/${j.body.id}`).send({ ...jeu("site"), centre: { repere: "geographic", longitude: cB.lon, latitude: cB.lat }, revisionAttendue: 1 });
    expect(versB.status).toBe(200);
    expect((await pool.query("SELECT site_id FROM geodata_jeux_contexte WHERE id = $1", [j.body.id])).rows[0].site_id).toBe(siteB.body.id);
    const deplace = await a.put(`${JEUX}/${j.body.id}`).send({ ...jeu("vue"), centre: loin, revisionAttendue: 2 });
    expect(deplace.status).toBe(200);
    expect((await pool.query("SELECT site_id, centre_site FROM geodata_jeux_contexte WHERE id = $1", [j.body.id])).rows[0]).toEqual({ site_id: null, centre_site: null });
    expect((await a.delete(`${SITES}/${siteA}`)).status).toBe(204);
    expect((await a.get(`${JEUX}/${j.body.id}`)).body).toMatchObject({ motifCentre: null, revision: 3, centre: { repere: "geographic" } });
  });

  it("r1e : de petits déplacements successifs ne dérivent pas — le centre reste celui d'origine du site, puis le lien tombe", async () => {
    const a = await compte("jeu-k@example.com");
    const site = await siteActif(a);
    const j = await a.post(JEUX).send(jeu("site"));
    let rev = 1;
    for (let i = 0; i < 3; i++) {
      const r = await a.put(`${JEUX}/${j.body.id}`).send({ ...jeu("vue"), centre: { repere: "geographic", longitude: CS.lon + 8e-8, latitude: CS.lat }, revisionAttendue: rev });
      expect(r.status).toBe(200);
      rev = r.body.revision;
    }
    const [l] = (await pool.query("SELECT site_id, ST_Equals(centre, centre_site) AS egal FROM geodata_jeux_contexte WHERE id = $1", [j.body.id])).rows;
    expect(l).toEqual({ site_id: site, egal: true });
    const coupe = await a.put(`${JEUX}/${j.body.id}`).send({ ...jeu("vue"), centre: { repere: "geographic", longitude: CS.lon + 2e-7, latitude: CS.lat }, revisionAttendue: rev });
    expect(coupe.status).toBe(200);
    expect((await pool.query("SELECT site_id FROM geodata_jeux_contexte WHERE id = $1", [j.body.id])).rows[0].site_id).toBeNull();
  });
  it("r1f : la géométrie du site lié change puis le jeu est recentré sur ce site : le nouveau centre est écrit", async () => {
    const a = await compte("jeu-l@example.com");
    const site = await siteActif(a);
    const j = await a.post(JEUX).send(jeu("site"));
    expect((await a.put(`${SITES}/${site}`).send({ nom: "Site P", origine: "dessin", geometrie: carre(6.642, 46.529), revisionAttendue: 1 })).status).toBe(200);
    // Ancien centre renvoyé après le changement de géométrie : règle 1, le lien tient et rien n'est recentré (200, centre
    // d'origine inchangé) ; seul un recentrage explicite sur le nouveau centre du site le déplace.
    const garde = await a.put(`${JEUX}/${j.body.id}`).send({ ...jeu("site"), revisionAttendue: 1 });
    expect(garde.status).toBe(200);
    expect(garde.body.centre.longitude).toBeCloseTo(CS.lon, 9);
    const c2 = centreSite(carre(6.642, 46.529) as unknown as GeometrieSite);
    const r = await a.put(`${JEUX}/${j.body.id}`).send({ ...jeu("site"), centre: { repere: "geographic", longitude: c2.lon, latitude: c2.lat }, revisionAttendue: 2 });
    expect(r.status).toBe(200);
    expect(r.body.centre.longitude).toBeCloseTo(c2.lon, 9);
    expect(r.body.centre.latitude).toBeCloseTo(c2.lat, 9);
    const [l] = (await pool.query(`SELECT site_id, ST_X(centre_site) AS x, ST_Equals(centre, centre_site) AS egal FROM geodata_jeux_contexte WHERE id = $1`, [j.body.id])).rows;
    expect(l.site_id).toBe(site);
    expect(l.egal).toBe(true);
    expect(Number(l.x)).toBeCloseTo(c2.lon, 9);
  });

  it("r1f : PUT « site » avec le centre de A alors que B est actif : le lien à A est gardé, A supprimé efface ce centre", async () => {
    const a = await compte("jeu-m@example.com");
    const siteA = await siteActif(a);
    const j = await a.post(JEUX).send(jeu("site"));
    const siteB = await a.post(SITES).send({ nom: "Site B", origine: "dessin", geometrie: carre(7.1, 46.9) });
    expect((await a.post(`${SITES}/${siteB.body.id}/activer`)).status).toBe(200);
    const r = await a.put(`${JEUX}/${j.body.id}`).send({ ...jeu("site"), nom: "Toujours A", revisionAttendue: 1 });
    expect(r.status).toBe(200);
    expect((await pool.query("SELECT site_id FROM geodata_jeux_contexte WHERE id = $1", [j.body.id])).rows[0].site_id).toBe(siteA);
    expect((await a.delete(`${SITES}/${siteA}`)).status).toBe(204);
    expect((await a.get(`${JEUX}/${j.body.id}`)).body).toMatchObject({ centre: null, motifCentre: "site-supprime" });
  });

  it("centre choisi en « vue » : rendu à son espace seul, absent des journaux et des refus, parti avec le compte", async () => {
    const a = await compte("jeu-n@example.com");
    const b = await compte("jeu-o@example.com");
    const centre = { repere: "geographic", longitude: 6.6411223, latitude: 46.5233445 };
    const j = await a.post(JEUX).send({ ...jeu("vue"), centre });
    expect(j.status).toBe(201);
    expect((await b.get(`${JEUX}/${j.body.id}`)).status).toBe(404);
    expect((await b.get(JEUX)).body.jeux).toEqual([]);
    const refus = await a.put(`${JEUX}/${j.body.id}`).send({ ...jeu("vue"), centre, coteM: 1e9, revisionAttendue: 1 });
    expect(refus.status).toBe(400);
    expect(JSON.stringify(refus.body)).not.toMatch(/6\.6411|46\.5233/);
    expect((await a.put(`${JEUX}/${j.body.id}`).send({ ...jeu("vue"), centre, revisionAttendue: 1 })).status).toBe(200);
    const journaux = (await pool.query("SELECT details::text AS d, ressource FROM geodata_journal WHERE action LIKE 'contexte.jeu.%'")).rows;
    expect(journaux.length).toBeGreaterThan(0);
    expect(JSON.stringify(journaux)).not.toMatch(/6\.6411|46\.5233/);
    const [u] = (await pool.query("SELECT id FROM users WHERE lower(email) = 'jeu-n@example.com'")).rows;
    await pool.query("DELETE FROM users WHERE id = $1", [u.id]);
    expect((await pool.query("SELECT count(*)::int AS n FROM geodata_jeux_contexte WHERE id = $1", [j.body.id])).rows[0].n).toBe(0);
  });
  it("T12-4 · écran des gabarits : l'administrateur voit les archivés et le nombre de jeux, un autre compte non (403 en écriture)", async () => {
    const admin = await compte("gab-admin@example.com");
    const [u] = (await pool.query("SELECT id FROM users WHERE lower(email) = 'gab-admin@example.com'")).rows;
    await pool.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, 'administrateur')", [u.id]);
    const autre = await compte("gab-autre@example.com");
    const g = await admin.post("/geodata/api/contexte/gabarits").send({ nom: "Voirie", couches: [{ propriete: "highway", geometrie: "ligne", plafond: 500 }], coteDefautM: 600, coteMaxM: 1000 });
    expect(g.status).toBe(201);
    expect((await autre.post(JEUX).send({ ...jeu("vue"), gabaritId: g.body.id })).status).toBe(201);
    expect((await admin.put(`/geodata/api/contexte/gabarits/${g.body.id}`).send({ ...g.body, etat: "archive", revisionAttendue: 1 })).status).toBe(200);
    const vuAdmin = (await admin.get("/geodata/api/contexte/gabarits")).body;
    expect(vuAdmin).toMatchObject({ administrateur: true, utilisations: { [g.body.id]: 1 } });
    expect(vuAdmin.gabarits.map((x: { etat: string }) => x.etat)).toEqual(["archive"]);
    const vuAutre = (await autre.get("/geodata/api/contexte/gabarits")).body;
    expect(vuAutre).toEqual({ gabarits: [], administrateur: false });
    expect((await autre.post("/geodata/api/contexte/gabarits").send({ nom: "X", couches: [{ propriete: "highway", geometrie: "ligne", plafond: 1 }], coteDefautM: 1, coteMaxM: 1 })).status).toBe(403);
    expect((await autre.put(`/geodata/api/contexte/gabarits/${g.body.id}`).send({ ...g.body, etat: "actif", revisionAttendue: 2 })).status).toBe(403);
  });

  it("T12-5 · import par Studio 05 : couche prête lue avec sa provenance ; révision, couche hors jeu, dépassement → rien d'importé", async () => {
    const a = await compte("import-a@example.com");
    const c = await a.post(JEUX).send({ ...jeu("vue"), couches: [{ ...voirie, plafond: 2 }] });
    expect(c.status).toBe(201);
    const b = bornageCarre({ repere: "geographic", longitude: CS.lon, latitude: CS.lat }, 600);
    if (!b.ok) throw new Error("bornage");
    const mailles = maillesDeEmprise(b.emprise, MAILLES_MAX_EMPRISE_OSM)!;
    const route = (code: string, dx: number): ObjetOsm => ({ code, geometrie: { type: "LineString", coordinates: [[CS.lon + dx, CS.lat], [CS.lon + dx, CS.lat + 0.0005]] }, proprietes: { highway: "residential" } });
    const ecrire = async (objets: ObjetOsm[]) => {
      const [u] = (await pool.query<{ id: string }>("SELECT id FROM users WHERE email = $1", ["import-a@example.com"])).rows;
      const espace = (await espacePersonnel(u!.id)).id;
      for (const m of mailles) await stockagePg(espace).ecrireLue("voirie", m, { etat: "lue", objets, ecartes: 0, baseOsm: "2026-12-20T00:00:00.000Z" }, new Date(), "a".repeat(64));
    };
    await ecrire([route("w1", 0), route("w2", 0.0002)]);
    const etat = (await a.get(`${JEUX}/${c.body.id}/etat`)).body;
    expect(etat.couches[0]).toMatchObject({ titre: COUCHES_OSM_EMPRISE.voirie.titre, role: { declare: "voirie", compatibles: ["voirie"] }, etat: { etat: "prete", disponibles: 2 } });
    // Un nombre tiré d'OSM porte l'attribution de la fiche de source (raccord GEO-OSM P3-1).
    expect(etat.attributionOsm).toMatchObject({ attribution: expect.stringContaining("OpenStreetMap"), liens: { copyright: expect.stringMatching(/^https:/) } });
    const demande = { revisionAttendue: 1, couches: [{ coucheId: voirie.coucheId, versionId: voirie.versionId }] };
    const i = await a.post(`${JEUX}/${c.body.id}/import`).send(demande);
    expect(i.status).toBe(200);
    expect(i.body.jeu).toEqual({ id: c.body.id, revision: 1, nom: "Voirie autour du site", borneParZone: false });
    expect(i.body.couches).toHaveLength(1);
    expect(i.body.couches[0]).toMatchObject({ coucheId: voirie.coucheId, versionId: voirie.versionId, plafond: 2, licence: expect.stringContaining("ODbL") });
    expect(i.body.couches[0].attribution).toBeTruthy();
    expect(i.body.couches[0].objets.map((o: { code: string }) => o.code)).toEqual(["w1", "w2"]);
    // Révision périmée, couche hors jeu, autre compte.
    expect((await a.post(`${JEUX}/${c.body.id}/import`).send({ ...demande, revisionAttendue: 2 })).status).toBe(409);
    expect((await a.post(`${JEUX}/${c.body.id}/import`).send({ ...demande, couches: [{ coucheId: "osm-emprise-bati", versionId: "osm-emprise-bati-lecture" }] })).status).toBe(400);
    const autre = await compte("import-b@example.com");
    expect((await autre.post(`${JEUX}/${c.body.id}/import`).send(demande)).status).toBe(404);
    // Un troisième objet : la couche passe en dépassement entre l'ouverture et l'import → 409 avec l'état courant, aucun objet.
    await ecrire([route("w1", 0), route("w2", 0.0002), route("w3", 0.0004)]);
    const r = await a.post(`${JEUX}/${c.body.id}/import`).send(demande);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ error: "etat-change", coucheIds: [voirie.coucheId] });
    expect(r.body.couches[0].etat).toMatchObject({ etat: "depassement", disponibles: 3, plafond: 2 });
    // L'attribution de la fiche reste dans le refus : obligation de licence, dans tous les états (revue E-27 T12-5, P2).
    expect(r.body.attributionOsm).toMatchObject({ attribution: expect.stringContaining("OpenStreetMap"), liens: { copyright: expect.stringMatching(/^https:/) } });
    expect(JSON.stringify(r.body)).not.toMatch(/LineString|"objets"/);
  });

  it("T12-7 · nom de couche gardé à l'enregistrement : rendu seulement si elle est vraiment retirée, jamais dans un journal", async () => {
    const a = await compte("t127-a@example.com");
    // Couche commune du catalogue, à une version publiée, consultable et exportable (montage des scénarios GeoData).
    const source = "t12-7-" + randomUUID(), versionId = source + "-v1", coucheId = randomUUID(), TITRE = "Couche T12-7 " + source.slice(-6);
    await pool.query("INSERT INTO geodata_sources(id, cle, titre, producteur, theme, couverture) VALUES ($1, $1, 'Essai', 'Essai', 'Essai', 'Essai')", [source]);
    await pool.query(`INSERT INTO geodata_versions(id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, etat, qualification)
      VALUES ($1, $2, 'Essai', $3, 'Essai', 'Essai', $4, 'CRS84', 'preparation', 'qualifiee')`, [versionId, source, "e".repeat(64), DROITS_IMPORT_PERSONNEL]);
    await pool.query("INSERT INTO geodata_couches(id, version_id, titre, type_geometrie, nombre_objets) VALUES ($1, $2, $3, 'point', 0)", [coucheId, versionId, TITRE]);
    await pool.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = now() WHERE id = $1", [versionId]);
    try {
      const couche = { coucheId, versionId, plafond: 10, filtre: null };
      const j = await a.post(JEUX).send({ ...jeu("vue"), couches: [couche] });
      expect(j.status).toBe(201);
      const enBase = async () => (await pool.query("SELECT titre_enregistre AS t FROM geodata_jeux_contexte_couches WHERE jeu_id = $1", [j.body.id])).rows.map((r) => r.t);
      expect(await enBase()).toEqual([TITRE]);
      // Couche lisible : son titre courant, aucun nom enregistré rendu.
      expect(j.body.couchesRetirees).toEqual([]);
      expect((await a.get(`${JEUX}/${j.body.id}/etat`)).body.couches[0]).toMatchObject({ titre: TITRE, titreEnregistre: null });
      // Une modification qui ne change pas la couche garde son nom enregistré.
      const lu = (await a.get(`${JEUX}/${j.body.id}`)).body;
      expect((await a.put(`${JEUX}/${j.body.id}`).send({ ...lu, nom: "Renommé", revisionAttendue: 1 })).status).toBe(200);
      expect(await enBase()).toEqual([TITRE]);
      // Couche encore publiée mais plus lisible par ce compte (registre des prix) : anonyme, aucun nom rendu.
      await pool.query(`INSERT INTO geodata_prix_sources (cle, titre, couche, produit, statut, editeur, fiche_geodata)
        VALUES ($1, 'Essai', 'officielle', 'agregat-publie', 'active', 'Essai', $1)`, [source]);
      expect((await a.get(`${JEUX}/${j.body.id}/etat`)).body.couches[0]).toMatchObject({ titre: null, titreEnregistre: null });
      expect((await a.get(`${JEUX}/${j.body.id}`)).body.couchesRetirees).toEqual([]);
      await pool.query("DELETE FROM geodata_prix_sources WHERE cle = $1", [source]);
      // Version retirée du catalogue : le nom gardé à l'enregistrement est rendu, à l'état et à la lecture du jeu.
      await pool.query("UPDATE geodata_versions SET etat = 'retiree', retiree_le = now(), motif_retrait = 'Retrait témoin' WHERE id = $1", [versionId]);
      expect((await a.get(`${JEUX}/${j.body.id}/etat`)).body.couches[0]).toMatchObject({ titre: null, titreEnregistre: TITRE, etat: { etat: "non-evaluee" } });
      expect((await a.get(`${JEUX}/${j.body.id}`)).body.couchesRetirees).toEqual([{ coucheId, titreEnregistre: TITRE }]);
      // Un autre compte ne lit pas le jeu ; le nom n'est écrit dans aucun journal.
      const b = await compte("t127-b@example.com");
      expect((await b.get(`${JEUX}/${j.body.id}/etat`)).status).toBe(404);
      const journaux = (await pool.query("SELECT coalesce(details::text, '') AS d FROM geodata_journal WHERE action LIKE 'contexte.%'")).rows;
      expect(JSON.stringify(journaux)).not.toContain(TITRE);
      // Jeu d'avant T12-7 (nom non conservé) : rien n'est reconstitué.
      await pool.query("UPDATE geodata_jeux_contexte_couches SET titre_enregistre = NULL WHERE jeu_id = $1", [j.body.id]);
      expect((await a.get(`${JEUX}/${j.body.id}/etat`)).body.couches[0]).toMatchObject({ titre: null, titreEnregistre: null });
      // Effacement du compte : le jeu, ses couches et leur nom partent avec lui.
      const [u] = (await pool.query("SELECT id FROM users WHERE lower(email) = 't127-a@example.com'")).rows;
      await pool.query("DELETE FROM users WHERE id = $1", [u.id]);
      expect((await pool.query("SELECT count(*)::int AS n FROM geodata_jeux_contexte_couches WHERE jeu_id = $1", [j.body.id])).rows[0].n).toBe(0);
    } finally {
      // Une version publiée ou retirée ne s'efface pas (déclencheur geodata_version_publiee_non_effacable) et sa clé vers la
      // source n'est pas en cascade : comme analyse-sites-etudes, la remise à zéro des comptes (TRUNCATE … CASCADE, qui
      // emporte geodata_versions par ses colonnes preparee_par / publiee_par) passe avant l'effacement de la source.
      await pool.query("DELETE FROM geodata_prix_sources WHERE cle = $1", [source]);
      await resetTestDatabase(pool, ["projects", "sessions", "users"]);
      await pool.query("DELETE FROM geodata_sources WHERE id = $1", [source]);
    }
  });

  it("GEO-479 · jeu borné par une zone : contour copié, objets qui la touchent retenus entiers, trou exclu ; privé à son auteur", async () => {
    const a = await compte("zone-a@example.com");
    const b = await compte("zone-b@example.com");
    const ZONES = "/geodata/api/zones", NOM = "Zone témoin GEO-479";
    const [x, y] = [6.632, 46.519];
    const anneau = (g: number, d: number) => [[x + g, y + g], [x + d, y + g], [x + d, y + d], [x + g, y + d], [x + g, y + g]];
    // Zone de 0,01° avec un trou de 0,002° à 0,006°.
    const z = await a.post(ZONES).send({ nature: "zone", nom: NOM, geometrie: { type: "Polygon", coordinates: [anneau(0, 0.01), anneau(0.002, 0.006).reverse()] } });
    expect(z.status).toBe(201);
    const source = "geo-479-" + randomUUID(), versionId = source + "-v1", coucheId = randomUUID();
    await pool.query("INSERT INTO geodata_sources(id, cle, titre, producteur, theme, couverture) VALUES ($1, $1, 'Essai', 'Essai', 'Essai', 'Essai')", [source]);
    await pool.query(`INSERT INTO geodata_versions(id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, etat, qualification)
      VALUES ($1, $2, 'Essai', $3, 'Essai', 'Essai', $4, 'CRS84', 'preparation', 'qualifiee')`, [versionId, source, "e".repeat(64), DROITS_IMPORT_PERSONNEL]);
    await pool.query("INSERT INTO geodata_couches(id, version_id, titre, type_geometrie, nombre_objets) VALUES ($1, $2, 'Lignes', 'ligne', 4)", [coucheId, versionId]);
    const ligne = (g: number, d: number) => JSON.stringify({ type: "LineString", coordinates: [[x + g, y + g], [x + d, y + g]] });
    // dedans ; à cheval sur le bord ; tout entière dans le trou ; hors de la zone (mais dans la même maille de lecture).
    for (const [code, g] of [["dedans", ligne(0.001, 0.0015)], ["bord", ligne(0.009, 0.012)], ["trou", ligne(0.003, 0.005)], ["dehors", ligne(0.0101, 0.012)]]) {
      await pool.query("INSERT INTO geodata_objets(couche_id, code, geom, proprietes) VALUES ($1, $2, ST_SetSRID(ST_GeomFromGeoJSON($3), 4326), '{}')", [coucheId, code, g]);
    }
    await pool.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = now() WHERE id = $1", [versionId]);
    try {
      const saisie = { ...jeu("vue"), nom: "Jeu borné", origineCentre: "zone", zoneId: z.body.id, couches: [{ coucheId, versionId, plafond: 10, filtre: null }] };
      // La zone d'un autre compte, une zone absente : même refus, rien n'est écrit.
      for (const [client, zoneId] of [[b, z.body.id], [a, "zone-inconnue"], [a, null]] as const) {
        const r = await client.post(JEUX).send({ ...saisie, zoneId });
        expect(r.status).toBe(400);
        expect(r.body.motifs).toEqual(["zone-absente"]);
      }
      const j = await a.post(JEUX).send(saisie);
      expect(j.status).toBe(201);
      // Centre et côté mesurés par le serveur, jamais ceux de l'écran.
      expect(j.body).toMatchObject({ origineCentre: "zone", zoneId: z.body.id, zone: { nom: NOM, etat: "a-jour" } });
      expect(j.body.centre.longitude).toBeCloseTo(x + 0.005, 9);
      expect(j.body.coteM).toBe(1112);
      const url = `${JEUX}/${j.body.id}`;
      expect((await a.get(`${url}/etat`)).body).toMatchObject({ borneParZone: true, couches: [{ etat: { etat: "prete", disponibles: 2 } }] });
      const compter = (client: typeof a, q: Record<string, string>) => client.get(`/geodata/api/couches/${coucheId}/objets-emprise/compte`).query({ version: versionId, bbox: `${x},${y},${x + 0.01},${y + 0.01}`, ...q });
      expect((await compter(a, {})).body.nombre).toBe(3);
      expect((await compter(a, { zone: z.body.id })).body.nombre).toBe(2);
      expect((await compter(a, { jeu: j.body.id })).body.nombre).toBe(2);
      expect((await compter(b, { zone: z.body.id })).status).toBe(404);
      expect((await compter(b, { jeu: j.body.id })).status).toBe(404);
      // Import : les objets retenus, entiers ; ni le nom ni le contour de la zone.
      const demande = { revisionAttendue: 1, couches: [{ coucheId, versionId }] };
      const i = await a.post(`${url}/import`).send(demande);
      expect(i.status).toBe(200);
      expect(i.body.jeu).toEqual({ id: j.body.id, revision: 1, nom: "Jeu borné", borneParZone: true });
      expect(i.body.couches[0].objets.map((o: { code: string }) => o.code)).toEqual(["bord", "dedans"]);
      expect(i.body.couches[0].objets[0].geometrie.coordinates[1][0]).toBeCloseTo(x + 0.012, 7);
      expect(JSON.stringify(i.body)).not.toMatch(/Polygon|témoin|zoneId/);
      // Second compte : aucun accès au jeu, donc ni nom ni contour.
      for (const u of [url, `${url}/etat`]) expect((await b.get(u)).status).toBe(404);
      expect((await b.post(`${url}/import`).send(demande)).status).toBe(404);
      expect((await b.get(JEUX)).body.jeux).toEqual([]);
      // Zone renommée : rien n'a changé pour le jeu. Zone redessinée : le contour enregistré reste, l'écran le sait.
      expect((await a.put(`${ZONES}/${z.body.id}`).send({ revisionAttendue: 1, nom: "Renommée" })).status).toBe(200);
      expect((await a.get(url)).body.zone).toMatchObject({ nom: "Renommée", etat: "a-jour" });
      expect((await a.put(`${ZONES}/${z.body.id}`).send({ revisionAttendue: 2, geometrie: { type: "Polygon", coordinates: [anneau(0, 0.01)] } })).status).toBe(200);
      const lu = (await a.get(url)).body;
      expect(lu.zone.etat).toBe("changee");
      expect(lu.zone.contour.coordinates).toHaveLength(2);
      const garde = await a.put(url).send({ ...lu, revisionAttendue: 1 });
      expect(garde.body.zone.contour.coordinates).toHaveLength(2);
      const repris = await a.put(url).send({ ...lu, revisionAttendue: 2, reprendreContour: true });
      expect(repris.body.zone).toMatchObject({ etat: "a-jour" });
      expect(repris.body.zone.contour.coordinates).toHaveLength(1);
      expect((await a.get(`${url}/etat`)).body.couches[0].etat.disponibles).toBe(3);
      // Zone archivée, puis supprimée : le jeu garde son contour et reste enregistrable.
      expect((await a.post(`${ZONES}/${z.body.id}/archiver`)).status).toBe(200);
      expect((await a.get(url)).body.zone.etat).toBe("absente");
      await pool.query("DELETE FROM geodata_zones WHERE id = $1", [z.body.id]);
      const sans = (await a.get(url)).body;
      expect(sans).toMatchObject({ zoneId: null, zone: { nom: null, etat: "absente" } });
      expect((await a.put(url).send({ ...sans, nom: "Toujours borné", revisionAttendue: 3 })).status).toBe(200);
      // Retour au carré : le contour ne reste pas en base.
      const carreSeul = await a.put(url).send({ ...jeu("vue"), couches: saisie.couches, revisionAttendue: 4 });
      expect(carreSeul.body).toMatchObject({ origineCentre: "vue", zoneId: null, zone: null });
      expect((await pool.query("SELECT contour, zone_id FROM geodata_jeux_contexte WHERE id = $1", [j.body.id])).rows).toEqual([{ contour: null, zone_id: null }]);
      // Zone trop grande : refusée, jamais réduite.
      const grande = await a.post(ZONES).send({ nature: "zone", nom: "Grande", geometrie: { type: "Polygon", coordinates: [anneau(0, 0.03)] } });
      expect((await a.post(JEUX).send({ ...saisie, zoneId: grande.body.id })).body.motifs).toEqual(["zone-au-dela-de-la-limite"]);
      const journaux = (await pool.query("SELECT coalesce(details::text, '') AS d FROM geodata_journal WHERE action LIKE 'contexte.%'")).rows;
      expect(JSON.stringify(journaux)).not.toMatch(/témoin|6\.63|46\.51/);
    } finally {
      await resetTestDatabase(pool, ["projects", "sessions", "users"]);
      await pool.query("DELETE FROM geodata_sources WHERE id = $1", [source]);
    }
  });

  it("GEO-479 · zone très détaillée : la relecture du jeu reste brève et reconnaît son contour", async () => {
    const a = await compte("zone-fine@example.com");
    const n = 9_990, [x, y, r] = [6.632, 46.519, 0.004];
    // Six décimales : le corps reste sous la limite de 256 ko ; dentelure pour garder des sommets distincts.
    const c6 = (v: number) => Math.round(v * 1e6) / 1e6;
    const tour = Array.from({ length: n }, (_, i) => [c6(x + r * (1 + (i % 2) / 10) * Math.cos((2 * Math.PI * i) / n)), c6(y + r * (1 + (i % 2) / 10) * Math.sin((2 * Math.PI * i) / n))]);
    const z = await a.post("/geodata/api/zones").send({ nature: "zone", nom: "Zone fine", geometrie: { type: "Polygon", coordinates: [[...tour, tour[0]]] } });
    expect(z.status).toBe(201);
    const j = await a.post(JEUX).send({ ...jeu("vue"), origineCentre: "zone", zoneId: z.body.id, couches: [] });
    expect(j.status).toBe(201);
    const debut = performance.now();
    const lu = await a.get(`${JEUX}/${j.body.id}`);
    // Une comparaison au carré du nombre de sommets prend ici plus de 3 s ; la lecture mesurée, quelques dizaines de ms.
    expect(performance.now() - debut).toBeLessThan(1_500);
    expect(lu.body.zone).toMatchObject({ etat: "a-jour" });
  });

  it("GEO-479 · couche OpenStreetMap dans une zone : le cache est trié par le contour avant le plafond", async () => {
    const a = await compte("zone-osm@example.com");
    const [x, y] = [6.632, 46.519];
    const z = await a.post("/geodata/api/zones").send({ nature: "zone", nom: "Triangle", geometrie: { type: "Polygon", coordinates: [[[x, y], [x + 0.008, y], [x, y + 0.008], [x, y]]] } });
    const c = await a.post(JEUX).send({ ...jeu("vue"), origineCentre: "zone", zoneId: z.body.id, couches: [{ ...voirie, plafond: 1 }] });
    expect(c.status).toBe(201);
    const route = (code: string, d: number): ObjetOsm => ({ code, geometrie: { type: "LineString", coordinates: [[x + d, y + d], [x + d + 0.0003, y + d]] }, proprietes: { highway: "residential" } });
    const [u] = (await pool.query<{ id: string }>("SELECT id FROM users WHERE email = $1", ["zone-osm@example.com"])).rows;
    const stockage = stockagePg((await espacePersonnel(u!.id)).id);
    // w2 est dans le rectangle de la zone, hors du triangle.
    for (const m of maillesDeEmprise([x, y, x + 0.008, y + 0.008], MAILLES_MAX_EMPRISE_OSM)!) await stockage.ecrireLue("voirie", m, { etat: "lue", objets: [route("w1", 0.001), route("w2", 0.007)], ecartes: 0, baseOsm: "2026-12-20T00:00:00.000Z" }, new Date(), "a".repeat(64));
    expect((await a.get(`${JEUX}/${c.body.id}/etat`)).body.couches[0].etat).toMatchObject({ etat: "prete", disponibles: 1 });
    const i = await a.post(`${JEUX}/${c.body.id}/import`).send({ revisionAttendue: 1, couches: [{ coucheId: voirie.coucheId, versionId: voirie.versionId }] });
    expect(i.status).toBe(200);
    expect(i.body.couches[0].objets.map((o: { code: string }) => o.code)).toEqual(["w1"]);
  });
});
