/**
 * Sites de projet (base dédiée `sites_*`, 27 novembre 2026) — intégration contre PostgreSQL : création, liste, lecture,
 * révision attendue (409), champ fautif nommé (400), sauvegarder sous, import / export du fichier d'échange (archivé),
 * lien d'une Planche, isolation entre comptes, et « Enregistrer comme site de projet » depuis l'étape 01.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { FORMAT_FICHIER_SITE, VERSION_FICHIER_SITE } from "@parcours/domain-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { partagerEnBase, retirerPartageEnBase } from "../test-helpers/partage.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

const API = "/sites/api";
const parcellesTemoins = [
  { crs: "EPSG:26191", vertices: [[400000, 300000], [400020, 300000], [400020, 300020], [400000, 300020]] },
  { crs: "EPSG:2154", vertices: [[650000, 6860000], [650020, 6860000], [650020, 6860020], [650000, 6860020]] },
] as const;
const unitesIncompatibles = [
  { unite: "ft", motif: "unite_pied" },
  { unite: "deg", motif: "unite_degre" },
  { unite: "", motif: "unite_vide" },
  { unite: "   ", motif: "unite_blanche" },
  { unite: undefined, motif: "unite_absente" },
] as const;
const parcellesHistoriques = parcellesTemoins.flatMap(temoin => unitesIncompatibles.map(cas => ({ ...temoin, ...cas })));

function fichierDeSite(fiche: { nom: string }, parcelle: object, indentation?: number): string {
  return JSON.stringify({ format: FORMAT_FICHIER_SITE, version: VERSION_FICHIER_SITE, fiche, parcelle }, null, indentation);
}

async function compte(email: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, "correct-horse-battery");
  expect(r.status).toBe(201);
  return client;
}

async function lireEtatRattachement(cible: string, sites: readonly string[]) {
  const liens = await pool.query("SELECT site_id, cree_le FROM sites_liens WHERE genre = 'planche' AND cible = $1 ORDER BY site_id", [cible]);
  const revisions = await pool.query("SELECT id, revision, modifie_le FROM sites_projet WHERE id = ANY($1::text[]) ORDER BY id", [sites]);
  return { liens: liens.rows, revisions: revisions.rows };
}

describe("Sites de projet — API /sites/api", () => {
  it("crée, liste, lit, sauvegarde avec la révision attendue ; un nord absent reste non évalué", async () => {
    const a = await compte("site-a@example.com");
    const c = await a.post(`${API}/sites`).send({ fiche: { nom: " Villa ", nature: "construction", lieu: "Anfa" }, observations: { geographic: { longitude: -7.59, latitude: 33.57, source: "Emplacement de la Planche" } }, lien: { genre: "planche", cible: "brouillon" } });
    expect(c.status).toBe(201);
    expect(c.body).toMatchObject({ fiche: { nom: "Villa", nature: "construction", lieu: "Anfa" }, revision: 1, liens: [{ genre: "planche", cible: "brouillon" }], position: { longitude: -7.59, latitude: 33.57 } });
    expect(c.body.observations.nord).toBeNull();
    const id = c.body.id as string;
    expect((await a.get(`${API}/sites`)).body.sites.map((s: { id: string }) => s.id)).toEqual([id]);
    expect((await a.get(`${API}/sites?genre=planche&cible=brouillon`)).body.sites).toHaveLength(1);
    const m = await a.put(`${API}/sites/${id}`).send({ revisionAttendue: 1, fiche: { nom: "Villa", lieu: "Anfa" }, observations: { nord: { valeur: 12, source: "boussole" } } });
    expect(m.status).toBe(200);
    expect(m.body).toMatchObject({ revision: 2, observations: { nord: { valeur: 12, source: "boussole" } } });
    const perimee = await a.put(`${API}/sites/${id}`).send({ revisionAttendue: 1, fiche: { nom: "X" } });
    expect(perimee.status).toBe(409);
    expect(perimee.body.revisionCourante).toBe(2);
  });

  it("nomme le champ fautif ; exige la révision pour sauvegarder", async () => {
    const a = await compte("site-b@example.com");
    expect((await a.post(`${API}/sites`).send({ fiche: { nom: "" } })).body.champs).toEqual(["nom"]);
    expect((await a.post(`${API}/sites`).send({ fiche: { nom: "A", nature: "x" } })).body.champs).toEqual(["nature"]);
    expect((await a.post(`${API}/sites`).send({ fiche: { nom: "A" }, parcelle: { vertices: [[0, 0]], crs: "EPSG:2154" } })).body.champs).toEqual(["parcelle"]);
    const c = await a.post(`${API}/sites`).send({ fiche: { nom: "A" } });
    expect((await a.put(`${API}/sites/${c.body.id}`).send({ fiche: { nom: "B" } })).status).toBe(400);
  });

  it("sauvegarder sous, exporter puis importer : même contenu, fichier archivé tel quel", async () => {
    const a = await compte("site-c@example.com");
    const parcelle = { ...parcellesTemoins[0], units: "m", parcelNumber: "T-12", commune: "Casablanca" };
    const c = await a.post(`${API}/sites`).send({ fiche: { nom: "Parcelle T-12" }, parcelle });
    expect(c.body.position).toMatchObject({ hypothese: false });
    const copie = await a.post(`${API}/sites/${c.body.id}/copie`).send({ fiche: { nom: "Variante" } });
    expect(copie.status).toBe(201);
    expect(copie.body.parcelle.parcelNumber).toBe("T-12");
    expect((await a.post(`${API}/sites/${c.body.id}/copie`).send({})).status).toBe(400);
    const ex = await a.get(`${API}/sites/${c.body.id}/export`);
    expect(ex.status).toBe(200);
    const fichier = JSON.parse(ex.text);
    expect(fichier).toMatchObject({ format: "fadi-site-de-projet", version: 1, revision: 1, contour: { properties: { nature: "parcelle" } } });
    const imp = await a.post(`${API}/import`).send({ nom: "t12.site.json", contenu: ex.text });
    expect(imp.status).toBe(201);
    expect(imp.body.parcelle).toEqual(c.body.parcelle);
    const [arch] = (await pool.query("SELECT nom, taille FROM sites_fichiers WHERE site_id = $1", [imp.body.id])).rows;
    expect(arch).toEqual({ nom: "t12.site.json", taille: Buffer.byteLength(ex.text) });
    expect((await a.post(`${API}/import`).send({ contenu: "{\"type\":\"FeatureCollection\"}" })).body.champs).toEqual(["format"]);
  });

  it.each(parcellesTemoins)("$crs : création, sauvegarde, copie et import exigent le mètre déclaré", async (temoin) => {
    const a = await compte(`site-unites-${temoin.crs.slice(5)}@example.com`);
    const fiche = { nom: "Parcelle métrique" };
    const parcelle = { ...temoin, units: "m" };
    const creation = await a.post(`${API}/sites`).send({ fiche, parcelle });
    expect(creation.status).toBe(201);
    expect(creation.body).toMatchObject({ parcelle, position: { hypothese: false } });
    expect(creation.body).not.toHaveProperty("qualificationParcelle");
    const id = creation.body.id as string;
    const adresse = `${API}/sites/${id}`;
    const sauvegarde = await a.put(adresse).send({ revisionAttendue: 1, fiche, parcelle });
    expect(sauvegarde.status).toBe(200);
    expect(sauvegarde.body).toMatchObject({ parcelle, revision: 2 });
    const copie = await a.post(`${adresse}/copie`).send({ fiche: { nom: "Copie métrique" }, parcelle });
    expect(copie.status).toBe(201);
    expect(copie.body.parcelle).toMatchObject(parcelle);
    const lien = { genre: "planche", cible: "brouillon" };
    const nom = "parcelle-metrique.site.json";
    const contenu = fichierDeSite(fiche, parcelle);
    const importation = await a.post(`${API}/import`).send({ nom, contenu, lien });
    expect(importation.status).toBe(201);
    expect(importation.body).toMatchObject({ parcelle, liens: [lien] });

    // Le lien demandé appartient à un autre site : une écriture prématurée le déplacerait.
    const lireEtat = () => pool.query(
      `SELECT s.id, s.revision,
         COALESCE((SELECT jsonb_agg(to_jsonb(l) ORDER BY l.genre, l.cible)
           FROM sites_liens l WHERE l.site_id = s.id), '[]'::jsonb) AS liens,
         COALESCE((SELECT jsonb_agg(to_jsonb(f) || jsonb_build_object('contenu', encode(f.contenu, 'hex')) ORDER BY f.id)
           FROM sites_fichiers f WHERE f.site_id = s.id), '[]'::jsonb) AS archives
       FROM sites_projet s
       WHERE s.proprietaire_id = (SELECT proprietaire_id FROM sites_projet WHERE id = $1)
       ORDER BY s.id`,
      [id],
    );
    const avant = (await lireEtat()).rows;
    expect(avant).toHaveLength(3);
    expect(avant).toContainEqual(expect.objectContaining({
      id: importation.body.id,
      liens: [expect.objectContaining(lien)],
      archives: [expect.objectContaining({ nom, taille: Buffer.byteLength(contenu), contenu: Buffer.from(contenu).toString("hex") })],
    }));

    for (const { unite, motif } of unitesIncompatibles) {
      const parcelleIncompatible = { ...temoin, ...(unite !== undefined ? { units: unite } : {}) };
      // Une demande préparée d'avance perdrait son serveur : supertest le ferme à la fin de la première.
      const demandes = [
        ["création", () => a.post(`${API}/sites`).send({ fiche, parcelle: parcelleIncompatible, lien })],
        ["sauvegarde", () => a.put(adresse).send({ revisionAttendue: 2, fiche, parcelle: parcelleIncompatible, lien })],
        ["copie", () => a.post(`${adresse}/copie`).send({ fiche: { nom: "Copie incompatible" }, parcelle: parcelleIncompatible, lien })],
        ["import", () => a.post(`${API}/import`).send({ nom, contenu: fichierDeSite(fiche, parcelleIncompatible), lien })],
      ] as const;
      for (const [route, demande] of demandes) {
        const refus = await demande();
        expect(refus.status, `${route}, ${motif}`).toBe(400);
        expect(refus.body, `${route}, ${motif}`).toMatchObject({ error: "invalid_input", champs: ["parcelle"], motif });
        expect((await lireEtat()).rows, `${route}, ${motif}`).toEqual(avant);
      }
    }

    const relu = await a.get(adresse);
    expect(relu.body).toMatchObject({ fiche, parcelle, revision: 2 });
    expect((await a.get(`${API}/sites`)).body.sites).toHaveLength(3);
  });

  it.each(parcellesHistoriques)("$crs, $motif : lecture sans dérivation puis correction historique sans écraser l'archive", async ({ crs, vertices, unite, motif }) => {
    const a = await compte(`site-historique-${crs.slice(5)}-${motif.replace("_", "-")}@example.com`);
    const fiche = { nom: "Site historique" };
    const parcelle = { crs, vertices, ...(unite !== undefined ? { units: unite } : {}) };
    const creation = await a.post(`${API}/sites`).send({ fiche });
    expect(creation.status).toBe(201);
    const id = creation.body.id as string;
    const adresse = `${API}/sites/${id}`;
    const octets = Buffer.from(`${fichierDeSite(fiche, parcelle, 2)}\n`, "utf8");
    // Fixture d'un enregistrement antérieur au contrôle d'unité de l'API.
    await pool.query("UPDATE sites_projet SET revision = 2 WHERE id = $1", [id]);
    await pool.query("INSERT INTO sites_parcelles (site_id, revision, donnees) VALUES ($1, 2, $2)", [id, JSON.stringify(parcelle)]);
    await pool.query(
      "INSERT INTO sites_fichiers (id, site_id, nom, type, taille, contenu) VALUES ($1, $2, 'historique.site.json', 'application/json', $3, $4)",
      [`archive-${id}`, id, octets.length, octets],
    );
    const lireRevision = () => pool.query("SELECT revision, modifie_le FROM sites_projet WHERE id = $1", [id]);
    const lireParcelles = () => pool.query<{ revision: number; texte: string }>("SELECT revision, donnees::text AS texte FROM sites_parcelles WHERE site_id = $1 ORDER BY revision", [id]);
    const lireArchives = () => pool.query("SELECT nom, taille, contenu FROM sites_fichiers WHERE site_id = $1", [id]);
    const avant = { revision: (await lireRevision()).rows, parcelles: (await lireParcelles()).rows, archives: (await lireArchives()).rows };
    expect(avant.parcelles).toHaveLength(1);
    expect(avant.archives).toEqual([{ nom: "historique.site.json", taille: octets.length, contenu: octets }]);

    const qualificationParcelle = { etat: "non évaluée", motif, uniteRecue: unite ?? null };
    const lu = await a.get(adresse);
    expect(lu.status).toBe(200);
    expect(lu.body).toMatchObject({ revision: 2, parcelle, position: null, qualificationParcelle });
    expect(lu.body.parcelle.units).toBe(unite);
    const exporte = await a.get(`${adresse}/export`);
    expect(exporte.status).toBe(200);
    const fichier = JSON.parse(exporte.text);
    expect(fichier).toMatchObject({ revision: 2, parcelle, contour: null, qualificationParcelle });
    expect(fichier.parcelle.units).toBe(unite);
    const sauvegardeSansParcelle = await a.put(adresse).send({ fiche, revisionAttendue: 2 });
    expect(sauvegardeSansParcelle.status).toBe(400);
    expect(sauvegardeSansParcelle.body).toMatchObject({ error: "invalid_input", champs: ["parcelle"], motif });

    const copie = await a.post(`${adresse}/copie`).send({ fiche: { nom: "Copie historique" } });
    expect(copie.status).toBe(400);
    expect(copie.body).toMatchObject({ error: "invalid_input", champs: ["parcelle"], motif });

    expect((await lireRevision()).rows).toEqual(avant.revision);
    expect((await lireParcelles()).rows).toEqual(avant.parcelles);
    expect((await lireArchives()).rows).toEqual(avant.archives);

    const parcelleCorrigee = { crs, vertices, units: "m" };
    const correctionPerimee = await a.put(adresse).send({ fiche, parcelle: parcelleCorrigee, revisionAttendue: 1 });
    expect(correctionPerimee.status).toBe(409);
    expect(correctionPerimee.body).toMatchObject({ error: "revision_conflict", revisionCourante: 2 });
    expect((await lireRevision()).rows).toEqual(avant.revision);
    expect((await lireParcelles()).rows).toEqual(avant.parcelles);

    const correction = await a.put(adresse).send({ fiche, parcelle: parcelleCorrigee, revisionAttendue: 2 });
    expect(correction.status).toBe(200);
    expect(correction.body).toMatchObject({ id, revision: 3, parcelle: parcelleCorrigee, position: { hypothese: false } });
    expect(correction.body).not.toHaveProperty("qualificationParcelle");
    const { rows: revisions } = await lireParcelles();
    expect(revisions).toHaveLength(2);
    expect(revisions[0]).toEqual(avant.parcelles[0]);
    expect(revisions[1]!.revision).toBe(3);
    expect(JSON.parse(revisions[1]!.texte)).toMatchObject(parcelleCorrigee);
    expect((await lireArchives()).rows).toEqual(avant.archives);
    expect((await a.get(`${API}/sites`)).body.sites).toHaveLength(1);

    if (crs === "EPSG:26191" && unite === "ft") {
      const ficheRenommee = { nom: "Site historique renommé" };
      const renommage = await a.put(adresse).send({ fiche: ficheRenommee, parcelle: parcelleCorrigee, revisionAttendue: 3 });
      expect(renommage.status).toBe(200);
      const relu = await a.get(adresse);
      expect(relu.status).toBe(200);
      expect(relu.body).toMatchObject({ fiche: ficheRenommee, parcelle: parcelleCorrigee, revision: 4 });
      const exportRenomme = await a.get(`${adresse}/export`);
      expect(exportRenomme.status).toBe(200);
      expect(JSON.parse(exportRenomme.text)).toMatchObject({
        version: VERSION_FICHIER_SITE,
        revision: relu.body.revision,
        fiche: ficheRenommee,
        parcelle: parcelleCorrigee,
        contour: { properties: { nature: "parcelle" } },
      });
      expect((await lireParcelles()).rows).toEqual(revisions);
      expect((await lireArchives()).rows).toEqual(avant.archives);
    }
  });

  it("une reprise de l'étape 01 sans parcelle conserve la parcelle historique du site lié", async () => {
    const a = await compte("site-parcours-historique@example.com");
    const projet = await a.post("/projects").send({ code: "S.H", name: "Site historique lié" });
    expect(projet.status).toBe(201);
    const adresse = `/projects/${projet.body.id}/steps/1/site/site-projet`;
    const repriseInitiale = await a.post(adresse).send({});
    expect(repriseInitiale.status).toBe(201);
    const id = repriseInitiale.body.site.id as string;
    const parcelle = { ...parcellesTemoins[0], units: "ft" };
    await pool.query("INSERT INTO sites_parcelles (site_id, revision, donnees) VALUES ($1, 1, $2)", [id, JSON.stringify(parcelle)]);

    const reprise = await a.post(adresse).send({});
    expect(reprise.status).toBe(422);
    expect(reprise.body).toMatchObject({ error: "invalid_site", champs: ["parcelle"], motif: "unite_pied" });
    const site = await a.get(`${API}/sites/${id}`);
    expect(site.body).toMatchObject({ revision: 1, parcelle, position: null });
  });

  it("une Planche ne suit qu'un site à la fois et exige la révision courante pour la rattacher", async () => {
    const a = await compte("site-d@example.com");
    const lien = { genre: "planche", cible: "p1" };
    const s1 = await a.post(`${API}/sites`).send({ fiche: { nom: "Un" }, lien });
    const s2 = await a.post(`${API}/sites`).send({ fiche: { nom: "Deux" }, lien });
    expect(s1.status).toBe(201);
    expect(s2.status).toBe(201);
    const id1 = s1.body.id as string;
    const id2 = s2.body.id as string;
    const adresse = `${API}/sites/${id1}`;
    const listeLiee = `${API}/sites?genre=planche&cible=${lien.cible}`;
    expect((await a.get(listeLiee)).body.sites).toMatchObject([{ id: id2 }]);
    const consulte = await a.get(adresse);
    expect(consulte.body).toMatchObject({ id: id1, revision: 1, liens: [] });
    const modifie = await a.put(adresse).send({ fiche: { nom: "Un renommé" }, revisionAttendue: 1 });
    expect(modifie.status).toBe(200);
    expect(modifie.body).toMatchObject({ revision: 2 });
    const lireEtat = () => lireEtatRattachement(lien.cible, [id1, id2]);
    const avant = await lireEtat();
    expect(avant.liens).toMatchObject([{ site_id: id2 }]);

    for (const revisionAttendue of [undefined, null, "2", 1.5, 0]) {
      const refus = await a.post(`${adresse}/lien`).send({ lien, revisionAttendue });
      expect(refus.status, String(revisionAttendue)).toBe(400);
      expect(refus.body).toMatchObject({ error: "invalid_input", champs: ["revisionAttendue"] });
      expect(await lireEtat()).toEqual(avant);
    }
    const perime = await a.post(`${adresse}/lien`).send({ lien, revisionAttendue: consulte.body.revision });
    expect(perime.status).toBe(409);
    expect(perime.body).toMatchObject({ error: "revision_conflict", revisionCourante: 2 });
    expect(perime.body).not.toHaveProperty("motif");
    expect(await lireEtat()).toEqual(avant);

    // Ouvrir un site depuis la Planche le rattache en base : la Planche suit le site ouvert, plus l'ancien.
    const l = await a.post(`${adresse}/lien`).send({ lien, revisionAttendue: 2 });
    expect(l.status).toBe(200);
    expect(l.body).toMatchObject({ id: id1, revision: 2, liens: [lien] });
    expect((await a.get(listeLiee)).body.sites).toMatchObject([{ id: id1 }]);
    const apres = await lireEtat();
    expect(apres.liens).toMatchObject([{ site_id: id1 }]);
    expect(apres.revisions).toEqual(avant.revisions);
    const refusProjet = await a.post(`${adresse}/lien`).send({ lien: { genre: "projet", cible: "x" }, revisionAttendue: 2 });
    expect(refusProjet.status).toBe(400);
    expect(refusProjet.body).toMatchObject({ error: "invalid_input", champs: ["lien"] });
    expect(await lireEtat()).toEqual(apres);
  });

  it("un site historique incohérent ne remplace pas le rattachement, même avec la révision courante", async () => {
    const a = await compte("site-lien-historique@example.com");
    const lien = { genre: "planche", cible: "brouillon" };
    const actif = await a.post(`${API}/sites`).send({ fiche: { nom: "Site rattaché" }, lien });
    expect(actif.status).toBe(201);
    const parcelle = { ...parcellesTemoins[0], units: "m" };
    const candidat = await a.post(`${API}/sites`).send({ fiche: { nom: "Site consulté" }, parcelle });
    expect(candidat.status).toBe(201);
    const id = candidat.body.id as string;
    const adresse = `${API}/sites/${id}`;
    const consulte = await a.get(adresse);
    expect(consulte.body).toMatchObject({ revision: 1, parcelle, position: { hypothese: false }, liens: [] });

    // La fixture expose une révision historique incohérente entre la lecture et la demande de lien.
    const parcelleHistorique = { ...parcelle, units: "ft" };
    await pool.query("UPDATE sites_projet SET revision = 2 WHERE id = $1", [id]);
    await pool.query("INSERT INTO sites_parcelles (site_id, revision, donnees) VALUES ($1, 2, $2)", [id, JSON.stringify(parcelleHistorique)]);
    const lireEtat = () => lireEtatRattachement(lien.cible, [actif.body.id, id]);
    const avant = await lireEtat();
    expect(avant.liens).toMatchObject([{ site_id: actif.body.id }]);
    const perime = await a.post(`${adresse}/lien`).send({ lien, revisionAttendue: consulte.body.revision });
    expect(perime.status).toBe(409);
    expect(perime.body).toMatchObject({ error: "revision_conflict", revisionCourante: 2, motif: "unite_pied" });
    expect(await lireEtat()).toEqual(avant);

    const incoherent = await a.post(`${adresse}/lien`).send({ lien, revisionAttendue: 2 });
    expect(incoherent.status).toBe(400);
    expect(incoherent.body).toMatchObject({ error: "invalid_input", champs: ["parcelle"], motif: "unite_pied" });
    expect(await lireEtat()).toEqual(avant);
    const relu = await a.get(adresse);
    expect(relu.body).toMatchObject({ revision: 2, parcelle: parcelleHistorique, position: null, liens: [] });
  });

  it("isolation : un autre compte ne voit ni ne sauvegarde le site ; sans session : 401", async () => {
    const a = await compte("site-e@example.com");
    const b = await compte("site-f@example.com");
    const c = await a.post(`${API}/sites`).send({ fiche: { nom: "Rabat" } });
    expect((await b.get(`${API}/sites`)).body.sites).toEqual([]);
    expect((await b.get(`${API}/sites/${c.body.id}`)).status).toBe(404);
    expect((await b.put(`${API}/sites/${c.body.id}`).send({ revisionAttendue: 1, fiche: { nom: "X" } })).status).toBe(404);
    expect((await b.get(`${API}/sites/${c.body.id}/export`)).status).toBe(404);
    expect((await request(app).get(`${API}/sites`)).status).toBe(401);
  });

  it("étape 01 : enregistre le site du projet, puis le met à jour sans perdre le nord déclaré", async () => {
    const a = await compte("site-g@example.com");
    const pid = (await a.post("/projects").send({ code: "P.S", name: "Projet Site" })).body.id as string;
    expect((await a.get(`/projects/${pid}/steps/1/site/site-projet`)).body).toEqual({ site: null, retour: null });
    const r = await a.post(`/projects/${pid}/steps/1/site/site-projet`).send({});
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ cree: true, site: { nom: "Projet Site", revision: 1 } });
    const id = r.body.site.id as string;
    const lu = await a.get(`${API}/sites/${id}`);
    expect(lu.body.liens).toEqual([{ genre: "projet", cible: pid }]);
    await a.put(`${API}/sites/${id}`).send({ revisionAttendue: 1, fiche: { nom: "Projet Site" }, observations: { nord: { valeur: 20, source: "plan" } } });
    const r2 = await a.post(`/projects/${pid}/steps/1/site/site-projet`).send({});
    expect(r2.status).toBe(200);
    expect(r2.body).toMatchObject({ cree: false, site: { id, revision: 3 } });
    expect((await a.get(`${API}/sites/${id}`)).body.observations.nord).toEqual({ valeur: 20, source: "plan" });
    const b = await compte("site-h@example.com");
    expect((await b.post(`/projects/${pid}/steps/1/site/site-projet`).send({})).status).toBe(404);
  });

  it.each(parcellesTemoins)("étape 01 : $crs exige le mètre déclaré dans la parcelle native", async ({ crs, vertices }) => {
    const a = await compte(`site-etape-unites-${crs.slice(5)}@example.com`);
    const creation = await a.post("/projects").send({ code: "P.UNITES", name: "Projet Site" });
    expect(creation.status).toBe(201);
    const pid = creation.body.id as string;
    const adresse = `/projects/${pid}/steps/1/site/site-projet`;
    const coordonnee = ([x, y]: readonly [number, number]) => ({ x, y, frame: "cadastral", crs, unit: "m" });
    const parcelle = {
      crs,
      sourceCrs: null,
      sommets: vertices.map((sommet, i) => ({ id: `S${i + 1}`, cadastral: coordonnee(sommet) })),
      origineLocale: coordonnee(vertices[0]),
      aire: null,
      aireOfficielle: null,
    };
    // La projection native lit la déclaration du fichier dans champs.units.
    const enregistrerParcelleNative = (unite: string | undefined) => pool.query(
      "INSERT INTO atelier_site (project_id, parcelle) VALUES ($1, $2) ON CONFLICT (project_id) DO UPDATE SET parcelle = EXCLUDED.parcelle",
      [pid, JSON.stringify({ ...parcelle, champs: unite === undefined ? {} : { units: unite } })],
    );

    const refuserReprise = async ({ unite, motif }: (typeof unitesIncompatibles)[number]) => {
      await enregistrerParcelleNative(unite);
      const refus = await a.post(adresse).send({});
      expect(refus.status, motif).toBe(422);
      expect(refus.body, motif).toMatchObject({ error: "invalid_site", champs: ["parcelle"], motif });
    };
    for (const cas of unitesIncompatibles) await refuserReprise(cas);
    expect((await a.get(adresse)).body).toEqual({ site: null, retour: null });

    await enregistrerParcelleNative("m");
    const enregistre = await a.post(adresse).send({});
    expect(enregistre.status).toBe(201);
    const id = enregistre.body.site.id as string;
    const adresseSite = `${API}/sites/${id}`;
    const parcelleMetrique = { crs, units: "m", vertices };
    const site = await a.get(adresseSite);
    expect(site.body).toMatchObject({ parcelle: parcelleMetrique, position: { hypothese: false }, revision: 1 });

    const nord = { valeur: 20, source: "plan" };
    const declaration = await a.put(adresseSite).send({
      revisionAttendue: 1,
      fiche: site.body.fiche,
      parcelle: parcelleMetrique,
      observations: { nord },
    });
    expect(declaration.status).toBe(200);
    const siteDejaLie = { id, parcelle: parcelleMetrique, observations: { nord }, revision: 2, liens: [{ genre: "projet", cible: pid }] };
    expect(declaration.body).toMatchObject(siteDejaLie);
    for (const cas of unitesIncompatibles) {
      await refuserReprise(cas);
      const site = await a.get(adresseSite);
      expect(site.body, cas.motif).toMatchObject(siteDejaLie);
      expect((await a.get(adresse)).body, cas.motif).toMatchObject({ site: { id, revision: 2 } });
    }
    expect((await a.get(`${API}/sites`)).body.sites).toHaveLength(1);
  });

  it("étape 01 : préserve la reprise documentaire d'un autre CRS", async () => {
    const a = await compte("site-documentaire@example.com");
    const creation = await a.post("/projects").send({ code: "P.DOC", name: "Site documentaire" });
    expect(creation.status).toBe(201);
    const pid = creation.body.id as string;
    const crs = "EPSG:2056";
    const vertices = parcellesTemoins[1].vertices;
    const coordonnee = ([x, y]: readonly [number, number]) => ({ x, y, frame: "cadastral", crs, unit: "m" });
    const parcelle = {
      crs, sourceCrs: null, aire: null, aireOfficielle: null,
      sommets: vertices.map((sommet, i) => ({ id: `S${i + 1}`, cadastral: coordonnee(sommet) })),
      origineLocale: coordonnee(vertices[0]),
      champs: { units: 42 },
    };
    await pool.query("INSERT INTO atelier_site (project_id, parcelle) VALUES ($1, $2)", [pid, JSON.stringify(parcelle)]);

    const reprise = await a.post(`/projects/${pid}/steps/1/site/site-projet`).send({});
    expect(reprise.status).toBe(201);
    const lu = await a.get(`${API}/sites/${reprise.body.site.id}`);
    expect(lu.body).toMatchObject({ parcelle: { crs, units: "42", vertices }, position: null });
    expect(lu.body).not.toHaveProperty("qualificationParcelle");
  });

  it("STU-261 : un même projet n'a jamais deux sites, ni en recommençant, ni au même instant", async () => {
    const a = await compte("site-unique@example.com");
    const { id: pid } = (await a.post("/projects").send({ code: "P.UN", name: "Projet unique" })).body as { id: string };
    const adresse = `/projects/${pid}/steps/1/site/site-projet`;
    const enBase = async () => (await pool.query<{ sites: number; liens: number }>(
      `SELECT (SELECT count(*)::int FROM sites_projet s JOIN projects p ON p.owner_id = s.proprietaire_id WHERE p.id = $1) AS sites,
              (SELECT count(*)::int FROM sites_liens WHERE genre = 'projet' AND cible = $1) AS liens`, [pid])).rows[0];

    // Double appui, deux onglets : six enregistrements partis ensemble sur un projet qui n'a encore aucun site.
    const ensemble = await Promise.all(Array.from({ length: 6 }, () => a.post(adresse).send({})));
    expect(ensemble.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 200, 201]);
    const ids = new Set(ensemble.map((r) => r.body.site.id as string));
    expect(ids.size).toBe(1);
    expect(await enBase()).toEqual({ sites: 1, liens: 1 });

    // Recommencer met à jour le même site : même identifiant, révision suivante.
    const encore = await a.post(adresse).send({});
    expect(encore.body).toMatchObject({ cree: false, site: { id: [...ids][0], revision: 7 } });
    expect(await enBase()).toEqual({ sites: 1, liens: 1 });
    expect((await a.get(`${API}/sites`)).body.sites).toHaveLength(1);
  });

  it("STU-261 : un site ouvert à l'étape 01, dans la Planche et dans GeoData reste un seul site ; une Planche n'en suit qu'un", async () => {
    const a = await compte("site-partage@example.com");
    const { id: pid } = (await a.post("/projects").send({ code: "P.PAR", name: "Projet commun" })).body as { id: string };
    const { id } = (await a.post(`/projects/${pid}/steps/1/site/site-projet`).send({})).body.site as { id: string };
    for (const lien of [{ genre: "planche", cible: "planche-1" }, { genre: "zone-geodata", cible: "zone-1" }]) {
      expect((await a.post(`${API}/sites/${id}/lien`).send({ lien, revisionAttendue: 1 })).status).toBe(200);
      expect((await a.post(`${API}/sites/${id}/lien`).send({ lien, revisionAttendue: 1 })).status).toBe(200);
    }
    expect((await a.get(`${API}/sites`)).body.sites).toHaveLength(1);
    expect((await a.get(`${API}/sites/${id}`)).body.liens).toHaveLength(3);

    // Quatre autres sites rattachés au même instant à cette Planche : un seul lien reste.
    const autres = await Promise.all(["Un", "Deux", "Trois", "Quatre"].map((nom) => a.post(`${API}/sites`).send({ fiche: { nom }, lien: { genre: "planche", cible: "planche-1" } })));
    expect(autres.map((r) => r.status)).toEqual([201, 201, 201, 201]);
    expect((await a.get(`${API}/sites?genre=planche&cible=planche-1`)).body.sites).toHaveLength(1);
  });

  const pointsEn = (x: number, y: number) => [[x, y], [x + 20, y], [x + 20, y + 20], [x, y + 20]] as const;
  const siteDe = (nom: string, vertices: readonly (readonly [number, number])[] | null, suite: Record<string, unknown> = {}) => ({
    fiche: { nom, lieu: "Lieu fictif" },
    ...(vertices ? { parcelle: { crs: "EPSG:26191", units: "m", vertices, commune: "Commune fictive" } } : {}),
    ...suite,
  });

  type Agent = Awaited<ReturnType<typeof compte>>;
  interface Retour { ouvertLe: string; ouvertPar: string | null; parMoi: boolean; modifiees: string[]; permis: boolean; etat: string }
  const retourLu = async (c: Agent, adresse: string) => (await c.get(adresse)).body.retour as Retour | null;
  /** Le geste de l'écran : lire l'état, puis demander le retour sur cet état. */
  const revenir = async (c: Agent, adresse: string, confirme = false) => c.post(`${adresse}/revenir`).send({ etat: (await retourLu(c, adresse))?.etat ?? "0".repeat(32), confirme });

  it("F1-012 : ouvrir un site remplit l'étape 01, garde les parcelles d'avant et ne crée aucun double", async () => {
    const a = await compte("site-ouvrir@example.com");
    const { id: pid } = (await a.post("/projects").send({ code: "P.OUV", name: "Projet à remplir" })).body as { id: string };
    const adresse = `/projects/${pid}/steps/1/site/site-projet`;
    const observations = { frontageEdge: 1, approachStatus: "documented", frontContext: "open", source: "Visite du site", nord: { valeur: 12, source: "plan" } };
    const un = (await a.post(`${API}/sites`).send(siteDe("Site un", pointsEn(400000, 300000), { observations, altimetrie: { at: "2026-12-01T10:00:00.000Z", points: [[-7, 33, 100], [-7, 33, 104]], min: 100, max: 104, range: 4, source: "Modèle de terrain" } }))).body as { id: string; revision: number };
    const deux = (await a.post(`${API}/sites`).send(siteDe("Site deux", pointsEn(400500, 300500)))).body as { id: string; revision: number };

    const r = await a.post(`${adresse}/ouvrir`).send({ siteId: un.id, revisionAttendue: un.revision });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ parcelle: "ajoutee", site: { id: un.id, nom: "Site un" } });
    const etape = (await a.get(`/projects/${pid}/steps/1`)).body;
    expect(etape.site.parcel).toMatchObject({ crs: "EPSG:26191", vertexCount: 4 });
    expect(etape.site.observations).toMatchObject({ frontageEdge: 1, approachStatus: "documented", frontContext: "open", source: "Visite du site", elevation: { range: 4, points: [[-7, 33, 100], [-7, 33, 104]] } });
    expect((await a.get(`/projects/${pid}/parcels`)).body).toMatchObject({ files: [{ id: r.body.parcelId, name: "Site un" }], transmission: { status: "linked", parcelId: r.body.parcelId } });
    // Le site ouvert n'a pas changé, et c'est lui que le projet suit.
    expect((await a.get(`${API}/sites/${un.id}`)).body).toMatchObject({ revision: 1, observations: { nord: { valeur: 12 } }, liens: [{ genre: "projet", cible: pid }] });

    // Rouvert : rien à ajouter. Un autre site : ses données remplacent tout, l'ancienne parcelle reste dans la liste.
    expect((await a.post(`${adresse}/ouvrir`).send({ siteId: un.id, revisionAttendue: 1 })).body).toMatchObject({ parcelle: "identique", parcelId: null });
    expect((await a.post(`${adresse}/ouvrir`).send({ siteId: deux.id, revisionAttendue: 1 })).body).toMatchObject({ parcelle: "ajoutee" });
    const apres = (await a.get(`/projects/${pid}/steps/1`)).body.site.observations;
    expect(apres).toMatchObject({ frontageEdge: null, frontContext: "unknown", source: "", elevation: null });
    expect((await a.get(`/projects/${pid}/parcels`)).body.files).toHaveLength(2);
    expect((await a.post(`${adresse}/ouvrir`).send({ siteId: un.id, revisionAttendue: 1 })).body).toMatchObject({ parcelle: "ajoutee", parcelId: r.body.parcelId });
    expect((await a.get(`/projects/${pid}/parcels`)).body.files).toHaveLength(2);
    expect((await a.get(`${API}/sites?genre=projet&cible=${pid}`)).body.sites.map((s: { id: string }) => s.id)).toEqual([un.id]);

    // Mettre à jour depuis l'étape 01 écrit dans le site ouvert : toujours deux sites, le nord déclaré est gardé.
    const maj = await a.post(adresse).send({});
    expect(maj.body).toMatchObject({ cree: false, site: { id: un.id, revision: 2 } });
    expect((await a.get(`${API}/sites`)).body.sites).toHaveLength(2);
    expect((await a.get(`${API}/sites/${un.id}`)).body).toMatchObject({ fiche: { nom: "Site un" }, observations: { nord: { valeur: 12 } }, parcelle: { crs: "EPSG:26191" } });
  });

  it("F1-012 : un site sans parcelle garde celle du projet et n'efface aucune donnée qu'il ne déclare pas", async () => {
    const a = await compte("site-ouvrir-sans@example.com");
    const { id: pid } = (await a.post("/projects").send({ code: "P.SANS", name: "Projet garde" })).body as { id: string };
    const adresse = `/projects/${pid}/steps/1/site/site-projet`;
    const un = (await a.post(`${API}/sites`).send(siteDe("Avec parcelle", pointsEn(400000, 300000), { observations: { note: "note du projet", backContext: "built" } }))).body as { id: string };
    await a.post(`${adresse}/ouvrir`).send({ siteId: un.id, revisionAttendue: 1 });
    const sans = (await a.post(`${API}/sites`).send(siteDe("Sans parcelle", null, { observations: { frontageEdge: 2, frontContext: "exposed" } }))).body as { id: string };
    expect((await a.post(`${adresse}/ouvrir`).send({ siteId: sans.id, revisionAttendue: 1 })).body).toMatchObject({ parcelle: "absente", parcelId: null });
    const site = (await a.get(`/projects/${pid}/steps/1`)).body.site;
    expect(site.parcel.vertexCount).toBe(4);
    expect(site.observations).toMatchObject({ note: "note du projet", backContext: "built", frontContext: "exposed", frontageEdge: null });
  });

  it("F1-012 : refus — site d'un autre compte, révision périmée, système non pris en charge, bâtiment déjà dessiné, projet d'un autre ; rien n'est écrit", async () => {
    const [a, b] = [await compte("site-refus-a@example.com"), await compte("site-refus-b@example.com")];
    const { id: pid } = (await a.post("/projects").send({ code: "P.REF", name: "Projet refus" })).body as { id: string };
    const adresse = `/projects/${pid}/steps/1/site/site-projet`;
    const mien = (await a.post(`${API}/sites`).send(siteDe("Mien", pointsEn(400000, 300000)))).body as { id: string };
    const autre = (await b.post(`${API}/sites`).send(siteDe("Autre", pointsEn(400000, 300000)))).body as { id: string };
    const lointain = (await a.post(`${API}/sites`).send({ fiche: { nom: "Lointain" }, parcelle: { crs: "EPSG:2056", units: "m", vertices: pointsEn(2600000, 1200000) } })).body as { id: string };
    const etat = async () => (await pool.query("SELECT p.site_observations, p.parcel_transmission, p.updated_at, (SELECT count(*)::int FROM parcels WHERE project_id = p.id) AS fichiers, (SELECT count(*)::int FROM sites_liens WHERE cible = p.id) AS liens FROM projects p WHERE p.id = $1", [pid])).rows[0];
    const avant = await etat();
    const ouvrir = (siteId: string, revisionAttendue = 1) => a.post(`${adresse}/ouvrir`).send({ siteId, revisionAttendue });
    expect((await ouvrir(autre.id)).status).toBe(404);
    expect((await ouvrir(mien.id, 9)).status).toBe(409);
    expect((await ouvrir(lointain.id)).body.error).toBe("crs_non_pris_en_charge");
    expect((await a.post(`${adresse}/ouvrir`).send({ siteId: mien.id })).status).toBe(400);
    expect((await b.post(`${adresse}/ouvrir`).send({ siteId: autre.id, revisionAttendue: 1 })).status).toBe(404);
    expect(await etat()).toEqual(avant);

    // Un bâtiment dessiné sur une parcelle : un autre contour est refusé, le même contour s'ouvre.
    expect((await ouvrir(mien.id)).status).toBe(200);
    await pool.query("INSERT INTO atelier_objets (project_id, id, classe, params, model_revision) VALUES ($1, 'mur-essai', 'mur', $2, 1)", [pid, JSON.stringify({ a: { x: 0, y: 0 }, b: { x: 3, y: 0 }, epaisseur: { value: 0.2 }, hauteur: { value: 2.8 } })]);
    const ailleurs = (await a.post(`${API}/sites`).send(siteDe("Ailleurs", pointsEn(400900, 300900)))).body as { id: string };
    const bati = await etat();
    const refus = await ouvrir(ailleurs.id);
    expect(refus.status).toBe(409);
    expect(refus.body.error).toBe("batiment_dessine");
    expect(await etat()).toEqual(bati);
    expect((await ouvrir(mien.id)).body).toMatchObject({ parcelle: "identique" });
  });

  it("F1-012 : « Revenir à l'état d'avant » remet données, altimétrie, parcelle et site suivi, une seule fois", async () => {
    const a = await compte("site-retour@example.com");
    const { id: pid } = (await a.post("/projects").send({ code: "P.RET", name: "Projet retour" })).body as { id: string };
    const adresse = `/projects/${pid}/steps/1/site/site-projet`;
    const altimetrie = { at: "2026-12-01T10:00:00.000Z", points: [[-7, 33, 100], [-7, 33, 104]], range: 4, source: "Modèle de terrain" };
    const un = (await a.post(`${API}/sites`).send(siteDe("Avant", pointsEn(400000, 300000), { observations: { note: "saisie à garder", frontContext: "open" }, altimetrie }))).body as { id: string };
    const deux = (await a.post(`${API}/sites`).send(siteDe("Vide", pointsEn(400500, 300500)))).body as { id: string };
    const etape = async () => { const { site } = (await a.get(`/projects/${pid}/steps/1`)).body; return { parcelle: site.parcel, observations: site.observations }; };
    const suivi = async () => (await a.get(adresse)).body as { site: { id: string } | null; retour: Retour | null };
    const vierge = await etape();
    expect(await suivi()).toEqual({ site: null, retour: null });
    expect((await revenir(a, adresse)).body.error).toBe("rien_a_reprendre");

    // Projet vide, puis retour : plus de parcelle, plus de fichier, plus de site suivi ; le site reste dans la base.
    await a.post(`${adresse}/ouvrir`).send({ siteId: un.id, revisionAttendue: 1 });
    expect((await suivi()).retour).toBeTruthy();
    expect((await revenir(a, adresse)).body).toEqual({ site: null, parcelId: null, parcelleChangee: true });
    expect(await etape()).toEqual(vierge);
    expect((await a.get(`/projects/${pid}/parcels`)).body).toMatchObject({ files: [], transmission: null });
    expect((await a.get(`${API}/sites`)).body.sites).toHaveLength(2);

    // Un site vide remplace tout ; le retour remet chaque valeur, et la parcelle d'avant redevient celle de l'outil.
    const premier = (await a.post(`${adresse}/ouvrir`).send({ siteId: un.id, revisionAttendue: 1 })).body as { parcelId: string };
    const avant = await etape();
    await a.post(`${adresse}/ouvrir`).send({ siteId: deux.id, revisionAttendue: 1 });
    expect((await etape()).observations).toMatchObject({ note: "", frontContext: "unknown", elevation: null });
    const retour = await revenir(a, adresse);
    expect(retour.body).toMatchObject({ site: { id: un.id }, parcelId: premier.parcelId, parcelleChangee: true });
    expect(await etape()).toEqual(avant);
    expect((await a.get(`/projects/${pid}/parcels`)).body).toMatchObject({ files: [{ id: premier.parcelId }], transmission: { parcelId: premier.parcelId, status: "linked" } });
    expect((await revenir(a, adresse)).status).toBe(409);

    // Un bâtiment dessiné depuis sur la nouvelle parcelle arrête le retour ; l'état d'avant reste gardé.
    await a.post(`${adresse}/ouvrir`).send({ siteId: deux.id, revisionAttendue: 1 });
    await pool.query("INSERT INTO atelier_objets (project_id, id, classe, params, model_revision) VALUES ($1, 'mur-retour', 'mur', $2, 1)", [pid, JSON.stringify({ a: { x: 0, y: 0 }, b: { x: 3, y: 0 }, epaisseur: { value: 0.2 }, hauteur: { value: 2.8 } })]);
    expect((await revenir(a, adresse)).body.error).toBe("batiment_dessine");
    expect((await suivi()).retour).toBeTruthy();
    const b = await compte("site-retour-b@example.com");
    expect((await b.post(`${adresse}/revenir`).send({ etat: "0".repeat(32), confirme: true })).status).toBe(404);
  });

  it("F1-012 : la parcelle d'un modèle importé, sans fichier, en reçoit un avant d'être remplacée", async () => {
    const a = await compte("site-natif@example.com");
    const { id: pid } = (await a.post("/projects").send({ code: "P.NAT", name: "Projet natif" })).body as { id: string };
    const adresse = `/projects/${pid}/steps/1/site/site-projet`;
    const un = (await a.post(`${API}/sites`).send(siteDe("Un", pointsEn(400000, 300000)))).body as { id: string };
    const deux = (await a.post(`${API}/sites`).send(siteDe("Deux", pointsEn(400500, 300500)))).body as { id: string };
    await a.post(`${adresse}/ouvrir`).send({ siteId: un.id, revisionAttendue: 1 });
    await pool.query("DELETE FROM parcels WHERE project_id = $1", [pid]);
    await a.post(`${adresse}/ouvrir`).send({ siteId: deux.id, revisionAttendue: 1 });
    const fichiers = (await a.get(`/projects/${pid}/parcels`)).body.files as { id: string; name: string }[];
    expect(fichiers.map((f) => f.name)[0]).toBe("Deux");
    expect(fichiers).toHaveLength(2);
    expect((await a.get(`/projects/${pid}/parcels/${fichiers[1]!.id}`)).body.file.data.points.map((q: { x: number; y: number }) => [q.x, q.y])).toEqual(pointsEn(400000, 300000));
  });

  /** Projet déjà rempli par « Départ » (note saisie), prêt à recevoir « Arrivée ». */
  const projetRempli = async (a: Agent, code: string) => {
    const { id: pid } = (await a.post("/projects").send({ code, name: "Projet rempli" })).body as { id: string };
    const adresse = `/projects/${pid}/steps/1/site/site-projet`;
    const depart = (await a.post(`${API}/sites`).send(siteDe("Départ", pointsEn(400000, 300000), { observations: { note: "saisie à garder" } }))).body as { id: string };
    const arrivee = (await a.post(`${API}/sites`).send(siteDe("Arrivée", pointsEn(400500, 300500), { observations: { note: "note du site" } }))).body as { id: string };
    expect((await a.post(`${adresse}/ouvrir`).send({ siteId: depart.id, revisionAttendue: 1 })).status).toBe(200);
    const etape = async () => { const { site } = (await a.get(`/projects/${pid}/steps/1`)).body; return { parcelle: site.parcel, observations: site.observations }; };
    const noter = async (c: Agent, note: string) => {
      const { observedAt: _o, elevation: _e, ...o } = (await etape()).observations as Record<string, unknown>;
      const r = await c.put(`/projects/${pid}/steps/1/site`).send({ ...o, note });
      expect(r.status).toBe(200);
    };
    return { pid, adresse, depart, arrivee, etape, noter };
  };

  it("F1-012 : deux envois simultanés, puis un troisième, gardent le premier état d'avant", async () => {
    const a = await compte("site-double@example.com");
    const { adresse, depart, arrivee, etape } = await projetRempli(a, "P.DBL");
    const avant = await etape();
    const ouvrir = () => a.post(`${adresse}/ouvrir`).send({ siteId: arrivee.id, revisionAttendue: 1 });
    const envois = await Promise.all([ouvrir(), ouvrir()]);
    expect(envois.map((r) => r.status)).toEqual([200, 200]);
    expect(envois.map((r) => r.body.parcelle).sort()).toEqual(["ajoutee", "identique"]);
    const premier = await retourLu(a, adresse);
    expect((await ouvrir()).body).toMatchObject({ parcelle: "identique", parcelId: null });
    expect(await retourLu(a, adresse)).toEqual(premier);
    expect((await revenir(a, adresse)).body).toMatchObject({ site: { id: depart.id }, parcelleChangee: true });
    expect(await etape()).toEqual(avant);
  });

  it("F1-012 : ce qui a été saisi depuis l'ouverture est nommé, et le retour se confirme sur l'état lu", async () => {
    const a = await compte("site-depuis@example.com");
    const { pid, adresse, arrivee, etape, noter } = await projetRempli(a, "P.DEP");
    const avant = await etape();
    await a.post(`${adresse}/ouvrir`).send({ siteId: arrivee.id, revisionAttendue: 1 });
    const lu = (await retourLu(a, adresse))!;
    expect(lu).toMatchObject({ parMoi: true, modifiees: [], permis: true });

    await noter(a, "saisie du jour");
    expect(await retourLu(a, adresse)).toMatchObject({ ouvertLe: lu.ouvertLe, modifiees: ["note"], permis: true });
    // L'écran lu avant la saisie, puis l'état à jour sans confirmation : rien n'est écrit.
    const saisi = await etape();
    expect((await a.post(`${adresse}/revenir`).send({ etat: lu.etat, confirme: true })).body.error).toBe("etat_change");
    expect((await revenir(a, adresse)).body.error).toBe("a_confirmer");
    expect((await a.post(`${adresse}/revenir`).send({})).status).toBe(400);
    expect(await etape()).toEqual(saisi);
    expect((await revenir(a, adresse, true)).status).toBe(200);
    expect(await etape()).toEqual(avant);

    // Une saisie redevenue celle d'avant n'est pas une perte ; une parcelle changée en est une.
    await a.post(`${adresse}/ouvrir`).send({ siteId: arrivee.id, revisionAttendue: 1 });
    await noter(a, "saisie à garder");
    expect((await retourLu(a, adresse))!.modifiees).toEqual([]);
    await pool.query("UPDATE atelier_site SET parcelle = jsonb_set(parcelle, '{commune}', '\"Autre commune fictive\"') WHERE project_id = $1", [pid]);
    expect((await retourLu(a, adresse))!.modifiees).toEqual(["parcelle"]);

    // Une nouvelle ouverture entre la lecture et le geste : le retour lu ne défait pas celle-là.
    const ancien = (await retourLu(a, adresse))!;
    const tiers = (await a.post(`${API}/sites`).send(siteDe("Tiers", pointsEn(400900, 300900)))).body as { id: string };
    await a.post(`${adresse}/ouvrir`).send({ siteId: tiers.id, revisionAttendue: 1 });
    expect((await a.post(`${adresse}/revenir`).send({ etat: ancien.etat, confirme: true })).body.error).toBe("etat_change");
  });

  it("F1-012 : un autre éditeur défait l'ouverture après confirmation ; le compte qui l'avait faite retrouve son site", async () => {
    const [a, b] = [await compte("site-membre-a@example.com"), await compte("site-membre-b@example.com")];
    const { pid, adresse, depart, arrivee, etape, noter } = await projetRempli(a, "P.MEM");
    await partagerEnBase(pid, (await pool.query("SELECT id FROM users WHERE email = 'site-membre-b@example.com'")).rows[0].id as string, "editeur", { canExport: true });
    await pool.query("UPDATE users SET display_name = 'Compte A' WHERE email = 'site-membre-a@example.com'");
    const avant = await etape();
    const ouvrir = () => a.post(`${adresse}/ouvrir`).send({ siteId: arrivee.id, revisionAttendue: 1 });
    await ouvrir();
    expect(await retourLu(b, adresse)).toMatchObject({ ouvertPar: "Compte A", parMoi: false, modifiees: [], permis: true });
    expect((await revenir(b, adresse)).body.error).toBe("a_confirmer");
    expect((await revenir(b, adresse, true)).body).toMatchObject({ site: null, parcelleChangee: true });
    expect(await etape()).toEqual(avant);
    expect((await a.get(adresse)).body.site.id).toBe(depart.id);

    // « Mettre à jour le site de projet » écrit dans le site retrouvé : le site ouvert garde son contour et sa note.
    expect((await a.post(adresse).send({})).body).toMatchObject({ cree: false, site: { id: depart.id } });
    expect((await a.get(`${API}/sites/${arrivee.id}`)).body).toMatchObject({ revision: 1, observations: { note: "note du site" }, parcelle: { vertices: pointsEn(400500, 300500) } });

    // L'étape 01 a changé depuis l'ouverture : seul le compte qui a ouvert le site peut revenir.
    await ouvrir();
    await noter(b, "saisie du second compte");
    expect(await retourLu(b, adresse)).toMatchObject({ modifiees: ["note"], permis: false });
    expect((await revenir(b, adresse, true)).body.error).toBe("modifie_depuis");
    // Celui qui a ouvert quitte le projet : la saisie faite depuis est nommée, et un autre éditeur peut revenir en confirmant.
    const membres = await pool.query("SELECT id, email FROM users WHERE email LIKE 'site-membre-%'");
    const idDe = (x: string) => membres.rows.find((u) => u.email === `site-membre-${x}@example.com`).id as string;
    await pool.query("UPDATE projects SET owner_id = $2 WHERE id = $1", [pid, idDe("b")]);
    await retirerPartageEnBase(pid, idDe("a"));
    expect(await retourLu(b, adresse)).toMatchObject({ modifiees: ["note"], permis: true });
    expect((await revenir(b, adresse)).body.error).toBe("a_confirmer");
    // Lecteur, il ne peut pas revenir non plus ; éditeur de nouveau, c'est à lui.
    await partagerEnBase(pid, idDe("a"), "lecteur");
    expect(await retourLu(b, adresse)).toMatchObject({ permis: true });
    await partagerEnBase(pid, idDe("a"), "editeur");
    expect(await retourLu(b, adresse)).toMatchObject({ permis: false });
    // Le compte qui a ouvert suit entre-temps un autre site : son choix reste.
    await pool.query("DELETE FROM sites_liens WHERE genre = 'projet' AND cible = $1", [pid]);
    const choisi = (await a.post(adresse).send({})).body.site as { id: string };
    expect((await revenir(a, adresse, true)).body).toMatchObject({ site: { id: choisi.id } });
    expect(await etape()).toEqual(avant);
  });
});
