/**
 * ASP-L11 : reçus de scénarios sur PostgreSQL réel, par l'application complète et le rôle applicatif (fadi_app).
 * Couvre les quatre points de la relecture de la branche : verrous partagés de la source Dessin à travers la vue
 * `project_effective_access`, droits qu'ils exigent, droits relus par la liste des reçus, envois simultanés du même
 * rattachement. S'y ajoutent l'incarnation d'une planche recréée et les contraintes nommées de la migration 0125.
 * Données strictement synthétiques, sur la base jetable de la suite.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import request from "supertest";
import { createApp } from "../app.js";
import { anonymiseAccount } from "../lib/account-jobs.js";
import { inscrire } from "../test-helpers/inscription.js";

type Scenario = { nom: string; executer: (pool: Pool) => Promise<void> };
const app = createApp();
const STATUTS_ENVOIS_SIMULTANES = [200, 200, 200, 201];

async function compte() {
  const client = request.agent(app);
  const r = await inscrire(client, `l11-${randomUUID()}@example.com`, "correct-horse-battery");
  assert.equal(r.status, 201);
  return { client, id: r.body.id as string };
}
type Compte = Awaited<ReturnType<typeof compte>>;

async function etude(pool: Pool, proprietaire: Compte) {
  const { rows: [ligne] } = await pool.query<{ id: string }>(
    "INSERT INTO studio05_etudes (utilisateur_id, revision, creation_id) VALUES ($1, 1, gen_random_uuid()) RETURNING id", [proprietaire.id]);
  await pool.query(
    `INSERT INTO studio05_etudes_versions (etude_id, revision, requete_id, configuration, nombre_sources)
     VALUES ($1, 1, gen_random_uuid(), '{"references": []}', 0)`, [ligne!.id]);
  return ligne!.id;
}

const MODELE = { racine: {
  sommets: { a: { id: "a", position: { x: 1, y: 2, z: 0 } }, b: { id: "b", position: { x: 4, y: 6, z: 3 } } },
  aretes: { e1: { id: "e1", a: "a", b: "b" } },
} };

async function planche(pool: Pool, proprietaire: Compte, id: string) {
  const { rows: [ligne] } = await pool.query<{ incarnation: string }>(
    `INSERT INTO sandbox_planches (proprietaire_id, id, nom, modele, version, taille)
     VALUES ($1, $2, 'Planche de recette', $3, 1, 1) RETURNING incarnation`, [proprietaire.id, id, MODELE]);
  return ligne!.incarnation;
}

/** Variante Dessin créée par l'API, puis révision de tête portant deux lignes, signée par l'auteur donné. */
async function variante(pool: Pool, proprietaire: Compte, auteur = proprietaire.id) {
  const projet = (await proprietaire.client.post("/projects").send({ code: "L11", name: "Recette L11" })).body.id as string;
  const cree = await proprietaire.client.post(`/projects/${projet}/studio/studies`).send({ name: "Étude" });
  assert.equal(cree.status, 201);
  const id = cree.body.variant.id as string, revision = randomUUID();
  await pool.query(
    `INSERT INTO studio_revisions (id, variant_id, parent_revision_id, document, envelope, request_id, payload_hash, source, author_id, response)
     SELECT $2, r.variant_id, r.id, jsonb_set(r.document, '{objects}', $3::jsonb), r.envelope, $4, r.payload_hash, 'authenticated-session', $5, r.response
       FROM studio_revisions r JOIN studio_variants v ON v.head_revision_id = r.id WHERE v.id = $1`,
    [id, revision, JSON.stringify([{ id: "l1", type: "line", start: { x: 0, y: 0 }, end: { x: 5, y: 0 } },
      { id: "l2", type: "line", start: { x: 0, y: 1 }, end: { x: 5, y: 1 } }]), randomUUID(), auteur]);
  await pool.query("UPDATE studio_variants SET head_revision_id = $2 WHERE id = $1", [id, revision]);
  return { projet, id, revision };
}

