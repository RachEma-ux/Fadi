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
import { sansDates } from "../testing/sans-dates.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

async function compte(email: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, "correct-horse-battery");
  expect(r.status).toBe(201);
  return { client, id: r.body.id as string };
}
/** Accès support accordé, avec une session dont le second facteur est prouvé. */
async function support(projet: string, accordePar: string) {
  const s = await compte("contenus-support@example.com");
  await pool.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() WHERE id = $1", [s.id]);
  await pool.query("UPDATE sessions SET mfa_verified_at = now() WHERE user_id = $1", [s.id]);
  await pool.query("INSERT INTO project_support_grants (id, project_id, admin_id, granted_by, purpose, granted_at, expires_at) VALUES ('sg_contenus', $1, $2, $3, 'Diagnostic', now(), now() + interval '1 hour')", [projet, s.id, accordePar]);
  return s;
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

  it("les textes d'une Planche montrée se comparent au lieu du projet, relu à chaque lecture ; sans lieu connu, le doute refuse", async () => {
    const { a, b, projet, url, id } = await projetPartage();
    const situer = (latitude: number | null) => pool.query("UPDATE projects SET site_observations = $2 WHERE id = $1", [projet, latitude === null ? {} : { geographic: { latitude, longitude: 12.34 } }]);
    const poser = async (texte: string, versionBase: number) => {
      const m = dessin(texte), { emplacement: _sans, ...reglages } = m.annotations.reglages;
      expect((await a.client.put("/sandbox/planches/p1").send({ nom: "Plan", versionBase, modele: { ...m, annotations: { ...m.annotations, reglages } } })).status).toBeLessThan(300);
    };
    const lire = async () => (await b.client.get(`${url}/${id}/planche`)).status;
    await situer(45.67);
    await poser("Tablettes 24,50 et 31,20", 1);
    expect((await a.client.put(`${url}/${id}/montre`).send({ montre: true })).status).toBe(204);
    expect(await lire()).toBe(200);
    // Le lieu du projet change sans que la Planche change : le verdict gardé ne vaut plus.
    await situer(24.5);
    await pool.query("UPDATE projects SET site_observations = jsonb_set(site_observations, '{geographic,longitude}', '31.2') WHERE id = $1", [projet]);
    expect(await lire()).toBe(409);
    await situer(45.67);
    expect(await lire()).toBe(200);
    await situer(null);
    expect(await lire()).toBe(409);
    await situer(45.67);
    await poser("Site 45.67, 12.34", 2);
    expect(await lire()).toBe(409);
    expect((await a.client.get(url)).body.contenus[0].refus).toMatchObject({ motif: "texte-coordonnees" });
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

  it("renommée avec des coordonnées après avoir été montrée, la Planche ne livre son nom à aucun membre", async () => {
    const { a, b, url, id } = await projetPartage();
    expect((await a.client.put(`${url}/${id}/montre`).send({ montre: true })).status).toBe(204);
    expect((await b.client.get(url)).body.contenus[0].nom).toBe("Planche-Secrete");
    expect((await a.client.put("/sandbox/planches/p1").send({ nom: `Villa ${LAT}, -7.1234567`, versionBase: 1, modele: dessin() })).status).toBe(200);
    const liste = await b.client.get(url), lue = await b.client.get(`${url}/${id}/planche`);
    expect(liste.body.contenus[0]).toMatchObject({ nom: "", refus: { motif: "texte-coordonnees" } });
    expect(lue.status).toBe(409);
    // Les dates de la réponse sont retirées : « 12:31:37.128Z » contient « 7.12 ».
    for (const x of [liste.text, lue.text]) expect(sansDates(x)).not.toMatch(/Villa|33\.76|7\.12|objets/);
    expect((await a.client.get(url)).body.contenus[0].refus.objets).toEqual([{ genre: "planche", texte: "Villa …, -…" }]);
  });

  it("un contenu devenu illisible est refusé, et n'empêche pas de lire les autres", async () => {
    const { a, b, url, id } = await projetPartage();
    expect((await a.client.put("/sandbox/planches/p2").send({ nom: "Autre", versionBase: 0, modele: dessin() })).status).toBeLessThan(300);
    expect((await a.client.post(url).send({ genre: "planche", cible: "p2" })).status).toBe(204);
    const autre = (await a.client.get(url)).body.contenus.find((x: { cible: string }) => x.cible === "p2").id as string;
    for (const x of [id, autre]) expect((await a.client.put(`${url}/${x}/montre`).send({ montre: true })).status).toBe(204);
    await pool.query("UPDATE sandbox_planches SET modele = '{\"racine\":1}'::jsonb, modifie_le = now() + interval '1 second' WHERE id = 'p1'");
    const vus = (await b.client.get(url)).body.contenus as { id: string; refus: { motif: string } | null }[];
    expect(vus.find((x) => x.id === id)!.refus!.motif).toBe("illisible");
    expect(vus.find((x) => x.id === autre)!.refus).toBeNull();
    expect((await b.client.get(`${url}/${id}/planche`)).status).toBe(409);
    expect((await b.client.get(`${url}/${autre}/planche`)).body.nom).toBe("Autre");
  });

  it("l'accès support ne reçoit que des nombres : ni nom, ni objet à corriger, ni contenu", async () => {
    const { a, projet, url, id } = await projetPartage();
    await a.client.put(`${url}/${id}/montre`).send({ montre: true });
    await a.client.put("/sandbox/planches/p1").send({ nom: "Planche-Secrete", versionBase: 1, modele: dessin(`Borne ${LAT}, -7.1234567`) });
    const s = await support(projet, a.id);
    const vu = await s.client.get(url);
    expect(vu.body).toMatchObject({ role: "support", contenus: [], prives: { planche: 1 } });
    expect(vu.text).not.toMatch(/Secrete|Borne|objets/);
    for (const x of ["etat", "planche", "apercu"]) expect([403, 404]).toContain((await s.client.get(`${url}/${id}/${x}`)).status);
  });

  it("un contenu n'est lu que par son propre projet", async () => {
    const { a, b, url, id } = await projetPartage();
    await a.client.put(`${url}/${id}/montre`).send({ montre: true });
    const autre = `/projects/${(await b.client.post("/projects").send({ code: "PC.2", name: "Autre" })).body.id}/contenus`;
    for (const x of ["etat", "planche", "apercu"]) expect((await b.client.get(`${autre}/${id}/${x}`)).status).toBe(404);
    expect((await b.client.delete(`${autre}/${id}`)).status).toBe(404);
    expect((await b.client.get(`${url}/${id}/planche`)).status).toBe(200);
  });

  it("le propriétaire détache ce qu'un membre montre, jamais ce qui est privé ; l'auteur en lit la date et garde son contenu", async () => {
    const { a, b, projet, url } = await projetPartage();
    await retirerPartageEnBase(projet, b.id);
    await partagerEnBase(projet, b.id, "editeur", { invitedBy: a.id });
    expect((await b.client.put("/sandbox/planches/p2").send({ nom: "De B", versionBase: 0, modele: dessin() })).status).toBeLessThan(300);
    expect((await b.client.post(url).send({ genre: "planche", cible: "p2" })).status).toBe(204);
    const deB = async () => (await b.client.get(url)).body.contenus.find((x: { cible: string | null }) => x.cible === "p2");
    const id = (await deB()).id as string;
    expect((await a.client.delete(`${url}/${id}`)).status).toBe(404);
    expect((await b.client.put(`${url}/${id}/montre`).send({ montre: true })).status).toBe(204);
    expect((await a.client.delete(`${url}/${id}`)).status).toBe(204);
    expect((await a.client.delete(`${url}/${id}`)).status).toBe(204);
    expect(await deB()).toMatchObject({ montre: false, detacheLe: expect.stringMatching(/^\d{4}-/) });
    expect((await a.client.get(`${url}/${id}/planche`)).status).toBe(404);
    expect((await a.client.get(url)).body).toMatchObject({ prives: { planche: 0 } });
    expect((await b.client.put(`${url}/${id}/montre`).send({ montre: true })).status).toBe(404);
    expect((await b.client.get("/sandbox/planches/p2")).status).toBe(200);
    expect((await b.client.post(url).send({ genre: "planche", cible: "p2" })).status).toBe(204);
    expect(await deB()).toMatchObject({ montre: false, detacheLe: null });
  });

  it("un auteur invité de nouveau ne montre pas sans un nouveau geste ce qu'il montrait avant", async () => {
    const { a, b, projet, url } = await projetPartage();
    await retirerPartageEnBase(projet, b.id);
    await partagerEnBase(projet, b.id, "editeur", { invitedBy: a.id });
    await b.client.put("/sandbox/planches/p2").send({ nom: "De B", versionBase: 0, modele: dessin() });
    await b.client.post(url).send({ genre: "planche", cible: "p2" });
    const id = (await b.client.get(url)).body.contenus.find((x: { cible: string | null }) => x.cible === "p2").id as string;
    await b.client.put(`${url}/${id}/montre`).send({ montre: true });
    expect((await a.client.get(`${url}/${id}/planche`)).status).toBe(200);
    await retirerPartageEnBase(projet, b.id);
    await partagerEnBase(projet, b.id, "editeur", { invitedBy: a.id });
    expect((await a.client.get(`${url}/${id}/planche`)).status).toBe(404);
    expect((await a.client.get(url)).body.prives.planche).toBe(1);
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

  it("partagé avec une seule personne : elle le lit, un autre membre et le support n'en ont que le nombre ; retiré, plus rien", async () => {
    const { a, b, projet, url, id } = await projetPartage();
    const c = await compte("contenus-c@example.com");
    await partagerEnBase(projet, c.id, "editeur", { invitedBy: a.id });
    const s = await support(projet, a.id);
    const accorder = () => pool.query("INSERT INTO projets_contenus_acces (contenu_id, compte_id) VALUES ($1, $2)", [id, b.id]);
    await accorder();
    expect((await a.client.get(url)).body.contenus[0]).toMatchObject({ montre: false, partages: 1 });
    expect((await b.client.get(url)).body.contenus).toMatchObject([{ id, cible: null, mien: false, partages: 0 }]);
    expect((await b.client.get(`${url}/${id}/planche`)).status).toBe(200);
    for (const autre of [c, s]) {
      expect((await autre.client.get(url)).body).toMatchObject({ contenus: [], prives: { planche: 1 } });
      expect((await autre.client.get(`${url}/${id}/planche`)).status).toBe(404);
    }
    await pool.query("DELETE FROM projets_contenus_acces");
    for (const suite of ["planche", "etat"]) expect((await b.client.get(`${url}/${id}/${suite}`)).status).toBe(404);
    await accorder();
    await retirerPartageEnBase(projet, b.id);
    await partagerEnBase(projet, b.id, "lecteur", { invitedBy: a.id });
    expect((await b.client.get(`${url}/${id}/planche`)).status).toBe(404);
    expect((await a.client.get(url)).body.contenus[0].partages).toBe(0);
  });

  it("revenue puis propriétaire du projet, une personne ne retrouve pas un accès ancien ; un auteur revenu non plus", async () => {
    const { a, b, projet, url, id } = await projetPartage();
    const lire = async () => (await b.client.get(`${url}/${id}/planche`)).status;
    await pool.query("INSERT INTO projets_contenus_acces (contenu_id, compte_id) VALUES ($1, $2)", [id, b.id]);
    expect(await lire()).toBe(200);
    await retirerPartageEnBase(projet, b.id);
    await partagerEnBase(projet, b.id, "editeur", { invitedBy: a.id });
    expect(await lire()).toBe(404);
    expect((await a.client.post(`/projects/${projet}/members/${b.id}/propriete`)).status).toBeLessThan(300);
    expect(await lire()).toBe(404);
    // A part, revient et reprend la propriété : ce que A avait accordé avant son départ reste fermé.
    await pool.query("UPDATE projets_contenus_acces SET accorde_le = clock_timestamp()");
    expect(await lire()).toBe(200);
    await retirerPartageEnBase(projet, a.id);
    await partagerEnBase(projet, a.id, "editeur", { invitedBy: b.id });
    expect((await b.client.post(`/projects/${projet}/members/${a.id}/propriete`)).status).toBeLessThan(300);
    expect(await lire()).toBe(404);
    // Accord plus ancien que le rattachement en cours : sans effet.
    await pool.query("UPDATE projets_contenus_acces SET accorde_le = clock_timestamp()");
    expect(await lire()).toBe(200);
    await pool.query("UPDATE projets_contenus SET rattache_le = clock_timestamp() WHERE id = $1", [id]);
    expect(await lire()).toBe(404);
  });

  it("partager une carte : une carte qui n'est pas au compte est introuvable, une demande mal formée refusée", async () => {
    const { a, b, url } = await projetPartage();
    expect((await a.client.get(`${url}/partage?carte=inconnue`)).status).toBe(404);
    expect((await a.client.put(`${url}/partage/${b.id}`).send({ carte: "inconnue" })).status).toBe(404);
    expect((await a.client.delete(`${url}/partage/${b.id}?carte=inconnue`)).status).toBe(404);
    expect((await a.client.put(`${url}/partage/${b.id}`).send({ carte: "x", droit: "ecrire" })).status).toBe(400);
    expect((await b.client.put(`${url}/partage/${a.id}`).send({ carte: "x" })).status).toBe(403);
  });

  it("partager une collection : nommément, sans ouvrir aucune carte ; un retrait vaut à la lecture suivante", async () => {
    const { a, b, projet, url } = await projetPartage();
    await partagerEnBase(projet, b.id, "lecteur", { invitedBy: a.id });
    const carte = (await a.client.post("/geodata/api/cartes").send({ nom: "Carte témoin" })).body.id as string;
    const collection = (await a.client.post("/geodata/api/collections").send({ nom: "Atlas", cartes: [carte] })).body.id as string;
    expect((await a.client.post(url).send({ genre: "collection", cible: collection })).status).toBe(400);
    expect((await b.client.get(`${url}/partage?collection=${collection}`)).status).toBe(404);
    expect((await a.client.put(`${url}/partage/${b.id}`).send({ collection, jeu: "x" })).status).toBe(400);
    expect((await a.client.put(`${url}/partage/${b.id}`).send({ collection })).status).toBe(204);
    const id = (await b.client.get(url)).body.contenus[0].id as string;
    expect((await b.client.get(`${url}/${id}/collection`)).body).toEqual({ nom: "Atlas", cartes: [], autres: 1 });
    expect((await b.client.get(`${url}/${id}/jeu`)).status).toBe(404);
    expect((await a.client.put(`${url}/${id}/montre`).send({ montre: true })).status).toBe(409);
    expect((await a.client.delete(`${url}/partage/${b.id}?collection=${collection}`)).status).toBe(204);
    expect((await b.client.get(`${url}/${id}/collection`)).status).toBe(404);
  });

  it("partager un jeu de contexte qui n'est pas au compte : introuvable", async () => {
    const { a, b, url } = await projetPartage();
    expect((await a.client.get(`${url}/partage?jeu=inconnu`)).status).toBe(404);
    expect((await a.client.put(`${url}/partage/${b.id}`).send({ jeu: "inconnu" })).status).toBe(404);
  });
});
