import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { contenuCanonique, FORMAT_ETUDE_ECONOMIQUE, type EtudeEconomique, type RapportEconomique } from "@parcours/domain-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { transaction } from "../lib/geodata/acces.js";
import { inscrire } from "../test-helpers/inscription.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { empreinteSha256 } from "./analyse-economique-publications.js";

const app = createApp();
const etudes = "/studio06/api/etudes";

// Fixtures synthétiques du registre GeoData (ECO-A17, publications) : aucune donnée réelle.
const SOURCE = "gdsrc_studio06_publication";
const V1 = "gdver_studio06_pub_v1";
const V2 = "gdver_studio06_pub_v2";
const C1 = "gdcouche_studio06_pub_v1";
const C2 = "gdcouche_studio06_pub_v2";

async function nettoyer() {
  await pool.query("DELETE FROM geodata_source_retenues");
  await pool.query("DELETE FROM geodata_couches WHERE id = ANY($1)", [[C1, C2]]);
  await pool.query("DELETE FROM geodata_versions WHERE source_id = $1", [SOURCE]);
  await pool.query("DELETE FROM geodata_sources WHERE id = $1", [SOURCE]);
}

async function version(id: string, coucheId: string, droits: Record<string, string>) {
  await transaction(async (client) => {
    await client.query(
      `INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture, espace_id)
        VALUES ($1, $1, 'Témoin ECO-A17', 'Producteur témoin', 'Témoin', 'Territoire témoin', NULL) ON CONFLICT (id) DO NOTHING`,
      [SOURCE],
    );
    await client.query(
      `INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, synthetique, espace_id, periode)
        VALUES ($1, $2, $1, encode(sha256(convert_to($1, 'UTF8')), 'hex'), 'Licence témoin', 'Attribution témoin', $3, 'EPSG:4326', true, NULL, '2026')`,
      [id, SOURCE, JSON.stringify(droits)],
    );
    await client.query("INSERT INTO geodata_couches (id, version_id, titre, type_geometrie) VALUES ($1, $2, $3, 'polygone')", [coucheId, id, "Couche " + id]);
    await client.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = '2026-12-01T00:00:00Z' WHERE id = $1", [id]);
  });
  const [{ empreinte }] = (await pool.query<{ empreinte: string }>("SELECT empreinte FROM geodata_versions WHERE id = $1", [id])).rows as [{ empreinte: string }];
  return empreinte;
}

beforeEach(async () => {
  await resetTestDatabase(pool, ["users", "sessions", "projects"]);
  await nettoyer();
});

afterAll(async () => {
  try {
    await resetTestDatabase(pool, ["users", "sessions", "projects"]);
    await nettoyer();
  } finally {
    await pool.end();
  }
});

async function compte(nom: string) {
  const client = request.agent(app);
  expect((await inscrire(client, nom + "@example.com", "correct-horse-battery")).status).toBe(201);
  return client;
}

// Document de recette : aucune valeur réelle, devise de test ISO « XTS ».
const hyp = (valeur: number, unite: string) => ({ etat: "hypothese", valeur, unite, justification: "Valeur de test", auteur: "valeur-recue" });
function etude(prix: number, sources: EtudeEconomique["sources"] = []): EtudeEconomique {
  return {
    format: FORMAT_ETUDE_ECONOMIQUE, question: "Publier une étude de recette", responsable: "valeur-recue", perimetre: "Recette", usage: null,
    rattachement: { type: "autonome" },
    conventions: { devise: "XTS", dateReference: "2026-12-21", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: null, horizon: null },
    sources,
    scenarios: [{
      id: "A", nom: "A", revision: 1, programme: null, hypotheses: [],
      postes: [{ id: "p1", libelle: "Poste", categorie: "investissement", couverture: { relation: "autonome" },
        valorisation: { mode: "unitaire", quantite: hyp(2, "m2"), prixUnitaire: hyp(prix, "XTS/m2") } }],
    }],
  } as EtudeEconomique;
}
const demande = (revision: number, extra: Record<string, unknown> = {}) => ({
  requestId: randomUUID(), revision, scenarios: ["A"], comparaison: null, conclusion: "Conclusion de recette.", limites: ["Prix de test"], ...extra,
});

