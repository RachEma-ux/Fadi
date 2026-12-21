/**
 * Sites privés de GeoData (lot SU-3 « Site de projet ») — intégration contre PostgreSQL (garde DB-3) : création à partir
 * d'une géométrie seule (jamais d'un fichier), repère tagué relu, périmètres déclarés (non définis par défaut), révision
 * attendue, isolation entre espaces, un seul site actif par espace et garde de confidentialité ouverte sur toute l'API
 * GeoData tant qu'il l'est. Coordonnées synthétiques (carré autour de 0° / 0°) : aucun site réel.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import {
  assemblerLectureSite, constituerReferenceSite, empreinteCanonique, lireDroits, lireEnveloppeSite, RAYONS_PROXIMITE,
  type RubriqueSite, type VersionLue,
} from "@parcours/geodata-model";
import request from "supertest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";
import { transaction } from "../lib/geodata/acces.js";
import { compresser } from "../lib/geodata/raster.js";
import { SESSION_TOUCH_MS } from "../lib/security/auth-policy.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => {
  try { await resetTestDatabase(pool, ["projects", "sessions", "users"]); }
  finally { await pool.end(); }
});

const API = "/geodata/api/sites";
const carre = (x: number) => ({ repere: "geographic", type: "Polygon", coordinates: [[[x, 0], [x + 0.001, 0], [x + 0.001, 0.001], [x, 0.001], [x, 0]]] });
async function compte(email: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, "correct-horse-battery");
  expect(r.status).toBe(201);
  return client;
}

describe("GeoData — sites privés (SU-3)", () => {
  it("crée, relit (repère tagué, portée privée, périmètres non définis), révise avec la révision attendue et supprime", async () => {
    const a = await compte("site-a@example.com");
    const c = await a.post(API).send({ nom: " Site d'essai ", origine: "kml", geometrie: carre(0) });
    expect(c.status).toBe(201);
    expect(c.body).toMatchObject({ nom: "Site d'essai", origine: "kml", portee: "privee", actif: false, revision: 1, geometrie: { repere: "geographic", type: "Polygon" } });
    expect(c.body.perimetres.every((p: { rayonM: unknown }) => p.rayonM === null)).toBe(true);
    const id = c.body.id as string;
    const perimetres = [{ echelle: "local", rayonM: 300 }, { echelle: "urbain", rayonM: null }, { echelle: "territorial", rayonM: null }, { echelle: "regional", rayonM: 80_000 }];
    const m = await a.put(`${API}/${id}`).send({ revisionAttendue: 1, nom: "Site", origine: "kml", geometrie: carre(0), perimetres });
    expect(m.status).toBe(200);
    expect(m.body).toMatchObject({ revision: 2, perimetres });
    expect((await a.put(`${API}/${id}`).send({ revisionAttendue: 1, nom: "X", origine: "kml", geometrie: carre(0) })).status).toBe(409);
    expect((await a.delete(`${API}/${id}`)).status).toBe(204);
    expect((await a.get(`${API}/${id}`)).status).toBe(404);
  });

  it("refuse une géométrie sans repère tagué, une portée publique, un rayon nul ; nomme le champ", async () => {
    const a = await compte("site-b@example.com");
    const { repere: _r, ...sans } = carre(0);
    expect((await a.post(API).send({ nom: "S", origine: "dessin", geometrie: sans })).body.champs).toEqual(["geometrie"]);
    expect((await a.post(API).send({ nom: "S", origine: "dessin", portee: "commune", geometrie: carre(0) })).body.champs).toEqual(["portee"]);
    expect((await a.post(API).send({ nom: "S", origine: "dessin", geometrie: carre(0), perimetres: [{ echelle: "local", rayonM: 0 }, { echelle: "urbain", rayonM: null }, { echelle: "territorial", rayonM: null }, { echelle: "regional", rayonM: null }] })).body.champs).toEqual(["perimetres"]);
  });

  it("un seul site actif par espace ; la garde s'ouvre sur toute l'API GeoData tant qu'il l'est ; désactivation", async () => {
    const a = await compte("site-c@example.com");
    const s1 = (await a.post(API).send({ nom: "Un", origine: "dessin", geometrie: carre(0) })).body;
    const s2 = (await a.post(API).send({ nom: "Deux", origine: "dessin", geometrie: carre(1) })).body;
    expect((await a.get("/geodata/api/espace")).headers["x-geodata-site-prive"]).toBeUndefined();
    expect((await a.post(`${API}/${s1.id}/activer`)).body.actif).toBe(true);
    expect((await a.post(`${API}/${s2.id}/activer`)).body.actif).toBe(true);
    const liste = (await a.get(API)).body;
    expect(liste.sites.filter((s: { actif: boolean }) => s.actif).map((s: { id: string }) => s.id)).toEqual([s2.id]);
    expect(liste.garde.actif).toBe(true);
    expect((await a.get("/geodata/api/espace")).headers["x-geodata-site-prive"]).toBe("actif");
    expect((await a.post("/geodata/api/sites-desactiver")).body.desactives).toBe(1);
    expect((await a.get("/geodata/api/espace")).headers["x-geodata-site-prive"]).toBeUndefined();
  });

  it("isolation : un autre compte ne voit, ne modifie, n'active ni ne supprime le site ; sans session : 401", async () => {
    const a = await compte("site-d@example.com");
    const b = await compte("site-e@example.com");
    const s = (await a.post(API).send({ nom: "Privé", origine: "dessin", geometrie: carre(0) })).body;
    expect((await b.get(API)).body.sites).toEqual([]);
    expect((await b.get(`${API}/${s.id}`)).status).toBe(404);
    expect((await b.post(`${API}/${s.id}/activer`)).status).toBe(404);
    expect((await b.delete(`${API}/${s.id}`)).status).toBe(404);
    expect((await b.get("/geodata/api/espace")).headers["x-geodata-site-prive"]).toBeUndefined();
    expect((await request(app).get(API)).status).toBe(401);
  });
});

describe("GeoData — production de l'enveloppe K1-M1", () => {
  const point = { lon: 0, lat: 0 };
  const sitePoint = { nom: "Témoin K1", origine: "emplacement", geometrie: { repere: "geographic", type: "Point", coordinates: [0, 0] } };
  const droits = lireDroits({ consultation: "autorise", partage: "autorise", export: "autorise" });
  const instant = new Date("2026-12-20T10:00:00Z");

  function referenceDe(version?: VersionLue, position = point, rayonM: number | null = 200) {
    const lecture = assemblerLectureSite({
      entree: { nature: "point", repere: "geographic", crs: "EPSG:4326", point: position, ...(rayonM === null ? {} : { rayonM }) },
      maintenant: instant, unites: null, fiche: null, prix: null, terrain: null,
      services: version ? { ok: true, valeur: [{ coucheId: "temoin", accessible: true, titre: "Candidat", nombre: 0, plusProche: null, version }] } : null,
    });
    return constituerReferenceSite(lecture, [], instant);
  }

  function avecRubrique(version: VersionLue, rubrique: RubriqueSite, methode: string, parametres: object) {
    const { empreinte: _empreinte, ...reference } = referenceDe(version);
    const lectures = [{ ...reference.lectures[0]!, rubrique, methode, parametres }];
    const contenu = { ...reference, lectures };
    return { ...contenu, empreinte: empreinteCanonique(contenu) };
  }

  async function source({ etat = droits, espaceId = null, type = "point", provisoire = false, contexte = null }: {
    etat?: Partial<VersionLue["droits"]>; espaceId?: string | null; type?: string; provisoire?: boolean;
    contexte?: "indicateurs" | "grilles" | null;
  } = {}) {
    const suffixe = randomUUID().replaceAll("-", "");
    const sourceId = `gdsrc_k1_${suffixe}`, id = `gdver_k1_${suffixe}`, coucheId = `gdcouche_k1_${suffixe}`;
    const empreinte = createHash("sha256").update(id).digest("hex");
    await transaction(async (client) => {
      await client.query(`INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture, espace_id)
        VALUES ($1, $1, 'Titre relu', 'Producteur relu', 'Témoin', 'Couverture déclarée', $2)`, [sourceId, espaceId]);
      await client.query(`INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, synthetique, espace_id)
        VALUES ($1, $2, 'Version relue', $3, 'Licence relue', 'Attribution relue', $4, 'EPSG:4326', true, $5)`,
      [id, sourceId, empreinte, JSON.stringify(etat), espaceId]);
      await client.query(`INSERT INTO geodata_couches (id, version_id, titre, type_geometrie)
        VALUES ($1, $2, 'Couche témoin', $3)`, [coucheId, id, type]);
      if (contexte === "indicateurs") {
        await client.query(`INSERT INTO geodata_objets (couche_id, code, geom)
          VALUES ($1, 'temoin', ST_SetSRID(ST_MakePoint(0, 0), 4326))`, [coucheId]);
        await client.query(`INSERT INTO geodata_indicateurs (id, couche_id, titre, unite, nature, methode)
          VALUES ($1, $2, 'Indicateur témoin', 'm', 'source', 'Mesure synthétique')`, [`gdind_k1_${suffixe}`, coucheId]);
      }
      if (contexte === "grilles") await client.query(`INSERT INTO geodata_rasters
        (couche_id, largeur, hauteur, ouest, sud, est, nord, valeurs, description)
        VALUES ($1, 1, 1, -1, -1, 1, 1, $2, $3)`,
      [coucheId, compresser(new Float32Array([0])), JSON.stringify({ grandeur: "Grille témoin", unite: "m" })]);
      if (provisoire) await client.query(`UPDATE geodata_versions SET qualification = 'provisoire',
        qualification_motif = 'Qualification provisoire du témoin', qualification_decision = 'D-GD-54' WHERE id = $1`, [id]);
      await client.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = $2::timestamptz WHERE id = $1", [id, instant.toISOString()]);
    });
    const version: VersionLue = {
      id, empreinte, libelle: "Candidat", periode: null, publieeLe: null, licence: "Candidat", attribution: "Candidat",
      urlSource: null, precision: null, droits, privee: false,
      source: { id: sourceId, titre: "Candidat", producteur: "Candidat", couverture: "Candidat" },
    };
    return version;
  }

  async function requeteK1(email: string, definition: object = sitePoint) {
    const client = await compte(email);
    const cree = await client.post(API).send(definition);
    expect(cree.status).toBe(201);
    return { client, id: cree.body.id as string, route: `${API}/${cree.body.id}/enveloppe` };
  }

  it("relit la version publiée exacte, reconstruit les métadonnées et répond à l'identique", async () => {
    const { client, route, id } = await requeteK1("k1-production@example.test");
    const version = await source();
    const { empreinte: _empreinte, ...rapport } = referenceDe(version);
    const exclusions = [{ rubrique: "services", versionId: null, motif: "Témoin de la lecture initiale" }];
    const candidate = { ...rapport, exclusions };
    const demande = { revision: 1, reference: { ...candidate, empreinte: empreinteCanonique(candidate) } };
    const avant = await client.get(`${API}/${id}`);
    const recu = await client.post(route).send(demande);
    expect(recu.status).toBe(200);
    expect(recu.headers["cache-control"]).toBe("private, no-store");
    expect(recu.body).toMatchObject({ etat: "evalue", revision: 1, portee: {
      empreinteSite: recu.body.enveloppe.empreinte,
      versionsAutorisees: [{ versionId: version.id, empreinteVersion: version.empreinte }],
    } });
    expect(recu.body.enveloppe.reference.lectures[0].provenance).toMatchObject({
      titre: "Titre relu", producteur: "Producteur relu", libelle: "Version relue",
      attribution: "Attribution relue", licence: "Licence relue", publieeLe: instant.toISOString(),
    });
    expect(recu.body.enveloppe.reference.exclusions).toEqual([]);
    expect(recu.body.compteRenduClient).toEqual({ constitueeLe: instant.toISOString(), rayonM: 200, exclusions });
    expect(lireEnveloppeSite(recu.body.enveloppe).ok).toBe(true);
    expect((await client.post(route).send(demande)).body).toEqual(recu.body);
    expect((await client.get(`${API}/${id}`)).body).toEqual(avant.body);
  });

  it("contrôle le rayon déclaré selon les bornes inclusives de la proximité native", async () => {
    const { client, route } = await requeteK1("k1-rayon@example.test");
    const version = await source();
    const { min, max } = RAYONS_PROXIMITE;
    for (const rayon of [min, max]) {
      const recu = await client.post(route).send({ revision: 1, reference: referenceDe(version, point, rayon) });
      expect(recu.status).toBe(200);
      expect(recu.body.enveloppe.reference.lectures[0].parametres).toEqual({ rayonM: rayon });
    }
    for (const rayon of [min - 1, max + 1, null]) {
      const recu = await client.post(route).send({ revision: 1, reference: referenceDe(version, point, rayon) });
      expect(recu.status).toBe(422);
      expect(recu.body).toEqual({ etat: "non-evalue", motif: "rayon-proximite-invalide" });
    }
  });

  it("rattache une fiche et une grille au point exact du site", async () => {
    const { client, route, id } = await requeteK1("k1-rubriques@example.test");
    const cas = [
      { rubrique: "indicateurs", methode: "fiche-objet", version: await source({ contexte: "indicateurs" }) },
      { rubrique: "grilles", methode: "valeur-grille-au-point", version: await source({ type: "raster", contexte: "grilles" }) },
    ] as const;
    for (const { rubrique, methode, version } of cas) {
      const recu = await client.post(route).send({ revision: 1, reference: avecRubrique(version, rubrique, methode, {}) });
      expect(recu.status).toBe(200);
      expect(recu.body.enveloppe.sources).toMatchObject([{ rubrique, versionId: version.id, empreinteVersion: version.empreinte }]);
    }
    const position = { lon: 2, lat: 2 };
    const revise = await client.put(`${API}/${id}`).send({
      ...sitePoint, revisionAttendue: 1, geometrie: { ...sitePoint.geometrie, coordinates: [position.lon, position.lat] },
    });
    expect(revise.status).toBe(200);
    for (const { rubrique, methode, version } of cas) {
      const { empreinte: _empreinte, ...ancienne } = avecRubrique(version, rubrique, methode, {});
      const { entree } = referenceDe(undefined, position);
      const reference = { ...ancienne, entree };
      const recu = await client.post(route).send({ revision: 2, reference: { ...reference, empreinte: empreinteCanonique(reference) } });
      expect(recu.status).toBe(422);
      expect(recu.body).toEqual({ etat: "non-evalue", motif: "lecture-non-attestee" });
    }
  });

  it("clôt le corps au contexte GeoData et refuse l'accès d'un tiers sans provisionner d'espace", async () => {
    const { client, route } = await requeteK1("k1-proprietaire@example.test");
    const voisin = await compte("k1-voisin@example.test");
    const espaces = () => pool.query("SELECT count(*)::text AS n FROM geodata_espaces");
    const avant = (await espaces()).rows;
    const demande = { revision: 1, reference: referenceDe() };
    expect((await request(app).post(route).send(demande)).status).toBe(401);
    const prive = await voisin.post(route).send(demande);
    expect(prive.status).toBe(404);
    expect(prive.body).toEqual({ etat: "non-evalue", motif: "site-inaccessible" });
    expect((await espaces()).rows).toEqual(avant);
    for (const contexte of [{ projectId: "interdit" }, { role: "administrateur" }]) {
      const refuse = await client.post(route).send({ ...demande, ...contexte });
      expect(refuse.status).toBe(400);
      expect(refuse.body).toEqual({ etat: "non-evalue", motif: "demande-invalide" });
    }
  });

  it("laisse zéro ligne de session modifiée par ce POST et refuse les sessions expirées ou révoquées", async () => {
    const email = "k1-session@example.test";
    const { client, route, id } = await requeteK1(email);
    const dernierPassage = new Date(Date.now() - 2 * SESSION_TOUCH_MS);
    const { rows } = await pool.query<{ id: string; version: string; expires_at: Date }>(
      `UPDATE sessions SET last_seen_at = $2 WHERE user_id = (SELECT id FROM users WHERE email = $1)
       RETURNING id, xmin::text AS version, expires_at`, [email, dernierPassage],
    );
    expect(rows).toHaveLength(1);
    const session = rows[0]!;
    const lignesSession = async () => (await pool.query(
      `SELECT count(*)::int AS presentes, (count(*) FILTER (WHERE xmin::text <> $2))::int AS modifiees
         FROM sessions WHERE id = $1`, [session.id, session.version],
    )).rows;
    const demande = { revision: 1, reference: referenceDe() };
    expect((await client.post(route).send(demande)).status).toBe(200);
    expect(await lignesSession()).toEqual([{ presentes: 1, modifiees: 0 }]);

    expect((await client.get(`${API}/${id}`)).status).toBe(200);
    expect(await lignesSession()).toEqual([{ presentes: 1, modifiees: 1 }]);

    await pool.query("UPDATE sessions SET expires_at = last_seen_at WHERE id = $1", [session.id]);
    const expiree = await client.post(route).send(demande);
    expect(expiree.status).toBe(401);
    expect(expiree.body).toEqual({ error: "authentication_required" });

    await pool.query("UPDATE sessions SET expires_at = $2, revoked_at = now() WHERE id = $1", [session.id, session.expires_at]);
    const revoquee = await client.post(route).send(demande);
    expect(revoquee.status).toBe(401);
    expect(revoquee.body).toEqual({ error: "authentication_required" });
  });

  it("distingue la révision changée, le point différent et l'origine absente sans calculer de centroïde", async () => {
    const { client, route, id } = await requeteK1("k1-revision@example.test");
    const autrePoint = await client.post(route).send({ revision: 1, reference: referenceDe(undefined, { lon: 0.1, lat: 0 }) });
    expect(autrePoint.status).toBe(422);
    expect(autrePoint.body.motif).toBe("origine-non-concordante");
    const revision = await client.put(`${API}/${id}`).send({ ...sitePoint, revisionAttendue: 1, nom: "Témoin révisé" });
    expect(revision.status).toBe(200);
    const perimee = await client.post(route).send({ revision: 1, reference: referenceDe() });
    expect(perimee.status).toBe(409);
    expect(perimee.body.motif).toBe("revision-perimee");
    const aire = await requeteK1("k1-aire@example.test", { nom: "Aire témoin", origine: "dessin", geometrie: carre(0) });
    const origine = await aire.client.post(aire.route).send({ revision: 1, reference: referenceDe() });
    expect(origine.status).toBe(422);
    expect(origine.body.motif).toBe("origine-non-declaree");
  });

  it("refuse une version retirée, une autre empreinte, une version privée et les droits absents ou refusés", async () => {
    const { client, route } = await requeteK1("k1-versions@example.test");
    const tiers = await requeteK1("k1-espace-voisin@example.test");
    const { body: { espace } } = await tiers.client.get("/geodata/api/espace");
    const publique = await source();
    const privee = await source({ espaceId: espace.id });
    const refusee = await source({ etat: { ...droits, partage: "refuse" } });
    const inconnue = await source({ etat: { consultation: "autorise", partage: "autorise" } });
    const horsRubrique = await source({ type: "polygone" });
    const provisoire = await source({ provisoire: true });
    const refus = async (reference: object, motif: string) => {
      const resultat = await client.post(route).send({ revision: 1, reference });
      expect(resultat.status).toBe(422);
      expect(resultat.body).toEqual({ etat: "non-evalue", motif });
    };
    await refus(referenceDe({ ...publique, empreinte: "a".repeat(64) }), "version-inaccessible");
    await refus(referenceDe(privee), "version-inaccessible");
    await refus(referenceDe(refusee), "droits-refuses");
    await refus(referenceDe(inconnue), "droits-inconnus");
    await refus(referenceDe(provisoire), "qualification-absente");
    await refus(referenceDe(horsRubrique), "lecture-non-attestee");
    await refus(avecRubrique(publique, "prix", "agregats-publies", {}), "capacite-prix-absente");
    await refus(avecRubrique(publique, "terrain", "terrain-point", { produit: "MNT" }), "lecture-non-attestee");
    await refus({ ...referenceDe(publique), empreinte: "corrompue" }, "reference-invalide");
    const cleRegistrePrix = `k1-suspension-${randomUUID()}`;
    await pool.query(`INSERT INTO geodata_prix_sources (cle, titre, couche, produit, statut, editeur, fiche_geodata)
      VALUES ($1, 'Témoin K1', 'officielle', 'agregat-publie', 'suspendue', 'Éditeur témoin', $2)`, [cleRegistrePrix, publique.source.id]);
    try { await refus(referenceDe(publique), "version-inaccessible"); }
    finally { await pool.query("DELETE FROM geodata_prix_sources WHERE cle = $1", [cleRegistrePrix]); }
    await pool.query("UPDATE geodata_versions SET etat = 'retiree', motif_retrait = 'Retrait témoin' WHERE id = $1", [publique.id]);
    await refus(referenceDe(publique), "version-inaccessible");
  });
});
