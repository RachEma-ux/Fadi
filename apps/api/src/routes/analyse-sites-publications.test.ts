/**
 * ASP-L14 (Studio 05) : rattachement, publication figée, décision K5 et réception Portfolio (DB-3).
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { contenuCanoniqueSite, ReferenceDiagrammeEtudeSchema, type ConfigurationStudio05, type RapportSite } from "@parcours/domain-model";
import { COMPOSITION_INITIALE, DROITS_IMPORT_PERSONNEL } from "@parcours/geodata-model";
import { createApp } from "../app.js";
import { db, pool } from "../db/client.js";
import { anonymiseAccount } from "../lib/account-jobs.js";
import { autoritePortfolioStudio05 } from "../lib/autorite-portfolio-studio05.js";
import { espacePersonnel } from "../lib/geodata/acces.js";
import { validationsPortfolio } from "../lib/portfolio-projet.js";
import { composerAutoritesPortfolio, possedeStudio05, possedeStudio06, type AutoritePortfolio } from "../lib/transmission-studio-parcours.js";
import { base32Decode, hotp, stepAt } from "../lib/security/totp.js";
import { inscrire } from "../test-helpers/inscription.js";
import { exportAccordeEnBase, partagerEnBase, retirerPartageEnBase } from "../test-helpers/partage.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";

const app = createApp();
const etudes = "/studio05/api/studies";
const sourcesDeRecette = new Set<string>();

/** Version publiée d'une source commune de recette, exportable ou non. */
async function versionDeRecette(exportable: boolean): Promise<{ id: string; revision: string }> {
  const source = "asp-l14-" + randomUUID();
  sourcesDeRecette.add(source);
  await pool.query(
    `INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture) VALUES ($1, $1, 'Essai', 'Essai', 'climat', 'Essai')`, [source]);
  const id = source + "-v1";
  const empreinte = "e".repeat(64);
  await pool.query(
    `INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, etat, qualification)
     VALUES ($1, $2, 'Essai', $3, 'Essai', 'Essai', $4::jsonb, 'EPSG:4326', 'publiee', 'qualifiee')`,
    [id, source, empreinte, JSON.stringify({ consultation: "autorise", stockage: "autorise", export: exportable ? "autorise" : "refuse" })]);
  return { id, revision: empreinte };
}

/** Version publiée de l'espace personnel d'un compte, avec les droits que son auteur a déclarés. */
async function versionPersonnelle(compteId: string, droits: { consultation: string; export: string }): Promise<{ id: string; revision: string }> {
  const espace = await espacePersonnel(compteId);
  const source = "asp-l14-perso-" + randomUUID(), id = source + "-v1", empreinte = "f".repeat(64);
  sourcesDeRecette.add(source);
  await pool.query(
    `INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture, espace_id) VALUES ($1, $1, 'Essai', 'Essai', 'climat', 'Essai', $2)`, [source, espace.id]);
  await pool.query(
    `INSERT INTO geodata_versions (id, source_id, espace_id, libelle, empreinte, licence, attribution, droits, crs_source, etat, qualification)
     VALUES ($1, $2, $3, 'Essai', $4, 'Essai', 'Essai', $5::jsonb, 'EPSG:4326', 'publiee', 'qualifiee')`,
    [id, source, espace.id, empreinte, JSON.stringify({ stockage: "autorise", ...droits })]);
  return { id, revision: empreinte };
}

/**
 * Retrait d'usage d'une source commune après publication (QA-28). Les droits d'une version publiée sont immuables
 * (INV-07, déclencheur geodata_version_immuable) : le retrait passe par la fiche de prix de la source, suspendue puis
 * rétablie, que verifierSources relit à chaque lecture comme les droits.
 */
async function sourceSuspendue(versionId: string, suspendue: boolean): Promise<void> {
  const cle = versionId.replace(/-v1$/, "");
  await pool.query(
    `INSERT INTO geodata_prix_sources (cle, titre, couche, produit, statut, editeur, fiche_geodata, licence, empreinte_registre, revue_le, revue_avant)
     VALUES ($1, 'Essai', 'officielle', 'agregat-publie', $2, 'Essai', $1, 'Essai', repeat('d', 64),
       (statement_timestamp() AT TIME ZONE 'Europe/Zurich')::date - 1, (statement_timestamp() AT TIME ZONE 'Europe/Zurich')::date + 30)
     ON CONFLICT (cle) DO UPDATE SET statut = EXCLUDED.statut`, [cle, suspendue ? "suspendue" : "active"]);
}

beforeEach(async () => {
  await resetTestDatabase(pool, ["users", "sessions", "projects"]);
});

afterAll(async () => {
  try {
    await resetTestDatabase(pool, ["users", "sessions", "projects"]);
    await pool.query("DELETE FROM geodata_prix_sources WHERE cle = ANY($1::text[])", [[...sourcesDeRecette]]);
    await pool.query("DELETE FROM geodata_sources WHERE id = ANY($1::text[])", [[...sourcesDeRecette]]);
  } finally {
    await pool.end();
  }
});

type Client = ReturnType<typeof request.agent>;

async function compte(nom: string): Promise<{ client: Client; id: string }> {
  const client = request.agent(app);
  expect((await inscrire(client, nom + "@example.com", "correct-horse-battery")).status).toBe(201);
  return { client, id: String((await client.get("/auth/me")).body.id) };
}

async function projet(client: Client, code: string): Promise<string> {
  const r = await client.post("/projects").send({ code, name: "Projet de recette " + code });
  expect(r.status).toBe(201);
  return String(r.body.id);
}

function configuration(nom: string): ConfigurationStudio05 {
  return {
    schema: "studio05-brouillon/1",
    cadre: { nom, territoire: "Territoire de recette", question: "Question de recette", scenario: "A", phase: "Opportunité" },
    revision: 0,
    references: [],
    poids: [0, 0, 0, 0],
    contraintes: true,
    mode: "Environnemental",
    vue: "Perspective",
    couleurs: { Bâti: "#000000", Végétation: "#111111", Eau: "#222222", Voirie: "#333333" },
    recit: [],
  };
}

async function etude(client: Client, nom: string, sources: { id: string; revision: string }[] = []): Promise<string> {
  const config = { ...configuration(nom), references: sources.map((s) => ({ id: s.id, titre: "Source " + s.id, empreinte: s.revision })) };
  const r = await client.post(etudes).send({ creationId: randomUUID(), configuration: config, sources });
  expect(r.status).toBe(201);
  return String(r.body.id);
}

describe("Studio 05 · rattachement d'une étude à un projet (ASP-L14a, DB-3)", () => {
  it("rattache une fois, avec le droit d'écriture, et n'en change plus", async () => {
    const a = await compte("asp-l14a-auteur");
    const b = await compte("asp-l14a-tiers");
    const pa = await projet(a.client, "P.141");
    const pb = await projet(b.client, "P.142");
    const id = await etude(a.client, "Étude rattachée");
    const chemin = `${etudes}/${id}/rattachement`;

    expect((await a.client.get(chemin)).body).toEqual({
      projet: null, projetCode: null, projetNom: null, rattachee: false, lecture: false, ecriture: false, diffusion: false,
    });
    // Projet d'un tiers, non partagé : refusé.
    expect([(await a.client.put(chemin).send({ projectId: pb })).status]).toEqual([422]);
    // Lecteur seulement : refusé aussi.
    await partagerEnBase(pb, a.id, "lecteur");
    const lecteur = await a.client.put(chemin).send({ projectId: pb });
    expect([lecteur.status, lecteur.body.error]).toEqual([422, "project_not_accessible"]);

    const pose = await a.client.put(chemin).send({ projectId: pa });
    expect([pose.status, pose.body]).toEqual([200, { projet: pa }]);
    expect((await a.client.put(chemin).send({ projectId: pa })).status).toBe(200);
    const autre = await a.client.put(chemin).send({ projectId: pb });
    expect([autre.status, autre.body.error]).toEqual([409, "attachment_immutable"]);
    await expect(pool.query("UPDATE studio05_etudes SET projet_id = $2 WHERE id = $1", [id, pb])).rejects.toThrow();
    await expect(pool.query("UPDATE studio05_etudes SET projet_id = NULL WHERE id = $1", [id])).rejects.toThrow();
    expect((await a.client.get(chemin)).body).toEqual({
      projet: pa, projetCode: "P.141", projetNom: "Projet de recette P.141", rattachee: true, lecture: true, ecriture: true, diffusion: true,
    });

    // L'étude d'un autre compte reste introuvable, rattachée ou non.
    expect((await b.client.put(chemin).send({ projectId: pb })).status).toBe(404);
    expect((await b.client.get(chemin)).status).toBe(404);

    const trace = await pool.query("SELECT actor_id, target_type, target_id, metadata FROM admin.audit_log WHERE action = 'studio05.study.attached' AND metadata->>'etude' = $1", [String(id)]);
    expect(trace.rows).toEqual([{ actor_id: a.id, target_type: "project", target_id: pa, metadata: { etude: id, revision: 1 } }]);
  });

  it("masque le projet d'une étude rattachée quand son auteur ne le lit plus", async () => {
    const a = await compte("asp-l14a-editeur");
    const p = await compte("asp-l14a-proprietaire");
    const pp = await projet(p.client, "P.143");
    await partagerEnBase(pp, a.id, "editeur");
    const id = await etude(a.client, "Étude d'un éditeur");
    expect((await a.client.put(`${etudes}/${id}/rattachement`).send({ projectId: pp })).status).toBe(200);
    expect(await retirerPartageEnBase(pp, a.id)).toBe(true);
    expect((await a.client.get(`${etudes}/${id}/rattachement`)).body).toEqual({ projet: null, projetCode: null, projetNom: null, rattachee: true, lecture: false, ecriture: false, diffusion: false });
  });

  it("efface les études rattachées avec leur projet, et garde les études non rattachées de l'auteur", async () => {
    const a = await compte("asp-l14a-purge");
    const pa = await projet(a.client, "P.144");
    const rattachee = await etude(a.client, "Rattachée");
    const libre = await etude(a.client, "Libre");
    expect((await a.client.put(`${etudes}/${rattachee}/rattachement`).send({ projectId: pa })).status).toBe(200);
    // Sans projet supprimé, la garde refuse toujours l'effacement direct.
    await expect(pool.query("DELETE FROM studio05_etudes WHERE id = $1", [rattachee])).rejects.toThrow();

    expect((await a.client.delete(`/projects/${pa}`)).status).toBe(204);
    const restantes = await pool.query("SELECT id FROM studio05_etudes ORDER BY id");
    expect(restantes.rows.map((r) => String(r.id))).toEqual([libre]);
    expect((await pool.query("SELECT count(*)::int AS n FROM studio05_etudes_versions WHERE etude_id = $1", [rattachee])).rows[0].n).toBe(0);
  });

  it("efface à l'anonymisation les études rattachées aux projets du compte", async () => {
    const a = await compte("asp-l14a-anonyme");
    const pa = await projet(a.client, "P.145");
    const rattachee = await etude(a.client, "Rattachée");
    expect((await a.client.put(`${etudes}/${rattachee}/rattachement`).send({ projectId: pa })).status).toBe(200);
    await pool.query("UPDATE users SET deletion_requested_at = now() - interval '31 days' WHERE id = $1", [a.id]);
    expect(await anonymiseAccount(a.id)).toBe(true);
    expect((await pool.query("SELECT count(*)::int AS n FROM studio05_etudes WHERE id = $1", [rattachee])).rows[0].n).toBe(0);
  });
});

