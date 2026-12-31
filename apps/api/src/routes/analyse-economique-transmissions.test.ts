import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FORMAT_ETUDE_ECONOMIQUE, type EtudeEconomique } from "@parcours/domain-model";
import { createApp } from "../app.js";
import { db, pool } from "../db/client.js";
import { anonymiseAccount } from "../lib/account-jobs.js";
import { autoritePortfolioStudio06 } from "../lib/autorite-portfolio-studio06.js";
import { validationsPortfolio } from "../lib/portfolio-projet.js";
import { base32Decode, hotp, stepAt } from "../lib/security/totp.js";
import { inscrire } from "../test-helpers/inscription.js";
import { partagerEnBase } from "../test-helpers/partage.js";
import { empreinteSha256 } from "./analyse-economique-publications.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";

const app = createApp();
const etudes = "/studio06/api/etudes";

beforeEach(async () => {
  await resetTestDatabase(pool, ["users", "sessions", "projects"]);
});

afterAll(async () => {
  try {
    await resetTestDatabase(pool, ["users", "sessions", "projects"]);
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
function etude(rattachement: EtudeEconomique["rattachement"], prix = 3): EtudeEconomique {
  return {
    format: FORMAT_ETUDE_ECONOMIQUE, question: "Transmettre une étude de recette", responsable: "valeur-recue", perimetre: "Recette", usage: null,
    rattachement,
    conventions: { devise: "XTS", dateReference: "2026-12-21", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: null, horizon: null },
    sources: [],
    scenarios: [{
      id: "A", nom: "A", revision: 1, programme: null, hypotheses: [],
      postes: [{ id: "p1", libelle: "Poste", categorie: "investissement", couverture: { relation: "autonome" },
        valorisation: { mode: "unitaire", quantite: hyp(2, "m2"), prixUnitaire: hyp(prix, "XTS/m2") } }],
    }],
  } as EtudeEconomique;
}
const publication = (revision: number) => ({
  requestId: randomUUID(), revision, scenarios: ["A"], comparaison: null, conclusion: "Conclusion de recette.", limites: [],
});

async function projet(client: ReturnType<typeof request.agent>, code: string): Promise<string> {
  const r = await client.post("/projects").send({ code, name: "Projet de recette " + code });
  expect(r.status).toBe(201);
  return String(r.body.id);
}

describe("Studio 06 · rattachement à un projet et transmission K5 (ECO-L08b-2, DB-3)", () => {
  it("rattache une étude à un projet modifiable, une seule fois, et n'en change plus", async () => {
    const a = await compte("eco-l08b2-proprietaire");
    const b = await compte("eco-l08b2-tiers");
    const pa = await projet(a, "P.801");
    const pb = await projet(b, "P.802");

    const refus = await a.post(etudes).send({ creationId: randomUUID(), etude: etude({ type: "projet", projectId: pb }) });
    expect([refus.status, refus.body.error]).toEqual([422, "project_not_accessible"]);

    const autonome = await a.post(etudes).send({ creationId: randomUUID(), etude: etude({ type: "autonome" }) });
    const chemin = `${etudes}/${autonome.body.id}`;
    const rattache = await a.put(chemin).send({ requestId: randomUUID(), expectedRevision: 1, etude: etude({ type: "projet", projectId: pa }) });
    expect(rattache.body).toEqual({ id: autonome.body.id, revision: 2 });
    expect((await pool.query("SELECT projet_id FROM studio06_etudes WHERE id = $1", [autonome.body.id])).rows[0].projet_id).toBe(pa);
    const detache = await a.put(chemin).send({ requestId: randomUUID(), expectedRevision: 2, etude: etude({ type: "autonome" }) });
    expect([detache.status, detache.body.error]).toEqual([422, "attachment_immutable"]);
    await expect(pool.query("UPDATE studio06_etudes SET projet_id = $2 WHERE id = $1", [autonome.body.id, pb])).rejects.toThrow();
    expect((await a.get(etudes)).body.etudes).toMatchObject([{ id: autonome.body.id, projet: pa }]);

    // Un compte sans droit sur le projet ne voit pas l'étude.
    expect((await b.get(chemin)).status).toBe(404);
  });

  it("Studio 06 · révisions : repartir garde le rattachement actuel et demande l'écriture sur le projet", async () => {
    const a = await compte("revisions-projet-proprietaire");
    const b = await compte("revisions-projet-editeur");
    const pa = await projet(a, "P.811");
    await partagerEnBase(pa, String((await b.get("/auth/me")).body.id), "editeur");
    const autonome = await b.post(etudes).send({ creationId: randomUUID(), etude: etude({ type: "autonome" }) });
    const chemin = `${etudes}/${autonome.body.id}`;
    expect((await b.put(chemin).send({ requestId: randomUUID(), expectedRevision: 1, etude: etude({ type: "projet", projectId: pa }, 4) })).body.revision).toBe(2);
    // La révision 1 était autonome : reprise, elle prend le rattachement d'aujourd'hui.
    const repris = await b.post(chemin + "/versions/1/repartir").send({ requestId: randomUUID(), expectedRevision: 2 });
    expect(repris.body).toEqual({ id: autonome.body.id, revision: 3, repriseDe: 1 });
    const lue = (await b.get(chemin)).body.etude;
    expect(lue.rattachement).toEqual({ type: "projet", projectId: pa });
    expect(lue.scenarios[0].postes[0].valorisation.prixUnitaire.valeur).toBe(3);
    // Lecture seule sur le projet : consultation possible, reprise refusée.
    await partagerEnBase(pa, String((await b.get("/auth/me")).body.id), "lecteur");
    expect((await b.get(chemin + "/versions/2")).status).toBe(200);
    const refus = await b.post(chemin + "/versions/2/repartir").send({ requestId: randomUUID(), expectedRevision: 3 });
    expect([refus.status, refus.body.error]).toEqual([422, "project_not_accessible"]);
    expect((await b.get(chemin)).body.revision).toBe(3);
  });

  it("refuse la transmission d'une étude autonome", async () => {
    const a = await compte("eco-l08b2-autonome");
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude({ type: "autonome" }) });
    const p = await a.post(`${etudes}/${cree.body.id}/publications`).send(publication(1));
    const t = await a.post(`${etudes}/${cree.body.id}/publications/${p.body.id}/transmissions`).send({ requestId: randomUUID(), conclusion: true });
    expect([t.status, t.body.error]).toEqual([422, "etude-autonome"]);
  });

  it("propose une transmission non validée ; le contenu K5 n'est servi qu'après approbation, jusqu'au retrait", async () => {
    const a = await compte("eco-l08b2-transmission");
    const pa = await projet(a, "P.803");
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude({ type: "projet", projectId: pa }) });
    expect(cree.status).toBe(201);
    const pub = await a.post(`${etudes}/${cree.body.id}/publications`).send(publication(1));
    expect(pub.status).toBe(201);
    const base = `${etudes}/${cree.body.id}/publications/${pub.body.id}/transmissions`;
    const d = { requestId: randomUUID(), conclusion: true };
    const t = await a.post(base).send(d);
    expect(t.status).toBe(201);
    expect(t.body.etat).toBe("non-validee");
    expect((await a.post(base).send(d)).body).toEqual(t.body);
    expect((await a.post(base).send({ ...d, conclusion: false })).status).toBe(409);

    const k5 = `${base}/${t.body.id}/k5`;
    const avant = await a.get(k5);
    expect([avant.status, avant.body.error]).toEqual([409, "decision-non-valide"]);

    // Les routes de décision sont réservées à l'administrateur : un compte ordinaire reçoit 404.
    expect((await a.get("/studio06/api/decisions")).status).toBe(404);
    expect((await a.post(`/studio06/api/decisions/${t.body.id}`).send({ etat: "approuvee", motif: null })).status).toBe(404);

    // Décision de l'administrateur, écrite en base comme le fait la route (MFA requise, jouée par les recettes d'administration).
    const admin = (await pool.query("SELECT id FROM users ORDER BY created_at LIMIT 1")).rows[0].id;
    await pool.query("UPDATE studio06_decisions_k5 SET etat = 'approuvee', decide_par = $2, decide_le = now() WHERE id = $1", [t.body.id, admin]);
    const apres = await a.get(k5);
    expect(apres.status).toBe(200);
    expect(apres.body.contenu).toMatchObject({
      decision: t.body.id, dossier: pa, projetStudio: pa,
      etudes: [{ ref: { projet: pa, etude: String(cree.body.id), variante: String(pub.body.id), revision: "1" }, empreinte: pub.body.empreinte }],
      conclusions: [{ texte: "Conclusion de recette." }],
    });
    expect(JSON.stringify(apres.body.contenu)).not.toContain("totaux");

    await expect(pool.query("UPDATE studio06_decisions_k5 SET etat = 'non-validee', decide_par = NULL, decide_le = NULL WHERE id = $1", [t.body.id])).rejects.toThrow();
    await expect(pool.query("UPDATE studio06_decisions_k5 SET etudes = '[]'::jsonb WHERE id = $1", [t.body.id])).rejects.toThrow();
    await pool.query("UPDATE studio06_decisions_k5 SET etat = 'retiree', decide_le = now() WHERE id = $1", [t.body.id]);
    expect((await a.get(k5)).status).toBe(409);
    expect((await a.get(base)).body.transmissions).toMatchObject([{ id: t.body.id, etat: "retiree" }]);
  });
});

