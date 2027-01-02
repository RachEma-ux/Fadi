import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { FORMAT_ETUDE_ECONOMIQUE, type EtudeEconomique } from "@parcours/domain-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { inscrire } from "../test-helpers/inscription.js";
import { transaction, type Executeur } from "../lib/geodata/acces.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";

const app = createApp();
const etudes = "/studio06/api/etudes";
// Fixtures synthétiques du registre GeoData (ECO-L02) : aucune donnée réelle.
const SOURCE = "gdsrc_studio06_temoin";
const V1 = "gdver_studio06_v1";
const V2 = "gdver_studio06_v2";
const C1 = "gdcouche_studio06_v1";
const C2 = "gdcouche_studio06_v2";

async function nettoyer() {
  await pool.query("DELETE FROM geodata_source_retenues");
  await pool.query("DELETE FROM geodata_couches WHERE id = ANY($1)", [[C1, C2]]);
  await pool.query("DELETE FROM geodata_versions WHERE source_id = $1", [SOURCE]);
  await pool.query("DELETE FROM geodata_sources WHERE id = $1", [SOURCE]);
}

async function version(id: string, coucheId: string, droits: Record<string, string>, remplir?: (client: Executeur) => Promise<void>) {
  await transaction(async (client) => {
    await client.query(
      `INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture, espace_id)
        VALUES ($1, $1, 'Témoin ECO-L02', 'Producteur témoin', 'Témoin', 'Territoire témoin', NULL) ON CONFLICT (id) DO NOTHING`,
      [SOURCE],
    );
    await client.query(
      `INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, synthetique, espace_id, periode)
        VALUES ($1, $2, $1, encode(sha256(convert_to($1, 'UTF8')), 'hex'), 'Licence témoin', 'Attribution témoin', $3, 'EPSG:4326', true, NULL, '2026')`,
      [id, SOURCE, JSON.stringify(droits)],
    );
    await client.query("INSERT INTO geodata_couches (id, version_id, titre, type_geometrie) VALUES ($1, $2, $3, 'polygone')", [coucheId, id, "Couche " + id]);
    await remplir?.(client);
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
function etude(question: string, extra: Partial<EtudeEconomique> = {}): EtudeEconomique {
  return {
    format: FORMAT_ETUDE_ECONOMIQUE, question, responsable: "valeur-recue", perimetre: "Recette", usage: null,
    rattachement: { type: "autonome" },
    conventions: { devise: "XTS", dateReference: "2026-12-20", taxes: null, montants: null, definitionSurface: null, pas: null, horizon: null },
    sources: [], scenarios: [], ...extra,
  };
}

describe("Studio 06 · études économiques autonomes (DB-3)", () => {
  it("conserve les seules études du compte, fixe le responsable et garde chaque révision", async () => {
    const a = await compte("eco-l01-proprietaire");
    const b = await compte("eco-l01-autre-compte");
    expect((await request(app).get(etudes)).status).toBe(401);

    const creation = { creationId: randomUUID(), etude: etude("Initiale") };
    const cree = await a.post(etudes).send(creation);
    expect(cree.status).toBe(201);
    expect(cree.headers["cache-control"]).toBe("private, no-store");
    expect((await a.post(etudes).send(creation)).body).toEqual(cree.body);
    // Même création, saisie changée (réponse perdue) : le conflit rend l'étude déjà créée et sa révision, jamais une seconde étude.
    const changee = await a.post(etudes).send({ ...creation, etude: etude("Autre") });
    expect(changee.status).toBe(409);
    expect(changee.body).toMatchObject({ error: "revision_conflict", id: cree.body.id, revision: 1 });
    expect((await a.get(etudes)).body.etudes).toHaveLength(1);
    // Un autre compte qui envoie le même identifiant de création n'apprend rien de l'étude du premier.
    const ailleurs = await b.post(etudes).send({ ...creation, etude: etude("Autre") });
    expect(ailleurs.status).toBe(201);
    expect(ailleurs.body.id).not.toBe(cree.body.id);
    await b.post(etudes + "/" + ailleurs.body.id + "/archive").send({ expectedRevision: 1 });

    const chemin = etudes + "/" + cree.body.id;
    const req = { requestId: randomUUID(), expectedRevision: 1, etude: etude("Révisée") };
    expect((await b.get(chemin)).status).toBe(404);
    expect((await b.put(chemin).send(req)).status).toBe(404);
    expect((await b.get(etudes)).body.etudes).toEqual([]);

    const change = await a.put(chemin).send(req);
    expect(change.body).toEqual({ id: cree.body.id, revision: 2 });
    expect((await a.post(etudes).send({ ...creation, etude: etude("Encore autre") })).body).toMatchObject({ id: cree.body.id, revision: 2 });
    expect((await a.put(chemin).send(req)).body).toEqual(change.body);
    expect((await a.put(chemin).send({ ...req, etude: etude("Différente") })).status).toBe(409);
    expect((await a.put(chemin).send({ ...req, requestId: randomUUID() })).status).toBe(409);

    const lue = await a.get(chemin);
    expect(lue.body).toMatchObject({ revision: 2, tete: 2, etude: { question: "Révisée" } });
    expect(lue.body.revisions.map((r: { revision: number }) => r.revision)).toEqual([2, 1]);
    const me = await a.get("/auth/me");
    expect(lue.body.etude.responsable).toBe(me.body.id);
    expect((await a.get(chemin + "/versions/1")).body).toMatchObject({ revision: 1, tete: 2, etude: { question: "Initiale" } });
    expect((await a.get(etudes)).body.etudes).toMatchObject([{ id: cree.body.id, revision: 2, question: "Révisée" }]);

    await expect(pool.query("UPDATE studio06_etudes_versions SET document = document WHERE etude_id = $1", [cree.body.id]))
      .rejects.toThrow();

    expect((await a.post(chemin + "/archive").send({ expectedRevision: 1 })).status).toBe(409);
    expect((await a.post(chemin + "/archive").send({ expectedRevision: 2 })).status).toBe(204);
    expect((await a.get(chemin)).status).toBe(404);
    expect((await a.get(etudes)).body.etudes).toEqual([]);
  });

  it("refuse un document invalide, rattaché à un projet, incohérent ou dont une valeur renvoie à une source", async () => {
    const a = await compte("eco-l01-refus");
    const poste = (id: string, couverture: object) => ({
      id, libelle: id, categorie: "investissement",
      valorisation: { mode: "forfait", montant: { etat: "manquante", motif: "Attendu" } }, couverture,
    });
    const scenario = (postes: object[]) => [{ id: "A", nom: "A", revision: 1, programme: null, postes, hypotheses: [] }];
    const cas: [unknown, number, string][] = [
      [{ ...etude("x"), format: "autre/1" }, 400, "invalid_input"],
      [{ ...etude("x"), conventions: { ...etude("x").conventions, devise: "eur" } }, 400, "invalid_input"],
      [etude("x", { rattachement: { type: "projet", projectId: "p1" } }), 422, "project_not_accessible"],
      [etude("x", { sources: [{ id: "s", revision: "1" }] }), 422, "source_reference_unavailable"],
      [etude("x", { sources: [{ id: "s", revision: "1" }, { id: "s", revision: "1" }] }), 422, "inconsistent_study"],
      [etude("x", { scenarios: [{ id: "A", nom: "A", revision: 1, programme: null, postes: [], hypotheses: [{
        id: "h", enonce: "h", valeur: { etat: "observee", valeur: 1, unite: "u", source: { id: "s", revision: "1" } } }] }] as unknown as EtudeEconomique["scenarios"] }),
      422, "source_not_in_study"],
      [etude("x", { scenarios: [{ id: "A", nom: "A", revision: 1, programme: { id: "prog", revision: "1" }, postes: [], hypotheses: [] }] }),
      422, "source_not_connected"],
      [etude("x", { scenarios: scenario([poste("a", { relation: "inclus-dans", poste: "b" }), poste("b", { relation: "inclus-dans", poste: "a" })]) as EtudeEconomique["scenarios"] }), 422, "inconsistent_study"],
      // ECO-L06 : une plage sur une valeur manquante n'est pas évaluable, elle est refusée avec son motif.
      [etude("x", { scenarios: scenario([poste("a", { relation: "autonome" })]) as EtudeEconomique["scenarios"],
        sensibilites: [{ scenario: "A", poste: "a", valeur: "montant", unite: "XTS", basse: 1, haute: 2, justification: "Recette", auteur: "x" }] }), 422, "sensitivity_refused"],

      // ECO-L04b : métrés de la Planche non raccordés (décision réservée) ; la quantité se ressaisit.
      [etude("x", { scenarios: scenario([{ ...poste("m", { relation: "autonome" }), valorisation: { mode: "unitaire", quantite: { etat: "manquante", motif: "Attendu" }, prixUnitaire: { etat: "manquante", motif: "Attendu" } },
        metre: { origine: "planche.f11", modele: { origine: "planche", id: "m1", revision: 1 }, ligne: "l1", grandeur: "faces" } }]) as EtudeEconomique["scenarios"] }), 422, "metre_origin_not_connected"],
      [etude("x", { scenarios: scenario([{ ...poste("m", { relation: "autonome" }), valorisation: { mode: "unitaire", quantite: { etat: "manquante", motif: "Attendu" }, prixUnitaire: { etat: "manquante", motif: "Attendu" } },
        metre: { origine: "planche.f11", modele: { origine: "atelier", id: "m1", revision: 1 }, ligne: "l1", grandeur: "faces" } }]) as EtudeEconomique["scenarios"] }), 422, "metre_origin_not_connected"],
    ];
    for (const [document, statut, code] of cas) {
      const r = await a.post(etudes).send({ creationId: randomUUID(), etude: document });
      expect([r.status, r.body.error ?? r.body.code], code).toEqual([statut, code]);
    }
    // Une source en double est nommée comme telle, pas comme une contradiction de postes.
    const double = await a.post(etudes).send({ creationId: randomUUID(), etude: etude("x", { sources: [{ id: "s", revision: "1" }, { id: "s", revision: "1" }] }) });
    expect([double.body.message, double.body.problemes]).toEqual(["L’étude se contredit.", ["source-en-double"]]);
    // ECO-L05 : un renvoi inconnu du diagnostic est nommé avec son préfixe.
    const diag = { territoires: [], agregations: [], demandes: [], indicateurs: [{
      id: "i", definition: "Ménages", territoire: "Z", periode: "2024", nature: "effectif", valeur: { etat: "manquante", motif: "Recette" } }] };
    const incoherent = await a.post(etudes).send({ creationId: randomUUID(), etude: { ...etude("x"), diagnostic: diag } });
    expect([incoherent.status, incoherent.body.problemes]).toEqual([422, ["diagnostic:territoire-inconnu"]]);
    expect((await a.get(etudes)).body.etudes).toEqual([]);
  });

  it("scelle les sources retenues dans GeoData et relit leurs droits à chaque enregistrement et ouverture (ECO-L02)", async () => {
    const e1 = await version(V1, C1, { consultation: "autorise", stockage: "autorise", calcul: "autorise", export: "refuse" });
    const e2 = await version(V2, C2, { consultation: "autorise", stockage: "refuse" });
    const a = await compte("eco-l02-sources");
    const b = await compte("eco-l02-autre");
    expect((await a.put("/geodata/api/source/retenues").send({ revision: 0, selection: [
      { type: "couche", coucheId: C1, versionId: V1 }, { type: "couche", coucheId: C2, versionId: V2 },
    ] })).status).toBe(200);

    const donnees = (await a.get(etudes + "/donnees-retenues")).body.donnees;
    expect(donnees).toMatchObject([
      { titre: "Couche " + V1, fournisseur: "Producteur témoin", etat: "consultable", source: { id: V1, revision: e1 } },
      { titre: "Couche " + V2, etat: "consultable", source: { id: V2, revision: e2 } },
    ]);
    expect((await b.get(etudes + "/donnees-retenues")).body.donnees).toEqual([]);

    // Stockage refusé par les conditions de la source : rien n'est enregistré.
    const refus = await a.post(etudes).send({ creationId: randomUUID(), etude: etude("Refus", { sources: [{ id: V2, revision: e2 }] }) });
    expect([refus.status, refus.body.error]).toEqual([422, "source_reference_unavailable"]);
    expect(refus.body.sources).toEqual([{ id: V2, motif: "usage_refuse", usage: "stockage" }]);
    // Empreinte différente : la version n'est pas celle qui a été retenue.
    expect((await a.post(etudes).send({ creationId: randomUUID(), etude: etude("Autre empreinte", { sources: [{ id: V1, revision: e2 }] }) })).status).toBe(422);

    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude("Sourcée", { sources: [{ id: V1, revision: e1 }] }) });
    expect(cree.status).toBe(201);
    const chemin = etudes + "/" + cree.body.id;
    const lue = await a.get(chemin);
    expect(lue.body.sources).toEqual([{
      id: V1, revision: e1, titre: "Couche " + V1, fournisseur: "Producteur témoin", version: V1, periode: "2026",
      licence: "Licence témoin", attribution: "Attribution témoin",
      droits: expect.objectContaining({ consultation: "autorise", stockage: "autorise", export: "refuse" }),
      disponible: true, motif: null, usage: null,
    }]);
    expect((await pool.query("SELECT version_id, empreinte FROM studio06_etudes_sources WHERE etude_id = $1", [cree.body.id])).rows)
      .toEqual([{ version_id: V1, empreinte: e1 }]);

    // ECO-L03 : un poste observé sur une source de l'étude est enregistré ; l'auteur d'une hypothèse est le compte.
    const poste = {
      id: "p1", libelle: "Poste de recette", categorie: "investissement", couverture: { relation: "autonome" },
      valorisation: {
        mode: "unitaire",
        quantite: { etat: "hypothese", valeur: 2, unite: "u", justification: "Recette", auteur: "valeur-recue" },
        prixUnitaire: { etat: "observee", valeur: 3, unite: "XTS/u", source: { id: V1, revision: e1 } },
      },
    };
    const estimee = etude("Estimée", { sources: [{ id: V1, revision: e1 }], scenarios: [{ id: "A", nom: "A", revision: 1, programme: null, postes: [poste], hypotheses: [],
      actualisation: { tauxPourcent: 5, justification: "Recette", auteur: "valeur-recue" } }] as EtudeEconomique["scenarios"] });
    const cheminEstime = etudes + "/" + (await a.post(etudes).send({ creationId: randomUUID(), etude: estimee })).body.id;
    const relue = (await a.get(cheminEstime)).body.etude;
    const me = (await a.get("/auth/me")).body.id;
    expect(relue.scenarios[0].postes[0].valorisation.quantite.auteur).toBe(me);
    expect(relue.scenarios[0].actualisation).toEqual({ tauxPourcent: 5, justification: "Recette", auteur: me });
    expect(relue.scenarios[0].postes[0].valorisation.prixUnitaire.source).toEqual({ id: V1, revision: e1 });
    // ECO-L06 : une plage justifiée qui contient la valeur actuelle est enregistrée, son auteur est le compte connecté ;
    // une plage dont la valeur actuelle tombe hors des bornes est refusée avec son motif.
    const plage = { scenario: "A", poste: poste.id, valeur: "quantite", unite: "u", basse: 1, haute: 3, justification: "Recette", auteur: "valeur-recue" };
    const avecPlage = await a.put(cheminEstime).send({ requestId: randomUUID(), expectedRevision: 1, etude: { ...estimee, sensibilites: [plage] } });
    expect(avecPlage.status).toBe(200);
    expect((await a.get(cheminEstime)).body.etude.sensibilites).toEqual([{ ...plage, auteur: me }]);
    const hors = await a.put(cheminEstime).send({ requestId: randomUUID(), expectedRevision: 2, etude: { ...estimee, sensibilites: [{ ...plage, basse: 2.5 }] } });
    expect([hors.status, hors.body.error, hors.body.refus]).toEqual([422, "sensitivity_refused", [{ index: 0, refus: { code: "hors-bornes", actuelle: 2 } }]]);
    // La même valeur sans la source dans l'étude est refusée.
    const orpheline = await a.post(etudes).send({ creationId: randomUUID(), etude: { ...estimee, sources: [] } });
    expect([orpheline.status, orpheline.body.error]).toEqual([422, "source_not_in_study"]);
    // ECO-L05 : diagnostic et demande enregistrés ; une observation sur une source de l'étude est gardée,
    // l'auteur des hypothèses, des taux et des transformations est le compte connecté.
    const hypRecue = { etat: "hypothese", valeur: 800, unite: "ménages", justification: "Recette", auteur: "valeur-recue" };
    const diagnostic = {
      territoires: [{ id: "A", nom: "Zone A", role: "zone-projet", decoupage: "Recette" }, { id: "B", nom: "Zone B", role: "zone-chalandise", decoupage: "Recette" }],
      indicateurs: [
        { id: "mA", definition: "Ménages", territoire: "A", periode: "2023", nature: "effectif", valeur: { etat: "observee", valeur: 1200, unite: "ménages", source: { id: V1, revision: e1 } } },
        { id: "mB", definition: "Ménages", territoire: "B", periode: "2024", nature: "effectif", valeur: hypRecue },
      ],
      agregations: [{ id: "s", nom: "A+B", methode: "somme", indicateurs: ["mA", "mB"], transformation: { enonce: "2023 vers 2024", justification: "Recette", auteur: "valeur-recue" } }],
      demandes: [{ id: "d", scenario: "A", base: { type: "agregation", id: "s" }, etapes: [{ id: "e", nature: "segment", enonce: "Segment", taux: { ...hypRecue, valeur: 50, unite: "%" } }] }],
    };
    const avecDiag = await a.put(cheminEstime).send({ requestId: randomUUID(), expectedRevision: 2, etude: { ...estimee, diagnostic } });
    expect(avecDiag.status).toBe(200);
    const diagRelu = (await a.get(cheminEstime)).body.etude.diagnostic;
    expect(diagRelu.indicateurs[1].valeur.auteur).toBe(me);
    expect(diagRelu.agregations[0].transformation.auteur).toBe(me);
    expect(diagRelu.demandes[0].etapes[0].taux.auteur).toBe(me);
    expect(diagRelu.indicateurs[0].valeur.source).toEqual({ id: V1, revision: e1 });
    const autreRevision = { ...diagnostic, indicateurs: [{ ...diagnostic.indicateurs[0], valeur: { ...diagnostic.indicateurs[0]!.valeur, source: { id: V1, revision: "autre" } } }, diagnostic.indicateurs[1]] };
    const horsDiag = await a.put(cheminEstime).send({ requestId: randomUUID(), expectedRevision: 3, etude: { ...estimee, diagnostic: autreRevision } });
    expect([horsDiag.status, horsDiag.body.error]).toEqual([422, "source_not_in_study"]);

    // Version retirée après l'enregistrement (INV-07 : seul le retrait reste possible) : l'étude s'ouvre, la source
    // est signalée avec son motif, et une révision qui la garde est refusée.
    await pool.query("UPDATE geodata_versions SET etat = 'retiree', retiree_le = now(), motif_retrait = 'Retrait témoin' WHERE id = $1", [V1]);
    const ouverte = await a.get(chemin);
    expect([ouverte.status, ouverte.body.etude.question]).toEqual([200, "Sourcée"]);
    expect(ouverte.body.sources[0]).toMatchObject({ id: V1, disponible: false, motif: "version_retiree" });
    const revision = await a.put(chemin).send({ requestId: randomUUID(), expectedRevision: 1, etude: etude("Sourcée", { sources: [{ id: V1, revision: e1 }] }) });
    expect([revision.status, revision.body.sources]).toEqual([422, [{ id: V1, motif: "version_retiree", usage: null }]]);
    // Retirer la source permet d'enregistrer la révision suivante ; la révision 1 garde la sienne.
    expect((await a.put(chemin).send({ requestId: randomUUID(), expectedRevision: 1, etude: etude("Sans source") })).body.revision).toBe(2);
    expect((await a.get(chemin + "/versions/1")).body.sources).toHaveLength(1);
    expect((await a.get(chemin)).body.sources).toEqual([]);
    // Une version retirée n'est plus proposée comme source.
    expect((await a.get(etudes + "/donnees-retenues")).body.donnees[0]).toMatchObject({ etat: "indisponible", motif: "version_retiree", source: null });
  });
});

describe("Studio 06 · indicateurs repris de GeoData (STU-369, DB-3)", () => {
  it("lit une unité sous les droits de calcul et de stockage, puis refuse une valeur qui n'est pas celle du registre", async () => {
    const e1 = await version(V1, C1, { consultation: "autorise", stockage: "autorise", calcul: "autorise" }, async (client) => {
      await client.query(`INSERT INTO geodata_objets (couche_id, code, nom, geom) VALUES
        ($1, '01', 'Commune témoin', ST_GeomFromText('POLYGON((0 0,0 1,1 1,1 0,0 0))', 4326)),
        ($1, '02', '100 % témoin', ST_GeomFromText('POLYGON((2 0,2 1,3 1,3 0,2 0))', 4326))`, [C1]);
      await client.query(`INSERT INTO geodata_indicateurs (id, couche_id, titre, unite, periode, nature, methode, ordre) VALUES
        ('gdind_s06_a', $1, 'Ménages témoins', 'ménages', '2024', 'source', 'Témoin', 1), ('gdind_s06_b', $1, 'Taux témoin', '%', NULL, 'source', 'Témoin', 2),
        ('gdind_s06_c', $1, 'Sans ligne', 'u', '2024', 'source', 'Témoin', 3)`, [C1]);
      await client.query(`INSERT INTO geodata_valeurs (indicateur_id, code, valeur, motif_absence) VALUES
        ('gdind_s06_a', '01', 0, NULL), ('gdind_s06_b', '01', NULL, 'secret-statistique'), ('gdind_s06_b', '02', 12.5, NULL)`);
    });
    const e2 = await version(V2, C2, { consultation: "autorise", stockage: "autorise", calcul: "refuse" });
    const a = await compte("stu-369");
    const lire = (chemin: string, q: Record<string, string>) => a.get(etudes + chemin).query({ version: V1, empreinte: e1, ...q });

    expect((await lire("/indicateurs-source", {})).body).toEqual({ couches: [{ id: C1, titre: "Couche " + V1, niveau: null }], unites: [], tronque: false });
    // « % » est cherché tel quel, jamais comme un joker.
    expect((await lire("/indicateurs-source", { couche: C1, recherche: "%" })).body.unites.map((u: { code: string }) => u.code)).toEqual(["02"]);
    expect((await lire("/indicateurs-source", { couche: C2 })).status).toBe(404);
    const lue = await lire("/indicateurs-source/valeurs", { couche: C1, code: "01" });
    expect(lue.body).toMatchObject({ unite: { code: "01", nom: "Commune témoin" }, publieeLe: "2026-12-01T00:00:00.000Z" });
    expect(lue.body.indicateurs).toEqual([
      { id: "gdind_s06_a", titre: "Ménages témoins", unite: "ménages", periode: "2024", valeur: 0, motifAbsence: null },
      { id: "gdind_s06_b", titre: "Taux témoin", unite: "%", periode: null, valeur: null, motifAbsence: "secret-statistique" },
      { id: "gdind_s06_c", titre: "Sans ligne", unite: "u", periode: "2024", valeur: null, motifAbsence: "non-appariee" },
    ]);
    expect((await lire("/indicateurs-source/valeurs", { couche: C1, code: "99" })).status).toBe(404);
    const sansCalcul = await a.get(etudes + "/indicateurs-source").query({ version: V2, empreinte: e2 });
    expect([sansCalcul.status, sansCalcul.body.sources]).toEqual([422, [{ id: V2, motif: "usage_refuse", usage: "calcul" }]]);

    const repris = (extra: { valeur?: object; geodata?: object; indicateur?: object } = {}, source = { id: V1, revision: e1 }) => etude("Reprise", {
      sources: [source],
      diagnostic: {
        territoires: [{ id: "t1", nom: "Commune témoin", role: "unite-statistique", decoupage: "Témoin" }], agregations: [], demandes: [],
        indicateurs: [{
          id: "i1", definition: "Ménages témoins", territoire: "t1", periode: "2024", nature: "effectif", ...extra.indicateur,
          valeur: { etat: "observee", valeur: 0, unite: "ménages", source, ...extra.valeur },
          geodata: { couche: C1, indicateur: "gdind_s06_a", code: "01", lu: "2026-12-25", ...extra.geodata },
        }],
      },
    });
    const envoyer = (document: EtudeEconomique) => a.post(etudes).send({ creationId: randomUUID(), etude: document });
    const cree = await envoyer(repris());
    expect(cree.status).toBe(201);
    expect((await a.get(etudes + "/" + cree.body.id)).body.etude.diagnostic.indicateurs[0].geodata).toEqual({ couche: C1, indicateur: "gdind_s06_a", code: "01", lu: "2026-12-25" });
    for (const faux of [
      repris({ valeur: { valeur: 1 } }), repris({ valeur: { unite: "personnes" } }), repris({ indicateur: { periode: "2023" } }),
      repris({ indicateur: { definition: "Autre" } }), repris({ geodata: { code: "02" } }), repris({ geodata: { couche: C2 } }),
      repris({ geodata: { indicateur: "gdind_s06_b" } }),
    ]) {
      const r = await envoyer(faux);
      expect([r.status, r.body.error, r.body.indicateurs]).toEqual([422, "indicator_differs_from_source", ["i1"]]);
    }
    // Le droit de calcul est relu à l'enregistrement d'une valeur reprise.
    const refusee = await envoyer(repris({}, { id: V2, revision: e2 }));
    expect([refusee.status, refusee.body.sources]).toEqual([422, [{ id: V2, motif: "usage_refuse", usage: "calcul" }]]);
  });
});

describe("Studio 06 · révisions : repartir d'une révision passée (DB-3)", () => {
  it("crée une nouvelle révision avec le contenu choisi ; aucune révision n'est modifiée", async () => {
    const a = await compte("revisions-proprietaire");
    const b = await compte("revisions-autre");
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude("Première") });
    const chemin = etudes + "/" + cree.body.id;
    expect((await a.put(chemin).send({ requestId: randomUUID(), expectedRevision: 1, etude: etude("Deuxième") })).body.revision).toBe(2);
    const avant = (await pool.query("SELECT revision, document FROM studio06_etudes_versions WHERE etude_id = $1 ORDER BY revision", [cree.body.id])).rows;

    const demande = { requestId: randomUUID(), expectedRevision: 2 };
    const repris = await a.post(chemin + "/versions/1/repartir").send(demande);
    expect([repris.status, repris.body]).toEqual([200, { id: cree.body.id, revision: 3, repriseDe: 1 }]);
    const lue = (await a.get(chemin)).body;
    expect([lue.revision, lue.etude.question]).toEqual([3, "Première"]);
    expect(lue.revisions.map((r: { revision: number; reprise_de: number | null }) => [r.revision, r.reprise_de])).toEqual([[3, 1], [2, null], [1, null]]);
    // Les révisions 1 et 2 sont intactes.
    expect((await pool.query("SELECT revision, document FROM studio06_etudes_versions WHERE etude_id = $1 AND revision < 3 ORDER BY revision", [cree.body.id])).rows).toEqual(avant);

    // Réessais simultanés de la même demande (réponse perdue) : une seule révision, même réponse partout.
    const essais = await Promise.all(Array.from({ length: 4 }, () => a.post(chemin + "/versions/1/repartir").send(demande)));
    expect(essais.map((e) => [e.status, e.body.revision])).toEqual(Array(4).fill([200, 3]));
    expect((await pool.query("SELECT count(*)::int AS n FROM studio06_etudes_versions WHERE etude_id = $1", [cree.body.id])).rows[0].n).toBe(3);

    // Rejeu : même réponse ; même identifiant pour une autre révision, ou tête dépassée : conflit.
    expect((await a.post(chemin + "/versions/1/repartir").send(demande)).body).toEqual({ id: cree.body.id, revision: 3, repriseDe: 1 });
    expect((await a.post(chemin + "/versions/2/repartir").send(demande)).status).toBe(409);
    const perimee = await a.post(chemin + "/versions/2/repartir").send({ requestId: randomUUID(), expectedRevision: 2 });
    expect([perimee.status, perimee.body.error, perimee.body.revision]).toEqual([409, "revision_conflict", 3]);
    const actuelle = await a.post(chemin + "/versions/3/repartir").send({ requestId: randomUUID(), expectedRevision: 3 });
    expect([actuelle.status, actuelle.body.error]).toEqual([422, "revision_is_current"]);
    expect((await a.post(chemin + "/versions/9/repartir").send({ requestId: randomUUID(), expectedRevision: 3 })).status).toBe(404);
    expect((await a.post(chemin + "/versions/0/repartir").send({ requestId: randomUUID(), expectedRevision: 3 })).status).toBe(404);
    expect((await a.post(chemin + "/versions/1/repartir").send({ expectedRevision: 3 })).status).toBe(400);
    // Un autre compte ne voit pas l'étude ; une étude archivée ne se reprend pas.
    expect((await b.post(chemin + "/versions/1/repartir").send({ requestId: randomUUID(), expectedRevision: 3 })).status).toBe(404);
    expect((await a.get(chemin)).body.revision).toBe(3);

    // Provenance écrite une fois : la base refuse de la modifier, et refuse une reprise d'une révision non antérieure.
    // DB-3 masque les erreurs SQL en QUERY_FAILED : le SQLSTATE, la contrainte et le message se vérifient en base.
    const client = await pool.connect();
    try {
      await client.query("SELECT set_config('fadi.temoin_etude', $1, false)", [cree.body.id]);
      await client.query(`DO $$
        DECLARE
          temoin text := current_setting('fadi.temoin_etude');
          etat text;
          contrainte text;
          message text;
        BEGIN
          BEGIN
            UPDATE studio06_etudes_versions SET reprise_de = 2 WHERE etude_id::text = temoin AND revision = 3;
            RAISE EXCEPTION 'Provenance modifiée sans refus';
          EXCEPTION WHEN check_violation THEN
            GET STACKED DIAGNOSTICS etat = RETURNED_SQLSTATE, message = MESSAGE_TEXT;
            IF etat IS DISTINCT FROM '23514' OR message IS DISTINCT FROM 'studio06_version_immuable' THEN RAISE; END IF;
          END;
          BEGIN
            INSERT INTO studio06_etudes_versions (etude_id, revision, requete_id, document, reprise_de)
              SELECT etude_id, 4, gen_random_uuid(), document, 4 FROM studio06_etudes_versions WHERE etude_id::text = temoin AND revision = 3;
            RAISE EXCEPTION 'Reprise non antérieure acceptée';
          EXCEPTION WHEN check_violation THEN
            GET STACKED DIAGNOSTICS etat = RETURNED_SQLSTATE, contrainte = CONSTRAINT_NAME;
            IF etat IS DISTINCT FROM '23514' OR contrainte IS DISTINCT FROM 'studio06_etudes_versions_reprise_de_ck' THEN RAISE; END IF;
          END;
        END $$;`);
    } finally {
      await client.query("SELECT set_config('fadi.temoin_etude', '', false)");
      client.release();
    }
    expect((await pool.query("SELECT revision, reprise_de FROM studio06_etudes_versions WHERE etude_id = $1 ORDER BY revision", [cree.body.id])).rows)
      .toEqual([{ revision: 1, reprise_de: null }, { revision: 2, reprise_de: null }, { revision: 3, reprise_de: 1 }]);

    expect((await a.post(chemin + "/archive").send({ expectedRevision: 3 })).status).toBe(204);
    expect((await a.post(chemin + "/versions/1/repartir").send({ requestId: randomUUID(), expectedRevision: 3 })).status).toBe(404);
  });

  it("refuse avec son motif une révision dont une source n'est plus disponible ; rien n'est créé", async () => {
    const e1 = await version(V1, C1, { consultation: "autorise", stockage: "autorise" });
    const a = await compte("revisions-source");
    expect((await a.put("/geodata/api/source/retenues").send({ revision: 0, selection: [{ type: "couche", coucheId: C1, versionId: V1 }] })).status).toBe(200);
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude("Sourcée", { sources: [{ id: V1, revision: e1 }] }) });
    const chemin = etudes + "/" + cree.body.id;
    expect((await a.put(chemin).send({ requestId: randomUUID(), expectedRevision: 1, etude: etude("Sans source") })).body.revision).toBe(2);
    await pool.query("UPDATE geodata_versions SET etat = 'retiree', retiree_le = now(), motif_retrait = 'Retrait témoin' WHERE id = $1", [V1]);
    const refus = await a.post(chemin + "/versions/1/repartir").send({ requestId: randomUUID(), expectedRevision: 2 });
    expect([refus.status, refus.body.error, refus.body.sources]).toEqual([422, "source_reference_unavailable", [{ id: V1, motif: "version_retiree", usage: null }]]);
    expect((await a.get(chemin)).body.revision).toBe(2);
    // La révision 1 reste consultable, sa source signalée.
    expect((await a.get(chemin + "/versions/1")).body.sources[0]).toMatchObject({ id: V1, disponible: false, motif: "version_retiree" });
  });
});