const demande = (revision: number, conclusion: string | null = "Conclusion de recette.") =>
  ({ requestId: randomUUID(), revision, conclusion, limites: ["Limite déclarée."] });

/** Site de recette (parcelle cadastrale) et zone GeoData de l'auteur, retenue comme zone d'étude. */
async function siteEtZone(client: Client, nomZone = "Zone d'étude de recette") {
  const site = await client.post("/sites/api/sites").send({
    fiche: { nom: "Site de recette" },
    parcelle: { vertices: [[400000, 300000], [400020, 300000], [400020, 300010], [400000, 300010]], crs: "EPSG:26191", units: "m", officialArea: 180 },
  });
  expect(site.status).toBe(201);
  const zone = await client.post("/geodata/api/zones").send({
    nature: "zone", nom: nomZone, provenance: "dessin",
    geometrie: { type: "Polygon", coordinates: [[[1, 2], [1.01, 2], [1.01, 2.01], [1, 2.01], [1, 2]]] },
  });
  expect(zone.status).toBe(201);
  return {
    site: { id: String(site.body.id), revision: String(site.body.revision) },
    zone: { id: String(zone.body.id), revision: String(zone.body.revision) },
    aireM2: zone.body.aireM2 as number,
  };
}

describe("Studio 05 · publication figée (ASP-L14b, DB-3)", () => {
  it("publie la zone d'étude par son nom et sa surface seulement, montrés avant l'envoi ; une zone de contexte reste refusée avec son motif", async () => {
    const a = await compte("asp-zone-etude");
    const pa = await projet(a.client, "P.151");
    const { site, zone } = await siteEtZone(a.client, "Zone nord");
    const cree = await a.client.post(etudes).send({
      creationId: randomUUID(), configuration: configuration("Étude avec zone"), selectionContexte: { site, zones: [{ role: "zone-etude", zone }] },
    });
    expect(cree.status).toBe(201);
    const id = String(cree.body.id);
    expect((await a.client.put(`${etudes}/${id}/rattachement`).send({ projectId: pa })).status).toBe(200);
    // Renommée après l'enregistrement (migration 0183) : la révision enregistrée se publie, nom courant figé.
    expect((await a.client.put(`/geodata/api/zones/${zone.id}`).send({ revisionAttendue: Number(zone.revision), nom: "Zone nord renommée" })).status).toBe(200);
    const apercu = await a.client.get(`${etudes}/${id}/apercu-publication/1`);
    expect(apercu.status).toBe(200);
    expect(apercu.body).toMatchObject({ publiable: true, zoneEtude: { nom: "Zone nord renommée" } });
    expect(Number.isSafeInteger(apercu.body.zoneEtude.surfaceM2)).toBe(true);
    const pub = await a.client.post(`${etudes}/${id}/publications`).send(demande(1));
    expect(pub.status).toBe(201);
    const rapport = (await a.client.get(`${etudes}/${id}/publications/${pub.body.id}`)).body.publication.rapport;
    expect(rapport.zoneEtude).toEqual(apercu.body.zoneEtude);
    const texte = JSON.stringify(rapport);
    for (const interdit of [zone.id, "1.01", "2.01", "400020", '"coordinates"']) expect(texte).not.toContain(interdit);
    // Contour changé : plus publiable (dit avant l'envoi) ; la publication figée ne change pas.
    expect((await a.client.put(`/geodata/api/zones/${zone.id}`).send({ revisionAttendue: Number(zone.revision) + 1,
      geometrie: { type: "Polygon", coordinates: [[[1, 2], [1.02, 2], [1.02, 2.01], [1, 2.01], [1, 2]]] } })).status).toBe(200);
    expect((await a.client.get(`${etudes}/${id}/apercu-publication/1`)).body.publiable).toBe(false);
    expect((await a.client.post(`${etudes}/${id}/publications`).send(demande(1))).status).toBe(422);
    expect((await a.client.get(`${etudes}/${id}/publications/${pub.body.id}`)).body.publication.rapport).toEqual(rapport);

    // Zone de contexte : motif juste, le même avant et à l'envoi.
    const autre = await siteEtZone(a.client, "Zone de contexte");
    const ctx = await a.client.post(etudes).send({
      creationId: randomUUID(), configuration: configuration("Contexte"), selectionContexte: { site: autre.site, zones: [{ role: "contexte", zone: autre.zone }] },
    });
    expect(ctx.status).toBe(201);
    expect((await a.client.put(`${etudes}/${ctx.body.id}/rattachement`).send({ projectId: pa })).status).toBe(200);
    const motif = await a.client.get(`${etudes}/${ctx.body.id}/apercu-publication/1`);
    expect(motif.body).toMatchObject({ publiable: false, motif: "zone_non_publiable" });
    const refus = await a.client.post(`${etudes}/${ctx.body.id}/publications`).send(demande(1));
    expect([refus.status, refus.body.error, refus.body.message]).toEqual([422, "zone_non_publiable", motif.body.message]);
    // Sans zone : publiable ; une révision absente ou une étude d'un autre compte reste introuvable.
    const sans = await etude(a.client, "Étude sans zone");
    expect((await a.client.get(`${etudes}/${sans}/apercu-publication/1`)).body).toEqual({ publiable: true });
    expect((await a.client.get(`${etudes}/${sans}/apercu-publication/2`)).status).toBe(404);
    const b = await compte("asp-zone-etude-autre");
    expect((await b.client.get(`${etudes}/${id}/apercu-publication/1`)).status).toBe(404);
  });

  it("relit les références du récit à l'impression, sans rien écrire ; l'étude d'un autre compte reste introuvable (STU-674)", async () => {
    const a = await compte("asp-relecture");
    const { site, zone } = await siteEtZone(a.client);
    const cree = await a.client.post(etudes).send({
      creationId: randomUUID(), selectionContexte: { site, zones: [] },
      configuration: { ...configuration("Récit relu"), recit: [{
        format: "studio05-recit/2", id: "c-1", titre: "", legende: "", mode: "Territorial / SIG", vue: "Plan 2D",
        reference: { genre: "situation", zone: { id: zone.id, revision: Number(zone.revision) } },
      }] },
    });
    expect(cree.status).toBe(201);
    const chemin = `${etudes}/${cree.body.id}/relecture-impression/`;
    expect((await a.client.post(chemin + "1").send({})).body).toMatchObject({ cartes: 1, perimees: [] });
    expect((await a.client.put(`/geodata/api/zones/${zone.id}`).send({ revisionAttendue: Number(zone.revision),
      geometrie: { type: "Polygon", coordinates: [[[1, 2], [1.02, 2], [1.02, 2.01], [1, 2.01], [1, 2]]] } })).status).toBe(200);
    const relue = await a.client.post(chemin + "1").send({});
    expect([relue.status, relue.body.perimees]).toEqual([200, [expect.objectContaining({ carte: "c-1", genre: "situation" })]]);
    expect((await a.client.get(`${etudes}/${cree.body.id}`)).body.revision).toBe(1);
    expect((await a.client.post(chemin + "2").send({})).status).toBe(404);
    expect((await (await compte("asp-relecture-autre")).client.post(chemin + "1").send({})).status).toBe(404);
  });

  it("publie une révision exportable d'une étude rattachée, la rejoue, et ne la modifie jamais", async () => {
    const a = await compte("asp-l14b-auteur");
    const pa = await projet(a.client, "P.146");
    const source = await versionDeRecette(true);
    const id = await etude(a.client, "Étude publiée", [source]);
    const base = `${etudes}/${id}/publications`;

    const libre = await a.client.post(base).send(demande(1));
    expect([libre.status, libre.body.error]).toEqual([422, "study_not_attached"]);
    expect((await a.client.put(`${etudes}/${id}/rattachement`).send({ projectId: pa })).status).toBe(200);

    const d = demande(1);
    const pub = await a.client.post(base).send(d);
    expect(pub.status).toBe(201);
    expect(pub.body.empreinte).toMatch(/^[a-f0-9]{64}$/);
    // Même demande : rejouée ; demande réutilisée pour autre chose : refusée.
    expect((await a.client.post(base).send(d)).body).toEqual(pub.body);
    expect((await a.client.post(base).send({ ...d, conclusion: "Autre." })).status).toBe(409);

    const lu = await a.client.get(`${base}/${pub.body.id}`);
    expect(lu.status).toBe(200);
    expect(lu.body).toMatchObject({ id: pub.body.id, situation: "a-jour", publication: {
      format: "studio05.publication-site/1", etude: id, etudeRevision: 1, projet: pa, empreinte: pub.body.empreinte,
      rapport: { cadre: { nom: "Étude publiée" }, sources: [{ id: source.id, empreinte: source.revision, titre: "Source " + source.id }],
        conclusion: "Conclusion de recette.", statuts: { examen: "non-examine", diffusion: "non-diffuse" } },
    } });
    // Sans carte de récit à référence : récit vide, et une limite obligatoire le dit (ASP-L14b2).
    expect(lu.body.publication.rapport.recit).toEqual([]);
    expect(lu.body.publication.rapport.limites.obligatoires.map((l: { texte: string }) => l.texte)).toEqual([
      "Récit absent : l’étude ne porte aucune carte de récit à référence enregistrée",
      "Résultats analytiques non cités : le récit ne cite aucun résultat de calcul enregistré",
    ]);

    // Immuable en base, même en écriture directe.
    await expect(pool.query("UPDATE studio05_publications SET empreinte = $2 WHERE id = $1", [pub.body.id, "0".repeat(64)])).rejects.toThrow();
    await expect(pool.query("DELETE FROM studio05_publications WHERE id = $1", [pub.body.id])).rejects.toThrow();

    // Une révision postérieure ne touche pas la publication (QA-27).
    const config = { ...configuration("Étude modifiée"), references: [{ id: source.id, titre: "Source " + source.id, empreinte: source.revision }] };
    expect((await a.client.put(`${etudes}/${id}`).send({ requestId: randomUUID(), expectedRevision: 1, configuration: config, sources: [source] })).status).toBe(200);
    const apres = await a.client.get(`${base}/${pub.body.id}`);
    expect(apres.body.situation).toBe("revision-posterieure");
    expect(apres.body.publication).toEqual(lu.body.publication);
    const liste = await a.client.get(base);
    expect(liste.body).toMatchObject({ revisionCourante: 2, publications: [{ id: pub.body.id, revision: 1, empreinte: pub.body.empreinte }] });

    const trace = await pool.query("SELECT actor_id, target_id, metadata FROM admin.audit_log WHERE action = 'studio05.publication.created' AND actor_id = $1", [a.id]);
    expect(trace.rows).toEqual([{ actor_id: a.id, target_id: pa, metadata: { etude: id, revision: 1, publication: pub.body.id, empreinte: pub.body.empreinte, forme: false } }]);
  });

  it("publie une révision scellée par une comparaison (ASP-L12), et celle qui en hérite l'intention", async () => {
    const a = await compte("asp-l12-publication");
    const pa = await projet(a.client, "P.149");
    const id = await etude(a.client, "Étude comparée");
    const base = `${etudes}/${id}/publications`;
    expect((await a.client.put(`${etudes}/${id}/rattachement`).send({ projectId: pa })).status).toBe(200);
    const comparaison = { format: "studio.comparison-intent/1", variantes: [], criteres: [], contraintes: [], profils: [] };
    // Révision 2 : comparaison demandée ; révision 3 : intention reprise de la révision précédente.
    for (const [expectedRevision, demandee] of [[1, { comparaison }], [2, {}]] as const) {
      const r = await a.client.put(`${etudes}/${id}`).send({
        requestId: randomUUID(), expectedRevision, configuration: configuration("Étude comparée"), sources: [], ...demandee });
      expect(r.status).toBe(200);
      const revision = expectedRevision + 1;
      const { rows: [v] } = await pool.query("SELECT configuration->>'schema' AS schema FROM studio05_etudes_versions WHERE etude_id = $1 AND revision = $2", [id, revision]);
      expect(v.schema).toBe("studio05-revision-comparaison/1");
      const pub = await a.client.post(base).send(demande(revision));
      expect([pub.status, pub.body.error]).toEqual([201, undefined]);
      const lu = await a.client.get(`${base}/${pub.body.id}`);
      expect(lu.body.publication).toMatchObject({ etudeRevision: revision, rapport: { cadre: { nom: "Étude comparée" } } });
    }
  });

  it("relit les droits courants : une source retirée de l'export n'est plus servie, sans modifier la publication (QA-28)", async () => {
    const a = await compte("asp-l14b-droits");
    const pa = await projet(a.client, "P.147");
    const source = await versionDeRecette(true);
    const id = await etude(a.client, "Étude aux droits relus", [source]);
    expect((await a.client.put(`${etudes}/${id}/rattachement`).send({ projectId: pa })).status).toBe(200);
    const pub = await a.client.post(`${etudes}/${id}/publications`).send(demande(1));
    expect(pub.status).toBe(201);
    const droits = (exportable: boolean) => sourceSuspendue(source.id, !exportable);
    await droits(false);
    const refus = await a.client.get(`${etudes}/${id}/publications/${pub.body.id}`);
    expect([refus.status, refus.body.error]).toEqual([422, "source_reference_unavailable"]);
    // Et une nouvelle publication est refusée.
    const nouvelle = await a.client.post(`${etudes}/${id}/publications`).send(demande(1));
    expect([nouvelle.status, nouvelle.body.error]).toEqual([422, "source_reference_unavailable"]);
    await droits(true);
    expect((await a.client.get(`${etudes}/${id}/publications/${pub.body.id}`)).status).toBe(200);
    // Revue P3 : une version publiée dont les droits refusent l'export n'est jamais publiable (droits.export relus).
    const fermee = await versionDeRecette(false);
    const idFermee = await etude(a.client, "Étude à source non exportable", [fermee]);
    expect((await a.client.put(`${etudes}/${idFermee}/rattachement`).send({ projectId: pa })).status).toBe(200);
    const refusee = await a.client.post(`${etudes}/${idFermee}/publications`).send(demande(1));
    expect([refusee.status, refusee.body.error]).toEqual([422, "source_reference_unavailable"]);
  });

  it("exige le droit d'écriture sur le projet pour publier, et la lecture pour relire", async () => {
    const a = await compte("asp-l14b-editeur");
    const p = await compte("asp-l14b-proprietaire");
    const pp = await projet(p.client, "P.148");
    await partagerEnBase(pp, a.id, "editeur");
    const id = await etude(a.client, "Étude d'un éditeur");
    expect((await a.client.put(`${etudes}/${id}/rattachement`).send({ projectId: pp })).status).toBe(200);
    const pub = await a.client.post(`${etudes}/${id}/publications`).send(demande(1, null));
    expect(pub.status).toBe(201);
    expect(await retirerPartageEnBase(pp, a.id)).toBe(true);
    await partagerEnBase(pp, a.id, "lecteur");
    const lecteur = await a.client.post(`${etudes}/${id}/publications`).send(demande(1));
    expect([lecteur.status, lecteur.body.error]).toEqual([422, "project_not_accessible"]);
    expect((await a.client.get(`${etudes}/${id}/publications/${pub.body.id}`)).status).toBe(200);
    expect(await retirerPartageEnBase(pp, a.id)).toBe(true);
    expect((await a.client.get(`${etudes}/${id}/publications`)).status).toBe(404);
    expect((await a.client.get(`${etudes}/${id}/publications/${pub.body.id}`)).status).toBe(404);
    // Un tiers ne voit rien.
    expect((await p.client.get(`${etudes}/${id}/publications`)).status).toBe(404);
  });

  it("efface les publications avec l'étude quand le projet est supprimé", async () => {
    const a = await compte("asp-l14b-purge");
    const pa = await projet(a.client, "P.149");
    const id = await etude(a.client, "Étude purgée");
    expect((await a.client.put(`${etudes}/${id}/rattachement`).send({ projectId: pa })).status).toBe(200);
    expect((await a.client.post(`${etudes}/${id}/publications`).send(demande(1))).status).toBe(201);
    expect((await a.client.delete(`/projects/${pa}`)).status).toBe(204);
    expect((await pool.query("SELECT count(*)::int AS n FROM studio05_publications")).rows[0].n).toBe(0);
  });
});