describe("Studio 06 · publications figées (ECO-L08b, DB-3)", () => {
  it("publie une révision, calcule l'empreinte côté serveur, rejoue à l'identique et trace l'audit", async () => {
    const a = await compte("eco-l08-proprietaire");
    const b = await compte("eco-l08-autre-compte");
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude(3) });
    expect(cree.status).toBe(201);
    const chemin = `${etudes}/${cree.body.id}/publications`;
    expect((await request(app).post(chemin).send(demande(1))).status).toBe(401);

    const d = demande(1);
    const publiee = await a.post(chemin).send(d);
    expect(publiee.status).toBe(201);
    expect(publiee.headers["cache-control"]).toBe("private, no-store");
    expect(publiee.body).toMatchObject({ revision: 1, empreinte: expect.stringMatching(/^[a-f0-9]{64}$/) });
    expect((await a.post(chemin).send(d)).body).toEqual(publiee.body);
    expect((await a.post(chemin).send({ ...d, revision: 1, conclusion: "Autre" })).status).toBe(409);

    const lue = await a.get(`${chemin}/${publiee.body.id}`);
    expect(lue.status).toBe(200);
    const rapport = lue.body.publication.rapport as RapportEconomique;
    expect(empreinteSha256(contenuCanonique(rapport))).toBe(publiee.body.empreinte);
    expect(rapport.statuts).toMatchObject({ examen: "non-examine", diffusion: "non-diffuse" });
    expect(rapport.scenarios[0]!.resultat.valorisation.totaux.investissement).toBe(6);
    expect(lue.body.situation).toEqual({ etat: "a-jour" });
    expect(lue.body.publication.rattachement).toEqual({ type: "autonome" });

    expect((await b.get(chemin)).status).toBe(404);
    expect((await b.get(`${chemin}/${publiee.body.id}`)).status).toBe(404);
    expect((await b.post(chemin).send(demande(1))).status).toBe(404);

    // Le journal d'audit n'est pas vidé entre les fichiers de test : seules les lignes de cette étude comptent.
    const audits = (await pool.query("SELECT target_id, metadata FROM admin.audit_log WHERE action = 'studio06.publication.created' AND target_id = $1",
      [String(cree.body.id)])).rows;
    expect(audits).toEqual([{ target_id: String(cree.body.id), metadata: expect.objectContaining({ publication: publiee.body.id, revision: 1, empreinte: publiee.body.empreinte }) }]);
    expect(JSON.stringify(audits)).not.toContain("Conclusion de recette");

    await expect(pool.query("UPDATE studio06_publications SET empreinte = empreinte WHERE id = $1", [publiee.body.id])).rejects.toThrow();
    await expect(pool.query("DELETE FROM studio06_publications WHERE id = $1", [publiee.body.id])).rejects.toThrow();
  });

  it("garde la publication historique quand l'étude change (ECO-A18)", async () => {
    const a = await compte("eco-l08-revision");
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude(3) });
    const chemin = `${etudes}/${cree.body.id}/publications`;
    const p1 = await a.post(chemin).send(demande(1));
    expect((await a.put(`${etudes}/${cree.body.id}`).send({ requestId: randomUUID(), expectedRevision: 1, etude: etude(5) })).status).toBe(200);

    const ancienne = await a.get(`${chemin}/${p1.body.id}`);
    expect(ancienne.body.situation).toEqual({ etat: "revision-posterieure", scenariosModifies: ["A"], scenariosRetires: [] });
    expect(ancienne.body.publication.rapport.scenarios[0].resultat.valorisation.totaux.investissement).toBe(6);

    const p2 = await a.post(chemin).send(demande(2));
    expect(p2.status).toBe(201);
    expect(p2.body.empreinte).not.toBe(p1.body.empreinte);
    expect((await a.get(`${chemin}/${p2.body.id}`)).body.publication.rapport.scenarios[0].resultat.valorisation.totaux.investissement).toBe(10);
    expect((await a.get(chemin)).body.publications.map((p: { revision: number }) => p.revision)).toEqual([2, 1]);

    // Garde par ligne (relecture L08c, P3) : 0113 contrôle le nombre de clés, pas leur contenu.
    // Les copies gardent le scénario A, le rapport et l'empreinte de leur publication d'origine.
    const copierAvecCles = async (id: string, cles: unknown[]) => {
      const { rows } = await pool.query<{ id: string }>(
        `INSERT INTO studio06_publications (etude_id, revision, requete_id, empreinte, scenarios, cles, rapport)
         SELECT etude_id, revision, $2, empreinte, scenarios, $3::jsonb, rapport
           FROM studio06_publications WHERE id = $1 RETURNING id::text`,
        [id, randomUUID(), JSON.stringify(cles)],
      );
      expect(rows).toHaveLength(1);
      return rows[0]!.id;
    };
    const cleNulle = await copierAvecCles(p1.body.id, [null]);
    const objetVide = await copierAvecCles(p1.body.id, [{}]);
    const sansCle = await copierAvecCles(p2.body.id, [{ scenario: "A" }]);
    const liste = await a.get(chemin);
    expect(liste.status).toBe(200);
    // STU-365 : une comparaison impossible dit son motif.
    const illisible = { etat: "non-evaluee", motif: "publication-illisible" };
    expect(liste.body.publications.map((p: { id: string; revision: number; situation: unknown }) => [p.id, p.revision, p.situation])).toEqual([
      [sansCle, 2, illisible],
      [objetVide, 1, illisible],
      [cleNulle, 1, illisible],
      [p2.body.id, 2, { etat: "a-jour" }],
      [p1.body.id, 1, { etat: "revision-posterieure", scenariosModifies: ["A"], scenariosRetires: [] }],
    ]);
  });

  it("STU-365 : une publication illisible garde sa ligne et ne touche pas les autres ; refus d'ouverture dit", async () => {
    const a = await compte("eco-stu365");
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude(3) });
    const chemin = `${etudes}/${cree.body.id}/publications`;
    const bonne = await a.post(chemin).send(demande(1));
    // Copies de la publication, écrites en base : clés illisibles, puis clés et rapport illisibles.
    const copier = async (cles: string, change: string) => String((await pool.query(`
      INSERT INTO studio06_publications (etude_id, revision, requete_id, empreinte, scenarios, cles, rapport)
      SELECT etude_id, revision, $2, empreinte, scenarios, $3::jsonb, rapport || $4::jsonb FROM studio06_publications WHERE id = $1 RETURNING id`,
    [bonne.body.id, randomUUID(), cles, change])).rows[0].id);
    const sansCles = await copier('[{"scenario":"A"}]', "{}");
    const sansRapport = await copier("[null]", '{"question":"Texte changé en base"}');
    const liste = await a.get(chemin);
    expect(liste.status).toBe(200);
    expect(liste.body.publications.map((p: Record<string, unknown>) => [p["id"], p["situation"], p["refus"]])).toEqual([
      [sansRapport, { etat: "non-evaluee", motif: "publication-illisible" }, "rapport-illisible"],
      [sansCles, { etat: "non-evaluee", motif: "publication-illisible" }, null],
      [bonne.body.id, { etat: "a-jour" }, null],
    ]);
    // Le détail tient la promesse de la liste : la première ne s'ouvre pas, la deuxième s'ouvre (clés recalculées).
    expect((await a.get(`${chemin}/${sansRapport}`)).status).toBe(422);
    expect((await a.get(`${chemin}/${sansCles}`)).body.situation).toEqual({ etat: "a-jour" });

    // Étude actuelle illisible : les publications restent listées et la publication figée s'ouvre.
    await pool.query("INSERT INTO studio06_etudes_versions (etude_id, revision, requete_id, document) VALUES ($1, 2, $2, $3::jsonb)",
      [cree.body.id, randomUUID(), JSON.stringify({ format: FORMAT_ETUDE_ECONOMIQUE, sources: [], rattachement: { type: "autonome" } })]);
    await pool.query("UPDATE studio06_etudes SET revision = 2 WHERE id = $1", [cree.body.id]);
    const apres = (await a.get(chemin)).body.publications;
    expect(apres[2]).toMatchObject({ id: bonne.body.id, situation: { etat: "non-evaluee", motif: "etude-illisible" }, refus: null });
    const ouverte = await a.get(`${chemin}/${bonne.body.id}`);
    expect([ouverte.status, ouverte.body.situation]).toEqual([200, { etat: "non-evaluee", motif: "etude-illisible" }]);
  });

  it("refuse avec les codes du modèle et refuse une révision inconnue", async () => {
    const a = await compte("eco-l08-refus");
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude(3) });
    const chemin = `${etudes}/${cree.body.id}/publications`;
    const cas: [Record<string, unknown>, number, string][] = [
      [demande(1, { scenarios: ["Z"] }), 422, "scenario-inconnu"],
      [demande(1, { scenarios: ["A", "A"] }), 422, "scenario-en-double"],
      [demande(1, { comparaison: { reference: "A", compare: "B" } }), 422, "comparaison-hors-selection"],
      [demande(1, { conclusion: " " }), 422, "conclusion-invalide"],
      [demande(1, { limites: [""] }), 422, "limite-invalide"],
      [demande(1, { scenarios: [] }), 400, "invalid_input"],
      [demande(1, { inconnu: 1 }), 400, "invalid_input"],
    ];
    for (const [corps, statut, code] of cas) {
      const r = await a.post(chemin).send(corps);
      expect([r.status, r.body.error], JSON.stringify(corps)).toEqual([statut, code]);
    }
    expect((await a.post(chemin).send(demande(9))).status).toBe(404);
    expect((await a.post(`${etudes}/abc/publications`).send(demande(1))).status).toBe(404);
  });

  it("relit les droits des sources à la publication et à chaque lecture : source retirée (ECO-A17)", async () => {
    const tout = { consultation: "autorise", stockage: "autorise", calcul: "autorise" };
    const e1 = await version(V1, C1, tout);
    const e2 = await version(V2, C2, { ...tout, calcul: "refuse" });
    const a = await compte("eco-a17-publication");
    const b = await compte("eco-a17-autre");
    expect((await a.put("/geodata/api/source/retenues").send({ revision: 0, selection: [
      { type: "couche", coucheId: C1, versionId: V1 }, { type: "couche", coucheId: C2, versionId: V2 },
    ] })).status).toBe(200);

    // Calcul refusé par les conditions de la source : l'étude s'enregistre, sa publication est refusée.
    const sansCalcul = await a.post(etudes).send({ creationId: randomUUID(), etude: etude(3, [{ id: V2, revision: e2 }]) });
    expect(sansCalcul.status).toBe(201);
    const refusCalcul = await a.post(`${etudes}/${sansCalcul.body.id}/publications`).send(demande(1));
    expect([refusCalcul.status, refusCalcul.body.error, refusCalcul.body.sources])
      .toEqual([422, "source_reference_unavailable", [{ id: V2, motif: "usage_refuse", usage: "calcul" }]]);
    expect((await a.get(`${etudes}/${sansCalcul.body.id}/publications`)).body.publications).toEqual([]);

    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude(3, [{ id: V1, revision: e1 }]) });
    expect(cree.status).toBe(201);
    const chemin = `${etudes}/${cree.body.id}/publications`;
    const publiee = await a.post(chemin).send(demande(1));
    expect(publiee.status).toBe(201);
    const avant = await a.get(`${chemin}/${publiee.body.id}`);
    expect(avant.body.publication.rapport.sources).toEqual([{ id: V1, revision: e1 }]);
    expect(avant.body.sources).toEqual([expect.objectContaining({
      id: V1, revision: e1, titre: "Couche " + V1, licence: "Licence témoin", attribution: "Attribution témoin", disponible: true, motif: null,
    })]);
    // Les droits ne sont jamais copiés dans le rapport figé.
    expect(JSON.stringify(avant.body.publication)).not.toContain("\"droits\"");

    expect(avant.body.usage).toEqual({ etat: "permis" });
    const { format, etude: idEtude, etudeRevision, rattachement, empreinte, rapport, cles } = avant.body.publication;
    // Après retrait (INV-07), seules les références restent consultables. Le rapport reste intact en base.
    await pool.query("UPDATE geodata_versions SET etat = 'retiree', retiree_le = now(), motif_retrait = 'Retrait témoin' WHERE id = $1", [V1]);
    const apres = await a.get(`${chemin}/${publiee.body.id}`);
    expect(apres.status).toBe(200);
    expect(apres.body.usage).toEqual({ etat: "suspendu", motif: "source_indisponible", sources: [V1] });
    expect(apres.body.publication).toEqual({ format, etude: idEtude, etudeRevision, rattachement, empreinte });
    expect(JSON.stringify(apres.body)).not.toMatch(/"(?:rapport|cles)"\s*:/);
    const figee = await pool.query(
      "SELECT empreinte, cles, rapport FROM studio06_publications WHERE id = $1 AND etude_id = $2",
      [publiee.body.id, cree.body.id],
    );
    expect(figee.rows).toEqual([{ empreinte, cles, rapport }]);
    expect(apres.body.sources).toEqual([expect.objectContaining({ id: V1, revision: e1, disponible: false, motif: "version_retiree" })]);
    const refus = await a.post(chemin).send(demande(1, { conclusion: "Après retrait." }));
    expect([refus.status, refus.body.error, refus.body.sources])
      .toEqual([422, "source_reference_unavailable", [{ id: V1, motif: "version_retiree", usage: null }]]);
    expect((await a.get(chemin)).body.publications.map((p: { id: string }) => p.id)).toEqual([publiee.body.id]);
    expect((await pool.query("SELECT count(*)::int AS n FROM studio06_publications WHERE etude_id = $1", [cree.body.id])).rows[0].n).toBe(1);
    // Un autre compte ne lit ni la publication ni l'état de ses sources.
    expect((await b.get(`${chemin}/${publiee.body.id}`)).status).toBe(404);
  });
});