describe("Studio 06 · relecture serveur (ECO-L08b-4, DB-3)", () => {
  it("efface avec le projet les études qui lui sont rattachées, leurs publications et leurs décisions", async () => {
    const a = await compte("eco-l08b4-purge");
    const pa = await projet(a, "P.821");
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude({ type: "projet", projectId: pa }) });
    const pub = await a.post(`${etudes}/${cree.body.id}/publications`).send(publication(1));
    expect((await a.post(`${etudes}/${cree.body.id}/publications/${pub.body.id}/transmissions`).send({ requestId: randomUUID(), conclusion: false })).status).toBe(201);
    const autonome = await a.post(etudes).send({ creationId: randomUUID(), etude: etude({ type: "autonome" }) });
    // Hors purge, l'étude reste protégée : elle s'archive, elle ne s'efface pas.
    await expect(pool.query("DELETE FROM studio06_etudes WHERE id = $1", [cree.body.id])).rejects.toThrow();

    expect((await a.delete(`/projects/${pa}`)).status).toBe(204);
    const compter = async (table: string, colonne: string, id: string) =>
      Number((await pool.query(`SELECT count(*) AS n FROM ${table} WHERE ${colonne} = $1`, [id])).rows[0].n);
    expect(await compter("studio06_etudes", "id", String(cree.body.id))).toBe(0);
    expect(await compter("studio06_etudes_versions", "etude_id", String(cree.body.id))).toBe(0);
    expect(await compter("studio06_publications", "etude_id", String(cree.body.id))).toBe(0);
    expect(await compter("studio06_decisions_k5", "projet_id", pa)).toBe(0);
    // L'étude autonome du même compte n'est pas touchée.
    expect(await compter("studio06_etudes", "id", String(autonome.body.id))).toBe(1);
  });

  it("efface à l'anonymisation du compte les études rattachées à ses projets supprimés (ECO-L08b-5)", async () => {
    const a = await compte("eco-l08b5-anonyme");
    const id = String((await a.get("/auth/me")).body.id);
    const pa = await projet(a, "P.823");
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude({ type: "projet", projectId: pa }) });
    const pub = await a.post(`${etudes}/${cree.body.id}/publications`).send(publication(1));
    expect((await a.post(`${etudes}/${cree.body.id}/publications/${pub.body.id}/transmissions`).send({ requestId: randomUUID(), conclusion: true })).status).toBe(201);

    // Suppression demandée depuis plus de 30 jours : l'anonymisation supprime les projets du compte, puis leurs études.
    await pool.query("UPDATE users SET deletion_requested_at = now() - interval '31 days' WHERE id = $1", [id]);
    expect(await anonymiseAccount(id)).toBe(true);
    expect(Number((await pool.query("SELECT count(*) AS n FROM projects WHERE id = $1", [pa])).rows[0].n)).toBe(0);
    expect(Number((await pool.query("SELECT count(*) AS n FROM studio06_etudes WHERE id = $1", [cree.body.id])).rows[0].n)).toBe(0);
    expect(Number((await pool.query("SELECT count(*) AS n FROM studio06_publications WHERE id = $1", [pub.body.id])).rows[0].n)).toBe(0);
    expect(Number((await pool.query("SELECT count(*) AS n FROM studio06_decisions_k5 WHERE projet_id = $1", [pa])).rows[0].n)).toBe(0);
  });

  it("refuse la proposition d'un éditeur sans droit de diffusion (403), qui reste libre de publier (ECO-L08b-5)", async () => {
    const a = await compte("eco-l08b5-proprietaire");
    const e = await compte("eco-l08b5-editeur");
    const editeur = String((await e.get("/auth/me")).body.id);
    const pa = await projet(a, "P.824");
    await partagerEnBase(pa, editeur, "editeur");
    // L'éditeur écrit dans le projet : il y rattache son étude et la publie.
    const cree = await e.post(etudes).send({ creationId: randomUUID(), etude: etude({ type: "projet", projectId: pa }) });
    expect(cree.status).toBe(201);
    const pub = await e.post(`${etudes}/${cree.body.id}/publications`).send(publication(1));
    expect(pub.status).toBe(201);
    // Transmettre au Parcours est une diffusion : le rôle éditeur seul ne le permet pas.
    const t = await e.post(`${etudes}/${cree.body.id}/publications/${pub.body.id}/transmissions`).send({ requestId: randomUUID(), conclusion: false });
    expect([t.status, t.body.error]).toEqual([403, "publish_not_allowed"]);
    expect(Number((await pool.query("SELECT count(*) AS n FROM studio06_decisions_k5 WHERE publication_id = $1", [pub.body.id])).rows[0].n)).toBe(0);
  });

  it("répond comme un rejeu à une publication concurrente identique", async () => {
    const a = await compte("eco-l08b4-rejeu");
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude({ type: "autonome" }) });
    const d = publication(1);
    const [x, y] = await Promise.all([1, 2].map(() => a.post(`${etudes}/${cree.body.id}/publications`).send(d)));
    expect([x!.status, y!.status].sort()).toEqual([200, 201]);
    expect(x!.body).toEqual(y!.body);
  });
});