describe("Studio 05 · récit cité dans la publication (ASP-L14b2, DB-3)", () => {
  const carte = (id: string, reference: unknown) => ({
    format: "studio05-recit/2", id, titre: "Carte " + id, legende: "Texte de l'auteur.", mode: "Environnemental", vue: "Perspective", reference,
  });
  const situation = carte("c1", { genre: "situation", zone: { id: "z-l14b2", revision: 2 } });
  const importee = { titre: "Sources et qualité", mode: "Environnemental", vue: "Perspective" };
  const resultat = carte("c2", { genre: "resultat", resultat: { id: "r", revision: "1" }, representation: { id: "v", revision: "1" } });
  const diagramme = carte("c3", { genre: "diagramme", diagramme: {
    format: "geospatial-diagram/1", id: "gdd_absent", revision: 1, zone: { id: "z-l14b2", revision: 2 }, empreinte: "a".repeat(64) } });

  it("cite les cartes relues, refuse une référence qui ne se relit pas, et ne cite jamais une carte du prototype", async () => {
    const a = await compte("asp-l14b2-auteur");
    const pa = await projet(a.client, "P.155");
    // Zone de l'auteur, dans son espace GeoData personnel, à la révision 2.
    const espace = await espacePersonnel(a.id);
    await pool.query(`INSERT INTO geodata_zones(id, espace_id, nature, nom, provenance, geom, revision)
      VALUES ('z-l14b2', $1, 'zone', 'Zone de recette', 'dessin', ST_MakeEnvelope(6, 46, 6.01, 46.01, 4326), 2)`, [espace.id]);
    const config = { ...configuration("Étude racontée"), recit: [situation, importee, resultat, diagramme] };
    const cree = await a.client.post(etudes).send({ creationId: randomUUID(), configuration: config, sources: [] });
    expect(cree.status).toBe(201);
    const id = String(cree.body.id);
    expect((await a.client.put(`${etudes}/${id}/rattachement`).send({ projectId: pa })).status).toBe(200);
    const base = `${etudes}/${id}/publications`;

    // Un résultat n'est pas enregistré, un diagramme absent ne se relit pas : refus, chaque carte avec son motif.
    const refus = await a.client.post(base).send(demande(1));
    expect([refus.status, refus.body.error]).toEqual([422, "recit_reference_unavailable"]);
    expect(refus.body.cartes).toEqual([
      { carte: "c2", genre: "resultat", motif: "resultat_non_enregistre" },
      { carte: "c3", genre: "diagramme", motif: "absent" },
    ]);
    expect((await pool.query("SELECT count(*)::int AS n FROM studio05_publications")).rows[0].n).toBe(0);

    // Révision sans ces cartes : la carte Situation relue est citée, la carte du prototype ne l'est pas.
    const sans = { ...configuration("Étude racontée"), recit: [situation, importee] };
    expect((await a.client.put(`${etudes}/${id}`).send({ requestId: randomUUID(), expectedRevision: 1, configuration: sans, sources: [] })).status).toBe(200);
    const pub = await a.client.post(base).send(demande(2));
    expect(pub.status).toBe(201);
    const rapport = (await a.client.get(`${base}/${pub.body.id}`)).body.publication.rapport;
    expect(rapport.recit).toEqual([situation]);
    expect(rapport.limites.obligatoires.map((l: { code: string }) => l.code)).toEqual(["recit-cartes-importees", "resultats-non-cites"]);
    expect(JSON.stringify(rapport)).not.toContain("Sources et qualité");

    // Renommée seulement : la même révision se publie encore (migration 0183).
    await pool.query("UPDATE geodata_zones SET revision = revision + 1, nom = 'Zone renommée' WHERE id = 'z-l14b2'");
    expect((await a.client.post(base).send(demande(2))).status).toBe(201);
    // Son contour a changé depuis : la même révision ne se publie plus, la publication figée reste lisible telle quelle.
    await pool.query("UPDATE geodata_zones SET revision = revision + 1, geom = ST_Translate(geom, 0.0001, 0) WHERE id = 'z-l14b2'");
    const perimee = await a.client.post(base).send(demande(2));
    expect([perimee.status, perimee.body.cartes]).toEqual([422, [{ carte: "c1", genre: "situation", motif: "zone_divergente" }]]);
    expect((await a.client.get(`${base}/${pub.body.id}`)).body.publication.rapport.recit).toEqual([situation]);
  });
});