// Le conflit d'enregistrement écrit « par vous, depuis un autre onglet ou un autre appareil » :
// cette phrase tient seulement si aucun autre compte ne peut lire ni écrire l'étude.
describe("Studio 06 · conflit d'enregistrement : lecture et écriture limitées au compte (DB-3)", () => {
  it("aucun autre compte ne lit, n'écrit, ne rejoue ni ne repart d'une étude", async () => {
    const a = await compte("eco-conflit-proprietaire");
    const b = await compte("eco-conflit-autre-compte");
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude("Initiale") });
    expect(cree.status).toBe(201);
    const chemin = etudes + "/" + cree.body.id;
    const demande = { requestId: randomUUID(), expectedRevision: 1, etude: etude("Révisée") };
    expect((await a.put(chemin).send(demande)).body).toEqual({ id: cree.body.id, revision: 2 });

    expect((await b.get(chemin)).status).toBe(404);
    expect((await b.get(chemin + "/versions/1")).status).toBe(404);
    expect((await b.get(etudes)).body.etudes).toEqual([]);
    // Ni écriture nouvelle, ni rejeu d'une demande du propriétaire, ni reprise d'une révision passée.
    expect((await b.put(chemin).send({ requestId: randomUUID(), expectedRevision: 2, etude: etude("Intrus") })).status).toBe(404);
    expect((await b.put(chemin).send(demande)).status).toBe(404);
    expect((await b.post(chemin + "/versions/1/repartir").send({ requestId: randomUUID(), expectedRevision: 2 })).status).toBe(404);
    // L'étude créée par l'autre compte reste distincte de celle du propriétaire.
    const autre = await b.post(etudes).send({ creationId: randomUUID(), etude: etude("Autre compte") });
    expect(autre.status).toBe(201);
    expect(autre.body.id).not.toBe(cree.body.id);

    const lue = await a.get(chemin);
    expect(lue.body).toMatchObject({ revision: 2, tete: 2, etude: { question: "Révisée" } });
    expect(lue.body.revisions.map((r: { revision: number }) => r.revision)).toEqual([2, 1]);
    expect((await a.get(etudes)).body.etudes).toMatchObject([{ id: cree.body.id, revision: 2 }]);
  });
});
