/**
 * Export SVG d'une couche (route `/exports`, `planSvg`) — contre PostgreSQL/PostGIS (suite DB-3) : le verdict du serveur
 * décide seul. Rendu avec sa provenance quand tout est permis ; aucun SVG pour un droit refusé, un fond de fournisseur, une
 * révision périmée, un objet absent, une analyse jointe, un tiers ou une version retirée. Données synthétiques.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createHash } from "node:crypto";
import { COMPOSITION_INITIALE, DROITS_IMPORT_PERSONNEL } from "@parcours/geodata-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { ecrireVersion } from "../lib/geodata/versions.js";
import { inscrire } from "../test-helpers/inscription.js";

const app = createApp();
const API = "/geodata/api";
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

async function compte(email: string) {
  const client = request.agent(app);
  expect((await inscrire(client, email, "correct-horse-battery")).status).toBe(201);
  return client;
}
type Client = Awaited<ReturnType<typeof compte>>;
type Version = Awaited<ReturnType<typeof ecrireVersion>>;

const contour = { type: "Polygon" as const, coordinates: [[[-7.5, 32], [-7.49, 32], [-7.49, 32.01], [-7.5, 32.01], [-7.5, 32]]] };

/** Version commune publiée d'un seul contour, export permis ou refusé. */
async function publier(cle: string, exportPermis: boolean): Promise<Version> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const v = await ecrireVersion(c, {
      source: { cle, titre: "Source synthétique", producteur: "Recette", theme: "test", couverture: "Fictive", description: "SVG" },
      espaceId: null,
      version: { libelle: "v1", empreinte: createHash("sha256").update(cle).digest("hex"), fichierNom: "svg-fixture.geojson", fichierTaille: 1, urlSource: null, recupereLe: null, periode: null,
        licence: "Licence témoin", attribution: "Attribution témoin & Co", droits: { ...DROITS_IMPORT_PERSONNEL, export: exportPermis ? "autorise" : "refuse" },
        crsSource: "CRS84", precision: null, transformations: [], controles: { ok: true }, synthetique: true },
      couche: { titre: "Contour témoin", description: "", niveau: "TEST", champCode: "code", champNom: null, proprietesExposees: ["code"], styleDefaut: { mode: "simple", couleur: "#123456" } },
      objets: [{ geometrie: contour, proprietes: { code: "site-test" } }], indicateurs: [], superficie: false, preparePar: null,
    });
    await c.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = clock_timestamp() WHERE id = $1", [v.versionId]);
    await c.query("COMMIT");
    return v;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}

/** Une zone, une carte d'une seule couche et la demande de SVG qui va avec. */
async function preparer(client: Client, v: Version, fond = "neutre") {
  const zone = await client.post(`${API}/zones`).send({ nom: "Zone A & B", nature: "zone", geometrie: contour });
  expect(zone.status).toBe(201);
  const carte = await client.post(`${API}/cartes`).send({ nom: "Carte SVG", composition: { ...COMPOSITION_INITIALE, fond,
    couches: [{ coucheId: v.coucheId, versionId: v.versionId, visible: true, opacite: 1, filtre: null, style: { mode: "simple", couleur: "#123456" } }] } });
  expect(carte.status).toBe(201);
  return { carteId: carte.body.id as string, revisionAttendue: carte.body.revision as number,
    planSvg: { zoneId: zone.body.id as string, revision: zone.body.revision as number, cadre: "cercle", coucheId: v.coucheId, objetCode: "site-test" } };
}
type Demande = Awaited<ReturnType<typeof preparer>>;

async function refuse(client: Client, demande: Demande) {
  const r = await client.post(`${API}/exports`).send(demande);
  expect(r.status).toBe(201);
  expect(r.body).toMatchObject({ etat: "refuse", planSvg: null, fiche: null });
  expect(r.body.refus.length).toBeGreaterThan(0);
}

describe("STU-047 — SVG d'une couche : le serveur décide seul", () => {
  it("tout est permis : SVG avec sa version et son attribution, fiche lisible", async () => {
    const alice = await compte("svg-permis@example.com");
    const v = await publier("test-svg-admis", true);
    const r = await alice.post(`${API}/exports`).send(await preparer(alice, v));
    expect(r.status).toBe(201);
    expect(r.body.etat).toBe("autorise");
    expect(r.body.planSvg.mediaType).toBe("image/svg+xml");
    expect(r.body.planSvg.contenu).toMatch(/^<svg/);
    expect(r.body.planSvg.contenu).toContain("Attribution témoin &amp; Co");
    expect(r.body.planSvg.contenu).toContain(`data-version="${v.versionId}"`);
    expect((await alice.get(r.body.fiche)).status).toBe(200);
  });

  it("droit d'export refusé, ou fond d'un fournisseur : aucun SVG, aucune fiche, un motif", async () => {
    const alice = await compte("svg-droits@example.com");
    const [permise, interdite] = [await publier("test-svg-admis", true), await publier("test-svg-refuse", false)];
    await refuse(alice, await preparer(alice, interdite));
    await refuse(alice, await preparer(alice, permise, "navigateur:mapbox:streets"));
  });

  it("révision de zone périmée ou objet absent : aucun SVG ; analyse jointe refusée à la lecture", async () => {
    const alice = await compte("svg-discordance@example.com");
    const d = await preparer(alice, await publier("test-svg-admis", true));
    await refuse(alice, { ...d, planSvg: { ...d.planSvg, revision: d.planSvg.revision + 1 } });
    await refuse(alice, { ...d, planSvg: { ...d.planSvg, objetCode: "autre-contour" } });
    const jointe = await alice.post(`${API}/exports`).send({ ...d, analyseIds: ["autre"] });
    expect([jointe.status, jointe.body.error]).toEqual([400, "plan_svg_analyses"]);
  });

  it("un autre compte ne trouve pas la carte ; une version retirée ferme l'export", async () => {
    const alice = await compte("svg-alice@example.com");
    const bob = await compte("svg-bob@example.com");
    const v = await publier("test-svg-admis", true);
    const d = await preparer(alice, v);
    expect((await bob.post(`${API}/exports`).send(d)).status).toBe(404);
    expect((await alice.post(`${API}/exports`).send(d)).body.etat).toBe("autorise");
    await pool.query("UPDATE geodata_versions SET etat = 'retiree', retiree_le = clock_timestamp(), motif_retrait = 'Témoin retiré' WHERE id = $1", [v.versionId]);
    await refuse(alice, d);
  });
});