// L14c : administrateur à double authentification simulée (même procédé que les recettes d'administration).
describe("Studio 05 · remise K5 et décision de l'administrateur (ASP-L14c, DB-3)", () => {
  const saved = { admin: process.env["FADI_ADMIN_ENABLED"], key: process.env["FADI_ENCRYPTION_KEY"] };
  beforeAll(() => {
    process.env["FADI_ADMIN_ENABLED"] = "true";
    process.env["FADI_ENCRYPTION_KEY"] = randomBytes(32).toString("base64");
  });
  afterAll(() => {
    if (saved.admin === undefined) delete process.env["FADI_ADMIN_ENABLED"]; else process.env["FADI_ADMIN_ENABLED"] = saved.admin;
    if (saved.key === undefined) delete process.env["FADI_ENCRYPTION_KEY"]; else process.env["FADI_ENCRYPTION_KEY"] = saved.key;
  });

  const PASSWORD = "correct-horse-battery";
  const plancher = () => stepAt(Date.now() + 10_000) - 1;
  function codes(secret: string) {
    let dernier: number | undefined;
    return async () => {
      let pas = dernier === undefined ? plancher() : dernier + 1;
      while (pas > stepAt(Date.now()) + 1) await new Promise((r) => setTimeout(r, 1000));
      if (pas < plancher()) pas = plancher();
      dernier = pas;
      return hotp(base32Decode(secret), pas);
    };
  }
  async function administrateur(nom: string): Promise<{ id: string; client: Client; session: Client }> {
    const { client, id } = await compte(nom);
    await pool.query("UPDATE users SET platform_role = 'admin' WHERE id = $1", [id]);
    expect((await client.get("/studio05/api/decisions")).body.error).toBe("mfa_required");
    const setup = await client.post("/auth/me/mfa/setup");
    expect(setup.status).toBe(200);
    const code = codes(setup.body.secret as string);
    expect((await client.post("/auth/me/mfa/enable").send({ password: PASSWORD, code: await code() })).status).toBe(200);
    const session = request.agent(app);
    expect((await session.post("/auth/login").send({ email: nom + "@example.com", password: PASSWORD })).status).toBe(202);
    expect((await session.post("/auth/login/mfa").send({ code: await code() })).status).toBe(200);
    return { id, client, session };
  }

  async function publicationRattachee(a: { client: Client }, code: string, sources: { id: string; revision: string }[] = []) {
    const pa = await projet(a.client, code);
    const id = await etude(a.client, "Étude " + code, sources);
    expect((await a.client.put(`${etudes}/${id}/rattachement`).send({ projectId: pa })).status).toBe(200);
    const pub = await a.client.post(`${etudes}/${id}/publications`).send(demande(1));
    expect(pub.status).toBe(201);
    return { pa, id, pid: String(pub.body.id), base: `${etudes}/${id}/publications/${pub.body.id}/transmissions` };
  }

  it("propose avec le droit de diffusion, une seule proposition vivante, et ne sert le K5 qu'approuvé", async () => {
    const a = await compte("asp-l14c-auteur");
    const { pa, pid, base } = await publicationRattachee(a, "P.150");
    const d = { requestId: randomUUID(), conclusion: true };
    const t = await a.client.post(base).send(d);
    expect([t.status, t.body.etat]).toEqual([201, "non-validee"]);
    expect(t.body.decision).toBe("s05-" + t.body.id);
    expect((await a.client.post(base).send(d)).body).toMatchObject({ id: t.body.id });
    expect((await a.client.post(base).send({ ...d, conclusion: false })).status).toBe(409);
    const seconde = await a.client.post(base).send({ requestId: randomUUID(), conclusion: false });
    expect([seconde.status, seconde.body.error, seconde.body.decision]).toEqual([409, "transmission_pending", t.body.id]);
    // La base tient aussi la règle d'une seule proposition vivante.
    await expect(pool.query(
      "INSERT INTO studio05_decisions_k5 (publication_id, projet_id, requete_id, demandeur_id, etudes, conclusions) SELECT publication_id, projet_id, $2, demandeur_id, etudes, '[]' FROM studio05_decisions_k5 WHERE id = $1",
      [t.body.id, randomUUID()])).rejects.toThrow();

    const k5 = await a.client.get(`${base}/${t.body.id}/k5`);
    expect([k5.status, k5.body.error]).toEqual([409, "decision-non-valide"]);
    const liste = await a.client.get(base);
    expect(liste.body.transmissions).toMatchObject([{ id: t.body.id, decision: "s05-" + t.body.id, etat: "non-validee" }]);
    const trace = await pool.query("SELECT target_id, metadata FROM admin.audit_log WHERE action = 'studio05.transmission.proposed' AND target_id = $1", [pa]);
    expect(trace.rows).toEqual([{ target_id: pa, metadata: { etude: expect.any(String), publication: pid, decision: t.body.id } }]);
  });

  it("refuse la proposition d'un éditeur sans droit de diffusion", async () => {
    const p = await compte("asp-l14c-proprietaire");
    const e = await compte("asp-l14c-editeur");
    const pp = await projet(p.client, "P.151");
    await partagerEnBase(pp, e.id, "editeur");
    const id = await etude(e.client, "Étude d'un éditeur");
    expect((await e.client.put(`${etudes}/${id}/rattachement`).send({ projectId: pp })).status).toBe(200);
    const pub = await e.client.post(`${etudes}/${id}/publications`).send(demande(1));
    expect(pub.status).toBe(201);
    const t = await e.client.post(`${etudes}/${id}/publications/${pub.body.id}/transmissions`).send({ requestId: randomUUID(), conclusion: false });
    expect([t.status, t.body.error]).toEqual([403, "publish_not_allowed"]);
  });

  it("fait approuver par l'administrateur, quatre yeux compris, puis sert le K5 jusqu'au retrait", async () => {
    const a = await compte("asp-l14c-auteur2");
    const source = await versionDeRecette(true);
    const { pa, id, pid, base } = await publicationRattachee(a, "P.152", [source]);
    const t = await a.client.post(base).send({ requestId: randomUUID(), conclusion: true });
    expect(t.status).toBe(201);

    // Un compte ordinaire n'atteint pas les décisions.
    expect((await a.client.get("/studio05/api/decisions")).status).not.toBe(200);
    const admin = await administrateur("asp-l14c-admin");
    const liste = await admin.session.get("/studio05/api/decisions?etat=non-validee");
    expect(liste.body).toMatchObject({ suite: null, decisions: [{ id: t.body.id, decision: "s05-" + t.body.id, projet: pa, publication: pid, propre: false, projetEtat: "present", dejaApprouvee: null }] });
    // Le nom du projet est servi seul ; un nom qui porte une position ne l'est pas ; un projet supprimé est dit supprimé.
    const nomme = async () => { const d = (await admin.session.get(`/studio05/api/decisions/${t.body.id}`)).body; return [d.projetNom, d.projetEtat]; };
    const [{ name: nomProjet }] = (await pool.query<{ name: string }>("SELECT name FROM projects WHERE id = $1", [pa])).rows as [{ name: string }];
    expect(await nomme()).toEqual([nomProjet, "present"]);
    await pool.query("UPDATE projects SET name = 'Essai 12.34567, 23.45678' WHERE id = $1", [pa]);
    expect(await nomme()).toEqual([null, "nom-masque"]);
    await pool.query("UPDATE projects SET name = $2 WHERE id = $1", [pa, nomProjet]);
    // Sans accès au projet, l'administrateur décide sur les références et les empreintes seulement.
    const detail = await admin.session.get(`/studio05/api/decisions/${t.body.id}`);
    expect(detail.body).toMatchObject({ id: t.body.id, publicationFigee: null });
    expect(detail.body.etudes).toHaveLength(1);
    // Revue P1 (7920224172) : le texte de la conclusion (rapport de l'auteur) n'est pas servi ; référence seule.
    expect(detail.body.conclusions).toHaveLength(1);
    expect(Object.keys(detail.body.conclusions[0]).sort()).toEqual(["id", "source"]);
    expect(JSON.stringify(detail.body)).not.toContain("Conclusion de recette.");

    // Membre du projet sans droit d'export : le rapport sans le site, l'empreinte contrôlée par le serveur ; avec ce droit, l'original.
    await partagerEnBase(pa, admin.id, "lecteur", { canExport: false });
    const sansSite = (await admin.session.get(`/studio05/api/decisions/${t.body.id}`)).body.publicationFigee;
    expect(sansSite).toMatchObject({ positionRetiree: true, empreinteControlee: true, rapport: { referenceSite: null, contexteSite: null, conclusion: "Conclusion de recette." } });
    await exportAccordeEnBase(pa, admin.id, true);
    const entiere = (await admin.session.get(`/studio05/api/decisions/${t.body.id}`)).body.publicationFigee;
    expect(entiere.positionRetiree).toBeUndefined();
    expect(entiere.empreinte).toBe(sansSite.empreinte);

    // Une source retirée de l'export bloque l'approbation (QA-28).
    const droits = (exportable: boolean) => sourceSuspendue(source.id, !exportable);
    await droits(false);
    // Lecteur par lecteur : le rapport n'est plus servi à personne ; l'administrateur garde les références et la décision.
    const parAdmin = async () => (await admin.session.get(`/studio05/api/decisions/${t.body.id}`)).body;
    const parAuteur = await a.client.get(`${etudes}/${id}/publications/${pid}`);
    expect([parAuteur.status, parAuteur.body.error]).toEqual([422, "source_reference_unavailable"]);
    const lecteurs: [string, () => Promise<unknown>][] = [
      ["lit et exporte", () => exportAccordeEnBase(pa, admin.id, true)],
      ["lit sans exporter", () => exportAccordeEnBase(pa, admin.id, false)],
      ["hors du projet", () => retirerPartageEnBase(pa, admin.id)],
    ];
    for (const [lecteur, poser] of lecteurs) {
      await poser();
      const vue = await parAdmin();
      expect(vue, lecteur).toMatchObject({ id: t.body.id, etat: "non-validee", publicationFigee: null, limite: null, referencesCourantes: "source_reference_unavailable", empreinte: entiere.empreinte });
      expect(vue.etudes, lecteur).toHaveLength(1);
      expect(Object.keys(vue.conclusions[0]).sort(), lecteur).toEqual(["id", "source"]);
      expect(JSON.stringify(vue), lecteur).not.toContain("Conclusion de recette.");
    }
    await partagerEnBase(pa, admin.id, "lecteur", { canExport: true });
    const bloquee = await admin.session.post(`/studio05/api/decisions/${t.body.id}`).send({ etat: "approuvee", motif: null });
    expect([bloquee.status, bloquee.body.error]).toEqual([422, "source_reference_unavailable"]);
    await droits(true);
    expect((await parAdmin()).publicationFigee.rapport.conclusion).toBe("Conclusion de recette.");

    const ok = await admin.session.post(`/studio05/api/decisions/${t.body.id}`).send({ etat: "approuvee", motif: "Relu." });
    expect([ok.status, ok.body]).toEqual([200, { id: t.body.id, decision: "s05-" + t.body.id, etat: "approuvee" }]);
    expect((await admin.session.post(`/studio05/api/decisions/${t.body.id}`).send({ etat: "approuvee", motif: null })).status).toBe(409);
    const k5 = await a.client.get(`${base}/${t.body.id}/k5`);
    expect(k5.status).toBe(200);
    expect(k5.body.contenu).toMatchObject({ decision: "s05-" + t.body.id, dossier: pa, projetStudio: pa, etudes: [{ ref: { projet: pa, variante: pid, revision: "1" } }] });
    expect(k5.body.contenu.conclusions).toHaveLength(1);
    // ASP-L14b2 : une étude transmise ne s'archive pas (aligné sur Studio 06, ECO-L08b-4).
    const archive = await a.client.post(`${etudes}/${id}/archive`).send({ expectedRevision: 1 });
    expect([archive.status, archive.body.error]).toEqual([422, "transmission_approved"]);

    // Une source retirée après l'approbation : le K5 n'est plus servi. La décision reste approuvée, et l'auteur en lit la
    // raison ; rien n'est retiré en silence, et tout revient avec la source.
    await droits(false);
    expect((await a.client.get(`${base}/${t.body.id}/k5`)).status).toBe(409);
    expect((await a.client.get(base)).body).toMatchObject({ suspendue: "source_reference_unavailable", transmissions: [{ id: t.body.id, etat: "approuvee" }] });
    expect((await admin.session.get(`/studio05/api/decisions/${t.body.id}`)).body).toMatchObject({ etat: "approuvee", referencesCourantes: "source_reference_unavailable" });
    await droits(true);
    expect((await a.client.get(base)).body).toMatchObject({ suspendue: null, transmissions: [{ id: t.body.id, etat: "approuvee" }] });

    // Un retrait sans motif est refusé par le serveur, et rien ne change.
    const muet = await admin.session.post(`/studio05/api/decisions/${t.body.id}`).send({ etat: "retiree", motif: null });
    expect([muet.status, muet.body.error]).toEqual([422, "reason_required"]);
    expect((await admin.session.get(`/studio05/api/decisions/${t.body.id}`)).body.etat).toBe("approuvee");
    const retrait = await admin.session.post(`/studio05/api/decisions/${t.body.id}`).send({ etat: "retiree", motif: "Retirée." });
    expect(retrait.status).toBe(200);
    // Le journal dit qu'elle avait été approuvée : c'est un retrait, pas un refus.
    expect((await admin.session.get(`/studio05/api/decisions/${t.body.id}`)).body).toMatchObject({ etat: "retiree", dejaApprouvee: true });
    expect((await a.client.get(`${base}/${t.body.id}/k5`)).status).toBe(409);
    // Retirée : l'étude s'archive.
    expect((await a.client.post(`${etudes}/${id}/archive`).send({ expectedRevision: 1 })).status).toBe(204);
    // Le contenu d'une décision ne change jamais en base.
    await expect(pool.query("UPDATE studio05_decisions_k5 SET conclusions = '[]' WHERE id = $1", [t.body.id])).rejects.toThrow();
    const traces = await pool.query("SELECT actor_id, metadata->>'apres' AS apres FROM admin.audit_log WHERE action = 'studio05.transmission.decided' AND actor_id = $1 ORDER BY id", [admin.id]);
    expect(traces.rows).toEqual([{ actor_id: admin.id, apres: "approuvee" }, { actor_id: admin.id, apres: "retiree" }]);
  });

  it("atteste la limite d'emprise quand l'approbateur peut lire son document, et la fait tomber si elle, lui ou l'approbation change", async () => {
    const a = await compte("x229-auteur");
    const pa = await projet(a.client, "P.229");
    const deposer = async (nom: string, texte: string) => {
      const r = await a.client.post(`/projects/${pa}/steps/1/files`).set("X-File-Name", encodeURIComponent(nom)).set("Content-Type", "application/octet-stream").send(Buffer.from(texte));
      expect(r.status).toBe(201);
      return String(r.body.file.id);
    };
    const id = await etude(a.client, "Étude avec limite");
    const saisie = (fichier: string, valeurM2 = 450) => ({ valeurM2, fichier, reference: "Article 7", dateDocument: "2026-03-01" });
    let revision = 1;
    const enregistrer = async (corps: object, statut = 200) => {
      const r = await a.client.put(`${etudes}/${id}`).send({ requestId: randomUUID(), expectedRevision: revision, configuration: configuration("Étude avec limite"), sources: [], ...corps });
      expect(r.status, JSON.stringify(r.body)).toBe(statut);
      if (statut === 200) revision = r.body.revision;
      return r.body;
    };
    const lue = async () => (await a.client.get(`${etudes}/${id}/versions/${revision}/limite-emprise`)).body;
    const duProjet = async (client = a.client) => (await client.get(`/projects/${pa}/limite-emprise`)).body;

    // Sans projet, aucun document : refus, et aucune limite prise dans la configuration reçue.
    const fichier = await deposer("Règlement fictif.pdf", "contenu fictif 1");
    expect((await enregistrer({ limiteEmprise: saisie(fichier) }, 422)).error).toBe("limit_document_unavailable");
    expect(await lue()).toMatchObject({ rattachee: false, etat: "vide" });
    expect((await a.client.put(`${etudes}/${id}/rattachement`).send({ projectId: pa })).status).toBe(200);
    expect((await enregistrer({ limiteEmprise: saisie(randomUUID()) }, 422)).error).toBe("limit_document_unavailable");
    const glissee = { ...configuration("Étude avec limite"), limiteEmprise: { format: "studio05.limite-emprise/1", valeurM2: 9, document: { nom: "x", empreinte: "a".repeat(64) }, reference: "x", dateDocument: null } };
    await enregistrer({ configuration: glissee });
    expect((await lue()).etat).toBe("vide");

    await enregistrer({ limiteEmprise: saisie(fichier) });
    expect(await lue()).toMatchObject({ lisible: true, etat: "declaree", motif: null, limite: { valeurM2: 450, fichier, documentNom: "Règlement fictif.pdf", reference: "Article 7", dateDocument: "2026-03-01" } });
    // Un enregistrement qui n'en parle pas la garde ; le projet n'en sait rien tant qu'elle n'est pas proposée.
    await enregistrer({});
    expect((await lue()).limite.valeurM2).toBe(450);
    expect(await duProjet()).toEqual({ etat: "aucune", limite: null, precedente: null });

    const proposer = async () => {
      const pub = await a.client.post(`${etudes}/${id}/publications`).send(demande(revision));
      expect(pub.status).toBe(201);
      const t = await a.client.post(`${etudes}/${id}/publications/${pub.body.id}/transmissions`).send({ requestId: randomUUID(), conclusion: false });
      expect(t.status).toBe(201);
      return { publication: String(pub.body.id), demande: String(t.body.id) };
    };
    const admin = await administrateur("x229-admin");
    const detail = async (d: string) => (await admin.session.get(`/studio05/api/decisions/${d}`)).body.limite;
    const trancher = async (d: string, etat: string) =>
      expect((await admin.session.post(`/studio05/api/decisions/${d}`).send({ etat, motif: etat === "retiree" ? "Motif de recette." : null })).status).toBe(200);

    // Approbateur qui ne peut pas ouvrir le document : ni limite ni document servis, l'approbation passe sans attester.
    const p1 = await proposer();
    expect(await duProjet()).toEqual({ etat: "declaree", limite: null, precedente: null });
    expect(await detail(p1.demande)).toEqual({ etat: "masquee", attestee: false, reprenable: false, detail: null });
    await partagerEnBase(pa, admin.id, "lecteur", { canExport: false });
    expect(await detail(p1.demande)).toEqual({ etat: "masquee", attestee: false, reprenable: false, detail: null });
    await trancher(p1.demande, "approuvee");
    expect([(await lue()).etat, (await duProjet()).etat]).toEqual(["declaree", "declaree"]);
    // L'attestation ne s'ajoute pas après coup.
    await expect(pool.query("UPDATE studio05_decisions_k5 SET limite_document_lue = $2 WHERE id = $1", [p1.demande, "a".repeat(64)])).rejects.toThrow();

    // Limite et document lisibles dans la même demande : l'approbation atteste.
    await exportAccordeEnBase(pa, admin.id, true);
    const p2 = await proposer();
    expect(await detail(p2.demande)).toMatchObject({ etat: "document-present", attestee: false, detail: { valeurM2: 450, documentNom: "Règlement fictif.pdf", reference: "Article 7", fichier: { id: fichier, etape: 1 } } });
    await trancher(p2.demande, "approuvee");
    expect((await detail(p2.demande)).attestee).toBe(true);
    expect((await lue()).etat).toBe("attestee");
    const retenue = { etat: "attestee", limite: { valeurM2: 450, documentNom: "Règlement fictif.pdf", reference: "Article 7", etudeNom: "Étude avec limite", publication: p2.publication } };
    expect(await duProjet()).toMatchObject(retenue);
    expect(await duProjet(admin.session)).toMatchObject(retenue);
    // Sans le droit d'export, le document n'est pas nommé ; la valeur, la page et la date restent.
    await exportAccordeEnBase(pa, admin.id, false);
    expect(await duProjet(admin.session)).toMatchObject({ ...retenue, limite: { ...retenue.limite, documentNom: "Nom non montré", dateDocument: "2026-03-01" } });
    await exportAccordeEnBase(pa, admin.id, true);
    expect(await duProjet(admin.session)).toMatchObject(retenue);

    // La limite change dans l'étude, puis revient.
    await enregistrer({ limiteEmprise: saisie(fichier, 500) });
    expect([await lue(), await duProjet()]).toMatchObject([{ etat: "tombee", motif: "limite" }, { etat: "modifiee", limite: null }]);
    await enregistrer({ limiteEmprise: saisie(fichier) });
    expect((await duProjet()).etat).toBe("attestee");

    // Le document quitte le projet ; le même contenu, déposé de nouveau, est reconnu ; un autre contenu ne l'est pas.
    expect((await a.client.delete(`/projects/${pa}/steps/1/files/${fichier}`)).status).toBe(204);
    await deposer("Règlement fictif.pdf", "contenu fictif 2");
    expect([await lue(), await duProjet()]).toMatchObject([{ etat: "tombee", motif: "document", limite: { fichier: null } }, { etat: "modifiee", limite: null }]);
    await deposer("Même règlement.pdf", "contenu fictif 1");
    expect([(await lue()).etat, (await duProjet()).etat]).toEqual(["attestee", "attestee"]);

    // Une étude plus récente, approuvée sans limite, ne l'efface pas.
    const sans = await etude(a.client, "Étude sans limite");
    expect((await a.client.put(`${etudes}/${sans}/rattachement`).send({ projectId: pa })).status).toBe(200);
    const pub = await a.client.post(`${etudes}/${sans}/publications`).send(demande(1));
    const t = await a.client.post(`${etudes}/${sans}/publications/${pub.body.id}/transmissions`).send({ requestId: randomUUID(), conclusion: false });
    expect(await detail(String(t.body.id))).toBeNull();
    await trancher(String(t.body.id), "approuvee");
    expect(await duProjet()).toMatchObject(retenue);

    // Une approbation plus récente la remplace. Retirée, elle ne laisse rien : la précédente est nommée, jamais reprise d'elle-même.
    const p3 = await proposer();
    await trancher(p3.demande, "approuvee");
    expect((await duProjet()).limite.publication).toBe(p3.publication);
    const reprendre = (d: string) => admin.session.post(`/studio05/api/decisions/${d}/limite`).send({});
    expect((await reprendre(p2.demande)).body.error).toBe("limit_not_renewable");
    await trancher(p3.demande, "retiree");
    expect(await duProjet()).toMatchObject({ etat: "retiree", limite: null, precedente: { etudeNom: "Étude avec limite", publication: p2.publication, reprenable: true } });
    expect((await detail(p2.demande)).reprenable).toBe(true);
    // La date ne recule pas et ne se pose pas sans approbation ; le document lu ne change pas.
    await expect(pool.query("UPDATE studio05_decisions_k5 SET limite_attestee_le = limite_attestee_le - interval '1 day' WHERE id = $1", [p2.demande])).rejects.toThrow();
    expect((await reprendre(p3.demande)).status).toBe(409);
    expect((await reprendre(p2.demande)).status).toBe(200);
    expect(await duProjet()).toMatchObject(retenue);
    expect((await reprendre(p2.demande)).status).toBe(409);

    // L'approbation est retirée : l'attestation tombe, avec sa raison.
    await trancher(p2.demande, "retiree");
    await trancher(p1.demande, "retiree");
    expect([await lue(), await duProjet()]).toMatchObject([{ etat: "tombee", motif: "approbation" }, { etat: "retiree", limite: null }]);
  });

  it("exige la consultation et l'export de chaque source, version de l'espace personnel comprise, comme Studio 06", async () => {
    const a = await compte("asp-l14c-personnel");
    const source = await versionPersonnelle(a.id, { consultation: "inconnu", export: "autorise" });
    const { id, pid, base } = await publicationRattachee(a, "P.156", [source]);
    // L'auteur relit sa publication (export seul) ; il ne la transmet pas à d'autres.
    expect((await a.client.get(`${etudes}/${id}/publications/${pid}`)).status).toBe(200);
    const t = await a.client.post(base).send({ requestId: randomUUID(), conclusion: true });
    expect([t.status, t.body.error]).toEqual([422, "source_reference_unavailable"]);
    expect((await a.client.get(base)).body).toEqual({ suspendue: null, transmissions: [] });
  });

  const recevoir = (dossier: string, utilisateur: string, ecriture = false) => db.transaction(
    (tx) => validationsPortfolio(tx, autoritePortfolioStudio05, { dossier, projetStudio: dossier, utilisateur }),
    ecriture ? { isolationLevel: "read committed" } : { isolationLevel: "repeatable read", accessMode: "read only" },
  );

  it("E90 : montre la forme de la zone d'étude au choix de l'auteur, sans coordonnée, aux seuls comptes qui exportent ; le retrait l'efface", async () => {
    const a = await compte("e90-auteur");
    const pa = await projet(a.client, "P.190");
    const { site, zone } = await siteEtZone(a.client, "Zone à forme");
    const cree = await a.client.post(etudes).send({
      creationId: randomUUID(), configuration: configuration("Étude à forme"), selectionContexte: { site, zones: [{ role: "zone-etude", zone }] },
    });
    const id = String(cree.body.id);
    const base = `${etudes}/${id}/publications`;
    expect((await a.client.put(`${etudes}/${id}/rattachement`).send({ projectId: pa })).status).toBe(200);
    const { forme } = (await a.client.get(`${etudes}/${id}/apercu-publication/1`)).body;
    // 0,01 degré de côté : environ 1,1 km, en mètres depuis le centre ; aucune coordonnée.
    const points = (forme as [number, number][][][]).flat(2);
    expect(points.length).toBeGreaterThanOrEqual(5);
    for (const [x, y] of points) { expect(Math.abs(Math.abs(x) - 556)).toBeLessThan(3); expect(Math.abs(Math.abs(y) - 553)).toBeLessThan(3); }

    // Décochée, puis cochée : même rapport, même empreinte ; la forme est à part.
    const sans = await a.client.post(base).send(demande(1));
    const envoi = { ...demande(1), forme: true };
    const pub = await a.client.post(base).send(envoi);
    expect([sans.status, pub.status]).toEqual([201, 201]);
    expect(pub.body.empreinte).toBe(sans.body.empreinte);
    expect((await a.client.post(base).send(envoi)).status).toBe(200);
    expect((await a.client.post(base).send({ ...envoi, forme: false })).status).toBe(409);
    const pid = String(pub.body.id);
    const etats = async () => (await a.client.get(base)).body.publications.map((p: { forme: unknown }) => p.forme);
    expect(await etats()).toEqual([{ etat: "montree" }, null]);
    expect((await a.client.get(`${base}/${sans.body.id}`)).body.forme).toBeNull();
    const lue = (await a.client.get(`${base}/${pid}`)).body;
    expect(lue.forme).toEqual(forme);
    // Le nom de la zone et celui de l'étude contiennent « forme » : ce sont les champs qui sont contrôlés, pas le mot.
    expect(lue.publication.rapport.zoneEtude).toEqual({ nom: "Zone à forme", surfaceM2: expect.any(Number) });
    expect(JSON.stringify(lue.publication)).not.toMatch(/"(forme|contour|contourMontre|coordinates)":/);

    // Portfolio du projet : la forme suit le droit d'export, relu à chaque lecture.
    const t = await a.client.post(`${base}/${pid}/transmissions`).send({ requestId: randomUUID(), conclusion: false });
    expect(t.status).toBe(201);
    const admin = await administrateur("e90-admin");
    expect((await admin.session.post(`/studio05/api/decisions/${t.body.id}`).send({ etat: "approuvee", motif: null })).status).toBe(200);
    await partagerEnBase(pa, admin.id, "lecteur", { canExport: false });
    const recue = async () => (await recevoir(pa, admin.id))[0];
    const sansDroit = await recue();
    expect(sansDroit).not.toHaveProperty("zoneEtude");
    expect(sansDroit?.zoneNonMontree).toBe(true);
    const rapportLu = async () => (await admin.session.get(`/studio05/api/decisions/${t.body.id}`)).body.publicationFigee.rapport;
    const masque = await rapportLu();
    expect(JSON.stringify(masque)).not.toContain("Zone à forme");
    expect(masque.limites.obligatoires).toContainEqual({ code: "zone-non-montree", texte: "Zone d’étude non montrée" });
    expect(JSON.stringify((await admin.session.get(`/projects/${pa}/portfolio/validations`)).body)).not.toContain("contourMontre");
    await exportAccordeEnBase(pa, admin.id, true);
    const avecDroit = await recue();
    expect(avecDroit?.zoneEtude?.nom).toBe("Zone à forme");
    expect(avecDroit).not.toHaveProperty("zoneNonMontree");
    expect(avecDroit?.zoneEtude?.contourMontre).toEqual(forme);
    expect((await rapportLu()).zoneEtude).toEqual(lue.publication.rapport.zoneEtude);
    expect(avecDroit?.ref.sha256).toBe(sansDroit?.ref.sha256);

    // Le contour ne se change pas ; seul l'auteur le retire, une fois, et il disparaît de la base.
    await expect(pool.query("UPDATE studio05_publications_formes SET contour = '[]' WHERE publication_id = $1", [pid])).rejects.toThrow();
    await expect(pool.query("DELETE FROM studio05_publications_formes WHERE publication_id = $1", [pid])).rejects.toThrow();
    expect((await admin.session.delete(`${base}/${pid}/forme`)).status).toBe(404);
    expect((await a.client.delete(`${base}/${sans.body.id}/forme`)).status).toBe(404);
    const retrait = await a.client.delete(`${base}/${pid}/forme`);
    expect(retrait.status).toBe(200);
    expect((await a.client.delete(`${base}/${pid}/forme`)).body).toEqual(retrait.body);
    expect((await pool.query("SELECT contour FROM studio05_publications_formes WHERE publication_id = $1", [pid])).rows).toEqual([{ contour: null }]);
    expect(await etats()).toEqual([{ etat: "retiree", retireeLe: retrait.body.retireeLe }, null]);
    const apres = (await a.client.get(`${base}/${pid}`)).body;
    expect(apres.forme).toBeNull();
    expect(apres.publication).toEqual(lue.publication);
    expect((await recue())?.zoneEtude).not.toHaveProperty("contourMontre");

    // Publication qui désigne une zone sans figer son nom ni sa surface : non montrée, même avec le droit d'export.
    const { zoneEtude: _figee, ...reste } = lue.publication.rapport;
    const ancien = { ...reste, contexteSite: { format: "fadi.site-context/1", site, transformations: [], perimetres: [{ role: "zone-etude", geometrie: zone,
      repere: { type: "geographic", crs: "OGC:CRS84" }, surfaceDeclaree: null, surfaceMesuree: { m2: 1234.5, source: zone } }] } } as unknown as RapportSite;
    const { rows: [inseree] } = await pool.query<{ id: string }>(
      "INSERT INTO studio05_publications (etude_id, revision, projet_id, requete_id, empreinte, rapport) VALUES ($1, 1, $2, $3, $4, $5::jsonb) RETURNING id",
      [id, pa, randomUUID(), createHash("sha256").update(contenuCanoniqueSite(ancien)).digest("hex"), JSON.stringify(ancien)]);
    const ta = await a.client.post(`${base}/${inseree!.id}/transmissions`).send({ requestId: randomUUID(), conclusion: false });
    expect(ta.status).toBe(201);
    expect((await admin.session.post(`/studio05/api/decisions/${ta.body.id}`).send({ etat: "approuvee", motif: null })).status).toBe(200);
    for (const canExport of [true, false]) {
      await exportAccordeEnBase(pa, admin.id, canExport);
      const lus = [(await recevoir(pa, admin.id)).find((e) => e.ref.decision === `s05-${ta.body.id}`),
        (await admin.session.get(`/studio05/api/decisions/${ta.body.id}`)).body.publicationFigee];
      expect(lus[0]).toMatchObject({ zoneNonMontree: true });
      expect(lus[1].rapport.limites.obligatoires).toContainEqual({ code: "zone-non-montree", texte: "Zone d’étude non montrée" });
      expect(JSON.stringify(lus)).not.toMatch(/"zoneEtude"|\b1234\b|"surfaceMesuree"/);
      expect(JSON.stringify(lus)).not.toContain(JSON.stringify(zone));
    }
    expect((await a.client.get(`${base}/${inseree!.id}`)).body.publication.rapport.contexteSite).toEqual(ancien.contexteSite);
    // Le journal dit le geste, jamais le contour.
    const traces = await pool.query("SELECT action, metadata FROM admin.audit_log WHERE actor_id = $1 AND action IN ('studio05.publication.created', 'studio05.publication.shape_withdrawn') ORDER BY id", [a.id]);
    expect(traces.rows).toHaveLength(3);
    expect(traces.rows[2]).toEqual({ action: "studio05.publication.shape_withdrawn", metadata: { etude: id, publication: pid } });
  });

  it("fait recevoir par le Portfolio la seule publication approuvée, sous les droits courants, jusqu'au retrait (ASP-L14d)", async () => {
    const a = await compte("asp-l14d-auteur");
    const tiers = await compte("asp-l14d-tiers");
    const source = await versionDeRecette(true);
    const { pa, id, pid, base } = await publicationRattachee(a, "P.154", [source]);
    const t = await a.client.post(base).send({ requestId: randomUUID(), conclusion: true });
    expect(t.status).toBe(201);
    // Avant décision : rien n'est reçu.
    expect(await recevoir(pa, a.id)).toEqual([]);
    const admin = await administrateur("asp-l14d-admin");
    expect((await admin.session.post(`/studio05/api/decisions/${t.body.id}`).send({ etat: "approuvee", motif: null })).status).toBe(200);

    const recus = await recevoir(pa, a.id);
    expect(recus).toEqual([{
      ref: { famille: "k5", decision: "s05-" + t.body.id, sha256: expect.stringMatching(/^[a-f0-9]{64}$/) },
      titre: "Étude P.154", revision: "1", chemin: null, conclusions: ["Conclusion de recette."],
    }]);
    // Même résultat en transaction d'écriture (décision verrouillée en partage).
    expect(await recevoir(pa, a.id, true)).toEqual(recus);
    // ASP-L14e : composée avec une autre part K5 (identifiants numériques, comme Studio 06), l'autorité 05 sert la même
    // réception ; l'identité de l'autre part, qu'elle ne qualifie pas, n'ajoute rien.
    const autre: AutoritePortfolio = {
      familles: ["k5"], identifiants: async () => [{ famille: "k5", decision: "99" }],
      decision: async () => null, droits: async () => null, source: async () => null,
    };
    const composite = composerAutoritesPortfolio([
      { autorite: autoritePortfolioStudio05, possede: possedeStudio05 }, { autorite: autre, possede: possedeStudio06 },
    ]);
    for (const ecriture of [false, true]) {
      expect(await db.transaction((tx) => validationsPortfolio(tx, composite, { dossier: pa, projetStudio: pa, utilisateur: a.id }),
        ecriture ? { isolationLevel: "read committed" } : { isolationLevel: "repeatable read", accessMode: "read only" })).toEqual(recus);
    }
    // Un compte qui ne lit pas le projet ne reçoit rien ; ni un autre dossier.
    expect(await recevoir(pa, tiers.id)).toEqual([]);
    expect(await recevoir("autre-projet", a.id)).toEqual([]);
    // Une source retirée de l'export : plus rien n'est reçu (QA-28).
    await sourceSuspendue(source.id, true);
    expect(await recevoir(pa, a.id)).toEqual([]);
    await sourceSuspendue(source.id, false);
    expect(await recevoir(pa, a.id)).toEqual(recus);
    // Une révision postérieure de l'étude ne change pas ce qui est reçu (QA-27).
    const config = { ...configuration("Étude modifiée"), references: [{ id: source.id, titre: "Source " + source.id, empreinte: source.revision }] };
    expect((await a.client.put(`${etudes}/${id}`).send({ requestId: randomUUID(), expectedRevision: 1, configuration: config, sources: [source] })).status).toBe(200);
    expect(await recevoir(pa, a.id)).toEqual(recus);
    expect(recus[0]!.revision).toBe("1");
    expect(pid).toMatch(/^[1-9]\d*$/);
    // Retrait : plus rien n'est reçu.
    expect((await admin.session.post(`/studio05/api/decisions/${t.body.id}`).send({ etat: "retiree", motif: "Retirée." })).status).toBe(200);
    expect(await recevoir(pa, a.id)).toEqual([]);
  });

  /**
   * GDE-L12c-r1 : diagramme GeoData publié par l'auteur, sur une couche d'une source commune, dans sa zone
   * (même montage que les scénarios GeoData des diagrammes).
   */
  async function diagrammePublie(a: { client: Client; id: string }) {
    const espace = await espacePersonnel(a.id);
    const zoneId = randomUUID(), source = "gde-l12c-" + randomUUID(), versionId = source + "-v1", coucheId = randomUUID();
    sourcesDeRecette.add(source);
    await pool.query(`INSERT INTO geodata_zones(id, espace_id, nature, nom, provenance, geom)
      VALUES ($1, $2, 'zone', 'Zone de recette', 'dessin', ST_MakeEnvelope(0, 0, 0.01, 0.01, 4326))`, [zoneId, espace.id]);
    await pool.query(`INSERT INTO geodata_sources(id, cle, titre, producteur, theme, couverture)
      VALUES ($1, $1, 'Essai', 'Essai', 'Essai', 'Essai')`, [source]);
    await pool.query(`INSERT INTO geodata_versions(id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, etat, qualification)
      VALUES ($1, $2, 'Essai', $3, 'Essai', 'Essai', $4, 'CRS84', 'preparation', 'qualifiee')`,
    [versionId, source, "e".repeat(64), DROITS_IMPORT_PERSONNEL]);
    await pool.query(`INSERT INTO geodata_couches(id, version_id, titre, type_geometrie, nombre_objets)
      VALUES ($1, $2, 'Essai', 'point', 1)`, [coucheId, versionId]);
    await pool.query("INSERT INTO geodata_objets(couche_id, code, geom) VALUES ($1, 'L12C', ST_GeomFromText('POINT(0 0)', 4326))", [coucheId]);
    await pool.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = now() WHERE id = $1", [versionId]);
    const carte = { ...COMPOSITION_INITIALE, couches: [{ coucheId, versionId, style: { mode: "categories" }, visible: false, opacite: 1, filtre: null }] };
    const brouillon = await a.client.post("/geodata/api/diagrammes").send({
      zoneId, revisionZone: 1, nom: "Diagramme de recette", mode: "cercle", carte,
      traces: ["contour", "sommets"].map((type) => ({ type, visible: true, opacite: 1 })),
    });
    expect(brouillon.status).toBe(200);
    expect((await a.client.post(`/geodata/api/diagrammes/${brouillon.body.id}/publier`).send({ attendue: 1 })).status).toBe(200);
    const publies = await a.client.get(`/geodata/api/diagrammes/publies?zoneId=${zoneId}`);
    return { zoneId, versionId, reference: ReferenceDiagrammeEtudeSchema.parse(publies.body.publies[0].reference) };
  }

  it("contrôle le diagramme cité à la proposition, à l'approbation et à chaque lecture de la décision (GDE-L12c-r1)", async () => {
    const a = await compte("gde-l12c-auteur");
    const { zoneId, versionId, reference } = await diagrammePublie(a);
    const pa = await projet(a.client, "P.156");
    const recit = [{ format: "studio05-recit/2", id: "c-diagramme", titre: "Plan", legende: "Texte de l'auteur.",
      mode: "Territorial / SIG", vue: "Plan 2D", reference: { genre: "diagramme", diagramme: reference } }];
    const cree = await a.client.post(etudes).send({ creationId: randomUUID(), configuration: { ...configuration("Étude P.156"), recit }, sources: [] });
    expect(cree.status).toBe(201);
    const id = String(cree.body.id);
    expect((await a.client.put(`${etudes}/${id}/rattachement`).send({ projectId: pa })).status).toBe(200);
    const pub = await a.client.post(`${etudes}/${id}/publications`).send(demande(1));
    expect(pub.status).toBe(201);
    const base = `${etudes}/${id}/publications/${pub.body.id}/transmissions`;
    // La forme de la zone change (R1-063 : un renommage seul ne compte pas).
    const zone = (pas: number) => pool.query("UPDATE geodata_zones SET geom = ST_Translate(geom, 0.001 * $2, 0), revision = revision + $2::int WHERE id = $1", [zoneId, pas]);
    const prix = (fiche: boolean) => fiche
      ? sourceSuspendue(versionId, true)
      : pool.query("DELETE FROM geodata_prix_sources WHERE cle = $1", [versionId.replace(/-v1$/, "")]);

    // Lecture de la publication par l'auteur (relecture E-27 de L12c-r1, P2) : 200, puis 422 quand la zone du diagramme
    // cité a changé, puis 200 quand elle est revenue. Rouge sans droitsCourantsPublication05 sur cette route.
    const lirePublication = () => a.client.get(`${etudes}/${id}/publications/${pub.body.id}`);
    expect((await lirePublication()).status).toBe(200);

    // Proposition : zone changée depuis la publication, refus ; zone revenue, proposition acceptée.
    await zone(1);
    const illisible = await lirePublication();
    expect([illisible.status, illisible.body.error]).toEqual([422, "recit_reference_unavailable"]);
    const refusee = await a.client.post(base).send({ requestId: randomUUID(), conclusion: false });
    expect([refusee.status, refusee.body.error]).toEqual([422, "recit_reference_unavailable"]);
    await zone(-1);
    expect((await lirePublication()).status).toBe(200);
    const t = await a.client.post(base).send({ requestId: randomUUID(), conclusion: false });
    expect(t.status).toBe(201);

    // Lecture de la décision par l'administrateur, puis approbation, sous le même contrôle.
    const admin = await administrateur("gde-l12c-admin");
    const detail = () => admin.session.get(`/studio05/api/decisions/${t.body.id}`);
    expect((await detail()).body.referencesCourantes).toBe("lisibles");
    await prix(true);
    expect((await detail()).body.referencesCourantes).toBe("recit_reference_unavailable");
    const bloquee = await admin.session.post(`/studio05/api/decisions/${t.body.id}`).send({ etat: "approuvee", motif: null });
    expect([bloquee.status, bloquee.body.error]).toEqual([422, "recit_reference_unavailable"]);
    await prix(false);
    expect((await admin.session.post(`/studio05/api/decisions/${t.body.id}`).send({ etat: "approuvee", motif: null })).status).toBe(200);

    // E66 : la zone est dans l'espace personnel de l'auteur : aucun membre ne lit son identifiant. L'étude n'a pas de zone
    // d'étude, seul son diagramme en désigne une : sans nom ni surface figés, elle reste non montrée, avec ou sans export.
    for (const canExport of [false, true]) {
      if (canExport) await exportAccordeEnBase(pa, admin.id, true); else await partagerEnBase(pa, admin.id, "lecteur", { canExport });
      const lu = (await detail()).body.publicationFigee;
      expect(JSON.stringify(lu)).not.toContain(zoneId);
      expect(lu.rapport.recit[0].reference).toEqual({ genre: "diagramme", reserve: "auteur" });
      expect(JSON.stringify(lu)).not.toContain(reference.id);
      expect(lu.rapport).not.toHaveProperty("zoneEtude");
      expect(lu.rapport.limites.obligatoires).toContainEqual({ code: "zone-non-montree", texte: "Zone d’étude non montrée" });
    }
    expect((await lirePublication()).body.publication.rapport.recit[0].reference.diagramme.zone).toEqual(reference.zone);

    // Après approbation : K5 et Portfolio relisent le diagramme (droitsK5Studio05) à chaque lecture.
    const k5 = () => a.client.get(`${base}/${t.body.id}/k5`);
    expect((await k5()).status).toBe(200);
    const recus = await recevoir(pa, a.id);
    expect(recus).toMatchObject([{ titre: "Étude P.156", diagrammes: [{ id: reference.id, zoneId: reference.zone.id, revision: reference.revision, zoneRevision: 1 }] }]);
    // E66 : le même élément, sans identifiant, pour un autre membre du projet.
    expect((await recevoir(pa, admin.id)).map((e) => e.diagrammes)).toEqual([[{ reserve: "auteur" }]]);
    const refuse = async () => {
      expect((await k5()).status).toBe(409);
      expect(await recevoir(pa, a.id)).toEqual([]);
      expect((await detail()).body.referencesCourantes).toBe("recit_reference_unavailable");
    };
    // Zone changée.
    await zone(1);
    await refuse();
    await zone(-1);
    expect(await recevoir(pa, a.id)).toEqual(recus);
    // R1-063 : zone renommée depuis GeoData après l'approbation. Sa révision monte, sa forme reste : rien n'est retiré.
    const renommee = await a.client.put(`/geodata/api/zones/${zoneId}`).send({ revisionAttendue: 1, nom: "Zone renommée" });
    expect([renommee.status, renommee.body.revision]).toEqual([200, 2]);
    expect(await recevoir(pa, a.id)).toEqual(recus);
    expect((await k5()).status).toBe(200);
    expect((await detail()).body.referencesCourantes).toBe("lisibles");
    expect((await lirePublication()).status).toBe(200);
    // Couche d'une source suspendue.
    await prix(true);
    await refuse();
    await prix(false);
    expect((await k5()).status).toBe(200);
    // Révision de la couche retirée : définitif.
    await pool.query("UPDATE geodata_versions SET etat = 'retiree', motif_retrait = 'GDE-L12c-r1' WHERE id = $1", [versionId]);
    await refuse();
  });

  it("refuse qu'un administrateur tranche sa propre proposition", async () => {
    const admin = await administrateur("asp-l14c-admin-auteur");
    const { base } = await publicationRattachee({ client: admin.session }, "P.153");
    const t = await admin.session.post(base).send({ requestId: randomUUID(), conclusion: false });
    expect(t.status).toBe(201);
    const refus = await admin.session.post(`/studio05/api/decisions/${t.body.id}`).send({ etat: "approuvee", motif: null });
    expect([refus.status, refus.body.error]).toEqual([422, "four_eyes"]);
    expect((await admin.session.get("/studio05/api/decisions")).body.decisions).toMatchObject([{ id: t.body.id, propre: true }]);
    // La base tient aussi la règle.
    await expect(pool.query("UPDATE studio05_decisions_k5 SET etat = 'approuvee', decide_par = demandeur_id, decide_le = now() WHERE id = $1", [t.body.id])).rejects.toThrow();
  });
});