const recus = async (c: Compte, etudeId: string) => {
  const r = await c.client.get(`/studio05/api/studies/${etudeId}/scenarios`);
  assert.equal(r.status, 200);
  return r.body.scenarios as { id: string; producteur: string; segment: unknown; auteurDisponible: boolean }[];
};
const compter = async (pool: Pool, etudeId: string) =>
  Number((await pool.query("SELECT count(*) AS n FROM studio05_scenarios WHERE etude_id = $1", [etudeId])).rows[0].n);

export const scenariosRecus: Scenario[] = [
  {
    nom: "rattache un segment Dessin sous verrous partagés, puis retire le reçu de la liste avec le droit d'export",
    async executer(pool) {
      const a = await compte(), b = await compte();
      const id = await etude(pool, a), source = await variante(pool, a);
      const envoi = { revisionEtude: 1, producteur: "01", sourceId: source.id, incarnationSource: null, revisionSource: source.revision, objetId: "l1" };
      const lue = await a.client.get(`/studio05/api/scenarios/sources/01/${source.id}`);
      assert.deepEqual(lue.body, { revision: source.revision, incarnation: null, segments: ["l1", "l2"].map((l, y) => ({ id: l, repere: "local-2d", unite: "m", debut: { x: 0, y }, fin: { x: 5, y } })), ecartes: [] });
      const r = await a.client.post(`/studio05/api/studies/${id}/scenarios`).send(envoi);
      assert.equal(r.status, 201);
      assert.deepEqual(r.body.segment, { id: "l1", repere: "local-2d", unite: "m", debut: { x: 0, y: 0 }, fin: { x: 5, y: 0 } });
      assert.deepEqual((await recus(a, id)).map(s => s.id), [r.body.id]);

      // Autre compte : ni l'étude ni la source ne se révèlent.
      assert.equal((await b.client.get(`/studio05/api/studies/${id}/scenarios`)).status, 404);
      assert.equal((await b.client.get(`/studio05/api/scenarios/sources/01/${source.id}`)).status, 404);
      const etudeB = await etude(pool, b);
      assert.equal((await b.client.post(`/studio05/api/studies/${etudeB}/scenarios`).send(envoi)).status, 404);

      // Droit perdu sur le projet : le reçu reste en base et quitte la liste ; droit rendu, il y revient.
      await pool.query("UPDATE projects SET owner_id = $2 WHERE id = $1", [source.projet, b.id]);
      assert.deepEqual(await recus(a, id), []);
      assert.equal((await a.client.post(`/studio05/api/studies/${id}/scenarios`).send(envoi)).status, 404);
      assert.equal(await compter(pool, id), 1);
      await pool.query("UPDATE projects SET owner_id = $2 WHERE id = $1", [source.projet, a.id]);
      assert.equal((await recus(a, id)).length, 1);
    },
  },
  {
    nom: "rend un seul reçu pour des envois simultanés du même rattachement",
    async executer(pool) {
      const a = await compte();
      const id = await etude(pool, a), source = await variante(pool, a);
      const incarnation = await planche(pool, a, "p1");
      for (const envoi of [
        { revisionEtude: 1, producteur: "00", sourceId: "p1", incarnationSource: incarnation, revisionSource: "1", objetId: "e1" },
        { revisionEtude: 1, producteur: "01", sourceId: source.id, incarnationSource: null, revisionSource: source.revision, objetId: "l1" },
      ]) {
        const reponses = await Promise.all(STATUTS_ENVOIS_SIMULTANES.map(() => a.client.post(`/studio05/api/studies/${id}/scenarios`).send(envoi)));
        assert.deepEqual(reponses.map(r => r.status).sort(), STATUTS_ENVOIS_SIMULTANES);
        assert.equal(new Set(reponses.map(r => r.body.id)).size, 1);
      }
      assert.equal(await compter(pool, id), 2);
    },
  },
  {
    nom: "distingue une planche recréée sous le même identifiant et la même version",
    async executer(pool) {
      const a = await compte();
      const id = await etude(pool, a), premiere = await planche(pool, a, "p2");
      const envoi = { revisionEtude: 1, producteur: "00", sourceId: "p2", incarnationSource: premiere, revisionSource: "1", objetId: "e1" };
      const recu = await a.client.post(`/studio05/api/studies/${id}/scenarios`).send(envoi);
      assert.equal(recu.status, 201);
      await pool.query("DELETE FROM sandbox_planches WHERE proprietaire_id = $1 AND id = 'p2'", [a.id]);
      const seconde = await planche(pool, a, "p2");
      assert.notEqual(seconde, premiere);
      assert.equal((await a.client.post(`/studio05/api/studies/${id}/scenarios`).send(envoi)).status, 409);
      assert.deepEqual(await recus(a, id), [], "Le reçu de l'ancienne planche n'est pas attribué à la nouvelle.");
      const nouveau = await a.client.post(`/studio05/api/studies/${id}/scenarios`).send({ ...envoi, incarnationSource: seconde });
      assert.equal(nouveau.status, 201);
      assert.notEqual(nouveau.body.id, recu.body.id);
      assert.deepEqual((await recus(a, id)).map(s => s.id), [nouveau.body.id]);
      assert.equal(await compter(pool, id), 2);
    },
  },
  {
    nom: "efface l'auteur de la source à l'anonymisation de son compte et garde le reçu lisible",
    async executer(pool) {
      const a = await compte(), auteur = await compte();
      const id = await etude(pool, a), source = await variante(pool, a, auteur.id);
      const envoi = { revisionEtude: 1, producteur: "01", sourceId: source.id, incarnationSource: null, revisionSource: source.revision, objetId: "l1" };
      const route = `/studio05/api/studies/${id}/scenarios`;
      const recu = await a.client.post(route).send(envoi);
      assert.equal(recu.status, 201);
      const lignes = async () => (await pool.query("SELECT * FROM studio05_scenarios WHERE etude_id = $1 ORDER BY id", [id])).rows;
      const [avant] = await lignes(), [vuAvant] = await recus(a, id);
      assert.equal(avant.auteur_source, auteur.id);
      assert.equal(vuAvant!.auteurDisponible, true);

      // Seul l'effacement de l'auteur est admis : ni un autre auteur, ni un effacement accompagné d'un autre changement.
      await assert.rejects(pool.query("UPDATE studio05_scenarios SET auteur_source = $2 WHERE etude_id = $1", [id, a.id]));
      await assert.rejects(pool.query("UPDATE studio05_scenarios SET auteur_source = NULL, cree_le = now() + interval '1 day' WHERE etude_id = $1", [id]));

      await pool.query("UPDATE users SET deletion_requested_at = now() - interval '31 days' WHERE id = $1", [auteur.id]);
      assert.equal(await anonymiseAccount(auteur.id), true);
      assert.deepEqual(await lignes(), [{ ...avant, auteur_source: null }], "Le reste du reçu est inchangé.");
      assert.deepEqual(await recus(a, id), [{ ...vuAvant, auteurDisponible: false }]);
      await assert.rejects(pool.query("UPDATE studio05_scenarios SET auteur_source = $2 WHERE etude_id = $1", [id, auteur.id]));

      // Le rejeu rend le même reçu ; un nouveau reçu de la même source n'inscrit pas l'identifiant effacé.
      const rejeu = await a.client.post(route).send(envoi);
      assert.deepEqual([rejeu.status, rejeu.body.id], [200, recu.body.id]);
      assert.equal((await a.client.post(route).send({ ...envoi, objetId: "l2" })).status, 201);
      assert.deepEqual((await lignes()).map(l => l.auteur_source), [null, null]);
    },
  },
  {
    nom: "refuse en base un reçu invalide, garde le reçu immuable et le supprime avec son étude",
    async executer(pool) {
      const a = await compte();
      const id = await etude(pool, a);
      const p = { x: 0, y: 0, z: 0 }, q = { x: 1, y: 0, z: 0 };
      const segment = { id: "e1", repere: "local-3d", unite: "m", debut: p, fin: q };
      const valide = { revision: 1, producteur: "00", source: "p", incarnation: randomUUID() as string | null, version: "1", auteur: a.id, objet: "e1", segment: segment as unknown };
      /** Vrai si la base accepte l'écriture ; l'essai est toujours annulé. */
      const accepte = async (plus: Partial<typeof valide>) => {
        const v = { ...valide, ...plus };
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          await client.query(
            `INSERT INTO studio05_scenarios (etude_id, revision_etude, producteur, source_id, incarnation_source, revision_source, auteur_source, objet_id, segment)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [id, v.revision, v.producteur, v.source, v.incarnation, v.version, v.auteur, v.objet, JSON.stringify(v.segment)]);
          return true;
        } catch {
          return false;
        } finally {
          // Après un refus, le pool gardé détruit la session (annulation implicite) et refuse toute requête suivante.
          await client.query("ROLLBACK").catch(() => undefined);
          client.release();
        }
      };
      const plan = { id: "e1", repere: "local-2d", unite: "m", debut: { x: 0, y: 0 }, fin: { x: 1, y: 0 } };
      assert.equal(await accepte({}), true);
      assert.equal(await accepte({ producteur: "01", incarnation: null, version: "r2", segment: plan }), true);
      const refus: [string, Partial<typeof valide>][] = [
        ["révision d'étude absente", { revision: 2 }],
        ["producteur inconnu", { producteur: "02" }],
        ["planche sans incarnation", { incarnation: null }],
        ["dessin avec incarnation", { producteur: "01", version: "r2", segment: plan }],
        ["version de planche non numérique", { version: "r1" }],
        ["auteur vide", { auteur: "" }],
        ["auteur trop long", { auteur: "a".repeat(201) }],
        ["segment d'un autre objet", { objet: "e2" }],
        ["unité étrangère", { segment: { ...segment, unite: "ft" } }],
        ["repère de l'autre producteur", { segment: plan }],
        ["altitude absente", { segment: { ...segment, fin: { x: 1, y: 0 } } }],
        ["coordonnée textuelle", { segment: { ...segment, fin: { ...q, x: "1" } } }],
        ["longueur nulle", { segment: { ...segment, fin: p } }],
        ["clé ajoutée au segment", { segment: { ...segment, couleur: "rouge" } }],
        ["clé ajoutée à un point", { segment: { ...segment, fin: { ...q, m: 1 } } }],
        ["segment non objet", { segment: [] }],
      ];
      for (const [cas, plus] of refus) assert.equal(await accepte(plus), false, cas);

      const { rows: contraintes } = await pool.query<{ conname: string }>(
        "SELECT conname FROM pg_constraint WHERE conrelid = 'studio05_scenarios'::regclass AND conname LIKE 'studio05_scenarios_%' AND contype IN ('c', 'f', 'u') ORDER BY 1");
      assert.deepEqual(contraintes.map(c => c.conname), ["studio05_scenarios_bornes_ck", "studio05_scenarios_revision_fk",
        "studio05_scenarios_segment_ck", "studio05_scenarios_source_ck", "studio05_scenarios_source_uq"]);

      const incarnation = await planche(pool, a, "p3");
      assert.equal((await a.client.post(`/studio05/api/studies/${id}/scenarios`)
        .send({ revisionEtude: 1, producteur: "00", sourceId: "p3", incarnationSource: incarnation, revisionSource: "1", objetId: "e1" })).status, 201);
      await assert.rejects(pool.query("UPDATE studio05_scenarios SET objet_id = 'autre' WHERE etude_id = $1", [id]));
      await assert.rejects(pool.query("DELETE FROM studio05_scenarios WHERE etude_id = $1", [id]));
      assert.equal(await compter(pool, id), 1);
      await pool.query("DELETE FROM users WHERE id = $1", [a.id]);
      assert.equal(await compter(pool, id), 0);
    },
  },
];