// ECO-L08b-3 : route d'approbation jouée par une session d'administrateur à double authentification simulée (même
// procédé que les recettes d'administration de app.test.ts), puis autorité Portfolio de Studio 06 appelée directement.
describe("Studio 06 · approbation par l'administrateur et réception Portfolio (ECO-L08b-3, DB-3)", () => {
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
  // Code TOTP d'un pas jamais utilisé, qui reste dans la fenêtre acceptée encore 10 s (voir app.test.ts).
  const plancher = () => stepAt(Date.now() + 10_000) - 1;
  function codes(secret: string) {
    let dernier: number | undefined;
    return async () => {
      let s = dernier === undefined ? plancher() : dernier + 1;
      while (s > stepAt(Date.now()) + 1) await new Promise((r) => setTimeout(r, 1000));
      if (s < plancher()) s = plancher();
      dernier = s;
      return hotp(base32Decode(secret), s);
    };
  }
  async function administrateur(nom: string) {
    const client = await compte(nom);
    const id = String((await client.get("/auth/me")).body.id);
    await pool.query("UPDATE users SET platform_role = 'admin' WHERE id = $1", [id]);
    // Sans double authentification, la route reste fermée.
    expect([(await client.get("/studio06/api/decisions")).status, (await client.get("/studio06/api/decisions")).body.error]).toEqual([403, "mfa_required"]);
    const setup = await client.post("/auth/me/mfa/setup");
    expect(setup.status).toBe(200);
    const code = codes(setup.body.secret as string);
    expect((await client.post("/auth/me/mfa/enable").send({ password: PASSWORD, code: await code() })).status).toBe(200);
    const session = request.agent(app);
    expect((await session.post("/auth/login").send({ email: nom + "@example.com", password: PASSWORD })).status).toBe(202);
    expect((await session.post("/auth/login/mfa").send({ code: await code() })).status).toBe(200);
    return { id, session };
  }
  const recevoir = (dossier: string, utilisateur: string, ecriture = false) => db.transaction(
    (tx) => validationsPortfolio(tx, autoritePortfolioStudio06, { dossier, projetStudio: dossier, utilisateur }),
    ecriture ? { isolationLevel: "read committed" } : { isolationLevel: "repeatable read", accessMode: "read only" },
  );

  it("approuve sous double authentification, trace la décision, et le Portfolio reçoit la référence jusqu'au retrait", async () => {
    const a = await compte("eco-l08b3-auteur");
    const auteur = String((await a.get("/auth/me")).body.id);
    const tiers = await compte("eco-l08b3-tiers");
    const tiersId = String((await tiers.get("/auth/me")).body.id);
    const pa = await projet(a, "P.811");
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude({ type: "projet", projectId: pa }) });
    const pub = await a.post(`${etudes}/${cree.body.id}/publications`).send(publication(1));
    expect(pub.status).toBe(201);
    const base = `${etudes}/${cree.body.id}/publications/${pub.body.id}/transmissions`;
    const t = await a.post(base).send({ requestId: randomUUID(), conclusion: true });
    expect(t.status).toBe(201);

    // Avant décision : rien n'est reçu.
    expect(await recevoir(pa, auteur)).toEqual([]);

    const { id: adminId, session } = await administrateur("eco-l08b3-admin");
    const decisions = "/studio06/api/decisions";
    expect((await session.get(`${decisions}?etat=non-validee`)).body.decisions).toMatchObject([
      { id: t.body.id, etat: "non-validee", projet: pa, publication: String(pub.body.id), empreinte: pub.body.empreinte },
    ]);
    // Sans accès au projet (règle D-2 / UM-4) : références et empreintes seulement, aucun montant (ECO-L08b-4).
    const detail = await session.get(`${decisions}/${t.body.id}`);
    expect(detail.body).toMatchObject({
      id: t.body.id, etude: String(cree.body.id), publicationId: String(pub.body.id), revision: 1, empreinte: pub.body.empreinte,
      etudeArchivee: false, propre: false, publication: null,
    });
    expect(JSON.stringify(detail.body)).not.toMatch(/totaux|XTS/);
    // P1 de la revue #881 : le texte de la conclusion n'est pas servi sans lecture du projet, seulement sa référence.
    expect(detail.body.conclusions).toEqual([{ id: expect.any(String), source: expect.objectContaining({ projet: pa }) }]);
    expect(JSON.stringify(detail.body)).not.toContain("Conclusion de recette");
    expect((await session.post(`${decisions}/${t.body.id}`).send({ etat: "perimee", motif: null })).status).toBe(400);
    const approuve = await session.post(`${decisions}/${t.body.id}`).send({ etat: "approuvee", motif: "Recette" });
    expect(approuve.body).toEqual({ id: t.body.id, etat: "approuvee" });
    const ligne = (await pool.query("SELECT etat, decide_par FROM studio06_decisions_k5 WHERE id = $1", [t.body.id])).rows[0];
    expect(ligne).toEqual({ etat: "approuvee", decide_par: adminId });
    const audit = await pool.query("SELECT actor_id, metadata FROM admin.audit_log WHERE action = 'studio06.transmission.decided' AND target_id = $1", [String(cree.body.id)]);
    expect(audit.rows).toMatchObject([{ actor_id: adminId, metadata: { decision: t.body.id, avant: "non-validee", apres: "approuvee" } }]);
    const rejoue = await session.post(`${decisions}/${t.body.id}`).send({ etat: "approuvee", motif: null });
    expect([rejoue.status, rejoue.body.error]).toEqual([409, "decision_transition"]);

    // Réception par l'autorité appelée directement, en lecture seule comme en écriture (verrou de partage).
    const recue = await recevoir(pa, auteur);
    expect(recue).toEqual([{
      ref: { famille: "k5", decision: t.body.id, sha256: expect.stringMatching(/^[a-f0-9]{64}$/) },
      titre: "Transmettre une étude de recette", revision: "1", chemin: null, conclusions: ["Conclusion de recette."],
    }]);
    expect(await recevoir(pa, auteur, true)).toEqual(recue);
    // L08c : la route de production du Portfolio monte l'autorité de Studio 06 et sert la même référence.
    const servie = await a.get(`/projects/${pa}/portfolio/validations`);
    expect(servie.status).toBe(200);
    expect(servie.body).toMatchObject({ etat: "disponible", familles: { k5: { qualifiee: true } } });
    expect(servie.body.elements).toEqual(recue);
    expect((await tiers.get(`/projects/${pa}/portfolio/validations`)).status).not.toBe(200);
    expect(JSON.stringify(recue)).not.toMatch(/totaux|montant|XTS/);
    // Un compte sans droit sur le projet, ou un autre dossier, ne reçoit rien.
    expect(await recevoir(pa, tiersId)).toEqual([]);
    expect(await recevoir(await projet(tiers, "P.812"), tiersId)).toEqual([]);

    // Retrait par l'administrateur : sans motif il est refusé et rien ne change ; avec, la référence n'est plus reçue.
    const muet = await session.post(`${decisions}/${t.body.id}`).send({ etat: "retiree", motif: null });
    expect([muet.status, muet.body.error]).toEqual([422, "reason_required"]);
    expect(await recevoir(pa, auteur)).toEqual(recue);
    expect((await session.post(`${decisions}/${t.body.id}`).send({ etat: "retiree", motif: "Recette" })).body.etat).toBe("retiree");
    expect(await recevoir(pa, auteur)).toEqual([]);
    expect((await a.get(`/projects/${pa}/portfolio/validations`)).body.elements).toEqual([]);
  });
  it("enregistre une version du Portfolio de production avec la référence K5 06 approuvée, et la refuse après retrait (L08c, P1-1)", async () => {
    const a = await compte("eco-l08c-pf-auteur");
    const lecteur = await compte("eco-l08c-pf-lecteur");
    const tiers = await compte("eco-l08c-pf-tiers");
    const pa = await projet(a, "P.821");
    await partagerEnBase(pa, String((await lecteur.get("/auth/me")).body.id), "lecteur");
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude({ type: "projet", projectId: pa }) });
    const pub = await a.post(`${etudes}/${cree.body.id}/publications`).send(publication(1));
    expect(pub.status).toBe(201);
    const t = await a.post(`${etudes}/${cree.body.id}/publications/${pub.body.id}/transmissions`).send({ requestId: randomUUID(), conclusion: true });
    expect(t.status).toBe(201);
    const { session } = await administrateur("eco-l08c-pf-admin");
    const decisions = "/studio06/api/decisions";
    expect((await session.post(`${decisions}/${t.body.id}`).send({ etat: "approuvee", motif: "Recette" })).body.etat).toBe("approuvee");

    // L'élément servi par /validations est celui que l'on enregistre, sans ressaisie (ECO-A19).
    const servis = (await a.get(`/projects/${pa}/portfolio/validations`)).body.elements;
    expect(servis).toHaveLength(1);
    const element = servis[0];
    expect(element.ref).toMatchObject({ famille: "k5", decision: t.body.id });
    const corps = { demande: randomUUID(), parent: null, sources: [element.ref] };
    const v1 = await a.post(`/projects/${pa}/portfolio/versions`).send(corps);
    expect(v1.status).toBe(201);
    expect(v1.body).toMatchObject({ version: 1, parent: null });
    const rejeu = await a.post(`/projects/${pa}/portfolio/versions`).send(corps);
    expect([rejeu.status, rejeu.body]).toEqual([200, v1.body]);
    const alteree = await a.post(`/projects/${pa}/portfolio/versions`).send({ demande: randomUUID(), parent: 1, sources: [{ ...element.ref, sha256: "0".repeat(64) }] });
    expect([alteree.status, alteree.body]).toEqual([409, { error: "source_indisponible" }]);
    const suivante = () => ({ demande: randomUUID(), parent: 1, sources: [element.ref] });
    expect((await lecteur.post(`/projects/${pa}/portfolio/versions`).send(suivante())).status).toBe(403);
    expect((await tiers.post(`/projects/${pa}/portfolio/versions`).send(suivante())).status).toBe(404);
    const lue = await a.get(`/projects/${pa}/portfolio/versions/1`);
    expect(lue.status).toBe(200);
    expect(lue.body).toMatchObject({ version: v1.body, elements: [element], familles: { k5: { qualifiee: true, sourceIndisponible: false } } });
    expect(JSON.stringify(lue.body)).not.toMatch(/totaux|montant|XTS/);
    expect((await a.get(`/projects/${pa}/portfolio`)).body).toMatchObject({ tete: 1, versions: [{ version: 1, parent: null }] });

    // Retrait : la même référence est refusée ; la version 1 reste servie, sans l'élément et signalée indisponible.
    expect((await session.post(`${decisions}/${t.body.id}`).send({ etat: "retiree", motif: "Recette" })).body.etat).toBe("retiree");
    const apres = await a.post(`/projects/${pa}/portfolio/versions`).send(suivante());
    expect([apres.status, apres.body]).toEqual([409, { error: "source_indisponible" }]);
    const retiree = await a.get(`/projects/${pa}/portfolio/versions/1`);
    expect(retiree.status).toBe(200);
    expect(retiree.body).toMatchObject({ version: v1.body, elements: [], familles: { k5: { qualifiee: true, sourceIndisponible: true } } });
    expect((await a.get(`/projects/${pa}/portfolio`)).body.tete).toBe(1);
  });

  it("quatre yeux, rapport réservé à l'accès au projet, une proposition vivante, archivage refusé, liste paginée (ECO-L08b-4)", async () => {
    const a = await compte("eco-l08b4-auteur");
    const pa = await projet(a, "P.831");
    const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: etude({ type: "projet", projectId: pa }) });
    const pub = await a.post(`${etudes}/${cree.body.id}/publications`).send(publication(1));
    const base = `${etudes}/${cree.body.id}/publications/${pub.body.id}/transmissions`;
    const t = await a.post(base).send({ requestId: randomUUID(), conclusion: true });
    expect(t.status).toBe(201);
    // Une seule proposition vivante par publication.
    const double = await a.post(base).send({ requestId: randomUUID(), conclusion: false });
    expect([double.status, double.body.error, double.body.decision]).toEqual([409, "transmission_pending", t.body.id]);

    const { id: adminId, session } = await administrateur("eco-l08b4-admin");
    const decisions = "/studio06/api/decisions";
    // Accès support accordé par le propriétaire : le rapport est servi à l'administrateur.
    expect((await session.get(`${decisions}/${t.body.id}`)).body.publication).toBeNull();
    expect((await a.post(`/projects/${pa}/support-grants`).send({ adminId, hours: 1, purpose: "Examen de la transmission" })).status).toBe(201);
    const servi = (await session.get(`${decisions}/${t.body.id}`)).body;
    expect(servi.publication).toMatchObject({ empreinte: pub.body.empreinte });
    expect(servi.conclusions).toMatchObject([{ texte: "Conclusion de recette." }]);

    // Proposition de l'administrateur lui-même : il ne la tranche pas (quatre yeux), ni pour approuver ni pour retirer.
    const pp = await projet(session, "P.832");
    const sienne = await session.post(etudes).send({ creationId: randomUUID(), etude: etude({ type: "projet", projectId: pp }) });
    const spub = await session.post(`${etudes}/${sienne.body.id}/publications`).send(publication(1));
    const st = await session.post(`${etudes}/${sienne.body.id}/publications/${spub.body.id}/transmissions`).send({ requestId: randomUUID(), conclusion: false });
    expect(st.status).toBe(201);
    for (const etat of ["approuvee", "retiree"]) {
      const r = await session.post(`${decisions}/${st.body.id}`).send({ etat, motif: "Recette" });
      expect([r.status, r.body.error]).toEqual([422, "four_eyes"]);
    }
    expect((await pool.query("SELECT etat FROM studio06_decisions_k5 WHERE id = $1", [st.body.id])).rows[0].etat).toBe("non-validee");

    // Liste paginée : la page suivant la plus récente ne contient que la plus ancienne.
    const liste = await session.get(decisions);
    expect(liste.body.suite).toBeNull();
    expect(liste.body.decisions.map((d: { id: string; propre: boolean }) => [d.id, d.propre])).toEqual([[st.body.id, true], [t.body.id, false]]);
    expect((await session.get(`${decisions}?avant=${st.body.id}`)).body.decisions.map((d: { id: string }) => d.id)).toEqual([t.body.id]);
    expect((await session.get(`${decisions}?avant=abc`)).status).toBe(400);

    // Approuvée : l'étude ne s'archive plus (refus explicite) ; retirée : elle s'archive.
    expect((await session.post(`${decisions}/${t.body.id}`).send({ etat: "approuvee", motif: "Recette" })).status).toBe(200);
    const archive = await a.post(`${etudes}/${cree.body.id}/archive`).send({ expectedRevision: 1 });
    expect([archive.status, archive.body.error]).toEqual([422, "transmission_approved"]);
    const encore = await a.post(base).send({ requestId: randomUUID(), conclusion: false });
    expect([encore.status, encore.body.error]).toEqual([409, "transmission_pending"]);
    expect((await session.post(`${decisions}/${t.body.id}`).send({ etat: "retiree", motif: "Recette" })).status).toBe(200);
    // Après retrait, une nouvelle proposition est admise ; non validée, elle ne bloque pas l'archivage.
    const t2 = await a.post(base).send({ requestId: randomUUID(), conclusion: true });
    expect(t2.status).toBe(201);
    expect((await a.post(`${etudes}/${cree.body.id}/archive`).send({ expectedRevision: 1 })).status).toBe(204);
    // Étude archivée : signalée comme telle (ni invalide ni servie), et sa proposition ouverte ne s'approuve pas. Ses
    // sources ne sont plus requalifiables : même avec l'accès support, le texte de la conclusion n'est plus servi.
    const archivee = (await session.get(`${decisions}/${t2.body.id}`)).body;
    expect(archivee).toMatchObject({ etudeArchivee: true, publication: null, sourceIndisponible: false });
    expect(archivee.conclusions).toHaveLength(1);
    expect(Object.keys(archivee.conclusions[0]).sort()).toEqual(["id", "source"]);
    const tardive = await session.post(`${decisions}/${t2.body.id}`).send({ etat: "approuvee", motif: null });
    expect([tardive.status, tardive.body.error]).toEqual([422, "study_archived"]);
  });

  it("une source retirée requalifie la lecture, la transmission et la remise Portfolio (revue D #881, concept §9)", async () => {
    // Fixture synthétique du registre GeoData : aucune donnée réelle.
    const SOURCE = "gdsrc_studio06_revocation", V = "gdver_studio06_revocation", C = "gdcouche_studio06_revocation";
    const nettoyer = async () => {
      await pool.query("DELETE FROM geodata_couches WHERE id = $1", [C]);
      await pool.query("DELETE FROM geodata_versions WHERE id = $1", [V]);
      await pool.query("DELETE FROM geodata_sources WHERE id = $1", [SOURCE]);
    };
    await nettoyer();
    try {
      await pool.query(`INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture, espace_id)
        VALUES ($1, $1, 'Témoin révocation', 'Producteur témoin', 'Témoin', 'Territoire témoin', NULL)`, [SOURCE]);
      await pool.query(`INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, synthetique, espace_id, periode)
        VALUES ($1, $2, $1, encode(sha256(convert_to($1, 'UTF8')), 'hex'), 'Licence témoin', 'Attribution témoin', $3, 'EPSG:4326', true, NULL, '2026')`,
      [V, SOURCE, JSON.stringify({ consultation: "autorise", stockage: "autorise", calcul: "autorise", export: "autorise" })]);
      await pool.query("INSERT INTO geodata_couches (id, version_id, titre, type_geometrie) VALUES ($1, $2, 'Couche témoin', 'polygone')", [C, V]);
      await pool.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = '2026-12-01T00:00:00Z' WHERE id = $1", [V]);
      const empreinte = (await pool.query<{ empreinte: string }>("SELECT empreinte FROM geodata_versions WHERE id = $1", [V])).rows[0]!.empreinte;

      const a = await compte("eco-revocation-auteur");
      const auteur = String((await a.get("/auth/me")).body.id);
      const pa = await projet(a, "P.841");
      const sourcee = { ...etude({ type: "projet", projectId: pa }), sources: [{ id: V, revision: empreinte }] };
      const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: sourcee });
      expect(cree.status).toBe(201);
      const chemin = `${etudes}/${cree.body.id}/publications`;
      const p1 = await a.post(chemin).send(publication(1));
      const p2 = await a.post(chemin).send(publication(1));
      const p3 = await a.post(chemin).send(publication(1));
      expect([p1.status, p2.status, p3.status]).toEqual([201, 201, 201]);
      const t = await a.post(`${chemin}/${p1.body.id}/transmissions`).send({ requestId: randomUUID(), conclusion: true });
      expect(t.status).toBe(201);
      // Transmission proposée avant le retrait, tranchée après (seconde lecture #881, P2-2).
      const enAttente = await a.post(`${chemin}/${p3.body.id}/transmissions`).send({ requestId: randomUUID(), conclusion: false });
      expect(enAttente.status).toBe(201);
      const { session } = await administrateur("eco-revocation-admin");
      expect((await session.post(`/studio06/api/decisions/${t.body.id}`).send({ etat: "approuvee", motif: "Recette" })).body.etat).toBe("approuvee");
      const avant = await a.get(`${chemin}/${p1.body.id}`);
      expect(avant.body).toMatchObject({ usage: { etat: "permis" }, publication: { rapport: { conclusion: "Conclusion de recette." } } });
      expect(await recevoir(pa, auteur)).toHaveLength(1);
      expect((await a.get(`${chemin}/${p1.body.id}/transmissions/${t.body.id}/k5`)).status).toBe(200);
      // Version Portfolio enregistrée avant le retrait, relue après (2e lecture de D).
      const element = (await a.get(`/projects/${pa}/portfolio/validations`)).body.elements[0];
      expect((await a.post(`/projects/${pa}/portfolio/versions`).send({ demande: randomUUID(), parent: null, sources: [element.ref] })).status).toBe(201);
      expect((await a.get(`/projects/${pa}/portfolio/versions/1`)).body).toMatchObject({ elements: [element], familles: { k5: { sourceIndisponible: false } } });
      // Détail administrateur avec accès au projet (support) : rapport et texte servis tant que la source est disponible.
      const adminId = String((await session.get("/auth/me")).body.id);
      expect((await a.post(`/projects/${pa}/support-grants`).send({ adminId, hours: 1, purpose: "Examen de la transmission" })).status).toBe(201);
      expect((await session.get(`/studio06/api/decisions/${t.body.id}`)).body).toMatchObject({ sourceIndisponible: false, conclusions: [{ texte: "Conclusion de recette." }] });

      // Retrait de la version (INV-07) : le rapport reste figé en base mais n'est plus servi ; sa remise est requalifiée.
      await pool.query("UPDATE geodata_versions SET etat = 'retiree', retiree_le = now(), motif_retrait = 'Retrait témoin' WHERE id = $1", [V]);
      const apres = await a.get(`${chemin}/${p1.body.id}`);
      expect(apres.status).toBe(200);
      expect(apres.body.usage).toEqual({ etat: "suspendu", motif: "source_indisponible", sources: [V] });
      expect(Object.keys(apres.body.publication).sort()).toEqual(["empreinte", "etude", "etudeRevision", "format", "rattachement"]);
      expect(apres.body.publication).toMatchObject({ empreinte: p1.body.empreinte, etudeRevision: 1 });
      expect(JSON.stringify(apres.body)).not.toMatch(/"cles"|XTS/);
      expect(JSON.stringify(apres.body)).not.toContain("Conclusion de recette.");
      expect(apres.body.sources).toMatchObject([{ id: V, disponible: false, motif: "version_retiree" }]);
      expect((await pool.query("SELECT rapport IS NOT NULL AS fige FROM studio06_publications WHERE id = $1", [p1.body.id])).rows).toEqual([{ fige: true }]);
      const refus = await a.post(`${chemin}/${p2.body.id}/transmissions`).send({ requestId: randomUUID(), conclusion: false });
      expect([refus.status, refus.body.error, refus.body.sources]).toEqual([422, "source_reference_unavailable", [{ id: V, titre: "Couche témoin", motif: "version_retiree", usage: null }]]);
      const k5 = await a.get(`${chemin}/${p1.body.id}/transmissions/${t.body.id}/k5`);
      expect(k5.status).toBe(409);
      expect(await recevoir(pa, auteur)).toEqual([]);
      expect(await recevoir(pa, auteur, true)).toEqual([]);
      expect((await a.get(`/projects/${pa}/portfolio/validations`)).body.elements).toEqual([]);
      expect((await a.get(`/projects/${pa}/portfolio/versions/1`)).body).toMatchObject({ elements: [], familles: { k5: { qualifiee: true, sourceIndisponible: true } } });
      const admin = (await session.get(`/studio06/api/decisions/${t.body.id}`)).body;
      expect(admin).toMatchObject({ sourceIndisponible: true, publication: null });
      expect(JSON.stringify(admin)).not.toContain(V);
      expect(JSON.stringify(admin)).not.toContain("Conclusion de recette.");
      // Une transmission dont une source n'est plus disponible ne s'approuve plus ; le retrait reste permis.
      const approbation = await session.post(`/studio06/api/decisions/${enAttente.body.id}`).send({ etat: "approuvee", motif: "Recette" });
      expect([approbation.status, approbation.body.error]).toEqual([422, "source_reference_unavailable"]);
      expect(approbation.body).not.toHaveProperty("sources");
      expect(JSON.stringify(approbation.body)).not.toContain(V);
      expect((await pool.query("SELECT etat FROM studio06_decisions_k5 WHERE id = $1", [enAttente.body.id])).rows).toEqual([{ etat: "non-validee" }]);
      expect((await session.post(`/studio06/api/decisions/${enAttente.body.id}`).send({ etat: "retiree", motif: "Source retirée" })).body.etat).toBe("retiree");
    } finally {
      // Comme la suite des études : les comptes emportent études, sources scellées et publications, puis le registre.
      await resetTestDatabase(pool, ["users", "sessions", "projects"]);
      await nettoyer();
    }
  });

  it("contrôle des sources à la transmission : proposition, détail, approbation, K5 et Portfolio", async () => {
    // Fixtures synthétiques : une version publiée est immuable, chaque état du droit a donc sa version.
    const refusee = { source: "gdsrc_studio06_sans_export", v: "gdver_studio06_sans_export", c: "gdcouche_studio06_sans_export", titre: "Couche sans export", export: "refuse" };
    const inconnue = { source: "gdsrc_studio06_export_inconnu", v: "gdver_studio06_export_inconnu", c: "gdcouche_studio06_export_inconnu", titre: "Couche à export inconnu", export: "inconnu" };
    const fixtures = [refusee, inconnue];
    const nettoyer = async () => {
      for (const f of fixtures) {
        await pool.query("DELETE FROM geodata_couches WHERE id = $1", [f.c]);
        await pool.query("DELETE FROM geodata_versions WHERE id = $1", [f.v]);
        await pool.query("DELETE FROM geodata_sources WHERE id = $1", [f.source]);
      }
    };
    await nettoyer();
    try {
      const a = await compte("eco-sans-export-auteur");
      const auteur = String((await a.get("/auth/me")).body.id);
      const pa = await projet(a, "P.851");
      const { session } = await administrateur("eco-sans-export-admin");
      const adminId = String((await session.get("/auth/me")).body.id);
      expect((await a.post(`/projects/${pa}/support-grants`).send({ adminId, hours: 1, purpose: "Examen de la transmission" })).status).toBe(201);
      for (const f of fixtures) {
        await pool.query(`INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture, espace_id)
          VALUES ($1, $1, 'Témoin export', 'Producteur témoin', 'Témoin', 'Territoire témoin', NULL)`, [f.source]);
        await pool.query(`INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, synthetique, espace_id, periode)
          VALUES ($1, $2, $1, encode(sha256(convert_to($1, 'UTF8')), 'hex'), 'Licence témoin', 'Attribution témoin', $3, 'EPSG:4326', true, NULL, '2026')`,
        [f.v, f.source, JSON.stringify({ consultation: "autorise", stockage: "autorise", calcul: "autorise", export: f.export })]);
        await pool.query("INSERT INTO geodata_couches (id, version_id, titre, type_geometrie) VALUES ($1, $2, $3, 'polygone')", [f.c, f.v, f.titre]);
        await pool.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = '2026-12-01T00:00:00Z' WHERE id = $1", [f.v]);
        const empreinte = (await pool.query<{ empreinte: string }>("SELECT empreinte FROM geodata_versions WHERE id = $1", [f.v])).rows[0]!.empreinte;
        const cree = await a.post(etudes).send({ creationId: randomUUID(), etude: { ...etude({ type: "projet", projectId: pa }), sources: [{ id: f.v, revision: empreinte }] } });
        expect(cree.status).toBe(201);
        const chemin = `${etudes}/${cree.body.id}/publications`;
        // L'auteur publie et relit son propre rapport ; seule la transmission demande l'export.
        const p = await a.post(chemin).send(publication(1));
        expect(p.status).toBe(201);
        expect((await a.get(`${chemin}/${p.body.id}`)).body.usage).toEqual({ etat: "permis" });
        const refus = await a.post(`${chemin}/${p.body.id}/transmissions`).send({ requestId: randomUUID(), conclusion: true });
        expect([refus.status, refus.body.error, refus.body.sources])
          .toEqual([422, "source_reference_unavailable", [{ id: f.v, titre: f.titre, motif: "usage_refuse", usage: "export" }]]);
        expect(refus.body.message).toContain(f.titre);
        expect((await pool.query("SELECT 1 FROM studio06_decisions_k5 WHERE publication_id = $1", [p.body.id])).rows).toEqual([]);

        // Proposition posée en base : ni contenu servi, ni approbation ; l'auteur en lit la raison.
        const conclusion = "Conclusion de recette.";
        const ref = { projet: pa, etude: String(cree.body.id), revision: "1", variante: String(p.body.id) };
        const { rows: [posee] } = await pool.query<{ id: string }>(`
          INSERT INTO studio06_decisions_k5 (publication_id, projet_id, requete_id, demandeur_id, etudes, conclusions)
          VALUES ($1, $2, gen_random_uuid(), $3, $4::jsonb, $5::jsonb) RETURNING id`,
        [p.body.id, pa, auteur, JSON.stringify([{ ref, empreinte: p.body.empreinte }]), JSON.stringify([{ id: `conclusion-${p.body.id}`, source: ref, texte: conclusion, empreinte: empreinteSha256(conclusion) }])]);
        const detail = (await session.get(`/studio06/api/decisions/${posee!.id}`)).body;
        expect(detail).toMatchObject({ sourceIndisponible: true, publication: null });
        expect(JSON.stringify(detail)).not.toContain(conclusion);
        expect(JSON.stringify(detail)).not.toContain(f.titre);
        const approbation = await session.post(`/studio06/api/decisions/${posee!.id}`).send({ etat: "approuvee", motif: null });
        expect([approbation.status, approbation.body.error]).toEqual([422, "source_reference_unavailable"]);
        expect(JSON.stringify(approbation.body)).not.toContain(f.titre);
        // Approbation posée en base : ni contenu K5, ni référence au Portfolio.
        await pool.query("UPDATE studio06_decisions_k5 SET etat = 'approuvee', decide_par = $2, decide_le = now() WHERE id = $1", [posee!.id, adminId]);
        expect((await a.get(`${chemin}/${p.body.id}/transmissions/${posee!.id}/k5`)).status).toBe(409);
        expect(await recevoir(pa, auteur)).toEqual([]);
        const vue = await a.get(`${chemin}/${p.body.id}/transmissions`);
        expect(vue.body.sources).toEqual([{ id: f.v, titre: f.titre, motif: "usage_refuse", usage: "export" }]);
        expect((await session.post(`/studio06/api/decisions/${posee!.id}`).send({ etat: "retiree", motif: "Export refusé" })).body.etat).toBe("retiree");
      }
    } finally {
      await resetTestDatabase(pool, ["users", "sessions", "projects"]);
      await nettoyer();
    }
  });
});
