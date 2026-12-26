/**
 * Tests de routes contre une vraie base Postgres (fadi_test, PostGIS inclus)
 * — pas de mock de la couche base de données : l'objectif inclut vérifier
 * que l'autorisation par ressource (ownerId) fonctionne réellement, ce
 * qu'un mock masquerait. Nécessite une TEST_DATABASE_URL attestée et
 * un schéma déjà provisionné ; essais DB-3 soumis à autorisation distincte.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { accepterEnBase, exportAccordeEnBase, partager, partagerEnBase } from "./test-helpers/partage.js";
import { readFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import request from "supertest";
import { BORNES_EXTENSION } from "@parcours/sandbox-planche-model";
import { createApp } from "./app.js";
import { resetTestDatabase } from "./testing/guarded-test-pool.js";
import { pool } from "./db/client.js";
import { georeferenceFromParcel } from "./lib/site-context.js";
import { base32Decode, hotp, stepAt } from "./lib/security/totp.js";
import { inscrire } from "./test-helpers/inscription.js";
import { REGISTER_ANSWER } from "./routes/auth.js";
import { resetMailRuntime } from "./lib/mailer/index.js";
import { deposerExtensionsDuDepot } from "./lib/extensions-depot-db.js";
import { extensionsDuDepot } from "./lib/extensions-depot.js";

const app = createApp();

/** Enveloppe d'un lot de commandes de l'Atelier (contrat atelier-commands/1). */
let lotN = 0;
function lot(baseRevision: number, commands: unknown[], label = "test") {
  lotN += 1;
  return { requestId: `test-${Date.now()}-${lotN}`, baseRevision, contract: "atelier-commands/1", label, commands };
}
const m = (value: number) => ({ value, unit: "m" });
const pt = (x: number, y: number) => ({ x, y, frame: "local", unit: "m" });

async function resetDb() {
  // L'ordre respecte les clés étrangères (CASCADE serait aussi suffisant,
  // mais l'ordre explicite documente les dépendances).
  await resetTestDatabase(pool, ["parcels", "produced_documents", "project_comments", "programme_cases", "programme_repartitions", "project_steps", "step_files", "projects", "sessions", "users"]);
}

beforeAll(async () => {
  await resetDb();
});

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await pool.end();
});

function agent() {
  return request.agent(app);
}

async function registerAndLogin(email: string) {
  const client = agent();
  const res = await inscrire(client, email, "correct-horse-battery");
  expect(res.status).toBe(201);
  return client;
}

describe("hébergement : l'API sert l'application construite (WEB_DIST)", () => {
  it("serves index.html for client routes (no-cache), hashed assets as immutable, keeps API prefixes JSON, and 404s unknown files", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const dist = mkdtempSync(join(tmpdir(), "fadi-web-"));
    mkdirSync(join(dist, "assets"));
    writeFileSync(join(dist, "index.html"), "<!doctype html><title>Fadi</title><div id=root></div>");
    writeFileSync(join(dist, "assets", "index-abc123.js"), "console.log(1)");
    writeFileSync(join(dist, "sw.js"), "self.addEventListener('install', () => {})");
    const previous = process.env["WEB_DIST"];
    process.env["WEB_DIST"] = dist;
    try {
      const served = createApp();
      const home = await request(served).get("/accueil").set("Accept", "text/html");
      expect(home.status).toBe(200);
      expect(home.headers["content-type"]).toMatch(/text\/html/);
      expect(home.headers["cache-control"]).toBe("no-cache");
      expect(home.text).toContain('<div id=root>');
      const deep = await request(served).get("/projets/proj_x?module=parcours&etape=2").set("Accept", "text/html");
      expect(deep.status).toBe(200);
      expect(deep.text).toContain("<title>Fadi</title>");
      const asset = await request(served).get("/assets/index-abc123.js");
      expect(asset.status).toBe(200);
      expect(asset.headers["cache-control"]).toBe("public, max-age=31536000, immutable");
      const sw = await request(served).get("/sw.js");
      expect(sw.status).toBe(200);
      expect(sw.headers["cache-control"]).toBe("no-cache");
      const api = await request(served).get("/projects").set("Accept", "text/html");
      expect(api.status).toBe(401);
      expect(api.headers["content-type"]).toMatch(/application\/json/);
      expect((await request(served).get("/health")).body.status).toBe("ok");
      const missing = await request(served).get("/missing.png").set("Accept", "image/png");
      expect(missing.status).toBe(404);
      // Un fichier manquant demandé avec Accept */* (balise script) reste un 404, jamais index.html.
      expect((await request(served).get("/parcelle/absent.js").set("Accept", "*/*")).status).toBe(404);
    } finally {
      if (previous === undefined) delete process.env["WEB_DIST"];
      else process.env["WEB_DIST"] = previous;
    }
  });
});

describe("auth", () => {
  it("rejects a password shorter than 12 characters (D-6, gestion des comptes)", async () => {
    // Le mot de passe se choisit sur la page du lien (Issue #425) : c'est l'activation qui le refuse.
    const res = await inscrire(agent(), "a@example.com", "short");
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("weak_password");
    expect((await pool.query("SELECT count(*)::int AS n FROM users WHERE email = 'a@example.com'")).rows[0].n).toBe(0);
  });

  it("registers, sets a session cookie, and exposes /auth/me", async () => {
    const client = await registerAndLogin("alice@example.com");
    const me = await client.get("/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.email).toBe("alice@example.com");
  });

  it("stores an optional display name (Paramètres → Compte), returned by /auth/me and login, cleared with an empty value, never derived from the address", async () => {
    const client = await registerAndLogin("roch.d@example.com");
    expect((await client.get("/auth/me")).body.displayName).toBeNull();
    const saved = await client.patch("/auth/me").send({ displayName: "  Roch  " });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ email: "roch.d@example.com", displayName: "Roch" });
    expect((await client.get("/auth/me")).body.displayName).toBe("Roch");
    const relogin = await agent().post("/auth/login").send({ email: "roch.d@example.com", password: "correct-horse-battery" });
    expect(relogin.body.displayName).toBe("Roch");
    expect((await client.patch("/auth/me").send({ displayName: "x".repeat(61) })).status).toBe(400);
    expect((await client.patch("/auth/me").send({})).status).toBe(400);
    expect((await client.patch("/auth/me").send({ displayName: "" })).body.displayName).toBeNull();
    expect((await agent().patch("/auth/me").send({ displayName: "Roch" })).status).toBe(401);
  });

  it("inscription : même réponse pour une adresse connue ou nouvelle, aucune session, aucun compte avant le lien (Issue #425)", async () => {
    await registerAndLogin("bob@example.com");
    const known = agent();
    const fresh = agent();
    const a = await known.post("/auth/register").send({ email: "bob@example.com", password: "whatever-12345" });
    const b = await fresh.post("/auth/register").send({ email: "nouveau-bob@example.com", password: "whatever-12345" });
    expect([a.status, b.status]).toEqual([202, 202]);
    expect(a.body).toEqual(b.body);
    expect(a.headers["set-cookie"]).toBeUndefined();
    expect(b.headers["set-cookie"]).toBeUndefined();
    expect((await known.get("/auth/me")).status).toBe(401);
    expect((await fresh.get("/auth/me")).status).toBe(401);
    // Adresse nouvelle : aucune ligne de compte, une invitation de création de compte (sans invitant, sans rôle).
    expect((await pool.query("SELECT count(*)::int AS n FROM users WHERE email = 'nouveau-bob@example.com'")).rows[0].n).toBe(0);
    const inv = (await pool.query("SELECT purpose, invited_by, grant_platform_role, status FROM auth.invitations WHERE email = 'nouveau-bob@example.com'")).rows;
    expect(inv).toEqual([{ purpose: "platform_account", invited_by: null, grant_platform_role: null, status: "pending" }]);
    // Adresse connue : aucune invitation nouvelle (seule celle, acceptée, de sa propre inscription), un courriel « compte
    // existant » à sa boîte.
    expect((await pool.query("SELECT status FROM auth.invitations WHERE email = 'bob@example.com'")).rows).toEqual([{ status: "accepted" }]);
    expect((await pool.query("SELECT template FROM admin.mail_outbox WHERE to_address = 'bob@example.com' ORDER BY created_at DESC LIMIT 1")).rows[0].template).toBe("signup_existing");
    // Une seconde demande renouvelle la même invitation (nouveau lien), sans doublon.
    expect((await fresh.post("/auth/register").send({ email: "nouveau-bob@example.com" })).status).toBe(202);
    expect((await pool.query("SELECT count(*)::int AS n FROM auth.invitations WHERE email = 'nouveau-bob@example.com' AND status = 'pending'")).rows[0].n).toBe(1);
    // Le lien crée le compte, adresse vérifiée d'office, rôle utilisateur ; la connexion marche ensuite.
    const created = await inscrire(fresh, "nouveau-bob@example.com", "whatever-12345");
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ email: "nouveau-bob@example.com", platformRole: "user", emailVerified: true });
    expect((await fresh.get("/auth/me")).status).toBe(200);
  });

  it("inscription : quota du destinataire atteint, le dernier lien délivré reste valable et le refus est journalisé (revue Codex de la PR #428)", async () => {
    vi.stubEnv("MAIL_TRANSPORT", "console");
    vi.stubEnv("MAIL_RECIPIENT_HOURLY_LIMIT", "2");
    resetMailRuntime();
    try {
      const email = "quota-bob@example.com";
      const hash = async () => (await pool.query("SELECT token_hash FROM auth.invitations WHERE email = $1 AND status = 'pending'", [email])).rows.map((r) => r.token_hash);
      expect((await agent().post("/auth/register").send({ email })).status).toBe(202);
      expect((await agent().post("/auth/register").send({ email })).status).toBe(202);
      const delivre = await hash();
      expect(delivre).toHaveLength(1);
      const refuse = await agent().post("/auth/register").send({ email });
      expect(refuse.status).toBe(202);
      expect(refuse.body).toEqual(REGISTER_ANSWER);
      expect(await hash()).toEqual(delivre);
      const derniere = (await pool.query("SELECT status, payload, last_error FROM admin.mail_outbox WHERE to_address = $1 ORDER BY created_at DESC LIMIT 1", [email])).rows[0];
      expect(derniere).toEqual({ status: "skipped", payload: {}, last_error: "recipient_limit" });
      expect((await pool.query("SELECT count(*)::int AS n FROM admin.audit_log WHERE action = 'mail.quota_exceeded'")).rows[0].n).toBeGreaterThanOrEqual(1);
    } finally {
      vi.unstubAllEnvs();
      resetMailRuntime();
    }
  });

  it("rejects login with a wrong password using the same error as an unknown user", async () => {
    await registerAndLogin("carol@example.com");
    const wrongPassword = await agent().post("/auth/login").send({ email: "carol@example.com", password: "nope12345" });
    const unknownUser = await agent().post("/auth/login").send({ email: "nobody@example.com", password: "nope12345" });
    expect(wrongPassword.status).toBe(401);
    expect(unknownUser.status).toBe(401);
    expect(wrongPassword.body.error).toBe(unknownUser.body.error);
  });

  it("logs in with correct credentials and logs out clearing the session", async () => {
    await registerAndLogin("dora@example.com");
    const client = agent();
    const login = await client.post("/auth/login").send({ email: "dora@example.com", password: "correct-horse-battery" });
    expect(login.status).toBe(200);
    const logout = await client.post("/auth/logout");
    expect(logout.status).toBe(204);
    const me = await client.get("/auth/me");
    expect(me.status).toBe(401);
  });
});

describe("projects", () => {
  it("requires authentication", async () => {
    const res = await agent().get("/projects");
    expect(res.status).toBe(401);
  });

  it("creates and lists a project for the authenticated owner only", async () => {
    const client = await registerAndLogin("owner@example.com");
    const created = await client.post("/projects").send({ code: "P.118", name: "Pilote P.118" });
    expect(created.status).toBe(201);
    expect(created.body.code).toBe("P.118");
    expect(created.body.modelRevision).toBe(0);

    const listed = await client.get("/projects");
    expect(listed.status).toBe(200);
    expect(listed.body).toHaveLength(1);
  });

  it("rejects an invalid project code", async () => {
    const client = await registerAndLogin("codecheck@example.com");
    const res = await client.post("/projects").send({ code: "has a space", name: "x" });
    expect(res.status).toBe(400);
  });

  it("never lets one user read, list, or delete another user's project", async () => {
    const owner = await registerAndLogin("owner2@example.com");
    const created = await owner.post("/projects").send({ code: "P.001", name: "Projet privé" });
    const projectId = created.body.id as string;

    const intruder = await registerAndLogin("intruder@example.com");
    const getAttempt = await intruder.get(`/projects/${projectId}`);
    const deleteAttempt = await intruder.delete(`/projects/${projectId}`);
    const list = await intruder.get("/projects");

    expect(getAttempt.status).toBe(404);
    expect(deleteAttempt.status).toBe(404);
    expect(list.body).toHaveLength(0);

    // Confirms the delete attempt truly did nothing (not a 404-but-still-deleted bug).
    const ownerStillSeesIt = await owner.get(`/projects/${projectId}`);
    expect(ownerStillSeesIt.status).toBe(200);
  });
});

describe("modèle typé de l'Atelier (commandes)", () => {
  async function setupProjectWithLevel(email: string) {
    const client = await registerAndLogin(email);
    const project = await client.post("/projects").send({ code: "P.118", name: "Pilote" });
    const projectId = project.body.id as string;
    const r = await client.post(`/projects/${projectId}/atelier/commands`).send(lot(0, [{ type: "niveau.creer", params: { id: "rdc", nom: "RDC", elevation: 0, hauteur: 3 } }]));
    expect(r.status).toBe(200);
    return { client, projectId };
  }

  it("crée un mur et avance la révision du projet d'une unité, atomiquement", async () => {
    const { client, projectId } = await setupProjectWithLevel("modeler@example.com");
    expect((await client.get(`/projects/${projectId}`)).body.modelRevision).toBe(1);
    const wall = await client.post(`/projects/${projectId}/atelier/commands`).send(lot(1, [{ type: "mur.tracer", params: { niveauId: "rdc", a: pt(0, 0), b: pt(4, 0), epaisseur: m(0.2), hauteur: m(3) } }]));
    expect(wall.status).toBe(200);
    expect(wall.body.revision).toBe(2);
    expect((await client.get(`/projects/${projectId}`)).body.modelRevision).toBe(2);
    const model = await client.get(`/projects/${projectId}/atelier/model`);
    expect(Object.values(model.body.modele.objets).filter((o) => (o as { classe: string }).classe === "mur")).toHaveLength(1);
  });

  it("une suppression avance la révision ; supprimer un objet disparu est refusé sans rien écrire", async () => {
    const { client, projectId } = await setupProjectWithLevel("deleter@example.com");
    const wall = await client.post(`/projects/${projectId}/atelier/commands`).send(lot(1, [{ type: "mur.tracer", params: { niveauId: "rdc", a: pt(0, 0), b: pt(4, 0), epaisseur: m(0.2), hauteur: m(3) } }]));
    const id = wall.body.effets.crees[0] as string;
    const del = await client.post(`/projects/${projectId}/atelier/commands`).send(lot(2, [{ type: "objet.supprimer", params: { id } }]));
    expect(del.status).toBe(200);
    expect((await client.get(`/projects/${projectId}`)).body.modelRevision).toBe(3);
    const again = await client.post(`/projects/${projectId}/atelier/commands`).send(lot(3, [{ type: "objet.supprimer", params: { id } }]));
    expect(again.status).toBe(409);
    expect((await client.get(`/projects/${projectId}`)).body.modelRevision).toBe(3);
  });

  it("404 sur le modèle d'un projet d'autrui ; les anciennes routes /levels n'existent plus", async () => {
    const mine = await setupProjectWithLevel("victim@example.com");
    const attacker = await registerAndLogin("attacker@example.com");
    expect((await attacker.get(`/projects/${mine.projectId}/atelier/model`)).status).toBe(404);
    expect((await attacker.post(`/projects/${mine.projectId}/atelier/commands`).send(lot(1, [{ type: "niveau.creer", params: { nom: "X", elevation: 0 } }]))).status).toBe(404);
    expect((await mine.client.get(`/projects/${mine.projectId}/levels`)).status).toBe(404);
    expect((await mine.client.get(`/projects/${mine.projectId}/atelier/store`)).status).toBe(404);
  });
});

describe("Parcours steps", () => {
  it("seeds the 21 real steps — numbered 01 to 21, all 'a-faire' — on every new project", async () => {
    const client = await registerAndLogin("fresh-project@example.com");
    const project = await client.post("/projects").send({ code: "P.900", name: "Nouveau" });

    const steps = await client.get(`/projects/${project.body.id}/steps`);
    expect(steps.status).toBe(200);
    expect(steps.body).toHaveLength(21);
    expect(steps.body.map((s: { number: number }) => s.number)).toEqual(Array.from({ length: 21 }, (_, i) => i + 1));
    expect(steps.body.every((s: { status: string }) => s.status === "a-faire")).toBe(true);
    // Chaque étape porte son vrai titre (pas de placeholder générique).
    expect(steps.body[0].title).toBe("Parcelle / Site existant");
  });

  it("never lets one user read another user's steps", async () => {
    const owner = await registerAndLogin("steps-owner@example.com");
    const project = await owner.post("/projects").send({ code: "P.901", name: "Privé" });
    const intruder = await registerAndLogin("steps-intruder@example.com");

    const res = await intruder.get(`/projects/${project.body.id}/steps`);
    expect(res.status).toBe(404);
    const patch = await intruder.patch(`/projects/${project.body.id}/steps/2`).send({ fields: { f1: "x" } });
    expect(patch.status).toBe(404);
    const decide = await intruder.post(`/projects/${project.body.id}/steps/2/harmonie/H01-A`).send({ status: "retained" });
    expect(decide.status).toBe(404);
    const programme = await intruder.put(`/projects/${project.body.id}/programme`).send({ type: "tertiaire", baseArea: 1, mode: "cible", custom: {} });
    expect(programme.status).toBe(404);
  });

  it("serves each step with the prototype's real form, transmission targets and three Harmonie proposals", async () => {
    const client = await registerAndLogin("forms@example.com");
    const project = await client.post("/projects").send({ code: "P.902", name: "Formulaires" });
    const steps = (await client.get(`/projects/${project.body.id}/steps`)).body as Array<Record<string, any>>;
    const byNumber = (n: number) => steps.find((s) => s.number === n)!;

    // 17 étapes à formulaire métier, 1 synthèse (21), 3 étapes outillées sans formulaire (01, 10, 11).
    expect(byNumber(2).form.fields.map((f: { key: string }) => f.key)).toEqual(["f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f9", "f10", "f11", "f12"]);
    expect(byNumber(2).form.fields[0]).toEqual({ key: "f1", label: "Zonage / règlement applicable", type: "text" });
    expect(byNumber(2).form.intro).toBe("Appliquer les règles à la parcelle réelle et produire une enveloppe constructible traçable.");
    expect(byNumber(14).form.fields.filter((f: { type: string }) => f.type === "number")).toHaveLength(10);
    expect(byNumber(19).form.fields.find((f: { key: string }) => f.key === "f8")).toEqual({ key: "f8", label: "Date de décision", type: "date" });
    expect(byNumber(21).form.fields).toEqual([{ key: "summary", label: "Synthèse / livrable", type: "textarea" }]);
    expect(byNumber(1).form).toBeNull();
    expect(byNumber(10).form).toBeNull();
    expect(byNumber(11).form).toBeNull();

    expect(byNumber(2).transmitsTo).toEqual([6, 9, 10, 16]);
    expect(byNumber(2).proposals.map((q: { id: string; ref: string }) => [q.id, q.ref])).toEqual([["H01-A", "H02-A"], ["H01-B", "H02-B"], ["H01-C", "H02-C"]]);
    expect(byNumber(2).proposals[0].title).toBe("Préserver l’intention, déplacer le dispositif");
    expect(byNumber(2).proposals[0].stateLabel).toBe("Proposée");
    expect(byNumber(2).retainedCount).toBe(0);
    // Sans type de bâtiment déclaré, le profil est « Type à préciser », comme dans le prototype.
    expect(byNumber(2).profile.label).toBe("Type à préciser");
    expect(byNumber(2).proposals[0].why).toBe("Comparer accueil extérieur, espace ouvert et desserte sans supposer un usage intérieur.");
  });

  it("stores form answers with the field's type, rejects unknown keys and bad numbers, and only marks 'termine' on request", async () => {
    const client = await registerAndLogin("answers@example.com");
    const project = await client.post("/projects").send({ code: "P.903", name: "Réponses" });
    const url = `/projects/${project.body.id}/steps/14`;

    const unknown = await client.patch(url).send({ fields: { zz: "x" } });
    expect(unknown.status).toBe(400);
    const notNumber = await client.patch(url).send({ fields: { f1: "mille" } });
    expect(notNumber.status).toBe(400);

    // Scénario rejoué du prototype : f1=1000, f9=400 saisis comme texte d'un <input type=number>.
    const saved = await client.patch(url).send({ fields: { f1: "1000", f9: "400" } });
    expect(saved.status).toBe(200);
    expect(saved.body.content.fields).toEqual({ f1: 1000, f9: 400 });
    // Une saisie fait passer l'étape « en cours », jamais « terminée » toute seule.
    expect(saved.body.status).toBe("en-cours");

    const reread = (await client.get(url)).body;
    expect(reread.content.fields).toEqual({ f1: 1000, f9: 400 });

    const cleared = await client.patch(url).send({ fields: { f9: null } });
    expect(cleared.body.content.fields).toEqual({ f1: 1000 });

    const done = await client.patch(url).send({ status: "termine" });
    expect(done.body.status).toBe("termine");

    // Étape 19 : seules les quatre issues du prototype sont acceptées.
    const badDecision = await client.patch(`/projects/${project.body.id}/steps/19`).send({ fields: { decision: "Peut-être" } });
    expect(badDecision.status).toBe(400);
    const goodDecision = await client.patch(`/projects/${project.body.id}/steps/19`).send({ fields: { decision: "GO sous conditions", f8: "2026-10-01" } });
    expect(goodDecision.body.content.fields).toEqual({ decision: "GO sous conditions", f8: "2026-10-01" });
    const badDate = await client.patch(`/projects/${project.body.id}/steps/19`).send({ fields: { f8: "demain" } });
    expect(badDate.status).toBe(400);
  });

  it("applies the Harmonie rules server-side: retain, replace the retained variant, refuse an unmotivated dismissal, reset downstream steps and a premature GO", async () => {
    const client = await registerAndLogin("harmonie@example.com");
    const project = await client.post("/projects").send({ code: "P.904", name: "Harmonie" });
    const pid = project.body.id as string;

    // Étape 6 (cible de l'étape 2) marquée terminée, et un GO déjà pris à l'étape 19.
    await client.patch(`/projects/${pid}/steps/6`).send({ status: "termine" });
    await client.patch(`/projects/${pid}/steps/19`).send({ fields: { decision: "GO" }, status: "termine" });

    const retained = await client.post(`/projects/${pid}/steps/2/harmonie/H01-A`).send({ status: "retained" });
    expect(retained.status).toBe(200);
    expect(retained.body.retainedCount).toBe(1);
    expect(retained.body.proposals[0].stateLabel).toBe("Retenue");
    expect(retained.body.status).toBe("en-cours");

    const replaced = await client.post(`/projects/${pid}/steps/2/harmonie/H01-B`).send({ status: "retained" });
    expect(replaced.body.retainedCount).toBe(1);
    expect(replaced.body.proposals[0].decision.status).toBe("dismissed");
    expect(replaced.body.proposals[0].decision.notes).toBe("Remplacée par H01-B");

    const unmotivated = await client.post(`/projects/${pid}/steps/2/harmonie/H01-C`).send({ status: "dismissed", notes: "non" });
    expect(unmotivated.status).toBe(422);
    expect(unmotivated.body.message).toBe("Décrivez votre adaptation ou votre motif (8 caractères minimum).");

    const drawnTooEarly = await client.post(`/projects/${pid}/steps/2/harmonie/H01-C`).send({ status: "drawn", owner: "X", proof: "plan de principe" });
    expect(drawnTooEarly.status).toBe(422);

    const steps = (await client.get(`/projects/${pid}/steps`)).body as Array<Record<string, any>>;
    // L'étape 6 recevait l'intention : elle n'est plus « terminée ».
    expect(steps.find((s) => s.number === 6)!.status).toBe("en-cours");
    expect(steps.find((s) => s.number === 6)!.incoming.map((q: { ref: string }) => q.ref)).toEqual(["H02-B"]);
    // Le GO pris avant une intention modifiée en amont est rétrogradé.
    expect(steps.find((s) => s.number === 19)!.content.fields.decision).toBe("À reprendre");
    expect(steps.find((s) => s.number === 19)!.status).toBe("en-cours");
    // Une étape qui n'était pas ciblée reste intacte.
    expect(steps.find((s) => s.number === 3)!.status).toBe("a-faire");
  });

  it("exposes the programme repartition with the prototype's defaults, recomputes on update and validates the type", async () => {
    const client = await registerAndLogin("programme@example.com");
    const project = await client.post("/projects").send({ code: "P.905", name: "Programme" });
    const url = `/projects/${project.body.id}/programme`;

    const defaults = (await client.get(url)).body;
    expect(defaults.repartition).toMatchObject({ type: "tertiaire", baseArea: null, mode: "cible", custom: {}, stored: false });
    expect(defaults.totals.supportPercent).toBe(28);
    expect(defaults.totals).toMatchObject({ baseArea: null, supportArea: null, netArea: null }); // aucune surface n'est inventée
    expect(defaults.rows.map((r: { key: string; ratio: number }) => [r.key, r.ratio])).toEqual([["circulation", 15], ["technique", 6], ["sanitaires", 2], ["convivialite", 5]]);
    expect(defaults.programmeCase).toBeNull();

    const bad = await client.put(url).send({ type: "chalet", baseArea: 500, mode: "cible", custom: {} });
    expect(bad.status).toBe(400);

    const updated = await client.put(url).send({ type: "residentiel", baseArea: 500, mode: "max", custom: { circulation: 20 } });
    expect(updated.status).toBe(200);
    expect(updated.body.repartition.stored).toBe(true);
    expect(updated.body.rows.find((r: { key: string }) => r.key === "circulation").ratio).toBe(20);
    expect(updated.body.rows.find((r: { key: string }) => r.key === "sanitaires").ratio).toBe(0);
    // Champs vidés : `null` en base, relus `null`, jamais 0 ni la fourchette du type ; un 0 saisi reste 0.
    const vide = await client.put(url).send({ type: "residentiel", baseArea: null, mode: "max", custom: { circulation: null, technique: 0 } });
    expect(vide.status).toBe(200);
    const relu = (await client.get(url)).body;
    expect(relu.repartition).toMatchObject({ baseArea: null, custom: { circulation: null, technique: 0 }, stored: true });
    expect(relu.totals).toMatchObject({ baseArea: null, supportPercent: null, supportArea: null, partiel: { nonEvalues: 1 } });
    expect((await client.put(url).send({ type: "residentiel", baseArea: 0, mode: "max", custom: {} })).body.totals).toMatchObject({ baseArea: 0, supportArea: 0 });
    // Le type choisi ici pilote le profil Harmonie des étapes.
    const step4 = (await client.get(`/projects/${project.body.id}/steps/4`)).body;
    expect(step4.profile.label).toBe("Habitation");
  });
});

describe("examples", () => {
  it("lists the importable examples with real, non-zero counts", async () => {
    const client = await registerAndLogin("browser@example.com");
    const res = await client.get("/examples");
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThanOrEqual(2);
    const complet = res.body.find((e: { id: string }) => e.id === "p118-exemple-complet");
    expect(complet.stepsWithContent).toBe(21);
  });

  it("imports an example into a new project the importing user owns, with real step content", async () => {
    const client = await registerAndLogin("importer@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    expect(imported.status).toBe(201);
    expect(imported.body.sourceExampleId).toBe("p118-exemple-complet");

    // Le projet importé appartient bien à l'utilisateur (pas une référence partagée).
    const listed = await client.get("/projects");
    expect(listed.body.map((p: { id: string }) => p.id)).toContain(imported.body.id);

    // « Documents de base intégrés » (SEED888_FILES) : 118_exemple.kmz en source de l'étape 01, ZONE-I-5.pdf de l'étape 02,
    // octets conservés, téléchargeables en pièce jointe, listés sur le projet.
    const detail = (await client.get(`/projects/${imported.body.id}`)).body;
    expect(detail.baseDocuments.caption).toBe("Scénario étudié : P.118 — pôle tertiaire, services aux entreprises & formation.");
    expect(detail.baseDocuments.files.map((f: { name: string; stepNumber: number; size: number }) => [f.name, f.stepNumber, f.size])).toEqual([
      ["118_exemple.kmz", 1, 1566],
      ["ZONE-I-5.pdf", 2, 2271817],
    ]);
    const kmz = detail.baseDocuments.files[0];
    const download = await client.get(`/projects/${imported.body.id}/steps/1/files/${kmz.id}`).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(download.status).toBe(200);
    expect(download.headers["content-disposition"]).toMatch(/^attachment; filename="118_exemple.kmz"/);
    expect((download.body as Buffer).length).toBe(1566);
    expect((download.body as Buffer).subarray(0, 2).toString("latin1")).toBe("PK");
    expect((await client.get(`/projects/${imported.body.id}/steps/2/files`)).body.map((f: { name: string }) => f.name)).toEqual(["ZONE-I-5.pdf"]);

    const steps = await client.get(`/projects/${imported.body.id}/steps`);
    expect(steps.body).toHaveLength(21);
    expect(steps.body.every((s: { status: string }) => s.status === "termine")).toBe(true);
    expect(steps.body[0].content.decision).toContain("B.265");

    // « Réponses renseignées » : les 12 rubriques de l'étape 02, chaque valeur nommant sa nature.
    const step2 = steps.body.find((s: { number: number }) => s.number === 2);
    expect(Object.keys(step2.content.fields)).toHaveLength(12);
    expect(step2.content.fields.f1).toMatch(/^\[DONNÉE \/ CALCUL DU FICHIER SOURCE\]/);
    expect(step2.content.fields.f2).toMatch(/^\[HYPOTHÈSE RETENUE POUR L’EXEMPLE\]/);
    // Le choix Harmonie illustré (A) est « adapté » avec la décision du récit comme texte transmis, le responsable, la preuve et la
    // fiche EX-P118-02 déclarés par l'exemple ; les autres partis sont écartés avec les alternatives comme motif (`makeProject` du prototype).
    expect(step2.retainedCount).toBe(1);
    expect(step2.proposals[0].decision).toMatchObject({ status: "adapted", owner: "Maître d’ouvrage / programmiste — rôles de démonstration", link: "EX-P118-02", adaptedText: step2.content.decision });
    expect(step2.proposals[0].text).toBe(step2.content.decision);
    expect(step2.proposals[0].stateLabel).toBe("Adaptée et retenue");
    expect(step2.proposals.slice(1).map((q: { decision: { status: string; notes: string } }) => [q.decision.status, q.decision.notes.startsWith("Alternative non retenue dans ce scénario. ")])).toEqual([
      ["dismissed", true],
      ["dismissed", true],
    ]);
    // L'étape 02 reçoit l'intention du site (01) telle que l'exemple la formule ; l'étape 03 aussi (`q.targets.push(3)` de l'exemple).
    const step1 = steps.body.find((s: { number: number }) => s.number === 1);
    expect(step2.incoming.map((q: { origin: number; text: string }) => [q.origin, q.text])).toContainEqual([1, step1.content.decision]);
    const step3 = steps.body.find((s: { number: number }) => s.number === 3);
    expect(step3.incoming.map((q: { origin: number }) => q.origin)).toContain(1);
    expect(step1.proposals.find((q: { retained: boolean }) => q.retained).targets).toEqual([2, 4, 6, 9, 10, 3]);
    expect(step2.profile.label).toBe("Formation & bureaux");
    // Étape 14 : les montants sont des nombres, le KPI finance est donc calculable (24 M = 24 M, solde 0).
    const step14 = steps.body.find((s: { number: number }) => s.number === 14);
    expect(step14.content.fields.f1).toBe(3200000);
    expect(step14.content.fields.f10).toBe(14000000);

    // Répartition liée au modèle : sommes calculées depuis les 74 fiches d'espaces, pas recopiées.
    const programme = (await client.get(`/projects/${imported.body.id}/programme`)).body;
    expect(programme.repartition.type).toBe("mixte");
    expect(programme.programmeCase.spaceCount).toBe(74);
    expect(programme.programmeCase.sums.principal).toBeCloseTo(1366.02, 1);
    expect(programme.programmeCase.sums.circulation).toBeCloseTo(567.49, 1);
    expect(programme.programmeCase.sums.programme).toBeCloseTo(2932.26, 1);
  });

  it("404s on an unknown example id instead of silently creating an empty project", async () => {
    const client = await registerAndLogin("badimport@example.com");
    const res = await client.post("/examples/does-not-exist/import");
    expect(res.status).toBe(404);
    const listed = await client.get("/projects");
    expect(listed.body).toHaveLength(0);
  });

  it("imports P.118's complete native architecture (levels, objects, elevation precision, relations) — not just the step text", async () => {
    const client = await registerAndLogin("architecture@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    expect(imported.status).toBe(201);
    const projectId = imported.body.id as string;

    const model = await client.get(`/projects/${projectId}/atelier/model`);
    expect(model.status).toBe(200);
    const modele = model.body.modele as { niveaux: Record<string, { elevation: number }>; objets: Record<string, { classe: string; niveauId: string; params: Record<string, unknown> }> };
    // Les 6 niveaux du modèle natif (sous-sol à R+3), jamais arrondis.
    expect(Object.keys(modele.niveaux)).toHaveLength(6);
    expect(modele.niveaux["mezz"]!.elevation).toBeCloseTo(3.2, 10);
    expect(modele.niveaux["ss"]!.elevation).toBeCloseTo(-3.2, 10);
    // La mezzanine (cœur de cet exemple) porte bien ses murs, poteaux, portes, fenêtres, escaliers et pièces réels.
    const mezz = Object.values(modele.objets).filter((o) => o.niveauId === "mezz");
    const classes = new Set(mezz.map((o) => o.classe));
    for (const attendue of ["mur", "poteau", "porte", "fenetre", "escalier", "piece"]) expect(classes.has(attendue)).toBe(true);
    // Une porte référence son mur hôte, qui existe et est un mur.
    const porte = mezz.find((o) => o.classe === "porte")!;
    expect(modele.objets[porte.params["murHoteId"] as string]?.classe).toBe("mur");
    expect(Object.keys(modele.objets)).toHaveLength(1754);

    // Un deuxième import du même exemple ne doit pas entrer en collision
    // d'identifiants avec le premier (ids natifs préfixés par projet).
    const imported2 = await client.post("/examples/p118-exemple-complet/import");
    expect(imported2.status).toBe(201);
    expect(imported2.body.id).not.toBe(projectId);
  });
});

describe("Atelier — modèle typé de l'exemple", () => {
  it("sert le modèle importé à sa révision ; une commande sur une révision périmée est refusée ; un mur ajouté au RDC est persisté", async () => {
    const client = await registerAndLogin("atelier@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    const pid = imported.body.id as string;

    const model = await client.get(`/projects/${pid}/atelier/model`);
    expect(model.status).toBe(200);
    expect(model.body.revision).toBe(1);
    expect(model.body.nativeId).toBe("p118-demo-v819");
    const murs = (etat: { objets: Record<string, { classe: string; niveauId: string }> }) => Object.values(etat.objets).filter((o) => o.classe === "mur" && o.niveauId === "rdc").length;
    expect(murs(model.body.modele)).toBe(39);
    // Les calques et la parcelle cadastrale sont conservés (pas une projection aplatie).
    expect(Object.keys(model.body.modele.calques)).toContain("Escaliers");
    expect(model.body.modele.site.parcelle.origineLocale.frame).toBe("cadastral");

    // Écritures : sur une copie de travail — la référence refuse toute écriture du modèle (D-194).
    const work = (await client.post(`/projects/${pid}/copies`).send({ name: "Copie de travail" })).body.id as string;
    const stale = await client.post(`/projects/${work}/atelier/commands`).send(lot(0, [{ type: "mur.tracer", params: { niveauId: "rdc", a: pt(0, 0), b: pt(4, 0), epaisseur: m(0.2), hauteur: m(3.2) } }]));
    expect(stale.status).toBe(409);
    expect(stale.body.motif).toBe("revision");

    const saved = await client.post(`/projects/${work}/atelier/commands`).send(lot(1, [{ type: "mur.tracer", params: { niveauId: "rdc", a: pt(0, 0), b: pt(4, 0), epaisseur: m(0.2), hauteur: m(3.2), calqueId: "Murs" } }]));
    expect(saved.status).toBe(200);
    expect(saved.body.revision).toBe(2);
    expect(murs((await client.get(`/projects/${work}/atelier/model`)).body.modele)).toBe(40);
    expect(murs((await client.get(`/projects/${pid}/atelier/model`)).body.modele)).toBe(39); // la référence n'a pas bougé

    // Un projet vierge n'a pas de modèle ; un autre utilisateur n'accède pas à celui-ci.
    const blank = await client.post("/projects").send({ code: "P.906", name: "Vierge" });
    expect((await client.get(`/projects/${blank.body.id}/atelier/model`)).status).toBe(404);
    const intruder = await registerAndLogin("atelier-intruder@example.com");
    expect((await intruder.get(`/projects/${pid}/atelier/model`)).status).toBe(404);
  });
});

describe("Parcelle — contrat de l'outil et transmission au modèle", () => {
  const S01 = [
    { id: "B.266", x: 321946.82, y: 347183.88 },
    { id: "B.267", x: 321954.11, y: 347215.38 },
    { id: "B.268", x: 321995.84, y: 347186.25 },
    { id: "B.265", x: 321978.68, y: 347161.67 },
  ];

  it("serves the tool's /api/parcels contract per project: list, create, revision checks, delete", async () => {
    const client = await registerAndLogin("parcelle@example.com");
    const project = await client.post("/projects").send({ code: "P.907", name: "Parcelle" });
    const base = `/projects/${project.body.id}/parcels`;

    const empty = await client.get(base);
    expect(empty.body).toMatchObject({ files: [], initialized: false });

    const id = "11111111-2222-4333-8444-555555555555";
    const created = await client.put(`${base}/${id}`).send({ data: { name: "Lot 118 · El Mansouria", crs: "EPSG:26191", points: S01, source: "s01" }, revision: 0 });
    expect(created.status).toBe(201);
    expect(created.body.file).toMatchObject({ id, number: 1, name: "Lot 118 · El Mansouria", crs: "EPSG:26191", revision: 1, boundaryCount: 4 });
    expect(created.body.file.area).toBeCloseTo(1345.5476, 3);
    expect(created.body.file.perimeter).toBeCloseTo(152.0389, 3);

    const listed = await client.get(base);
    expect(listed.body.initialized).toBe(true);
    expect(listed.body.files).toHaveLength(1);

    const stale = await client.put(`${base}/${id}`).send({ data: { name: "Lot 118", crs: "EPSG:26191", points: S01 }, revision: 0 });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatch(/modifiée dans une autre fenêtre/);
    const updated = await client.put(`${base}/${id}`).send({ data: { name: "Lot 118 corrigé", crs: "EPSG:26191", points: S01 }, revision: 1 });
    expect(updated.status).toBe(200);
    expect(updated.body.file.revision).toBe(2);

    const one = await client.get(`${base}/${id}`);
    expect(one.body.file.data.name).toBe("Lot 118 corrigé");

    const badCrs = await client.put(`${base}/other-id`).send({ data: { name: "x", crs: "EPSG:4326", points: S01 }, revision: 0 });
    expect(badCrs.status).toBe(400);

    const wrongRevision = await client.delete(`${base}/${id}`).send({ revision: 1 });
    expect(wrongRevision.status).toBe(409);
    const removed = await client.delete(`${base}/${id}`).send({ revision: 2 });
    expect(removed.status).toBe(200);
    expect(removed.body).toMatchObject({ removed: id, files: [], next: null });
    // Après suppression, l'outil sait que le projet a déjà été initialisé (pas de parcelle d'exemple réinjectée).
    expect((await client.get(base)).body.initialized).toBe(true);

    const intruder = await registerAndLogin("parcelle-intruder@example.com");
    expect((await intruder.get(base)).status).toBe(404);
  });

  it("transmits a parcel to the typed model like acceptParcel: parcel and setback envelope written by commands, then a conflict once a building exists", async () => {
    const client = await registerAndLogin("transmit@example.com");
    const project = await client.post("/projects").send({ code: "P.908", name: "Transmission" });
    const pid = project.body.id as string;
    const id = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    await client.put(`/projects/${pid}/parcels/${id}`).send({
      data: { name: "Lot 118", crs: "EPSG:26191", parcelNumber: "118", points: S01, source: "s01", design: { commune: "El Mansouria", setback: { mode: "uniform", value: 5, rule: "Hypothèse de travail" } }, dossier: { parcel: { officialArea: "1346" } } },
      revision: 0,
    });
    const t1 = await client.post(`/projects/${pid}/parcels/${id}/transmit`);
    expect(t1.status).toBe(200);
    expect(t1.body.transmission.status).toBe("linked");
    expect(t1.body.transmission.parcel).toMatchObject({ name: "Lot 118", crs: "EPSG:26191", parcelNumber: "118", boundaryCount: 4 });
    expect(t1.body.transmission.parcel.area).toBeCloseTo(1345.5476, 3);
    const nativeId = t1.body.transmission.nativeId as string;
    expect(nativeId).toMatch(/^fadi-/);
    // Même signature → aucune nouvelle écriture (rechargement, clic sans saisie).
    const again = await client.post(`/projects/${pid}/parcels/${id}/transmit`);
    expect(again.body.transmission.at).toBe(t1.body.transmission.at);

    const model = (await client.get(`/projects/${pid}/atelier/model`)).body;
    expect(model.nativeId).toBe(nativeId);
    const parcelle = model.modele.site.parcelle;
    expect(parcelle.sommets.map((x: { id: string }) => x.id)).toEqual(["B.266", "B.267", "B.268", "B.265"]);
    expect(parcelle.sommets[0].cadastral).toMatchObject({ x: 321946.82, y: 347183.88, frame: "cadastral", crs: "EPSG:26191" });
    expect(parcelle.aire.value).toBeCloseTo(1345.5476, 3);
    expect(parcelle.aireOfficielle).toEqual({ value: 1346, unit: "m2" });
    expect(parcelle.champs.setback.distance).toBe(5);
    expect(parcelle.champs.setback.envelope).toHaveLength(4);
    expect(parcelle.champs.setback.area).toBeCloseTo(689.23, 1);
    expect(parcelle.champs.validation.state).toBe("DECLARED");
    expect(model.revision).toBeGreaterThanOrEqual(1);
    const journal = (await client.get(`/projects/${pid}/atelier/journal?apres=0`)).body;
    expect(journal.entrees.map((e: { label: string }) => e.label)).toContain("Parcelle transmise depuis l'étape 01");

    // Un bâtiment existe désormais (un mur) : déplacer une borne est un conflit explicite, le modèle n'est pas touché.
    const rev = model.revision as number;
    expect((await client.post(`/projects/${pid}/atelier/commands`).send(lot(rev, [{ type: "niveau.creer", params: { id: "rdc", nom: "RDC", elevation: 0 } }, { type: "mur.tracer", params: { niveauId: "rdc", a: pt(0, 0), b: pt(4, 0), epaisseur: m(0.2), hauteur: m(3) } }]))).status).toBe(200);
    const moved = S01.map((p, i) => (i === 0 ? { ...p, x: p.x + 2 } : p));
    // La capture de l'outil est transmise telle quelle (corps `data`), avant même que l'outil n'ait enregistré son fichier.
    const t2 = await client.post(`/projects/${pid}/parcels/${id}/transmit`).send({ data: { name: "Lot 118", crs: "EPSG:26191", points: moved } });
    expect(t2.body.transmission.status).toBe("conflict");
    expect(t2.body.transmission.reason).toMatch(/un bâtiment est déjà dessiné/);
    const after = (await client.get(`/projects/${pid}/atelier/model`)).body;
    expect(after.modele.site.parcelle.sommets[0].cadastral.x).toBeCloseTo(321946.82, 2);
    const listed = await client.get(`/projects/${pid}/parcels`);
    expect(listed.body.transmission.status).toBe("conflict");
    expect(listed.body.files[0].revision).toBe(1);
    // Une capture invalide est refusée sans toucher à la transmission courante.
    const bad = await client.post(`/projects/${pid}/parcels/${id}/transmit`).send({ data: { name: "Lot 118", crs: "EPSG:9999", points: moved } });
    expect(bad.status).toBe(400);
  });

  it("gives the imported P.118 project its parcel file in the tool, already linked to the model", async () => {
    const client = await registerAndLogin("parcelle-p118@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    const list = await client.get(`/projects/${imported.body.id}/parcels`);
    expect(list.body.files).toHaveLength(1);
    expect(list.body.files[0]).toMatchObject({ parcelNumber: "118", crs: "EPSG:26191", boundaryCount: 4, number: 1 });
    expect(list.body.files[0].area).toBeCloseTo(1345.5476, 3);
    expect(list.body.transmission.status).toBe("linked");
    const file = (await client.get(`/projects/${imported.body.id}/parcels/${list.body.files[0].id}`)).body.file;
    expect(file.data.points.map((p: { id: string }) => p.id)).toEqual(["B.266", "B.267", "B.268", "B.265"]);
    expect(file.data.dossier.parcel.officialArea).toBe("1346");
  });
});

describe("Étape 01 — propositions de site Harmonie calculées sur la parcelle", () => {
  const S01 = [
    { id: "B.266", x: 321946.82, y: 347183.88 },
    { id: "B.267", x: 321954.11, y: 347215.38 },
    { id: "B.268", x: 321995.84, y: 347186.25 },
    { id: "B.265", x: 321978.68, y: 347161.67 },
  ];

  it("offers A/B/C without zoning on a project without parcel, then zones the transmitted contour; site data drive the recommendation", async () => {
    const client = await registerAndLogin("site@example.com");
    const project = await client.post("/projects").send({ code: "P.910", name: "Site" });
    const pid = project.body.id as string;
    const empty = (await client.get(`/projects/${pid}/steps/1`)).body;
    expect(empty.proposals.map((q: { id: string }) => q.id)).toEqual(["H00-A", "H00-B", "H00-C"]);
    expect(empty.proposals[0].title).toBe("Accueil ouvert, jardin en retrait");
    expect(empty.proposals[0].zoning).toBeNull();
    expect(empty.proposals[0].recommended).toBe(true);
    expect(empty.site.parcel.vertexCount).toBe(0);
    expect(empty.site.geo.center).toBeNull();
    expect(empty.site.recommendation.key).toBe("A");

    // Une parcelle transmise au modèle → zonage calculé sur son contour, géolocalisation par conversion explicite.
    const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    await client.put(`/projects/${pid}/parcels/${id}`).send({ data: { name: "Lot 118", crs: "EPSG:26191", parcelNumber: "118", points: S01 }, revision: 0 });
    await client.post(`/projects/${pid}/parcels/${id}/transmit`);
    const zoned = (await client.get(`/projects/${pid}/steps/1`)).body;
    expect(zoned.site.parcel.vertexIds).toEqual(["B.266", "B.267", "B.268", "B.265"]);
    expect(zoned.site.parcel.area).toBeCloseTo(1345.5476, 3);
    expect(zoned.site.geo.center.frame).toBe("geographic");
    expect(zoned.site.geo.center.lon).toBeCloseTo(-7.31968, 4);
    expect(zoned.site.geo.center.lat).toBeCloseTo(33.70822, 4);
    expect(zoned.site.geo.source).toMatch(/^Conversion EPSG:26191 → WGS84/);
    const a = zoned.proposals[0];
    expect(a.zoning.edgeAssumed).toBe(true);
    expect(a.zoning.zones.map((z: { id: string }) => z.id)).toEqual(["arrival", "study", "garden", "service"]);
    expect(a.zoning.zones[1].area / zoned.site.parcel.area).toBeCloseTo(0.5, 3);
    expect(a.why).toContain("le premier côté sert uniquement de repère graphique");

    // Données du site : approche documentée sans source → refus du prototype.
    const refused = await client.put(`/projects/${pid}/steps/1/site`).send({ frontageEdge: 3, approachStatus: "documented", priority: "service", frontContext: "unknown", backContext: "built", source: "", note: "" });
    expect(refused.status).toBe(422);
    expect(refused.body.message).toBe("Pour une approche documentée, choisissez son côté et indiquez sa source.");
    const saved = await client.put(`/projects/${pid}/steps/1/site`).send({ frontageEdge: 3, approachStatus: "documented", priority: "service", frontContext: "unknown", backContext: "built", source: "Relevé photo du 12/03/2026", note: "Accès par la piste sud." });
    expect(saved.status).toBe(200);
    expect(saved.body.site.recommendation.key).toBe("C");
    expect(saved.body.proposals[2].recommended).toBe(true);
    expect(saved.body.proposals[0].recommended).toBe(false);
    expect(saved.body.proposals[0].zoning.edge).toBe(3);
    expect(saved.body.proposals[0].zoning.edgeAssumed).toBe(false);
    expect(saved.body.proposals[0].why).toContain("Approche étudiée depuis B.265 → B.266, déclarée documentée.");
    expect(saved.body.proposals[0].why).toContain("Contexte arrière déclaré : masse bâtie");
    expect(saved.body.content.harmonie.revision).toBe(1);
    expect(saved.body.status).toBe("en-cours");

    // « Collecter centre + sommets » : les altitudes reçues du service (contrôlées par le navigateur) deviennent l'altimétrie du
    // site — modèle de terrain, non relevé —, l'empreinte change et les propositions citent l'amplitude ; forme contrôlée.
    expect((await client.put(`/projects/${pid}/steps/1/site/elevation`).send({ points: [] })).status).toBe(400);
    expect((await client.put(`/projects/${pid}/steps/1/site/elevation`).send({ points: [[-7.3, 33.7, 10], [200, 33.7, 11]] })).status).toBe(422); // hors plage du service
    const collected = await client.put(`/projects/${pid}/steps/1/site/elevation`).send({ points: [[-7.3196824, 33.7082212, 42.5], [-7.3198, 33.708, 40.1], [-7.3195, 33.7084, 44.9]] });
    expect(collected.status).toBe(200);
    expect(collected.body.site.observations.elevation).toMatchObject({ source: "MapTiler Elevation API", status: "Modèle de terrain · non relevé topographique", points: [[-7.3196824, 33.7082212, 42.5], [-7.3198, 33.708, 40.1], [-7.3195, 33.7084, 44.9]] });
    expect(collected.body.site.observations.elevation.range).toBeCloseTo(4.8, 9);
    expect(collected.body.proposals[0].why).toContain("Altimétrie de service : amplitude 4,8 m sur les points reçus");
    expect((await client.get(`/projects/${pid}/steps/1`)).body.site.observations.source).toBe("Relevé photo du 12/03/2026"); // le reste des données du site est conservé

    // Retenir B → intention reçue par l'étape 02 (cible de l'étape 01).
    const retained = await client.post(`/projects/${pid}/steps/1/harmonie/H00-B`).send({ status: "retained" });
    expect(retained.status).toBe(200);
    expect(retained.body.retainedCount).toBe(1);
    const step2 = (await client.get(`/projects/${pid}/steps/2`)).body;
    expect(step2.incoming.map((q: { id: string }) => q.id)).toContain("H00-B");
  });

  it("imports the P.118 example with its declared site data: approach edge B.265 → B.266, contexts, working geographic mark, choice A retained", async () => {
    const client = await registerAndLogin("site-p118@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    const step1 = (await client.get(`/projects/${imported.body.id}/steps/1`)).body;
    expect(step1.site.observations).toMatchObject({ frontageEdge: 3, approachStatus: "hypothesis", priority: "balanced", frontContext: "open", backContext: "vegetation" });
    expect(step1.site.observations.source).toMatch(/^S01 \/ géoréférencement du dossier/);
    expect(step1.site.frontage).toBe(3);
    expect(step1.site.geo.center.lon).toBeCloseTo(-7.31968, 4);
    expect(step1.proposals[0].why).toContain("Approche étudiée depuis B.265 → B.266, hypothétique.");
    expect(step1.proposals[0].why).toContain("Contexte arrière déclaré : végétation");
    expect(step1.proposals[0].retained).toBe(true);
    expect(step1.retainedCount).toBe(1);
    expect(step1.proposals[0].zoning.zones[0].area / step1.site.parcel.area).toBeCloseTo(0.15, 3);
  });
});

describe("Sources de l'étape — pièces jointes par étape", () => {
  it("uploads, lists, downloads as attachment and deletes a file of a step, only for the project's owner", async () => {
    const client = await registerAndLogin("sources@example.com");
    const project = await client.post("/projects").send({ code: "P.911", name: "Sources" });
    const pid = project.body.id as string;
    const base = `/projects/${pid}/steps/3/files`;
    expect((await client.get(base)).body).toEqual([]);

    const content = Buffer.from("%PDF-1.4\n% Note de zone I-5 (démonstration)\n");
    const up = await client.post(base).set("Content-Type", "application/octet-stream").set("X-File-Name", encodeURIComponent("ZONE-I-5 règlement.pdf")).set("X-File-Type", "application/pdf").send(content);
    expect(up.status).toBe(201);
    expect(up.body.file).toMatchObject({ name: "ZONE-I-5 règlement.pdf", type: "application/pdf", size: content.length });
    const id = up.body.file.id as string;
    // Un fichier dont le navigateur annonce du JSON passe tel quel (octets bruts, pas d'analyse JSON côté serveur).
    const json = await client.post(base).set("Content-Type", "application/octet-stream").set("X-File-Name", "notes.json").set("X-File-Type", "application/json").send(Buffer.from('{"a":1}'));
    expect(json.status).toBe(201);
    const list = await client.get(base);
    expect(list.body.map((f: { name: string }) => f.name)).toEqual(["ZONE-I-5 règlement.pdf", "notes.json"]);
    expect((await client.get(`/projects/${pid}/steps/4/files`)).body).toEqual([]);

    const dl = await client.get(`${base}/${id}`).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(dl.status).toBe(200);
    expect(dl.headers["content-disposition"]).toMatch(/^attachment; filename="ZONE-I-5 r.glement.pdf"; filename\*=UTF-8''ZONE-I-5%20r%C3%A8glement\.pdf$/);
    expect(dl.headers["x-content-type-options"]).toBe("nosniff");
    expect(Buffer.from(dl.body).equals(content)).toBe(true);
    // Une pièce HTML n'est jamais servie comme page.
    const html = await client.post(base).set("Content-Type", "application/octet-stream").set("X-File-Name", "piege.html").set("X-File-Type", "text/html").send(Buffer.from("<script>alert(1)</script>"));
    const dlHtml = await client.get(`${base}/${html.body.file.id}`);
    expect(dlHtml.headers["content-type"]).toMatch(/^application\/octet-stream/);
    expect(dlHtml.headers["content-disposition"]).toMatch(/^attachment/);

    const missingName = await client.post(base).set("Content-Type", "application/octet-stream").send(Buffer.from("x"));
    expect(missingName.status).toBe(400);
    const empty = await client.post(base).set("Content-Type", "application/octet-stream").set("X-File-Name", "vide.txt").send(Buffer.alloc(0));
    expect(empty.status).toBe(400);

    const other = await registerAndLogin("sources-other@example.com");
    expect((await other.get(base)).status).toBe(404);
    expect((await other.get(`${base}/${id}`)).status).toBe(404);
    expect((await other.delete(`${base}/${id}`)).status).toBe(404);

    expect((await client.delete(`${base}/${id}`)).status).toBe(204);
    expect((await client.get(base)).body.map((f: { name: string }) => f.name)).toEqual(["notes.json", "piege.html"]);
    expect((await client.get(`${base}/${id}`)).status).toBe(404);

    // Vue d'ensemble du module Projets et sources : toutes les pièces, par étape.
    await client.post(`/projects/${pid}/steps/1/files`).set("Content-Type", "application/octet-stream").set("X-File-Name", "118_exemple.kmz").set("X-File-Type", "application/vnd.google-earth.kmz").send(Buffer.from("PK"));
    const all = await client.get(`/projects/${pid}/files`);
    expect(all.body.map((f: { stepNumber: number; name: string }) => `${f.stepNumber}:${f.name}`)).toEqual(["1:118_exemple.kmz", "3:notes.json", "3:piege.html"]);
    expect((await other.get(`/projects/${pid}/files`)).status).toBe(404);
  });
});

describe("Bibliothèque des bâtiments — cas de programme appliqué", () => {
  it("serves the library and a case, applies a variant to a project (repartition from the spaces, drafted texts, conflicts kept), adapts a line and reopens the decision", async () => {
    const client = await registerAndLogin("bibliotheque@example.com");
    const index = await client.get("/library/buildings");
    expect(index.status).toBe(200);
    expect(index.body.profiles).toHaveLength(10);
    expect(index.body.cases).toHaveLength(21);
    expect(index.body.steps).toHaveLength(21);
    expect(index.body.cases.find((c: { id: string }) => c.id === "office")).toMatchObject({ type: "tertiaire", capacity: 120, scenarioCount: 3 });
    const detail = await client.get("/library/buildings/hotel");
    expect(detail.status).toBe(200);
    expect(detail.body.case.scenarios.map((s: { id: string }) => s.id)).toHaveLength(3);
    expect(detail.body.references.length).toBeGreaterThan(0);
    expect((await client.get("/library/buildings/nope")).status).toBe(404);

    const project = await client.post("/projects").send({ code: "P.913", name: "Programme" });
    const pid = project.body.id as string;
    // Une réponse saisie à la main à l'étape 04 est conservée et signalée.
    await client.patch(`/projects/${pid}/steps/4`).send({ fields: { f1: "Mon positionnement, saisi à la main" } });
    const scenario = detail.body.case.scenarios[0];
    const applied = await client.post(`/projects/${pid}/programme/case`).send({ caseId: "hotel", scenarioId: scenario.id, jurisdiction: "Maroc", replaceText: false });
    expect(applied.status).toBe(201);
    expect(applied.body.applied).toMatchObject({ revision: 1, conflicts: 1 });
    const pc = applied.body.programmeCase;
    expect(pc).toMatchObject({ schema: "Parcours.ProgrammeCase", caseId: "hotel", scenarioId: scenario.id, revision: 1, jurisdiction: "Maroc", type: "hotelier", profileLabel: detail.body.case.profile.label });
    expect(pc.spaces).toHaveLength(scenario.spaces.length);
    expect(pc.conflicts).toEqual([{ stage: 4, field: "f1", current: "Mon positionnement, saisi à la main", proposed: expect.stringMatching(/^\[EXEMPLE \/ HYPOTHÈSE/) }]);
    // Répartition chargée depuis les fiches espaces (mode « cas »), totaux = sommes du cas.
    expect(applied.body.repartition.fromCase).toBe(true);
    expect(applied.body.repartition.type).toBe("hotelier");
    expect(applied.body.totals.baseArea).toBeCloseTo(pc.sums.total, 6);
    expect(applied.body.totals.supportPercent).toBeCloseTo((pc.sums.support / pc.sums.total) * 100, 6);
    // Textes générés dans les étapes : rubriques vides seulement, en-tête du prototype ; l'étape 19 ne reçoit aucun GO.
    const step4 = (await client.get(`/projects/${pid}/steps/4`)).body;
    expect(step4.content.fields.f1).toBe("Mon positionnement, saisi à la main");
    expect(step4.content.fields.f2).toMatch(/^\[EXEMPLE \/ HYPOTHÈSE · /);
    expect(step4.status).toBe("en-cours");
    const step19 = (await client.get(`/projects/${pid}/steps/19`)).body;
    expect(step19.content.fields.decision).toBeUndefined();
    expect(step19.content.fields.f3).toMatch(/aucune conclusion GO importée/);
    const step7 = (await client.get(`/projects/${pid}/steps/7`)).body;
    expect(step7.content.fields.f2).toContain(scenario.spaces[0].id);
    // Le profil Harmonie suit le type du cas.
    expect(step4.profile.key).toBe("hotel"); // « hotelier » → alias « hotel » du profil Harmonie

    // « Adopter cette proposition » : le champ conservé prend le texte proposé, l'ancien est archivé, l'écart disparaît ; un index périmé → 404.
    const adopted = await client.post(`/projects/${pid}/programme/conflicts/0/adopt`);
    expect(adopted.status).toBe(200);
    expect(adopted.body.adopted).toMatchObject({ stage: 4, field: "f1", current: "Mon positionnement, saisi à la main" });
    expect(adopted.body.programmeCase.conflicts).toEqual([]);
    expect((await client.get(`/projects/${pid}/steps/4`)).body.content.fields.f1).toMatch(/^\[EXEMPLE \/ HYPOTHÈSE/);
    expect((await client.post(`/projects/${pid}/programme/conflicts/0/adopt`)).status).toBe(404);
    expect((await client.post(`/projects/${pid}/programme/conflicts/x/adopt`)).status).toBe(400);
    expect(((await client.get(`/projects/${pid}/archive`)).body.project.programmeState.fieldHistory as unknown[]).length).toBe(1);

    // Décision prise, puis adaptation d'une ligne → décision « À reprendre », revues à reprendre, révision 2, conflits de variante inconnue refusés.
    await client.patch(`/projects/${pid}/steps/19`).send({ fields: { decision: "GO" }, status: "termine" });
    const spaceId = pc.spaces[0].id as string;
    const bad = await client.patch(`/projects/${pid}/programme/case/spaces/${spaceId}`).send({ quantity: "2.5" });
    expect(bad.status).toBe(422);
    expect(bad.body.message).toMatch(/Quantité entière/);
    const edited = await client.patch(`/projects/${pid}/programme/case/spaces/${spaceId}`).send({ quantity: 3 });
    expect(edited.status).toBe(200);
    expect(edited.body.programmeCase.revision).toBe(2);
    expect(edited.body.programmeCase.spaces[0]).toMatchObject({ quantity: 3, status: "hypothese" });
    expect(edited.body.programmeCase.scenarioLabel).toBe(`Adaptation projet · ${scenario.id}`);
    expect(edited.body.programmeCase.decisionReview).toMatchObject({ required: true, reason: "Quantités ou surfaces du programme modifiées : décision à réexaminer." });
    expect(edited.body.programmeCase.decisionHistoryCount).toBe(1);
    const after19 = (await client.get(`/projects/${pid}/steps/19`)).body;
    expect(after19.content.fields.decision).toBe("À reprendre");
    expect(after19.status).toBe("en-cours");
    // Appliquer une autre variante : révision 3, historique de 2 révisions archivées.
    const again = await client.post(`/projects/${pid}/programme/case`).send({ caseId: "hotel", scenarioId: detail.body.case.scenarios[1].id, jurisdiction: "France", replaceText: true });
    expect(again.body.programmeCase.revision).toBe(3);
    expect(again.body.programmeCase.history.map((h: { revision: number }) => h.revision)).toEqual([2]); // l’adaptation avance la révision en place, seule la variante appliquée est archivée
    expect(again.body.programmeCase.conflicts).toEqual([]);
    expect((await client.get(`/projects/${pid}/steps/4`)).body.content.fields.f1).toMatch(/^\[EXEMPLE \/ HYPOTHÈSE/);
    expect((await client.post(`/projects/${pid}/programme/case`).send({ caseId: "hotel", scenarioId: "nope", jurisdiction: "Maroc", replaceText: false })).status).toBe(400);
    // Un autre utilisateur ne voit rien.
    const other = await registerAndLogin("bibliotheque-other@example.com");
    expect((await other.post(`/projects/${pid}/programme/case`).send({ caseId: "hotel", scenarioId: scenario.id, jurisdiction: "Maroc", replaceText: false })).status).toBe(404);
  });

  it("gives the imported P.118 project its resolved programme case (74 fiches, revision 6) with the repartition loaded from it", async () => {
    const client = await registerAndLogin("bibliotheque-p118@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    const view = (await client.get(`/projects/${imported.body.id}/programme`)).body;
    expect(view.resolvedExample).toBe(true);
    expect(view.programmeCase).toMatchObject({ caseId: "parcours_lot118", revision: 6, spaceCount: 74 });
    expect(view.repartition.fromCase).toBe(true);
    expect(view.totals.baseArea).toBeCloseTo(view.programmeCase.sums.total, 6);
    expect(view.programmeCase.sums.principal).toBeCloseTo(1366.02, 1);
    expect(view.programmeCase.sums.programme).toBeCloseTo(2932.26, 1);
  });
});

describe("Étapes 10/11 — propositions localisées sur les locaux du modèle", () => {
  it("adds one local proposal per usable room of the imported P.118 model, retained independently of the partis, received by step 11", async () => {
    const client = await registerAndLogin("locals@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    const pid = imported.body.id as string;
    const step10 = (await client.get(`/projects/${pid}/steps/10`)).body;
    const partis = step10.proposals.filter((q: { group: string }) => q.group === "parti");
    const locals = step10.proposals.filter((q: { group: string }) => q.group === "local");
    expect(partis).toHaveLength(3);
    expect(locals.length).toBeGreaterThan(10);
    expect(step10.model.roomCount).toBeGreaterThanOrEqual(locals.length);
    expect(step10.model.floors.map((f: { id: string }) => f.id)).toEqual(["ss", "rdc", "mezz", "r1", "r2", "r3"]);
    const hall = locals.find((q: { title: string }) => /R01/.test(q.title));
    expect(hall).toBeDefined();
    expect(hall.id).toBe(`H09-LOCAL-${hall.roomId}`);
    expect(hall.ref).toBe(`H10-LOCAL-${hall.roomId}`);
    expect(hall.scope).toBe("Local du modèle courant");
    expect(hall.why).toMatch(/m² calculés sur le polygone/);
    expect(hall.source).toBe(`Modèle ${step10.model.nativeHash} · objet ${hall.objectId}`);
    expect(hall.targets).toEqual([11, 13, 16]);
    expect(step10.recommendation.key).toMatch(/^[AC]$/);
    // Un projet sans modèle n'a aucune proposition localisée.
    const blank = await client.post("/projects").send({ code: "P.914", name: "Sans modèle" });
    const blank10 = (await client.get(`/projects/${blank.body.id}/steps/10`)).body;
    expect(blank10.proposals.filter((q: { group: string }) => q.group === "local")).toHaveLength(0);
    expect(blank10.model).toBeNull();

    // Retenir le local (lien = identifiant du local), puis un parti : les deux restent retenus ; l'étape 11 reçoit l'intention.
    const retainedLocal = await client.post(`/projects/${pid}/steps/10/harmonie/${encodeURIComponent(hall.id)}`).send({ status: "retained" });
    expect(retainedLocal.status).toBe(200);
    const l = retainedLocal.body.proposals.find((q: { id: string }) => q.id === hall.id);
    expect(l.retained).toBe(true);
    expect(l.decision.link).toBe(hall.roomId);
    const retainedParti = await client.post(`/projects/${pid}/steps/10/harmonie/H09-B`).send({ status: "retained" });
    expect(retainedParti.body.proposals.find((q: { id: string }) => q.id === hall.id).retained).toBe(true);
    expect(retainedParti.body.proposals.find((q: { id: string }) => q.id === "H09-C").decision.status).toBe("dismissed"); // l'exemple retenait C
    const step11 = (await client.get(`/projects/${pid}/steps/11`)).body;
    expect(step11.incoming.map((q: { id: string }) => q.id)).toContain(hall.id);
    expect(step11.proposals.filter((q: { group: string }) => q.group === "local").length).toBe(locals.length);
    // « Dessinée » est admise à l'étape 10 avec responsable et preuve.
    const drawn = await client.post(`/projects/${pid}/steps/10/harmonie/${encodeURIComponent(hall.id)}`).send({ status: "drawn", owner: "Architecte", proof: "Plan RDC indice B" });
    expect(drawn.status).toBe(200);
    expect(drawn.body.proposals.find((q: { id: string }) => q.id === hall.id).stateLabel).toBe("Dessinée · déclaration");
  });
});

describe("Péremption des propositions (« À réexaminer ») et rapports Harmonie", () => {
  const S01 = [
    { id: "B.266", x: 321946.82, y: 347183.88 },
    { id: "B.267", x: 321954.11, y: 347215.38 },
    { id: "B.268", x: 321995.84, y: 347186.25 },
    { id: "B.265", x: 321978.68, y: 347161.67 },
  ];

  it("dates each retained choice and generated step with its data fingerprint; a site change flags them, 'Actualiser' clears the step, confirming clears the choice", async () => {
    const client = await registerAndLogin("stale@example.com");
    const project = await client.post("/projects").send({ code: "P.920", name: "Péremption" });
    const pid = project.body.id as string;
    const fresh = (await client.get(`/projects/${pid}/steps/2`)).body;
    expect(fresh.stale).toBe(false);
    expect(fresh.content.harmonie.generatedHash).toBeNull();

    // Retenir B à l'étape 02 : empreinte de génération implicite et acceptedHash du choix.
    const retained = await client.post(`/projects/${pid}/steps/2/harmonie/H01-B`).send({ status: "retained" });
    expect(retained.status).toBe(200);
    const hash = retained.body.content.harmonie.generatedHash as string;
    expect(hash).toMatch(/^[0-9a-f]{8}$/);
    expect(retained.body.content.harmonie.proposals["H01-B"].acceptedHash).toBe(hash);
    expect(retained.body.content.harmonie.proposals["H01-B"].snapshot).toMatchObject({ ref: "H02-B", group: "parti", targets: expect.any(Array) });
    expect(retained.body.stale).toBe(false);
    expect(retained.body.staleRetainedCount).toBe(0);
    // Un champ d'une autre étape (19) ne concerne pas l'étape 02.
    await client.patch(`/projects/${pid}/steps/19`).send({ fields: { decision: "GO" } });
    expect((await client.get(`/projects/${pid}/steps/2`)).body.stale).toBe(false);

    // Le site change (parcelle transmise) : l'étape 02 lit le site → à réexaminer, choix conservé.
    const id = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    await client.put(`/projects/${pid}/parcels/${id}`).send({ data: { name: "Lot 118", crs: "EPSG:26191", parcelNumber: "118", points: S01 }, revision: 0 });
    await client.post(`/projects/${pid}/parcels/${id}/transmit`);
    const stale = (await client.get(`/projects/${pid}/steps/2`)).body;
    expect(stale.stale).toBe(true);
    expect(stale.staleRetainedCount).toBe(1);
    const b = stale.proposals.find((q: { id: string }) => q.id === "H01-B");
    expect(b).toMatchObject({ retained: true, stale: true, orphaned: false });
    expect(stale.retainedCount).toBe(1);
    // L'étape 19 n'a pas été générée : rien à réexaminer malgré le champ saisi.
    expect((await client.get(`/projects/${pid}/steps/19`)).body.stale).toBe(false);

    // Une vérification est refusée tant que l'étape n'est pas actualisée (message du prototype).
    const refused = await client.post(`/projects/${pid}/steps/2/harmonie/H01-B`).send({ status: "verified", owner: "Chef de projet", proof: "Compte rendu de revue n° 4" });
    expect(refused.status).toBe(422);
    expect(refused.body.message).toBe("Actualisez d’abord les propositions sur les données courantes.");

    // « Actualiser les propositions » : révision +1, étape à jour, choix toujours à réexaminer.
    const generated = await client.post(`/projects/${pid}/steps/2/harmonie/generate`);
    expect(generated.status).toBe(200);
    expect(generated.body.content.harmonie.revision).toBe(2); // 1 à la première génération implicite, 2 à l'actualisation
    expect(generated.body.content.harmonie.generatedHash).not.toBe(hash);
    expect(generated.body.stale).toBe(false);
    expect(generated.body.proposals.find((q: { id: string }) => q.id === "H01-B").stale).toBe(true);
    expect(generated.body.staleRetainedCount).toBe(1);

    // « Confirmer ce choix » : version 2, empreinte courante — plus rien à réexaminer ; la vérification passe.
    const confirmed = await client.post(`/projects/${pid}/steps/2/harmonie/H01-B`).send({ status: "retained" });
    expect(confirmed.body.proposals.find((q: { id: string }) => q.id === "H01-B")).toMatchObject({ stale: false, decision: { decisionVersion: 2 } });
    expect(confirmed.body.staleRetainedCount).toBe(0);
    const verified = await client.post(`/projects/${pid}/steps/2/harmonie/H01-B`).send({ status: "verified", owner: "Chef de projet", proof: "Compte rendu de revue n° 4" });
    expect(verified.status).toBe(200);

    // Une intention amont périmée se signale à la cible (« Source à réexaminer »).
    const retained1 = await client.post(`/projects/${pid}/steps/1/harmonie/H00-A`).send({ status: "retained" });
    expect(retained1.status).toBe(200);
    const step2 = (await client.get(`/projects/${pid}/steps/2`)).body;
    expect(step2.incoming.find((q: { id: string }) => q.id === "H00-A")).toMatchObject({ originStale: false, decisionVersion: 1 });
    expect(step2.stale).toBe(true); // nouvelle intention reçue depuis la génération
    await client.put(`/projects/${pid}/steps/1/site`).send({ frontageEdge: 1, approachStatus: "hypothesis", priority: "balanced", frontContext: "open", backContext: "unknown", source: "", note: "" });
    // `save-site` régénère l'étape 01 : à jour, mais son choix A reste daté de l'empreinte précédente.
    const step1 = (await client.get(`/projects/${pid}/steps/1`)).body;
    expect(step1.stale).toBe(false);
    expect(step1.proposals[0].stale).toBe(true);
    expect(step1.content.harmonie.revision).toBe(2);
    // L'origine devient périmée seulement quand ses données changent après sa génération.
    const moved = S01.map((q) => (q.id === "B.265" ? { ...q, y: q.y - 1 } : q));
    await client.put(`/projects/${pid}/parcels/${id}`).send({ data: { name: "Lot 118", crs: "EPSG:26191", parcelNumber: "118", points: moved }, revision: 1 });
    await client.post(`/projects/${pid}/parcels/${id}/transmit`);
    const after = (await client.get(`/projects/${pid}/steps/2`)).body;
    expect(after.incoming.find((q: { id: string }) => q.id === "H00-A").originStale).toBe(true);
  });

  it("keeps a retained choice whose proposal vanished with the model as an orphaned proposal to re-examine", async () => {
    const client = await registerAndLogin("orphan@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    const pid = imported.body.id as string;
    const step10 = (await client.get(`/projects/${pid}/steps/10`)).body;
    const hall = step10.proposals.find((q: { group: string; title: string }) => q.group === "local" && /R01/.test(q.title));
    await client.post(`/projects/${pid}/steps/10/harmonie/${encodeURIComponent(hall.id)}`).send({ status: "retained" });
    // Le modèle typé disparaît (aucune route ne le permet : simulé en base) : plus de locaux calculés, le choix est conservé en orphelin.
    await pool.query("DELETE FROM atelier_site WHERE project_id = $1", [pid]);
    const without = (await client.get(`/projects/${pid}/steps/10`)).body;
    expect(without.model).toBeNull();
    const orphan = without.proposals.find((q: { id: string }) => q.id === hall.id);
    expect(orphan).toMatchObject({ orphaned: true, stale: true, retained: true, group: "local", title: hall.title, ref: hall.ref, roomId: hall.roomId });
    // Le parti C de l'exemple + les locaux adaptés par l'exemple (dont le hall), tous orphelins sans modèle.
    expect(without.retainedCount).toBe(1 + step10.proposals.filter((q: { group: string }) => q.group === "local").length);
    expect(without.staleRetainedCount).toBeGreaterThanOrEqual(1);
  });

  it("imports P.118 with nothing to re-examine, and serves the step report and the project synthesis as downloadable HTML", async () => {
    const client = await registerAndLogin("report@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    const pid = imported.body.id as string;
    const steps = (await client.get(`/projects/${pid}/steps`)).body as { number: number; stale: boolean; staleRetainedCount: number; content: { harmonie: { generatedHash: string | null } } }[];
    expect(steps).toHaveLength(21);
    expect(steps.filter((s) => s.stale).map((s) => s.number)).toEqual([]);
    expect(steps.filter((s) => s.staleRetainedCount > 0).map((s) => s.number)).toEqual([]);
    expect(steps.every((s) => typeof s.content.harmonie.generatedHash === "string")).toBe(true);
    const programme = steps.find((s) => s.number === 7) as unknown as { programme: { spaceCount: number; total: number } };
    expect(programme.programme.spaceCount).toBe(74);
    expect(programme.programme.total).toBeCloseTo(2932.26, 1); // `sums(spaces).total` du prototype : les fiches du cas résolu (sans ligne « parois »)

    const one = await client.get(`/projects/${pid}/steps/1/harmonie/rapport`);
    expect(one.status).toBe(200);
    expect(one.headers["content-type"]).toMatch(/^text\/html/);
    expect(one.headers["content-disposition"]).toBe('attachment; filename="Harmonie_Etape_01_V7.html"');
    expect(one.text).toContain("<title>Harmonie · Escalier B et mezzanine · 01 · Parcelle / Site existant</title>");
    expect(one.text).toContain("PARCOURS V7 · DIMENSION HARMONIE PAR ÉTAPE");
    expect(one.text).toContain("Rapport limité à l’objet de cette étape.");
    expect(one.text).toContain("Conversion EPSG:26191 → WGS84");
    expect(one.text).toContain('<svg'); // schéma de la proposition zonée
    expect(one.text).toContain(".h7-panel{border:1px solid #c8d9ce"); // h7-css du prototype
    expect(one.text).not.toContain("<button");
    const all = await client.get(`/projects/${pid}/steps/harmonie/rapport`);
    expect(all.status).toBe(200);
    expect(all.headers["content-disposition"]).toBe('attachment; filename="Harmonie_Choix_Parcours_V7.html"');
    expect(all.text).toContain("Synthèse des étapes effectivement ouvertes");
    expect(all.text.match(/<section><h2>/g)?.length).toBe(21);
    // Jamais pour un autre utilisateur.
    const other = await registerAndLogin("report-other@example.com");
    expect((await other.get(`/projects/${pid}/steps/1/harmonie/rapport`)).status).toBe(404);
  });
});

describe("Archive de projet — « Sauvegarder projet JSON » / « Importer projet JSON »", () => {
  it("exports P.118 as one JSON (steps, programme, parcel, native model, attachments) and re-imports it as a new equivalent project", async () => {
    const client = await registerAndLogin("archive@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    const pid = imported.body.id as string;
    // Une pièce jointe et un arbitrage propre à ce projet, pour vérifier qu'ils voyagent.
    await client.post(`/projects/${pid}/steps/3/files`).set("Content-Type", "application/octet-stream").set("X-File-Name", encodeURIComponent("ZONE-I-5 règlement.pdf")).set("X-File-Type", "application/pdf").send(Buffer.from("%PDF-1.4 test archive"));
    await client.post(`/projects/${pid}/steps/2/harmonie/H01-B`).send({ status: "adapted", notes: "Adaptation portée par l'archive" });

    const exported = await client.get(`/projects/${pid}/archive`);
    expect(exported.status).toBe(200);
    expect(exported.headers["content-disposition"]).toBe('attachment; filename="Parcours_V7_Escalier_B_et_mezzanine.json"');
    expect(exported.headers["content-type"]).toMatch(/^application\/json/);
    const archive = JSON.parse(exported.text);
    expect(archive).toMatchObject({ kind: "fadi-project-archive", version: 2, sourceVersion: "8.19.0", project: { code: "P.118", name: "Escalier B et mezzanine", modelRevision: 1 } });
    expect(archive.stageMapping).toHaveLength(21);
    expect(archive.steps).toHaveLength(21);
    expect(archive.programmeCases).toHaveLength(1);
    expect(archive.programmeCases[0].data.spaces).toHaveLength(74);
    expect(archive.programmeRepartition.mode).toBe("cas");
    expect(archive.parcels).toHaveLength(1);
    expect(archive.modele.nativeId).toBe("p118-demo-v819");
    expect(Object.keys(archive.modele.etat.objets)).toHaveLength(1754);
    expect(archive.natif).toBeNull();
    // Les pièces : les deux documents de base de l'exemple (étapes 01 / 02, octets conservés) et la pièce ajoutée.
    expect(archive.stageAttachments.map((a: { stepNumber: number; name: string; size: number }) => [a.stepNumber, a.name, a.size])).toEqual([
      [1, "118_exemple.kmz", 1566],
      [2, "ZONE-I-5.pdf", 2271817],
      [3, "ZONE-I-5 règlement.pdf", 21],
    ]);
    expect(archive.stageAttachments[2]).toMatchObject({ type: "application/pdf", dataUrl: expect.stringMatching(/^data:application\/pdf;base64,/) });
    expect(archive.warnings).toEqual([]);
    // Jamais pour un autre utilisateur.
    const other = await registerAndLogin("archive-other@example.com");
    expect((await other.get(`/projects/${pid}/archive`)).status).toBe(404);

    // Import de l'archive : un NOUVEAU projet, l'original intact.
    const res = await client.post("/projects/import").set("Content-Type", "application/json").send(exported.text);
    expect(res.status).toBe(201);
    expect(res.body.projects).toHaveLength(1);
    const copy = res.body.projects[0];
    // L'étude Studio de l'exemple (installée à l'import) reste dans le projet d'origine, toujours présent : ses
    // identifiants ne sont pas dupliqués (lib/studio-archive.ts), et l'import le dit.
    expect(copy).toMatchObject({ origin: "fadi", name: "Escalier B et mezzanine · import", code: "P.118", studio: { restored: false } });
    expect(copy.warnings).toEqual(["Données Studio non restaurées : leurs identifiants existent déjà dans cette base (projet d'origine présent) ; 1 étude reste dans le projet d'origine."]);
    expect(copy.id).not.toBe(pid);
    const list = (await client.get("/projects")).body as { id: string }[];
    expect(list.map((p) => p.id)).toEqual(expect.arrayContaining([pid, copy.id]));
    type StepRow = { number: number; status: string; stale: boolean; staleRetainedCount: number; retainedCount: number; proposals: { id: string; decision: { status: string; adaptedText: string | null } }[]; model: unknown };
    const original = (await client.get(`/projects/${pid}/steps`)).body as StepRow[];
    const steps = (await client.get(`/projects/${copy.id}/steps`)).body as StepRow[];
    // Mêmes statuts (l'arbitrage pris sur l'original a remis ses cibles « en cours » : la copie le reflète), mêmes choix retenus.
    expect(steps.map((s) => [s.number, s.status, s.retainedCount])).toEqual(original.map((s) => [s.number, s.status, s.retainedCount]));
    expect(original.filter((s) => s.status === "termine").length).toBeLessThan(21);
    expect(steps.find((s) => s.number === 2)!.proposals.find((q) => q.id === "H01-B")!.decision).toMatchObject({ status: "adapted", adaptedText: "Adaptation portée par l'archive" });
    expect(steps.filter((s) => s.stale || s.staleRetainedCount > 0).map((s) => s.number)).toEqual([]);
    const step10 = steps.find((s) => s.number === 10)!;
    expect(step10.model).not.toBeNull();
    expect(step10.proposals.filter((q) => q.id.includes("LOCAL")).length).toBeGreaterThan(10);
    expect(Object.keys((await client.get(`/projects/${copy.id}/atelier/model`)).body.modele.niveaux)).toHaveLength(6);
    const programme = (await client.get(`/projects/${copy.id}/programme`)).body;
    expect(programme.programmeCase.spaces).toHaveLength(74);
    const files = (await client.get(`/projects/${copy.id}/steps/3/files`)).body as { name: string; size: number; id: string }[];
    expect(files).toEqual([expect.objectContaining({ name: "ZONE-I-5 règlement.pdf", size: 21 })]);
    const dl = await client.get(`/projects/${copy.id}/steps/3/files/${encodeURIComponent(files[0]!.id)}`);
    expect(dl.text ?? dl.body.toString()).toContain("%PDF-1.4 test archive");
    const parcelsRes = (await client.get(`/projects/${copy.id}/parcels`)).body;
    expect(parcelsRes.files).toHaveLength(1);
    expect(parcelsRes.transmission.status).toBe("linked");
  }, 30_000);

  it("« Essayer une autre répartition en copie » : copies the protected P.118 reference into an editable project, reference intact", async () => {
    const client = await registerAndLogin("copie@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    const pid = imported.body.id as string;
    expect((await client.get(`/projects/${pid}`)).body.exampleMode).toBe("reference");
    expect((await client.get(`/projects/${pid}/programme`)).body.resolvedExample).toBe(true);
    const res = await client.post(`/projects/${pid}/copies`).send({});
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ code: "P.118", name: "ma variante de l’exemple résolu", warnings: [] }); // affiché « P.118 — ma variante de l’exemple résolu »
    expect(res.body.id).not.toBe(pid);
    const copy = (await client.get(`/projects/${res.body.id}`)).body;
    // Provenance conservée, mode modifiable, modèle et programme présents.
    expect(copy).toMatchObject({ sourceExampleId: "p118-exemple-complet", exampleMode: "editable", modelRevision: 1 });
    const programme = (await client.get(`/projects/${copy.id}/programme`)).body;
    expect(programme.resolvedExample).toBe(false);
    expect(programme.programmeCase).toMatchObject({ caseId: "parcours_lot118", revision: 6, spaceCount: 74 });
    expect(Object.keys((await client.get(`/projects/${copy.id}/atelier/model`)).body.modele.niveaux)).toHaveLength(6);
    const steps = (await client.get(`/projects/${copy.id}/steps`)).body as { status: string; stale: boolean; staleRetainedCount: number }[];
    expect(steps.filter((s) => s.status === "termine")).toHaveLength(21);
    expect(steps.filter((s) => s.stale || s.staleRetainedCount > 0)).toHaveLength(0);
    // La référence n'a pas bougé ; un nom explicite est accepté ; jamais pour un autre utilisateur.
    expect((await client.get(`/projects/${pid}/programme`)).body.resolvedExample).toBe(true);
    expect((await client.post(`/projects/${pid}/copies`).send({ name: "Variante B" })).body.name).toBe("Variante B");
    const other = await registerAndLogin("copie-other@example.com");
    expect((await other.post(`/projects/${pid}/copies`).send({})).status).toBe(404);
    // Un projet ordinaire se copie aussi (« — copie »), sans mode d'exemple.
    const blank = await client.post("/projects").send({ code: "P.950", name: "Dossier" });
    const blankCopy = await client.post(`/projects/${blank.body.id}/copies`).send({});
    expect(blankCopy.body.name).toBe("Dossier — copie");
    expect((await client.get(`/projects/${blankCopy.body.id}`)).body.exampleMode).toBeNull();
  });

  it("imports an export of the existing software (parcours-v6-project: workflow + native + stageAttachments) as a new project with its answers, choices, model and attachment", async () => {
    const client = await registerAndLogin("archive-proto@example.com");
    // Le modèle natif de l'exemple sert de `native` du prototype (registry + domains).
    await client.post("/examples/p118-exemple-complet/import");
    const jeu = JSON.parse(readFileSync(new URL("./data/examples/p118-native-model.json", import.meta.url), "utf8")) as { nativeId: string; domains: Record<string, unknown> };
    const nativeId = jeu.nativeId;
    const domains: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(jeu.domains)) domains[k] = v;
    const payload = {
      kind: "parcours-v6-project",
      version: 7,
      applicationVersion: "7.0.0",
      exported: "2026-09-30T10:00:00.000Z",
      workflow: {
        id: "p-proto",
        name: "Dossier prototype",
        data: {
          business: { "2": { f1: "Zone I — secteur I5", f3: 12.5 }, "19": { decision: "GO" } },
          harmonieEtapesV7: {
            site: { frontageEdge: 3, approachStatus: "hypothesis", priority: "service", frontContext: "open", backContext: "vegetation", source: "", note: "" },
            stages: {
              "2": { revision: 2, generatedAt: "2026-09-29T08:00:00.000Z", generatedHash: "deadbeef", proposals: [{ id: "H01-C", key: "C", group: "parti", stage: 2, title: "C", text: "Texte C", source: "", targets: [4], status: "retained", decisionVersion: 1, acceptedHash: "cafebabe" }] },
            },
          },
          programmeRepartition: { type: "mixte", baseArea: 900, mode: "cible", custom: {} },
          harmony: { config: { components: ["enseignement", "tertiaire"] } },
        },
        done: { "2": true },
      },
      native: { id: nativeId, registry: { id: nativeId, name: "P.118" }, domains },
      stageAttachments: [{ id: "a1", projectId: "p-proto", stage: 3, name: "note.txt", type: "text/plain", size: 7, added: "2026-09-28T00:00:00.000Z", dataUrl: `data:text/plain;base64,${Buffer.from("bonjour").toString("base64")}` }],
      warnings: [],
    };
    const res = await client.post("/projects/import").send(payload);
    expect(res.status).toBe(201);
    const p = res.body.projects[0];
    expect(p).toMatchObject({ origin: "parcours-v7", name: "Dossier prototype · import", code: "Dossier_prototype", warnings: [] });
    const steps = (await client.get(`/projects/${p.id}/steps`)).body as { number: number; status: string; stale: boolean; content: { fields: Record<string, unknown>; harmonie: { revision: number; generatedHash: string | null } }; proposals: { id: string; retained: boolean; stale: boolean }[]; profile: { label: string }; site: { observations: { priority: string } } | null; model: unknown }[];
    const s2 = steps.find((s) => s.number === 2)!;
    expect(s2.status).toBe("termine");
    expect(s2.content.fields).toEqual({ f1: "Zone I — secteur I5", f3: 12.5 });
    expect(s2.proposals.find((q) => q.id === "H01-C")).toMatchObject({ retained: true, stale: false });
    expect(s2.content.harmonie.revision).toBe(2);
    expect(s2.content.harmonie.generatedHash).toMatch(/^[0-9a-f]{8}$/); // recalculée sur les données importées, pas « deadbeef »
    expect(s2.stale).toBe(false);
    expect(s2.profile.label).toBe("Formation & bureaux");
    expect(steps.find((s) => s.number === 1)!.site!.observations.priority).toBe("service");
    expect(steps.find((s) => s.number === 19)!.content.fields).toEqual({ decision: "GO" });
    expect(steps.find((s) => s.number === 10)!.model).not.toBeNull();
    expect(Object.keys((await client.get(`/projects/${p.id}/atelier/model`)).body.modele.niveaux)).toHaveLength(6);
    const files = (await client.get(`/projects/${p.id}/steps/3/files`)).body as { name: string; size: number }[];
    expect(files).toEqual([expect.objectContaining({ name: "note.txt", size: 7 })]);
    // Refus avec les messages du prototype ; aucun projet créé.
    const before = ((await client.get("/projects")).body as unknown[]).length;
    const bad = await client.post("/projects/import").send({ hello: "world" });
    expect(bad.status).toBe(422);
    expect(bad.body.message).toBe("Format attendu : export Parcours V6 / V7 ou base projets V5.");
    const invalid = await client.post("/projects/import").send({ kind: "parcours-v6-project", workflow: { name: 4, data: {} } });
    expect(invalid.status).toBe(422);
    expect(invalid.body.message).toBe("Structure de projet invalide.");
    const notJson = await client.post("/projects/import").set("Content-Type", "application/json").send("{not json");
    expect(notJson.status).toBe(422);
    expect(((await client.get("/projects")).body as unknown[]).length).toBe(before);
    // Une base V5 à deux projets crée deux dossiers.
    const v5 = await client.post("/projects/import").send({ projects: [{ id: "a", name: "A", data: {} }, { id: "b", name: "B", data: {} }] });
    expect(v5.status).toBe(201);
    expect(v5.body.projects.map((x: { name: string; origin: string }) => [x.origin, x.name])).toEqual([
      ["parcours-v5", "A · import"],
      ["parcours-v5", "B · import"],
    ]);
  });
});

describe("Bilan Harmonie du bâtiment conçu (flow-v62) et références directionnelles", () => {
  it("analyses the imported P.118 model like the prototype (74 zones, 6 levels, entry at 123.87°, 7 issues), audits transmissions, serves plans and the HTML report, archives the review, and records a declared site observation", async () => {
    const client = await registerAndLogin("design@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    const pid = imported.body.id as string;
    const res = await client.get(`/projects/${pid}/design-review`);
    expect(res.status).toBe(200);
    const v = res.body;
    expect(v.example).toBe(true);
    expect(v.analysis.floors).toHaveLength(6);
    expect(v.analysis.rooms).toHaveLength(74);
    // Aperçu conceptuel (accueil, Atelier) : axonométrie éclatée dessinée depuis les mêmes polygones ; vide sur un projet sans modèle.
    const preview = await client.get(`/projects/${pid}/design-review/apercu`);
    expect(preview.status).toBe(200);
    expect(preview.body).toMatchObject({ levels: 6, rooms: 74, nativeHash: v.analysis.nativeHash, planLevel: "RDC" });
    expect(String(preview.body.plan)).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 320 240"/);
    expect(preview.body.walls).toBeGreaterThan(0);
    // Validation technique distincte de l'avancement : les 7 réserves calculées de l'exemple, l'audit, la revue archivée.
    expect(preview.body.validation).toMatchObject({ issues: 7, modelRevision: 1 });
    expect(preview.body.validation.priorityIssues).toBeGreaterThanOrEqual(1);
    expect(typeof preview.body.validation.auditGaps).toBe("number");
    expect(preview.body.validation.reviewedAt === null || typeof preview.body.validation.reviewedAt === "string").toBe(true);
    expect(String(preview.body.svg)).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 960 \d+"/);
    expect((String(preview.body.svg).match(/<g data-level="/g) ?? []).length).toBe(6);
    const blank = await client.post("/projects").send({ code: "P.VIDE", name: "Sans modèle" });
    const blankPreview = await client.get(`/projects/${blank.body.id}/design-review/apercu`);
    expect(blankPreview.status).toBe(200);
    expect(blankPreview.body.svg).toBeNull();
    const stranger = await registerAndLogin("stranger-apercu@example.com");
    expect((await stranger.get(`/projects/${pid}/design-review/apercu`)).status).toBe(404);
    expect(v.analysis.rooms[0].points).toBeUndefined(); // les polygones restent côté serveur (plans SVG)
    expect(v.analysis.facts.parcelArea).toBeCloseTo(1345.5476, 3);
    expect(v.analysis.facts.inside).toBe(true);
    expect(v.analysis.entry.trueBearing).toBeCloseTo(123.866, 2);
    expect(v.georeference).toMatchObject({ latitude: expect.closeTo(33.70822, 4), longitude: expect.closeTo(-7.31968, 4), projectNorth: expect.closeTo(358.946, 2), hypothesis: true });
    expect(v.analysis.issues.map((x: { id: string }) => x.id)).toEqual(["HEIGHT", "DENSITY", "MEZZ", "RAMP", "CONTEXT", "COMPASS", "FLYING"]);
    expect(v.analysis.stale).toBe(true); // la revue archivée de l'exemple porte une autre signature
    expect(v.review).toMatchObject({ version: "6.2.0", name: "P.118 — bilan du bâtiment conçu", counts: { levels: 6, rooms: 62, issues: 7 } });
    expect(v.audit.map((x: { id: string }) => x.id)).toHaveLength(14);
    const audit = Object.fromEntries(v.audit.map((x: { id: string; status: string }) => [x.id, x.status]));
    expect(audit).toMatchObject({ link: "OK", parcel: "OK", "parcel-state": "OK", program: "OK", "room-links": "OK", geometry: "OK", review: "À documenter", decision: "OK", geo: "OK", external: "À documenter", text: "OK" });
    expect(v.assumptions.map((a: { id: string }) => a.id)).toEqual(["H-GEO", "H-ENTREE", "H-CAP", "H-MEZZ", "H-TEMPS", "H-ENV-A", "H-ENV-B", "H-SOL"]);
    expect(v.profileLabel).toBe("Mixte / multi-usages");
    expect(Object.keys(v.plans)).toEqual(["ss", "rdc", "mezz", "r1", "r2", "r3"]);
    expect(v.plans.rdc).toContain("Entrée H-ENTREE");
    expect(v.compass.status.ready).toBe(false);
    expect(v.compass.values.facing).toBeCloseTo(123.866, 2);
    expect(v.natal.ready).toBe(false);

    // « Actualiser la revue de conception » : rattachée aux entrées courantes, l'ancienne archivée.
    const reviewed = await client.post(`/projects/${pid}/design-review/review`);
    expect(reviewed.status).toBe(200);
    expect(reviewed.body.analysis.stale).toBe(false);
    expect(reviewed.body.review).toMatchObject({ name: "Escalier B et mezzanine — bilan du bâtiment conçu", automatic: false, counts: { levels: 6, rooms: 74, issues: 7 } });
    expect(reviewed.body.history).toHaveLength(1);
    expect(reviewed.body.audit.find((x: { id: string }) => x.id === "review").status).toBe("OK");
    // « Derniers événements » (transmissionV62.events du prototype) : relus du journal daté — la revue qui vient d'être rattachée, le modèle importé.
    const eventKinds = (reviewed.body.events as { kind: string; label: string }[]).map((e) => e.kind);
    expect(reviewed.body.events.length).toBeLessThanOrEqual(10);
    expect(eventKinds).toContain("revue");
    expect(eventKinds).toContain("modele");
    expect(eventKinds.every((k) => ["modele", "programme", "parcelle", "revue", "maptiler"].includes(k))).toBe(true);

    const report = await client.get(`/projects/${pid}/design-review/rapport`);
    expect(report.status).toBe(200);
    expect(report.headers["content-disposition"]).toBe('attachment; filename="Bilan_Harmonie_Batiment_V7.html"');
    expect(report.text).toContain("<title>P.118 — Bilan Harmonie du bâtiment conçu · V7</title>");
    expect(report.text).toContain("Lecture des 74 zones");
    expect(report.text).toContain("Transmission des données");
    expect(report.text).toContain("Intentions transmises et propositions de conception");
    expect(report.text).toContain("<svg");

    // « Enregistrer les références » : la référence directionnelle devient exploitable, la réserve COMPASS disparaît et l'étape 10 est à réexaminer.
    const step10Before = (await client.get(`/projects/${pid}/steps/10`)).body;
    expect(step10Before.stale).toBe(false);
    const saved = await client.put(`/projects/${pid}/design-review/compass`).send({ basis: "magnetic", facing: 124, date: "2026-10-02", uncertainty: 2, source: "Boussole de chantier", facadeReason: "Façade de la porte P00", confirmed: true });
    expect(saved.status).toBe(200);
    expect(saved.body.compass.status).toMatchObject({ ready: true, missing: [], gua: { name: "Qian", direction: "NO" } });
    expect(saved.body.analysis.issues.map((x: { id: string }) => x.id)).not.toContain("COMPASS");
    expect(saved.body.analysis.stale).toBe(true); // les références font partie des entrées de la revue
    const step10After = (await client.get(`/projects/${pid}/steps/10`)).body;
    expect(step10After.stale).toBe(true);
    // Observation déclarée du contexte extérieur (site-note) : règle des 20 caractères, statut du prototype, réserve CONTEXT levée,
    // audit « Preuves de contexte extérieur » OK, bilan produit avant elle périmé, conservée dans l'archive.
    const short = await client.put(`/projects/${pid}/design-review/observation`).send({ note: "trop court" });
    expect(short.status).toBe(422);
    expect(short.body.message).toBe("Décrivez la source, la date et ce qui a été observé (20 caractères minimum).");
    await client.get(`/projects/${pid}/design-review/rapport`);
    const declared = await client.put(`/projects/${pid}/design-review/observation`).send({ note: "Voie en T au nord-est, masse voisine R+3 à l'ouest ; relevé sur place le 12/09/2026." });
    expect(declared.status).toBe(200);
    expect(declared.body.siteContext).toMatchObject({ observation: "Voie en T au nord-est, masse voisine R+3 à l'ouest ; relevé sur place le 12/09/2026.", observationStatus: "Déclaration utilisateur, non contrôle indépendant", satelliteObserved: true });
    expect(declared.body.analysis.issues.map((x: { id: string }) => x.id)).not.toContain("CONTEXT");
    expect(declared.body.audit.find((x: { id: string }) => x.id === "external")).toMatchObject({ status: "OK" });
    expect((await client.get(`/projects/${pid}/documents`)).body.documents.find((d: { kind: string }) => d.kind === "bilan-batiment").freshness).toBe("perime");
    expect((await client.get(`/projects/${pid}/analyses`)).body.checks.find((c: { id: string }) => c.id === "design:CONTEXT")).toMatchObject({ status: "conforme" });
    // « Collecter l'altitude indicative du centre » : posée sur le contexte, l'observation conservée, valeur incohérente refusée.
    expect((await client.put(`/projects/${pid}/design-review/elevation`).send({ point: [-7.3196824, 33.7082212, "x"] })).status).toBe(400);
    const centre = await client.put(`/projects/${pid}/design-review/elevation`).send({ point: [-7.3196824, 33.7082212, 42.5] });
    expect(centre.status).toBe(200);
    expect(centre.body.siteContext).toMatchObject({ satelliteObserved: true, elevation: { value: 42.5, unit: "m", coordinates: [-7.3196824, 33.7082212], source: "MapTiler Elevation API", quality: "service numérique, non relevé topographique" } });
    expect((centre.body.events as { kind: string; label: string }[])[0]).toMatchObject({ kind: "maptiler", label: "Altitude indicative du centre collectée (service MapTiler)" });
    const archived = (await client.get(`/projects/${pid}/archive`)).body;
    expect(archived.project.siteContext).toMatchObject({ satelliteObserved: true, elevation: { value: 42.5 } });
    // La revue actualisée a aussi versé une revue documentaire au dossier Harmony (comme `review(p)` du prototype), exportée avec lui.
    const reviews = archived.project.harmony.reviews as { name: string; author: string; signature: string; sourceHash: string; html?: unknown }[];
    expect(reviews.length).toBeGreaterThanOrEqual(1);
    const lastReview = reviews[reviews.length - 1]!;
    expect(lastReview).toMatchObject({ name: "Actualisation de la lecture du modèle", author: "Analyse documentaire automatique ; validation humaine non acquise", sourceHash: reviewed.body.analysis.nativeHash });
    expect(lastReview.html).toBeUndefined();
    // Jamais pour un autre utilisateur.
    const other = await registerAndLogin("design-other@example.com");
    expect((await other.get(`/projects/${pid}/design-review`)).status).toBe(404);
    expect((await other.post(`/projects/${pid}/design-review/review`)).status).toBe(404);
    expect((await other.put(`/projects/${pid}/design-review/observation`).send({ note: "Observation d'un intrus, assez longue pour passer." })).status).toBe(404);
  }, 30000);

  it("computes a parcel georeference like the prototype's data (EPSG:26191 → WGS84, project north 358.946°)", () => {
    const g = georeferenceFromParcel({ vertices: [[321946.82, 347183.88], [321954.11, 347215.38], [321995.84, 347186.25], [321978.68, 347161.67]], crs: "EPSG:26191", centroid: [321969.1332212173, 347187.4245213032] });
    expect(g).not.toBeNull();
    expect(g!.latitude).toBeCloseTo(33.708221167915354, 5);
    expect(g!.longitude).toBeCloseTo(-7.319682410174416, 5);
    expect(g!.projectNorth).toBeCloseTo(358.94606, 3);
    expect(g!.hypothesis).toBe(true);
    expect(georeferenceFromParcel({ vertices: [[1, 2], [3, 4], [5, 6]], crs: "EPSG:9999" })).toBeNull();
  });

  it("a project without a model has no zones, no plans, and only the documentary reserves", async () => {
    const client = await registerAndLogin("design-blank@example.com");
    const project = await client.post("/projects").send({ code: "P.930", name: "Sans modèle" });
    const v = (await client.get(`/projects/${project.body.id}/design-review`)).body;
    expect(v.example).toBe(false);
    expect(v.analysis.rooms).toHaveLength(0);
    expect(v.analysis.nativeId).toBeNull();
    expect(v.analysis.issues.map((x: { id: string }) => x.id)).toEqual(["CONTEXT", "COMPASS", "FLYING"]);
    expect(v.plans).toEqual({});
    expect(v.review).toBeNull();
    expect(v.assumptions).toEqual([]);
    expect(v.georeference).toBeNull();
    const audit = Object.fromEntries(v.audit.map((x: { id: string; status: string }) => [x.id, x.status]));
    expect(audit).toMatchObject({ link: "À documenter", parcel: "À documenter", program: "À documenter", geometry: "À documenter", review: "À documenter", decision: "À documenter", geo: "À documenter" });
    const report = await client.get(`/projects/${project.body.id}/design-review/rapport`);
    expect(report.status).toBe(200);
    expect(report.text).toContain("<title>Sans modèle — Bilan Harmonie du bâtiment conçu · V7</title>");
    expect(report.text).not.toContain("Le scénario de référence réunit formation");
  });
});

describe("Programme ↔ modèle dessiné, hypothèses et transfert surfacique", () => {
  it("links programme lines to the model's rooms by id (one room, one line), updates the Harmony room record, and unlinks", async () => {
    const client = await registerAndLogin("links@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    const pid = imported.body.id as string;
    const before = (await client.get(`/projects/${pid}/programme/model-links`)).body;
    expect(before.applied).toBe(true);
    expect(before.hasModel).toBe(true);
    expect(before.roomCount).toBe(74);
    expect(before.rows.length).toBeGreaterThan(60);
    // Le cas résolu relie chaque ligne à sa zone : surfaces dessinées comparées, écarts calculés.
    const linkedRow = before.rows.find((r: { linked: unknown[] }) => r.linked.length > 0);
    expect(linkedRow).toBeDefined();
    expect(linkedRow.drawnArea).toBeGreaterThan(0);
    expect(typeof linkedRow.delta).toBe("number");
    // Délier puis relier : la zone redevient disponible pour une autre ligne ; une zone déjà affectée est refusée.
    const roomId = linkedRow.linked[0].id as string;
    const spaceId = linkedRow.space.id as string;
    const del = await client.delete(`/projects/${pid}/programme/case/links/${encodeURIComponent(spaceId)}/${encodeURIComponent(roomId)}`);
    expect(del.status).toBe(204);
    const afterUnlink = (await client.get(`/projects/${pid}/programme/model-links`)).body;
    const row = afterUnlink.rows.find((r: { space: { id: string } }) => r.space.id === spaceId);
    expect(row.linked).toEqual([]);
    expect(row.drawnArea).toBeNull();
    expect(row.options.map((o: { id: string }) => o.id)).toContain(roomId);
    const otherRow = afterUnlink.rows.find((r: { space: { id: string }; linked: { id: string }[] }) => r.space.id !== spaceId && r.linked.length > 0);
    const taken = otherRow.linked[0].id as string;
    const refused = await client.post(`/projects/${pid}/programme/case/links`).send({ spaceId, roomId: taken });
    expect(refused.status).toBe(422);
    expect(refused.body.message).toBe("Zone déjà affectée à une autre ligne");
    const absent = await client.post(`/projects/${pid}/programme/case/links`).send({ spaceId, roomId: "rdc|nope" });
    expect(absent.body.message).toBe("Zone absente du modèle");
    const relink = await client.post(`/projects/${pid}/programme/case/links`).send({ spaceId, roomId });
    expect(relink.status).toBe(201);
    const after = (await client.get(`/projects/${pid}/programme/model-links`)).body;
    expect(after.rows.find((r: { space: { id: string } }) => r.space.id === spaceId).linked.map((l: { id: string }) => l.id)).toEqual([roomId]);
    expect(after.revision).toBe(before.revision + 2);
    // La fiche Harmony du local porte la cible de la ligne ; le bilan la compare.
    const review = (await client.get(`/projects/${pid}/design-review`)).body;
    expect(review.audit.find((x: { id: string }) => x.id === "room-links").status).toBe("OK");
    // Un projet sans programme : rien à relier.
    const blank = await client.post("/projects").send({ code: "P.940", name: "Vide" });
    expect((await client.get(`/projects/${blank.body.id}/programme/model-links`)).body).toMatchObject({ applied: false, rows: [], hasModel: false });
  });

  it("edits the applied case's hypotheses with the prototype's rule, and previews / applies a surface transfer at constant total", async () => {
    const client = await registerAndLogin("transfer@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    const pid = imported.body.id as string;
    const programme = (await client.get(`/projects/${pid}/programme`)).body;
    const hyp = programme.programmeCase.hypotheses[0];
    // Le cas résolu porte déjà responsable et preuve (statut brut « hypothesis » du prototype) ; une preuve effacée bloque la confirmation.
    expect(hyp).toMatchObject({ id: "H-USAGE", status: "hypothesis", owner: "Programmiste — rôle de démonstration" });
    const cleared = await client.patch(`/projects/${pid}/programme/case/hypotheses/${encodeURIComponent(hyp.id)}`).send({ proof: "" });
    expect(cleared.status).toBe(200);
    expect(cleared.body.hypotheses[0].proof).toBe("");
    const refused = await client.patch(`/projects/${pid}/programme/case/hypotheses/${encodeURIComponent(hyp.id)}`).send({ status: "Confirmée par preuve" });
    expect(refused.status).toBe(422);
    expect(refused.body.message).toBe("Renseignez d’abord responsable et preuve / motif.");
    expect((await client.get(`/projects/${pid}/programme`)).body.programmeCase.hypotheses[0].status).toBe("hypothesis");
    const badStatus = await client.patch(`/projects/${pid}/programme/case/hypotheses/${encodeURIComponent(hyp.id)}`).send({ status: "Validée" });
    expect(badStatus.status).toBe(400);
    const ok = await client.patch(`/projects/${pid}/programme/case/hypotheses/${encodeURIComponent(hyp.id)}`).send({ owner: "Chef de projet", proof: "Note de renseignements du 12/03", status: "Confirmée par preuve" });
    expect(ok.status).toBe(200);
    expect(ok.body.hypotheses[0]).toMatchObject({ owner: "Chef de projet", proof: "Note de renseignements du 12/03", status: "Confirmée par preuve" });
    expect(ok.body.revision).toBe(programme.programmeCase.revision); // révision inchangée
    const unknown = await client.patch(`/projects/${pid}/programme/case/hypotheses/H-zzz`).send({ owner: "x" });
    expect(unknown.status).toBe(422);

    const spaces = programme.programmeCase.spaces.filter((s: { quantity: number }) => s.quantity > 0);
    const [from, to] = [spaces[0], spaces[1]];
    const totalBefore = programme.programmeCase.sums.total;
    const bad = await client.post(`/projects/${pid}/programme/case/transfer/preview`).send({ from: from.id, to: to.id, amount: 5, reason: "court" });
    expect(bad.status).toBe(422);
    expect(bad.body.message).toBe("Justifiez le transfert et ses conséquences.");
    const preview = await client.post(`/projects/${pid}/programme/case/transfer/preview`).send({ from: from.id, to: to.id, amount: "5", reason: "Besoin de place pour la formation ; capacité inchangée." });
    expect(preview.status).toBe(200);
    expect(preview.body).toMatchObject({ projectId: pid, from: from.id, to: to.id, amount: 5 });
    expect(preview.body.after.total).toBeCloseTo(totalBefore, 6);
    const applied = await client.post(`/projects/${pid}/programme/case/transfer`).send(preview.body);
    expect(applied.status).toBe(200);
    expect(applied.body.transfer.total).toBeCloseTo(totalBefore, 6);
    expect(applied.body.programmeCase.revision).toBe(programme.programmeCase.revision + 2);
    const sFrom = applied.body.programmeCase.spaces.find((s: { id: string }) => s.id === from.id);
    expect(sFrom.quantity * sFrom.unitArea).toBeCloseTo(preview.body.after.from, 6);
    expect(applied.body.programmeCase.decisionReview.required).toBe(true);
    // Une comparaison périmée est refusée.
    const stale = await client.post(`/projects/${pid}/programme/case/transfer`).send(preview.body);
    expect(stale.status).toBe(422);
    expect(stale.body.message).toBe("Le programme a changé. Recalculez la comparaison.");
    const project = (await client.get(`/projects/${pid}`)).body;
    expect(project.programmeState.transfers).toHaveLength(1);
  });
});

describe("Analyses métier — quantités, contrôles traçables, scénarios", () => {
  it("serves P.118's derived quantities, the traceable checks (domain, source, version, status) tagged with the model revision, the declared structure and circulation, and the programme variants", async () => {
    const client = await registerAndLogin("analyses@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    const pid = imported.body.id as string;
    const res = await client.get(`/projects/${pid}/analyses`);
    expect(res.status).toBe(200);
    const v = res.body;
    expect(v).toMatchObject({ version: "1.0.0", modelRevision: 1, example: true, profileLabel: "Mixte / multi-usages" });
    expect(v.nativeHash).toMatch(/^[0-9a-f]{8}$/);
    // Quantités dérivées du modèle courant : 6 niveaux, 74 zones, parcelle 1 345,55 m² (1 346 m² déclarés).
    expect(v.quantities.levels).toHaveLength(6);
    expect(v.quantities.building.roomCount).toBe(74);
    expect(v.quantities.parcel.area).toBeCloseTo(1345.55, 1);
    expect(v.quantities.parcel.officialArea).toBe(1346);
    expect(v.quantities.programme.linkedRooms).toBe(74);
    // Contrôles : 10 règles de conception + 14 transmissions + chiffrage + structure = 26, chacun avec domaine / source / version.
    expect(v.checks).toHaveLength(26);
    expect(v.checks.every((c: { domain: string; source: string; version: string; status: string }) => c.domain && c.source && c.version && c.status)).toBe(true);
    const byId = Object.fromEntries(v.checks.map((c: { id: string }) => [c.id, c]));
    expect(byId["design:HEIGHT"]).toMatchObject({ status: "a-verifier", step: 8, priority: "prioritaire" });
    expect(byId["design:IMPLANTATION"]).toMatchObject({ status: "conforme" });
    expect(byId["design:CONTEXT"]).toMatchObject({ status: "non-evalue" });
    expect(byId["finance:complet"]).toMatchObject({ status: "conforme" }); // l'exemple renseigne les huit postes
    expect(byId["structure:dimensionnement"]).toMatchObject({ status: "non-evalue", detail: "Exigences enregistrées ; résistance, flèche, poinçonnement, pertes, ancrages et appuis non calculés" });
    expect(v.totals).toMatchObject({ "non-conforme": 0 });
    expect(v.totals.conforme + v.totals["non-conforme"] + v.totals["a-verifier"] + v.totals["non-evalue"] + v.totals["sans-objet"]).toBe(26);
    // Résultats calculés des étapes et dossier déclaré (structure, circulations) de l'exemple.
    expect(v.results.finance).toMatchObject({ investissement: 24000000, financement: 24000000, solde: 0 });
    expect(v.results.decision).toBe("GO sous conditions");
    expect(v.structure.statements.map((s: { kind: string }) => s.kind)).toEqual(["exigence", "exigence", "exigence", "hypothese", "representation", "representation", "etat"]);
    expect(v.circulation).toMatchObject({ revision: 3, totals: { aboveGround: 345.602, basement: 53.067 } });
    expect(v.circulation.spaces).toHaveLength(12);
    // Variantes de programme : la variante courante (révision 6), sommée depuis ses fiches.
    expect(v.scenarios).toHaveLength(1);
    expect(v.scenarios[0]).toMatchObject({ revision: 6, current: true, deltaProgramme: 0 });
    expect(v.scenarios[0].sums.programme).toBeCloseTo(2932.26, 2);
    // Un projet vierge : rien n'est estimé.
    const blank = await client.post("/projects").send({ code: "P.960", name: "Vide" });
    const empty = (await client.get(`/projects/${blank.body.id}/analyses`)).body;
    expect(empty.quantities.levels).toEqual([]);
    expect(empty.quantities.programme).toBeNull();
    expect(empty.structure).toBeNull();
    expect(empty.circulation).toBeNull();
    expect(empty.scenarios).toEqual([]);
    const emptyIds = Object.fromEntries(empty.checks.map((c: { id: string; status: string }) => [c.id, c.status]));
    expect(emptyIds["design:NO-MODEL"]).toBe("non-evalue");
    expect(emptyIds["design:HEIGHT"]).toBe("sans-objet");
    expect(emptyIds["finance:complet"]).toBe("non-evalue");
    expect(emptyIds["structure:dimensionnement"]).toBe("non-evalue");
    // Jamais pour un autre utilisateur.
    const other = await registerAndLogin("analyses-other@example.com");
    expect((await other.get(`/projects/${pid}/analyses`)).status).toBe(404);
  });
});

describe("Dessins techniques et exports de l'Atelier au catalogue des documents", () => {
  it("registers a DXF export with its level, view and model revision, lists it as up to date, flags it stale after a model write, serves and deletes it, and enforces access", async () => {
    const client = await registerAndLogin("dessins@example.com");
    const ref = (await client.post("/examples/p118-exemple-complet/import")).body.id as string;
    const pid = (await client.post(`/projects/${ref}/copies`).send({ name: "P.118 dessins" })).body.id as string; // la référence refuse toute écriture du modèle (D-194)
    const dxf = "0\nSECTION\n2\nENTITIES\n0\nLINE\n8\nMurs\n10\n0\n20\n0\n30\n0\n11\n4\n21\n0\n31\n0\n0\nENDSEC\n0\nEOF\n";
    const view = { schema: 14, mode: "volume", tech: "plan", levelScope: "level", activeLevel: "rdc" };
    const created = await client
      .post(`/projects/${pid}/documents/dessins`)
      .set("Content-Type", "application/octet-stream")
      .set("X-File-Name", encodeURIComponent("Atelier_P.118.dxf"))
      .set("X-File-Type", "application/dxf")
      .set("X-Export-Kind", "dxf")
      .set("X-Model-Revision", "1")
      .set("X-Export-Level", "rdc")
      .set("X-Export-Level-Name", encodeURIComponent("RDC"))
      .set("X-Export-View", encodeURIComponent(JSON.stringify(view)))
      .send(Buffer.from(dxf));
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ kind: "dxf", fileName: "Atelier_P.118.dxf", levelId: "rdc", levelName: "RDC", modelRevision: 1, size: Buffer.byteLength(dxf) });
    expect(created.body.nativeHash).toMatch(/^[0-9a-f]{8}$/);
    const id = created.body.id as string;
    // Au catalogue, groupe « dessins », à jour à la révision 1, avec niveau et vue.
    let docs = (await client.get(`/projects/${pid}/documents`)).body.documents as { kind: string; group: string; label: string; href: string; freshness: string | null; stepNumber: number | null; produced: { modelRevision: number } }[];
    let entry = docs.find((d) => d.kind === `dessin:${id}`)!;
    expect(entry).toMatchObject({ group: "dessins", label: "Dessin technique DXF · RDC · dessin plan · révision 1", href: `/projects/${pid}/documents/dessins/${id}`, freshness: "a-jour", stepNumber: 10, produced: { modelRevision: 1 } });
    expect(docs).toHaveLength(55); // 56 sur la référence ; la copie n'offre pas « Fiches d'espaces de l'exemple résolu »
    // Le fichier est servi tel quel, en pièce jointe.
    const file = await client.get(`/projects/${pid}/documents/dessins/${id}`);
    expect(file.status).toBe(200);
    expect(file.headers["content-type"]).toMatch(/application\/dxf/);
    expect(file.headers["content-disposition"]).toContain("Atelier_P.118.dxf");
    expect(file.text ?? file.body.toString()).toBe(dxf);
    // Un mur ajouté au modèle (révision 2) : l'export de la révision 1 est périmé, le fichier reste téléchargeable.
    expect((await client.post(`/projects/${pid}/atelier/commands`).send(lot(1, [{ type: "mur.tracer", params: { niveauId: "rdc", a: pt(0, 0), b: pt(4, 0), epaisseur: m(0.2), hauteur: m(3.2), calqueId: "Murs" } }]))).status).toBe(200);
    docs = (await client.get(`/projects/${pid}/documents`)).body.documents;
    entry = docs.find((d) => d.kind === `dessin:${id}`)!;
    expect(entry.freshness).toBe("perime");
    expect((await client.get(`/projects/${pid}/documents/dessins/${id}`)).status).toBe(200);
    // Refus : type inconnu, fichier vide, lecteur / étranger.
    expect((await client.post(`/projects/${pid}/documents/dessins`).set("Content-Type", "application/octet-stream").set("X-File-Name", "x.exe").send(Buffer.from("x"))).status).toBe(400);
    expect((await client.post(`/projects/${pid}/documents/dessins`).set("Content-Type", "application/octet-stream").set("X-File-Name", "x.svg").send(Buffer.alloc(0))).status).toBe(400);
    const stranger = await registerAndLogin("stranger-dessins@example.com");
    expect((await stranger.get(`/projects/${pid}/documents/dessins/${id}`)).status).toBe(404);
    expect((await stranger.delete(`/projects/${pid}/documents/dessins/${id}`)).status).toBe(404);
    // Retrait du catalogue.
    expect((await client.delete(`/projects/${pid}/documents/dessins/${id}`)).status).toBe(204);
    expect((await client.get(`/projects/${pid}/documents/dessins/${id}`)).status).toBe(404);
    expect(((await client.get(`/projects/${pid}/documents`)).body.documents as unknown[]).length).toBe(54); // 55 sur la référence (fiches de l'exemple en plus)
  }, 30_000);
});

describe("Documents — catalogue, productions et actualité", () => {
  it("lists P.118's producible documents, records each production with the model revision and input hash, and flags a report as stale once its inputs change", async () => {
    const client = await registerAndLogin("documents@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    const pid = imported.body.id as string;
    const first = (await client.get(`/projects/${pid}/documents`)).body;
    // 1 synthèse + 21 rapports d'étape + bilan + 6 plans + tableau des surfaces + programme CSV + fiches de l'exemple + dossier complet de l'exemple + archive + 19 tableaux et quantités de l'Atelier + schéma P&ID + maquette IFC.
    expect(first.documents).toHaveLength(55);
    expect(first.modelRevision).toBe(1);
    expect(first.documents.every((d: { freshness: unknown; produced: unknown; current: { modelRevision: number; inputHash: string } }) => d.freshness === null && d.produced === null && d.current.modelRevision === 1 && /^([0-9a-f]{8}|[0-9a-f]{16})$/.test(d.current.inputHash))).toBe(true);
    const kinds = first.documents.map((d: { kind: string }) => d.kind);
    expect(kinds).toEqual(expect.arrayContaining(["harmonie-synthese", "harmonie-etape-02", "bilan-batiment", "plan-lecture-rdc", "tableau-surfaces", "programme-csv", "fiches-espaces-csv", "dossier-exemple", "archive-projet"]));
    // Produire le rapport de l'étape 02 : la production est enregistrée, à jour.
    expect((await client.get(`/projects/${pid}/steps/2/harmonie/rapport`)).status).toBe(200);
    const docOf = async (kind: string) => ((await client.get(`/projects/${pid}/documents`)).body.documents as { kind: string; freshness: string | null; produced: { count: number; modelRevision: number; inputHash: string } | null; fileName: string }[]).find((d) => d.kind === kind)!;
    let d02 = await docOf("harmonie-etape-02");
    expect(d02).toMatchObject({ freshness: "a-jour", fileName: "Harmonie_Etape_02_V7.html", produced: { count: 1, modelRevision: 1 } });
    expect((await client.get(`/projects/${pid}/steps/2/harmonie/rapport`)).status).toBe(200);
    expect((await docOf("harmonie-etape-02")).produced!.count).toBe(2);
    // Un arbitrage à l'étape 02 change les entrées du rapport : périmé ; l'étape 03 n'est pas concernée (jamais produite).
    await client.post(`/projects/${pid}/steps/2/harmonie/H01-B`).send({ status: "adapted", notes: "Adaptation pour le test des documents" });
    d02 = await docOf("harmonie-etape-02");
    expect(d02.freshness).toBe("perime");
    expect((await docOf("harmonie-etape-03")).freshness).toBeNull();
    // Plan de lecture SVG, tableau des surfaces, programme et fiches : pièces jointes nommées comme le prototype, productions enregistrées.
    const plan = await client.get(`/projects/${pid}/documents/plan/rdc`);
    expect(plan.status).toBe(200);
    expect(plan.headers["content-disposition"]).toBe('attachment; filename="Plan_lecture_rdc_V7.svg"');
    expect(plan.headers["content-type"]).toMatch(/^image\/svg\+xml/);
    expect(plan.text ?? plan.body.toString()).toContain("<svg");
    expect((await client.get(`/projects/${pid}/documents/plan/nope`)).status).toBe(404);
    const surfaces = await client.get(`/projects/${pid}/documents/surfaces`);
    expect(surfaces.headers["content-disposition"]).toBe('attachment; filename="Tableau_surfaces_V7.csv"');
    const lines = surfaces.text.split("\r\n");
    expect(lines[0]).toBe('﻿"Niveau";"Zone";"Identifiant";"Surface_zone_m2";"Usage";"Capacité_indiquée";"Cible_programme_m2";"Écart_m2";"Statut";"Lecture"');
    expect(lines).toHaveLength(1 + 74 + 6 + 1);
    expect(lines.filter((l) => l.includes('"TOTAL NIVEAU"'))).toHaveLength(6);
    const programme = await client.get(`/projects/${pid}/documents/programme`);
    expect(programme.headers["content-disposition"]).toBe('attachment; filename="Programme_projet_parcours_lot118.csv"');
    expect(programme.text.split("\r\n")).toHaveLength(75);
    const fiches = await client.get(`/projects/${pid}/documents/fiches`);
    expect(fiches.headers["content-disposition"]).toBe('attachment; filename="P118_Programme_Resolu_V8_19.csv"');
    expect(fiches.text.startsWith('﻿"ID";"Niveau";"Espace";"Surface m2";"Capacité cible";"Source capacité";"Statut"')).toBe(true);
    expect((await docOf("tableau-surfaces")).freshness).toBe("a-jour");
    expect((await docOf("plan-lecture-rdc")).freshness).toBe("a-jour");
    // Le bilan et l'archive s'enregistrent aussi ; une révision du modèle (écriture de l'Atelier) périme les documents du modèle.
    await client.get(`/projects/${pid}/design-review/rapport`);
    await client.get(`/projects/${pid}/archive`);
    expect((await docOf("bilan-batiment")).freshness).toBe("a-jour");
    expect((await docOf("archive-projet")).freshness).toBe("a-jour");
    // Une écriture de l'Atelier périme les documents du modèle — sur une copie de travail, la référence étant refusée (D-194).
    const work = (await client.post(`/projects/${pid}/copies`).send({ name: "Copie de travail" })).body.id as string;
    await client.get(`/projects/${work}/archive`);
    expect((await client.get(`/projects/${work}/documents/surfaces`)).status).toBe(200);
    const revisionAvant = (await client.get(`/projects/${work}/atelier/model`)).body.revision as number;
    const put = await client.post(`/projects/${work}/atelier/commands`).send(lot(revisionAvant, [{ type: "mur.tracer", params: { niveauId: "rdc", a: pt(0, 0), b: pt(4, 0), epaisseur: m(0.2), hauteur: m(3.2), calqueId: "Murs" } }]));
    expect(put.status).toBe(200);
    const after = (await client.get(`/projects/${work}/documents`)).body;
    expect(after.modelRevision).toBe(2);
    expect(after.documents.find((d: { kind: string }) => d.kind === "archive-projet").freshness).toBe("perime");
    expect(after.documents.find((d: { kind: string }) => d.kind === "tableau-surfaces").freshness).toBe("perime");
    // Jamais pour un autre utilisateur ; un projet sans modèle n'offre ni plan ni tableau.
    const other = await registerAndLogin("documents-other@example.com");
    expect((await other.get(`/projects/${pid}/documents`)).status).toBe(404);
    expect((await other.get(`/projects/${pid}/documents/surfaces`)).status).toBe(404);
    const blank = await client.post("/projects").send({ code: "P.970", name: "Vide" });
    const blankDocs = (await client.get(`/projects/${blank.body.id}/documents`)).body.documents as { kind: string }[];
    expect(blankDocs.map((d) => d.kind).filter((k) => k.startsWith("plan-") || k === "tableau-surfaces" || k === "programme-csv" || k === "dossier-exemple")).toEqual([]);
    expect((await client.get(`/projects/${blank.body.id}/documents/surfaces`)).status).toBe(404);
    expect((await client.get(`/projects/${blank.body.id}/documents/dossier-exemple`)).status).toBe(404);
  }, 30000);

  it("« Dossier complet de l’exemple » (`fullReport` de p118-resolved-app) : un HTML autonome sur l'état courant du projet importé, aussi pour sa copie, jamais pour un projet vierge", async () => {
    const client = await registerAndLogin("dossier-exemple@example.com");
    const pid = (await client.post("/examples/p118-exemple-complet/import")).body.id as string;
    const docOf = async (id: string, kind: string) => ((await client.get(`/projects/${id}/documents`)).body.documents as { kind: string; freshness: string | null; fileName: string; group: string; stepNumber: number | null }[]).find((d) => d.kind === kind);
    expect(await docOf(pid, "dossier-exemple")).toMatchObject({ group: "exemple", fileName: "P118_Exemple_Resolu_V8_19.html", stepNumber: null, freshness: null });
    const r = await client.get(`/projects/${pid}/documents/dossier-exemple`);
    expect(r.status).toBe(200);
    expect(r.headers["content-disposition"]).toBe('attachment; filename="P118_Exemple_Resolu_V8_19.html"');
    expect(r.headers["content-type"]).toMatch(/^text\/html/);
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
    const html = r.text as string;
    // En-tête, critères et complétude : l'exemple est entièrement renseigné (aucun champ métier manquant), 74 fiches liées, 21 étapes.
    expect(html).toContain("<title>P.118 — Exemple résolu V8.1</title>");
    expect(html).toContain("PARCOURS V8.19 · EXEMPLE ENTIÈREMENT RENSEIGNÉ");
    expect(html).toContain("<h1>P.118 — Escalier B et mezzanine</h1>");
    expect(html).toContain("<p>Préserver le contour S01 et l’emprise dessinée de 673 m².</p>");
    const completeness = /(\d+)\/(\d+) champs métier renseignés ; (\d+) fiches liées ; 21 étapes ; écart programme\/polygones ([^ ]+) m²/.exec(html)!;
    expect(completeness[1]).toBe(completeness[2]);
    expect(Number(completeness[2])).toBeGreaterThan(100);
    expect(completeness[3]).toBe("74");
    // Écart programme / polygones : les fiches portent des surfaces arrondies au centième, les polygones non (0,000002 m²).
    expect(Math.abs(Number(completeness[4]!.replace(",", ".")))).toBeLessThan(0.001);
    expect(html.match(/<td>Scénario cohérent avec ses entrées<\/td>/g)).toHaveLength(21);
    // Les 21 étapes : récit (choix, justification, compromis), réponses (schéma métier ou synthèse / transmissions), intentions reçues et choix transmis.
    expect(html.match(/<section class="ex81-report-step">/g)).toHaveLength(21);
    expect(html).toContain("<h2>02 · Réglementation &amp; constructibilité</h2>");
    expect(html).toContain("<dt>Zonage / règlement applicable</dt>");
    expect(html).toContain("<dt>Synthèse / réponse de l’exemple</dt>");
    expect(html).toContain("<dt>Transmission 2</dt>"); // étape 21 : f1 après summary, comme le prototype
    expect(html).toContain('<span class="ex81-report-link">01 · Parcelle / Site existant</span>');
    expect(html).toContain("Point de départ : le choix du site ne reçoit pas une intention d’un bâtiment déjà distribué.");
    // Budget : référence et scénario défavorable sur les réponses des étapes 14 / 15 (montants que l'exemple énonce lui-même).
    expect(html).toMatch(/<tr><td>Investissement<\/td><td>24.000.000 MAD<\/td><td>26.400.000 MAD<\/td><\/tr>/);
    expect(html).toMatch(/Décision du cas :<\/b> le stress de CAPEX crée 2.400.000 MAD de besoin additionnel/);
    // Bilan du bâtiment dessiné : KPI du modèle, blocs V8.19 / V8.18 / V8.17, réserves avec les réponses retenues, 6 niveaux lus avec leur plan et leurs fiches, registre des 15 hypothèses.
    expect(html).toContain("BILAN HARMONIE · BÂTIMENT DESSINÉ");
    // DALLES-P118 : emprise recalée sur 671,908 m² (façades rentrées de 0,010 m, choix de conception non vérifié).
    expect(html).toContain("<b>671,91 m²</b>Emprise du modèle");
    expect(html).toContain("<b>74 zones</b>Liées au programme");
    expect(html).toContain("Escalier B, mezzanine et porte X · V8.19");
    expect(html).toContain("Escalier A autour de l’ascenseur · V8.18");
    expect(html).toContain("Sanitaires redessinés · revue V8.17");
    expect(html).toContain("<td>Reprise de coupe et étude de neutralisation/réaffectation de mezzanine si nécessaire ; jalon J2 ; aucun chantier avant solution.</td>");
    expect(html.match(/m² de zones<\/summary><div class="ex81-plan"><svg/g)).toHaveLength(6);
    expect(html.match(/<summary>Ambiance choisie<\/summary>/g)!.length).toBeGreaterThanOrEqual(74);
    expect(html).toContain("<td><b>H-CONTEXTE</b><br>Contexte cartographique de travail</td>");
    expect(html).not.toContain("<button");
    expect(html).toContain("aucun chantier ni usage autorisé.</p></main>");
    // Production enregistrée, à jour ; une réponse modifiée périme le dossier (mêmes entrées que l'archive).
    expect(await docOf(pid, "dossier-exemple")).toMatchObject({ freshness: "a-jour" });
    await client.patch(`/projects/${pid}/steps/14`).send({ fields: { f1: 3300000 } });
    expect((await docOf(pid, "dossier-exemple"))!.freshness).toBe("perime");
    // Après modification, le budget suit les réponses courantes (3,3 M au lieu de 3,2 M : investissement 24,1 M).
    const again = (await client.get(`/projects/${pid}/documents/dossier-exemple`)).text as string;
    expect(again).toMatch(/<tr><td>Investissement<\/td><td>24.100.000 MAD<\/td>/);
    // La copie de travail (« Essayer une variante en copie ») a son propre dossier, nommé comme le prototype nomme la copie.
    const copy = (await client.post(`/projects/${pid}/copies`).send({})).body as { id: string };
    const copyHtml = (await client.get(`/projects/${copy.id}/documents/dossier-exemple`)).text as string;
    expect(copyHtml).toContain("<h1>P.118 — ma variante de l’exemple résolu</h1>");
    // Jamais pour un autre compte.
    const other = await registerAndLogin("dossier-exemple-other@example.com");
    expect((await other.get(`/projects/${pid}/documents/dossier-exemple`)).status).toBe(404);
  }, 30000);
});

describe("Collaboration — accès, synchronisation, journal des révisions, commentaires", () => {
  it("states what is and is not available, rebuilds the revision journal from dated data, and keeps a per-project comment thread owned by its authors", async () => {
    const client = await registerAndLogin("collab@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    const pid = imported.body.id as string;
    // Un arbitrage, une production et un transfert pour alimenter le journal.
    await client.post(`/projects/${pid}/steps/2/harmonie/H01-B`).send({ status: "adapted", notes: "Adaptation pour le journal des révisions", owner: "Chef de projet" });
    await client.get(`/projects/${pid}/steps/2/harmonie/rapport`);
    const v = (await client.get(`/projects/${pid}/collaboration`)).body;
    expect(v.access).toMatchObject({ ownerEmail: "collab@example.com", you: "collab@example.com", role: "proprietaire", members: [], sharing: { available: true } });
    expect(v.sync).toMatchObject({ modelRevision: 1, offline: { available: true } });
    expect(v.sync.journalEntries).toBeGreaterThanOrEqual(1);
    expect(typeof v.sync.lastModelWrite).toBe("string");
    const kinds = new Set(v.journal.map((e: { kind: string }) => e.kind));
    expect([...kinds]).toEqual(expect.arrayContaining(["projet", "harmonie", "programme", "modele", "parcelle", "document", "revue"]));
    expect(v.journal[0].at >= v.journal[v.journal.length - 1].at).toBe(true); // du plus récent au plus ancien
    // B avait été écartée par l'exemple (version 1) : l'adaptation est sa version 2.
    expect(v.journal.find((e: { label: string }) => e.label === "Étape 02 · proposition H01-B adaptée et retenue")).toMatchObject({ kind: "harmonie", stepNumber: 2, revision: 2, detail: expect.stringContaining("responsable Chef de projet") });
    // A, adaptée et retenue par l'exemple, est écartée par le remplacement : l'état antérieur reste dans le journal.
    expect(v.journal.find((e: { label: string }) => e.label === "Étape 02 · proposition H01-A · état antérieur conservé (adaptée et retenue)")).toMatchObject({ detail: expect.stringContaining("Variante remplacée par H01-B") });
    expect(v.journal.find((e: { label: string }) => e.label === "Étape 02 · proposition H01-A écartée avec motif")).toBeDefined();
    expect(v.journal.find((e: { kind: string }) => e.kind === "document")).toMatchObject({ label: "Document produit · Rapport Harmonie de l'étape 02 · Réglementation & constructibilité", stepNumber: 2, revision: 1 });
    expect(v.journal.find((e: { kind: string }) => e.kind === "projet")).toMatchObject({ label: "Projet créé depuis l'exemple p118-exemple-complet", detail: "P.118 — Escalier B et mezzanine" });
    expect(v.journal.find((e: { kind: string }) => e.kind === "programme")).toMatchObject({ label: "Programme · révision 6", stepNumber: 7 });
    expect(v.comments).toEqual([]);
    // Commentaires : création (projet, étape), lecture par étape, suppression par l'auteur seulement.
    const empty = await client.post(`/projects/${pid}/collaboration/comments`).send({ body: "   " });
    expect(empty.status).toBe(400);
    const c1 = await client.post(`/projects/${pid}/collaboration/comments`).send({ body: "Vérifier la hauteur sous plafond avec le BET.", stepNumber: 8 });
    expect(c1.status).toBe(201);
    expect(c1.body).toMatchObject({ stepNumber: 8, authorEmail: "collab@example.com", mine: true, body: "Vérifier la hauteur sous plafond avec le BET." });
    const c2 = await client.post(`/projects/${pid}/collaboration/comments`).send({ body: "Dossier à présenter en comité." });
    expect(c2.body.stepNumber).toBeNull();
    expect((await client.get(`/projects/${pid}/collaboration/comments?step=8`)).body.map((c: { id: string }) => c.id)).toEqual([c1.body.id]);
    expect((await client.get(`/projects/${pid}/collaboration/comments`)).body).toHaveLength(2);
    const journal = (await client.get(`/projects/${pid}/collaboration`)).body;
    expect(journal.comments).toHaveLength(2);
    expect(journal.journal[0]).toMatchObject({ kind: "commentaire", label: "Commentaire · collab@example.com" });
    // Réponses en fil : rattachées au commentaire d'origine (un seul niveau), même étape ; parent inconnu refusé.
    const reply = await client.post(`/projects/${pid}/collaboration/comments`).send({ body: "Vu avec le BET : 3,20 m confirmés.", parentId: c1.body.id });
    expect(reply.status).toBe(201);
    expect(reply.body).toMatchObject({ parentId: c1.body.id, stepNumber: 8 });
    const replyToReply = await client.post(`/projects/${pid}/collaboration/comments`).send({ body: "Merci, je note.", parentId: reply.body.id });
    expect(replyToReply.body.parentId).toBe(c1.body.id);
    expect((await client.post(`/projects/${pid}/collaboration/comments`).send({ body: "Réponse à rien", parentId: "com_inconnu" })).status).toBe(404);
    expect((await client.get(`/projects/${pid}/collaboration/comments?step=8`)).body.map((c: { parentId: string | null }) => c.parentId)).toEqual([null, c1.body.id, c1.body.id]);
    // Jamais pour un autre utilisateur ; l'auteur seul supprime ; supprimer le commentaire d'origine emporte ses réponses.
    const other = await registerAndLogin("collab-other@example.com");
    expect((await other.get(`/projects/${pid}/collaboration`)).status).toBe(404);
    expect((await other.delete(`/projects/${pid}/collaboration/comments/${c1.body.id}`)).status).toBe(404);
    expect((await client.delete(`/projects/${pid}/collaboration/comments/${c1.body.id}`)).status).toBe(204);
    expect((await client.get(`/projects/${pid}/collaboration/comments`)).body).toHaveLength(1);
    expect((await client.delete(`/projects/${pid}/collaboration/comments/${c1.body.id}`)).status).toBe(404);
  });
});

describe("Contrôle de concurrence des saisies et des arbitrages (rejeu hors-ligne)", () => {
  it("refuses a field write whose baseline no longer matches the server, and a decision whose version moved — never a silent overwrite", async () => {
    const client = await registerAndLogin("concurrency@example.com");
    const created = await client.post("/projects").send({ code: "P.980", name: "Concurrence" });
    const pid = created.body.id as string;
    // Lecture : f1 vide. Un autre appareil écrit f1 = "Zone I5" ; une saisie fondée sur la lecture vide est refusée.
    expect((await client.patch(`/projects/${pid}/steps/2`).send({ fields: { f1: "Zone I5" } })).status).toBe(200);
    const stale = await client.patch(`/projects/${pid}/steps/2`).send({ fields: { f1: "Zone UA" }, baseline: { f1: null } });
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({ error: "conflict", current: { f1: "Zone I5" } });
    expect(stale.body.message).toBe("« Zonage / règlement applicable » : modifié depuis votre lecture ; votre saisie n'a pas été appliquée.");
    expect((await client.get(`/projects/${pid}/steps/2`)).body.content.fields.f1).toBe("Zone I5"); // rien d'écrasé
    // La même saisie avec la bonne lecture passe ; un nombre lu comme chaîne vaut le nombre.
    expect((await client.patch(`/projects/${pid}/steps/2`).send({ fields: { f1: "Zone UA" }, baseline: { f1: "Zone I5" } })).status).toBe(200);
    expect((await client.patch(`/projects/${pid}/steps/2`).send({ fields: { f3: 12.5 } })).status).toBe(200);
    expect((await client.patch(`/projects/${pid}/steps/2`).send({ fields: { f3: 13 }, baseline: { f3: "12.5" } })).status).toBe(200);
    // Arbitrage : version attendue 0 (jamais arbitrée) → accepté ; rejouer le même arbitrage avec la version 0 → refusé (version 1 désormais).
    const first = await client.post(`/projects/${pid}/steps/2/harmonie/H01-A`).send({ status: "retained", expectedVersion: 0 });
    expect(first.status).toBe(200);
    const replay = await client.post(`/projects/${pid}/steps/2/harmonie/H01-A`).send({ status: "dismissed", notes: "Motif suffisant ici", expectedVersion: 0 });
    expect(replay.status).toBe(409);
    expect(replay.body).toMatchObject({ error: "conflict", currentVersion: 1 });
    expect((await client.get(`/projects/${pid}/steps/2`)).body.retainedCount).toBe(1); // A reste retenue
    expect((await client.post(`/projects/${pid}/steps/2/harmonie/H01-A`).send({ status: "dismissed", notes: "Motif suffisant ici", expectedVersion: 1 })).status).toBe(200);
  });

  it("treats a replayed write as already applied: same value with a stale baseline, same decision one version later → 200, no conflict", async () => {
    const client = await registerAndLogin("replay@example.com");
    const pid = (await client.post("/projects").send({ code: "P.982", name: "Rejeu" })).body.id as string;
    // Saisie rejouée après un rechargement : la valeur est déjà sur le serveur, la lecture (vide) est périmée → sans effet, pas refusée.
    expect((await client.patch(`/projects/${pid}/steps/2`).send({ fields: { f1: "Zone I5" }, baseline: { f1: null } })).status).toBe(200);
    expect((await client.patch(`/projects/${pid}/steps/2`).send({ fields: { f1: "Zone I5" }, baseline: { f1: null } })).status).toBe(200);
    // Une autre valeur fondée sur la même lecture périmée reste refusée.
    expect((await client.patch(`/projects/${pid}/steps/2`).send({ fields: { f1: "Zone UA" }, baseline: { f1: null } })).status).toBe(409);
    // Arbitrage rejoué : même statut, motif et responsable, une version après celle lue → sans effet ; différent → refusé.
    const input = { status: "adapted", notes: "Adaptation suffisamment motivée", owner: "Chef de projet", expectedVersion: 0 };
    expect((await client.post(`/projects/${pid}/steps/2/harmonie/H01-A`).send(input)).status).toBe(200);
    const replay = await client.post(`/projects/${pid}/steps/2/harmonie/H01-A`).send(input);
    expect(replay.status).toBe(200);
    expect(replay.body.content.harmonie.proposals["H01-A"].decisionVersion).toBe(1); // pas une seconde version
    expect((await client.post(`/projects/${pid}/steps/2/harmonie/H01-A`).send({ ...input, notes: "Un autre motif, lui aussi suffisant" })).status).toBe(409);
  });

  it("serialises simultaneous writes on the same step: two fields sent at once are both kept (no lost update)", async () => {
    const client = await registerAndLogin("concurrency-2@example.com");
    const pid = (await client.post("/projects").send({ code: "P.981", name: "Écritures simultanées" })).body.id as string;
    for (let round = 0; round < 5; round++) {
      const [a, b, c] = await Promise.all([
        client.patch(`/projects/${pid}/steps/14`).send({ fields: { f1: 3200000 + round } }),
        client.patch(`/projects/${pid}/steps/14`).send({ fields: { f9: 10000000 + round } }),
        client.post(`/projects/${pid}/steps/14/harmonie/H13-A`).send({ status: "retained" }),
      ]);
      expect([a.status, b.status, c.status]).toEqual([200, 200, 200]);
      const step = (await client.get(`/projects/${pid}/steps/14`)).body;
      expect(step.content.fields).toMatchObject({ f1: 3200000 + round, f9: 10000000 + round });
      expect(step.retainedCount).toBe(1);
    }
  });
});

describe("Partage du projet — membres, rôles vérifiés côté serveur", () => {
  it("lets the owner invite existing accounts, lists shared projects with their role, and limits a lecteur to reading and commenting", async () => {
    const owner = await registerAndLogin("share-owner@example.com");
    const reader = await registerAndLogin("share-reader@example.com");
    const editor = await registerAndLogin("share-editor@example.com");
    const stranger = await registerAndLogin("share-stranger@example.com");
    // X.2-02 (P-12) : le projet de référence importé ne se partage pas (403 reference-protegee) ; le partage se fait
    // sur sa copie de travail (même contenu).
    const ref = (await owner.post("/examples/p118-exemple-complet/import")).body.id as string;
    expect((await partager(owner, ref, "nobody@example.com", "lecteur")).body).toMatchObject({ motif: "reference-protegee" });
    const pid = (await owner.post(`/projects/${ref}/copies`).send({ name: "Escalier B et mezzanine" })).body.id as string;

    // Invitation : compte inexistant, propriétaire lui-même, adresse normalisée, rôle inconnu.
    // Adresse sans compte (gestion des comptes, UM-3) : invitation nominative en attente, aucun compte ni membre créé.
    const pending = await partager(owner, pid, "nobody@example.com", "lecteur");
    expect(pending.status).toBe(202);
    expect(pending.body.invitation).toMatchObject({ email: "nobody@example.com", status: "pending", projectRole: "lecteur" });
    expect((await agent().post("/auth/login").send({ email: "nobody@example.com", password: "correct-horse-battery" })).status).toBe(401);
    expect((await partager(owner, pid, "share-owner@example.com", "lecteur")).body).toMatchObject({ error: "sharing_rule" });
    expect((await partager(owner, pid, "share-reader@example.com", "chef")).status).toBe(400);
    const invited = await partager(owner, pid, "  Share-Reader@Example.com ", "lecteur");
    expect(invited.status).toBe(201);
    expect(invited.body).toMatchObject({ email: "share-reader@example.com", role: "lecteur", invitedBy: "share-owner@example.com" });
    expect((await partager(owner, pid, "share-editor@example.com", "editeur")).status).toBe(201);
    // Seul le propriétaire partage ; un étranger ne voit même pas le projet.
    expect((await partager(reader, pid, "share-stranger@example.com", "lecteur")).status).toBe(403);
    expect((await partager(editor, pid, "share-stranger@example.com", "lecteur")).status).toBe(403);
    expect((await stranger.get(`/projects/${pid}/members`)).status).toBe(404);
    expect((await stranger.get(`/projects/${pid}/steps`)).status).toBe(404);

    // Liste des projets : le projet partagé apparaît avec le rôle et le propriétaire ; le détail porte le rôle.
    const readerList = (await reader.get("/projects")).body as { id: string; role: string; ownerEmail: string }[];
    expect(readerList).toHaveLength(1);
    expect(readerList[0]).toMatchObject({ id: pid, role: "lecteur", ownerEmail: "share-owner@example.com" });
    // Le propriétaire voit la référence importée et sa copie de travail (partagée).
    expect(((await owner.get("/projects")).body as { id: string }[]).find((p) => p.id === pid)).toMatchObject({ id: pid, role: "proprietaire", ownerEmail: "share-owner@example.com" });
    expect((await reader.get(`/projects/${pid}`)).body).toMatchObject({ role: "lecteur", ownerEmail: "share-owner@example.com" });
    expect((await editor.get(`/projects/${pid}`)).body.role).toBe("editeur");
    const members = (await reader.get(`/projects/${pid}/members`)).body;
    expect(members).toMatchObject({ owner: { email: "share-owner@example.com" }, you: { role: "lecteur" } });
    expect(members.members.map((m: { email: string; role: string }) => [m.email, m.role])).toEqual([
      ["share-reader@example.com", "lecteur"],
      ["share-editor@example.com", "editeur"],
    ]);

    // Lecteur : lit tout (étapes, programme, Atelier, analyses, documents, pièces), commente, mais ne modifie rien — 403 avec le motif, jamais 404.
    expect((await reader.get(`/projects/${pid}/steps/7`)).status).toBe(200);
    expect((await reader.get(`/projects/${pid}/programme`)).status).toBe(200);
    expect((await reader.get(`/projects/${pid}/atelier/model`)).status).toBe(200);
    expect((await reader.get(`/projects/${pid}/analyses`)).status).toBe(200);
    expect((await reader.get(`/projects/${pid}/documents`)).status).toBe(200);
    expect((await reader.get(`/projects/${pid}/steps/2/files`)).status).toBe(200);
    const refused = await reader.patch(`/projects/${pid}/steps/2`).send({ fields: { f1: "Zone UA" } });
    expect(refused.status).toBe(403);
    expect(refused.body).toMatchObject({ error: "forbidden", role: "lecteur", message: "Ce projet vous est partagé en lecture : les modifications sont réservées à son propriétaire et à ses éditeurs." });
    expect((await reader.post(`/projects/${pid}/steps/2/harmonie/H01-B`).send({ status: "retained" })).status).toBe(403);
    expect((await reader.post(`/projects/${pid}/atelier/commands`).send(lot(1, [{ type: "niveau.creer", params: { nom: "X", elevation: 0 } }]))).status).toBe(403);
    expect((await reader.post(`/projects/${pid}/steps/2/files`).set("X-File-Name", "note.txt").set("Content-Type", "text/plain").send("abc")).status).toBe(403);
    expect((await reader.delete(`/projects/${pid}`)).status).toBe(403);
    // Copier = exporter puis importer (E2) : un nouveau lecteur n'exporte pas tant que le propriétaire ne le lui accorde pas ;
    // ensuite il obtient sa propre copie modifiable, l'original reste intact.
    const notYet = await reader.post(`/projects/${pid}/copies`).send({ name: "Ma variante" });
    expect(notYet.status).toBe(403);
    expect(notYet.body).toMatchObject({ error: "forbidden", role: "lecteur" });
    expect((await owner.patch(`/projects/${pid}/members/${invited.body.userId}`).send({ canExport: true })).body).toMatchObject({ role: "lecteur", canExport: true });
    const fork = await reader.post(`/projects/${pid}/copies`).send({ name: "Ma variante" });
    expect(fork.status).toBe(201);
    expect((await reader.get(`/projects/${fork.body.id}`)).body).toMatchObject({ role: "proprietaire", name: "Ma variante", sourceExampleId: "p118-exemple-complet" });
    expect((await reader.get("/projects")).body.map((p: { role: string }) => p.role).sort()).toEqual(["lecteur", "proprietaire"]);
    expect((await owner.get(`/projects/${fork.body.id}`)).status).toBe(404);
    const comment = await reader.post(`/projects/${pid}/collaboration/comments`).send({ body: "Lecture faite : la hauteur de la mezzanine est à confirmer.", stepNumber: 8 });
    expect(comment.status).toBe(201);
    // Notifications dans l'application (aucun courriel) : le lecteur voit l'accès reçu, le propriétaire le commentaire du lecteur ; consulter marque lu ; un étranger ne voit rien.
    const readerNotifications = await reader.get("/notifications");
    expect(readerNotifications.status).toBe(200);
    expect(readerNotifications.body.seenAt).toBeNull();
    expect(readerNotifications.body.items).toEqual([expect.objectContaining({ kind: "acces", projectId: pid, projectCode: "P.118", unread: true, text: "share-owner@example.com vous a donné accès à P.118 — Escalier B et mezzanine (lecteur)." })]);
    const ownerNotifications = (await owner.get("/notifications")).body;
    expect(ownerNotifications.items[0]).toMatchObject({ kind: "commentaire", projectId: pid, stepNumber: 8, unread: true, text: "share-reader@example.com a commenté P.118 · étape 08 : « Lecture faite : la hauteur de la mezzanine est à confirmer. »" });
    expect(ownerNotifications.items.some((n: { kind: string }) => n.kind === "acces")).toBe(false); // ses propres projets ne sont pas des accès reçus
    expect((await owner.post("/notifications/seen")).status).toBe(200);
    expect((await owner.get("/notifications")).body.items[0].unread).toBe(false);
    expect((await stranger.get("/notifications")).body.items).toEqual([]);
    expect((await request(app).get("/notifications")).status).toBe(401);
    expect((await owner.delete(`/projects/${pid}/collaboration/comments/${comment.body.id}`)).status).toBe(403); // l'auteur seul
    expect((await reader.delete(`/projects/${pid}/collaboration/comments/${comment.body.id}`)).status).toBe(204);

    // Éditeur : modifie (saisie, arbitrage, programme) sur le même projet ; le propriétaire voit l'écriture, le journal la date ; pas de suppression ni de partage.
    const edited = await editor.patch(`/projects/${pid}/steps/2`).send({ fields: { f1: "Zone UA (éditeur)" } });
    expect(edited.status).toBe(200);
    expect((await owner.get(`/projects/${pid}/steps/2`)).body.content.fields.f1).toBe("Zone UA (éditeur)");
    // B a été écartée par l'exemple à l'import (version 1) : l'éditeur arbitre sur cette version lue.
    expect((await editor.post(`/projects/${pid}/steps/2/harmonie/H01-B`).send({ status: "retained", expectedVersion: 1 })).status).toBe(200);
    expect((await editor.delete(`/projects/${pid}`)).status).toBe(403);
    expect((await editor.patch(`/projects/${pid}/members/${invited.body.userId}`).send({ role: "editeur" })).status).toBe(403);
    // Concurrence entre membres : la lecture du propriétaire est périmée par l'écriture de l'éditeur → 409, rien d'écrasé.
    const stale = await owner.patch(`/projects/${pid}/steps/2`).send({ fields: { f1: "Zone UB" }, baseline: { f1: null } });
    expect(stale.status).toBe(409);
    expect((await editor.get(`/projects/${pid}/steps/2`)).body.content.fields.f1).toBe("Zone UA (éditeur)");

    // Changement de rôle, départ volontaire, retrait par le propriétaire ; l'accès cesse aussitôt.
    expect((await owner.patch(`/projects/${pid}/members/${invited.body.userId}`).send({ role: "editeur" })).body.role).toBe("editeur");
    expect((await reader.patch(`/projects/${pid}/steps/2`).send({ fields: { f2: "Devenu éditeur" } })).status).toBe(200);
    const editorId = members.members[1].userId as string;
    expect((await reader.delete(`/projects/${pid}/members/${editorId}`)).status).toBe(403); // retirer un autre membre : propriétaire seulement
    expect((await editor.delete(`/projects/${pid}/members/${editorId}`)).status).toBe(204); // se retirer soi-même
    expect((await editor.get(`/projects/${pid}`)).status).toBe(404);
    expect((await owner.delete(`/projects/${pid}/members/${invited.body.userId}`)).status).toBe(204);
    expect((await reader.get(`/projects/${pid}`)).status).toBe(404);
    expect((await reader.get("/projects")).body.map((p: { id: string }) => p.id)).toEqual([fork.body.id]);
    expect((await owner.get(`/projects/${pid}/members`)).body.members).toEqual([]);
    expect((await owner.delete(`/projects/${pid}/members/${invited.body.userId}`)).status).toBe(404);
    // Le journal garde les écritures de l'éditeur retiré.
    const journal = (await owner.get(`/projects/${pid}/collaboration`)).body;
    expect(journal.access).toMatchObject({ role: "proprietaire", members: [] });
    expect(journal.journal.find((e: { label: string }) => e.label === "Étape 02 · proposition H01-B retenue")).toBeDefined();
  }, 30000);

  it("transfers ownership to a member: the new owner shares and deletes, the former owner stays as editor, strangers and non-members are refused", async () => {
    const owner = await registerAndLogin("transfer-owner@example.com");
    const next = await registerAndLogin("transfer-next@example.com");
    const stranger = await registerAndLogin("transfer-stranger@example.com");
    const pid = (await owner.post("/projects").send({ code: "P.OWN", name: "Transfert" })).body.id as string;
    const nextId = (await next.get("/auth/me")).body.id as string;
    expect((await owner.post(`/projects/${pid}/members/${nextId}/propriete`)).status).toBe(404); // pas encore membre
    await partager(owner, pid, "transfer-next@example.com", "lecteur");
    expect((await next.post(`/projects/${pid}/members/${nextId}/propriete`)).status).toBe(403); // propriétaire seulement
    expect((await stranger.post(`/projects/${pid}/members/${nextId}/propriete`)).status).toBe(404);
    const transferred = await owner.post(`/projects/${pid}/members/${nextId}/propriete`);
    expect(transferred.status).toBe(200);
    expect(transferred.body).toMatchObject({ owner: { email: "transfer-next@example.com" }, you: { role: "editeur" } });
    expect(transferred.body.members.map((m: { email: string; role: string }) => [m.email, m.role])).toEqual([["transfer-owner@example.com", "editeur"]]);
    expect((await next.get(`/projects/${pid}`)).body).toMatchObject({ role: "proprietaire", ownerEmail: "transfer-next@example.com" });
    expect((await owner.get(`/projects/${pid}`)).body).toMatchObject({ role: "editeur", ownerEmail: "transfer-next@example.com" });
    expect((await owner.get("/projects")).body[0]).toMatchObject({ id: pid, role: "editeur" });
    // Organisations / participation (Issue #262, phase 1) : le miroir des accès garde une seule participation continue
    // par compte pendant le transfert ; l'ancien propriétaire devient concepteur, le nouveau n'a pas de rôle miroir.
    const participations = (await pool.query(
      `SELECT u.email, pp.status, coalesce(array_agg(ra.role) FILTER (WHERE ra.id IS NOT NULL), '{}') AS roles
         FROM project_participations pp JOIN people pe ON pe.id = pp.person_id JOIN users u ON u.id = pe.user_id
         LEFT JOIN project_role_assignments ra ON ra.participation_id = pp.id
        WHERE pp.project_id = $1 GROUP BY u.email, pp.id ORDER BY u.email`, [pid])).rows;
    expect(participations).toEqual([
      { email: "transfer-next@example.com", status: "active", roles: [] },
      { email: "transfer-owner@example.com", status: "active", roles: ["concepteur"] },
    ]);
    // L'ancien propriétaire modifie encore, mais ne partage ni ne supprime plus ; le nouveau fait les deux.
    expect((await owner.patch(`/projects/${pid}/steps/2`).send({ fields: { f1: "Après transfert" } })).status).toBe(200);
    expect((await partager(owner, pid, "transfer-stranger@example.com", "lecteur")).status).toBe(403);
    expect((await owner.delete(`/projects/${pid}`)).status).toBe(403);
    expect((await partager(next, pid, "transfer-stranger@example.com", "lecteur")).status).toBe(201);
    expect((await next.delete(`/projects/${pid}`)).status).toBe(204);
  });
});

describe("Verrou d'édition optionnel — un seul éditeur actif", () => {
  it("reserves editing for one account, refuses other writers with the reason and the deadline (423), keeps reads and comments, expires, and lets the owner release", async () => {
    const owner = await registerAndLogin("lock-owner@example.com");
    const editor = await registerAndLogin("lock-editor@example.com");
    const reader = await registerAndLogin("lock-reader@example.com");
    const pid = (await owner.post("/projects").send({ code: "P.LOCK", name: "Verrou" })).body.id as string;
    const editorId = (await partager(owner, pid, "lock-editor@example.com", "editeur")).body.userId as string;
    await partager(owner, pid, "lock-reader@example.com", "lecteur");
    expect((await owner.get(`/projects/${pid}/lock`)).body).toEqual({ lock: null, yours: false });
    expect((await owner.get(`/projects/${pid}`)).body.editingLock).toBeNull();
    // Sans réservation, les deux éditeurs écrivent.
    expect((await editor.patch(`/projects/${pid}/steps/2`).send({ fields: { f1: "Éditeur, sans verrou" } })).status).toBe(200);
    // L'éditeur réserve ; le propriétaire ne peut plus écrire (423, motif et échéance) mais lit et commente ; le lecteur ne peut pas réserver.
    const reserved = await editor.put(`/projects/${pid}/lock`);
    expect(reserved.status).toBe(200);
    expect(reserved.body.lock).toMatchObject({ userId: editorId, email: "lock-editor@example.com" });
    expect(reserved.body.yours).toBe(true);
    expect(new Date(reserved.body.lock.expiresAt).getTime() - Date.now()).toBeGreaterThan(29 * 60_000);
    expect((await reader.put(`/projects/${pid}/lock`)).status).toBe(403);
    const refused = await owner.patch(`/projects/${pid}/steps/2`).send({ fields: { f1: "Propriétaire pendant la réservation" } });
    expect(refused.status).toBe(423);
    expect(refused.body).toMatchObject({ error: "locked", lock: { email: "lock-editor@example.com" } });
    expect(refused.body.message).toMatch(/^Édition réservée par lock-editor@example\.com jusqu'à \d{2}:\d{2} : lecture et commentaires seulement/);
    // La réservation en cours est une notification pour les autres (propriétaire, lecteur), pas pour son détenteur.
    expect((await owner.get("/notifications")).body.items[0]).toMatchObject({ kind: "reservation", projectId: pid, unread: true });
    expect((await owner.get("/notifications")).body.items[0].text).toMatch(/^lock-editor@example\.com a réservé l’édition de P\.LOCK — Verrou jusqu’à \d{2}:\d{2} : lecture et commentaires seulement d’ici là\.$/);
    expect((await editor.get("/notifications")).body.items.some((n: { kind: string }) => n.kind === "reservation")).toBe(false);
    expect((await owner.post(`/projects/${pid}/steps/2/harmonie/H01-A`).send({ status: "retained" })).status).toBe(423);
    expect((await owner.post(`/projects/${pid}/atelier/commands`).send(lot(0, [{ type: "niveau.creer", params: { nom: "X", elevation: 0 } }]))).status).toBe(423);
    expect((await owner.put(`/projects/${pid}/lock`)).status).toBe(423);
    expect((await owner.get(`/projects/${pid}/steps/2`)).body.content.fields.f1).toBe("Éditeur, sans verrou");
    expect((await owner.post(`/projects/${pid}/collaboration/comments`).send({ body: "Je relis pendant que tu édites." })).status).toBe(201);
    expect((await owner.get(`/projects/${pid}`)).body.editingLock).toMatchObject({ email: "lock-editor@example.com" });
    expect((await owner.get(`/projects/${pid}/collaboration`)).body.access.lock).toMatchObject({ email: "lock-editor@example.com" });
    // Le détenteur écrit et prolonge (même début, nouvelle échéance) ; le lecteur ne peut pas libérer.
    expect((await editor.patch(`/projects/${pid}/steps/2`).send({ fields: { f1: "Éditeur, avec verrou" } })).status).toBe(200);
    const renewed = await editor.put(`/projects/${pid}/lock`);
    expect(renewed.status).toBe(200);
    expect(renewed.body.lock.since).toBe(reserved.body.lock.since);
    expect(renewed.body.lock.expiresAt >= reserved.body.lock.expiresAt).toBe(true);
    expect((await reader.delete(`/projects/${pid}/lock`)).status).toBe(403);
    // Un verrou expiré n'existe plus : l'écriture passe et une nouvelle réservation est possible.
    await pool.query("UPDATE projects SET editing_lock = jsonb_set(editing_lock, '{expiresAt}', to_jsonb(($1)::text)) WHERE id = $2", [new Date(Date.now() - 60_000).toISOString(), pid]);
    expect((await owner.get(`/projects/${pid}/lock`)).body.lock).toBeNull();
    expect((await owner.patch(`/projects/${pid}/steps/2`).send({ fields: { f1: "Propriétaire après expiration" } })).status).toBe(200);
    expect((await owner.put(`/projects/${pid}/lock`)).body.lock).toMatchObject({ email: "lock-owner@example.com" });
    // Le propriétaire libère sa réservation ; il peut aussi libérer celle d'un autre.
    expect((await owner.delete(`/projects/${pid}/lock`)).status).toBe(204);
    expect((await editor.put(`/projects/${pid}/lock`)).status).toBe(200);
    expect((await owner.delete(`/projects/${pid}/lock`)).status).toBe(204);
    expect((await owner.get(`/projects/${pid}/lock`)).body.lock).toBeNull();
    expect((await owner.patch(`/projects/${pid}/steps/2`).send({ fields: { f1: "Libre" } })).status).toBe(200);
    // Le détenteur rend la main lui-même.
    expect((await editor.put(`/projects/${pid}/lock`)).status).toBe(200);
    expect((await editor.delete(`/projects/${pid}/lock`)).status).toBe(204);
    expect((await owner.patch(`/projects/${pid}/steps/2`).send({ fields: { f1: "Libre à nouveau" } })).status).toBe(200);
  });
});

describe("ensembles d'affichage personnels synchronisés entre appareils (D-118, DA-05-03)", () => {
  it("deux appareils du même compte : version comparée, conflit 409 avec la version du serveur, rien partagé avec un autre compte", async () => {
    const a = await registerAndLogin("ensembles-sync@example.com");
    const b = agent();
    expect((await b.post("/auth/login").send({ email: "ensembles-sync@example.com", password: "correct-horse-battery" })).status).toBe(200);
    const vide = (await a.get("/preferences/atelier-ensembles")).body;
    expect(vide).toEqual({ ensembles: [], version: null });
    const ens = { nom: "Structure", niveauId: "n1", classesMasquees: ["mobilier"], calquesMasques: [] };
    const r1 = await a.put("/preferences/atelier-ensembles").send({ ensembles: [ens], base: null });
    expect(r1.status).toBe(200);
    expect((await b.get("/preferences/atelier-ensembles")).body).toEqual({ ensembles: [ens], version: r1.body.version });
    // L'appareil B écrit sur une base périmée : 409 avec l'état du serveur.
    const r2 = await b.put("/preferences/atelier-ensembles").send({ ensembles: [], base: null });
    expect(r2.status).toBe(409);
    expect(r2.body).toMatchObject({ error: "version_perimee", ensembles: [ens], version: r1.body.version });
    const r3 = await b.put("/preferences/atelier-ensembles").send({ ensembles: [ens, { ...ens, nom: "Réseaux" }], base: r1.body.version });
    expect(r3.status).toBe(200);
    expect(r3.body.version > r1.body.version).toBe(true);
    expect((await a.put("/preferences/atelier-ensembles").send({ ensembles: [ens, ens], base: r3.body.version })).status).toBe(400);
    expect((await a.put("/preferences/atelier-ensembles").send({ ensembles: [{ nom: "" }], base: null })).status).toBe(400);
    const autre = await registerAndLogin("ensembles-autre@example.com");
    expect((await autre.get("/preferences/atelier-ensembles")).body.ensembles).toEqual([]);
    expect((await agent().get("/preferences/atelier-ensembles")).status).toBe(401);
  });
});


describe("R2 · planning métier, versions et accès au dossier", () => {
  const step = (expectedRevision: number, startDate: string | null = "2026-11-02", endDate: string | null = "2026-11-05") =>
    ({ expectedRevision, startDate, endDate, responsible: "Architecte pilote", nextAction: "Confirmer la revue de l'étape" });

  it("persiste le planning d'un seul projet et refuse une révision obsolète sans modifier le Parcours", async () => {
    const alice = await registerAndLogin("plan-owner@example.com");
    const p = (await alice.post("/projects").send({ code: "P.PLAN", name: "Projet de suivi" })).body;
    const other = (await alice.post("/projects").send({ code: "P.OTHER", name: "Autre" })).body;
    const endpoint = `/projects/${p.id}/planning`;
    const initial = await alice.get(endpoint);
    expect(initial.status).toBe(200);
    expect(initial.body).toMatchObject({ projectId: p.id, revision: 0, steps: {}, baseline: null });
    const saved = await alice.put(endpoint + "/steps/1").send(step(0));
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ revision: 1, steps: { "1": { responsible: "Architecte pilote", startDate: "2026-11-02" } } });
    expect((await alice.get(endpoint)).body.steps["1"].nextAction).toBe("Confirmer la revue de l'étape");
    expect((await alice.get(`/projects/${other.id}/planning`)).body).toMatchObject({ revision: 0, steps: {}, baseline: null });
    const conflict = await alice.put(endpoint + "/steps/2").send(step(0));
    expect(conflict.status).toBe(409);
    expect(conflict.body).toMatchObject({ error: "planning_conflict", current: { revision: 1 } });
    expect((await alice.get(endpoint)).body.steps["2"]).toBeUndefined();
    expect((await alice.get(`/projects/${p.id}/steps`)).body[0].status).toBe("a-faire");
    expect((await alice.put(endpoint + "/steps/1").send(step(1, null, null))).status).toBe(200);
    expect((await alice.get(endpoint)).body.steps["1"]).toMatchObject({ responsible: "Architecte pilote", startDate: null });
    expect((await alice.put(endpoint + "/steps/1").send({ ...step(2, null, null), responsible: "", nextAction: "" })).body.steps["1"]).toBeUndefined();
  });

  it("valide strictement les dates, champs et droits des lecteurs; préserve l'édition sur une copie", async () => {
    const alice = await registerAndLogin("plan-a@example.com");
    const bob = await registerAndLogin("plan-b@example.com");
    const outsider = await registerAndLogin("plan-outsider@example.com");
    const p = (await alice.post("/projects").send({ code: "P.ACCESS", name: "Accès" })).body;
    const endpoint = `/projects/${p.id}/planning`;
    expect((await outsider.get(endpoint)).status).toBe(404);
    expect((await outsider.put(endpoint + "/steps/1").send(step(0))).status).toBe(404);
    expect((await request(app).get(endpoint)).status).toBe(401);
    expect((await alice.put(endpoint + "/steps/1").send({ ...step(0), endDate: "2026-11-01" })).status).toBe(400);
    expect((await alice.put(endpoint + "/steps/1").send({ ...step(0), startDate: "2026-02-30" })).status).toBe(400);
    expect((await alice.put(endpoint + "/steps/23").send(step(0))).status).toBe(404);
    expect((await alice.put(endpoint + "/steps/1").send({ ...step(0), unexpected: "no" })).status).toBe(400);
    expect((await partager(alice, p.id, "plan-b@example.com", "lecteur")).status).toBe(201);
    expect((await bob.get(endpoint)).status).toBe(200);
    expect((await bob.put(endpoint + "/steps/1").send(step(0))).status).toBe(403);
    expect((await bob.post(endpoint + "/baseline").send({ expectedRevision: 0 })).status).toBe(403);
    expect((await alice.patch(`/projects/${p.id}/members/${(await bob.get("/auth/me")).body.id}`).send({ role: "editeur" })).status).toBe(200);
    expect((await bob.put(endpoint + "/steps/1").send(step(0))).status).toBe(200);
    await pool.query("UPDATE projects SET example_mode='reference' WHERE id=$1", [p.id]);
    expect((await alice.put(endpoint + "/steps/2").send(step(1))).status).toBe(403);
    expect((await alice.get(endpoint)).body.revision).toBe(1);
  });

  it("n'approuve qu'un planning complet et conserve chaque référence immuable", async () => {
    const alice = await registerAndLogin("plan-baseline@example.com");
    const p = (await alice.post("/projects").send({ code: "P.BASELINE", name: "Référence" })).body;
    const endpoint = `/projects/${p.id}/planning`;
    expect((await alice.post(endpoint + "/baseline").send({ expectedRevision: 0 })).status).toBe(409);
    let revision = 0;
    for (let n = 1; n <= 21; n++) {
      const result = await alice.put(endpoint + `/steps/${n}`).send(step(revision));
      expect(result.status).toBe(200);
      revision = result.body.revision;
    }
    const approved = await alice.post(endpoint + "/baseline").send({ expectedRevision: revision });
    expect(approved.status).toBe(200);
    expect(approved.body.baseline.version).toBe(1);
    expect(approved.body.baseline.steps["1"].startDate).toBe("2026-11-02");
    revision = approved.body.revision;
    expect((await alice.post(endpoint + "/baseline").send({ expectedRevision: revision - 1 })).status).toBe(409);
    const changed = await alice.put(endpoint + "/steps/1").send(step(revision, "2026-12-01", "2026-12-04"));
    expect(changed.status).toBe(200);
    expect(changed.body.steps["1"].startDate).toBe("2026-12-01");
    expect(changed.body.baseline.steps["1"].startDate).toBe("2026-11-02");
    const history = await alice.get(endpoint + "/baselines");
    expect(history.body).toHaveLength(1);
    expect((await alice.get(endpoint + "/baselines/1")).body.steps["1"].startDate).toBe("2026-11-02");
    const v2 = await alice.post(endpoint + "/baseline").send({ expectedRevision: changed.body.revision });
    expect(v2.status).toBe(200);
    expect(v2.body.baseline.version).toBe(2);
    expect(v2.body.baseline.steps["1"].startDate).toBe("2026-12-01");
    expect((await alice.get(endpoint + "/baselines")).body).toHaveLength(2);
    expect((await alice.get(endpoint + "/baselines/1")).body.steps["1"].startDate).toBe("2026-11-02");

    // Project copies and exported JSON must retain planning and historical baselines.
    const archive = await alice.get(`/projects/${p.id}/archive`);
    expect(archive.status).toBe(200);
    expect(archive.body.planning.baselines).toHaveLength(2);
    const imported = await alice.post("/projects/import").send(archive.body);
    expect(imported.status).toBe(201);
    const importedId = imported.body.projects[0].id;
    expect((await alice.get(`/projects/${importedId}/planning`)).body.baseline.version).toBe(2);
    expect((await alice.get(`/projects/${importedId}/planning/baselines/1`)).body.steps["1"].startDate).toBe("2026-11-02");

    const copied = await alice.post(`/projects/${p.id}/copies`).send({ name: "Copie du planning" });
    expect(copied.status).toBe(201);
    expect((await alice.get(`/projects/${copied.body.id}/planning`)).body.steps["1"].startDate).toBe("2026-12-01");

    const invalidArchive = { ...archive.body, planning: { ...archive.body.planning, steps: { "23": step(0) } } };
    expect((await alice.post("/projects/import").send(invalidArchive)).status).toBe(422);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Gestion des comptes — correctifs de sécurité (revue de la PR #255, commit c7dbc92) : chaque test échoue sur
// l'implémentation antérieure (reproduit par apps/web/e2e/comptes-securite.mjs) et passe après correction.
// ---------------------------------------------------------------------------------------------------------------------
describe("gestion des comptes — correctifs de sécurité (revue PR #255)", () => {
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
  type Account = { email: string; id: string; a: ReturnType<typeof agent>; secret: string; lastStep?: number | undefined; recovery: string[] };
  let n = 0;
  async function account(tag: string): Promise<Account> {
    n += 1;
    const email = `secu-${tag}-${n}@example.com`;
    const a = await registerAndLogin(email);
    const me = await a.get("/auth/me");
    return { email, id: me.body.id as string, a, secret: "", recovery: [] };
  }
  /** Promotion directe en base (opération d'exploitation) : les sessions déjà ouvertes ne sont pas fermées ici. */
  const promoteInDb = (id: string) => pool.query("UPDATE users SET platform_role = 'admin' WHERE id = $1", [id]);
  /**
   * Code TOTP d'un pas jamais utilisé par ce compte, dans la fenêtre acceptée (±1 pas) et qui y reste encore
   * `MARGE_MS` : un code du pas précédent calculé juste avant un changement de pas sortirait de la fenêtre avant
   * d'être vérifié par le serveur (400 aléatoire, run 40028880909).
   */
  const MARGE_MS = 10_000;
  const plancher = () => stepAt(Date.now() + MARGE_MS) - 1;
  async function nextCode(acct: Account): Promise<string> {
    let s = acct.lastStep === undefined ? plancher() : acct.lastStep + 1;
    while (s > stepAt(Date.now()) + 1) await new Promise((r) => setTimeout(r, 1000));
    if (s < plancher()) s = plancher();
    acct.lastStep = s;
    return hotp(base32Decode(acct.secret), s);
  }
  async function enableMfa(acct: Account, client: ReturnType<typeof agent>) {
    const setup = await client.post("/auth/me/mfa/setup");
    expect(setup.status).toBe(200);
    acct.secret = setup.body.secret;
    acct.lastStep = undefined;
    const enabled = await client.post("/auth/me/mfa/enable").send({ password: PASSWORD, code: await nextCode(acct) });
    expect(enabled.status).toBe(200);
    acct.recovery = enabled.body.recoveryCodes;
    return enabled;
  }
  async function passwordLogin(acct: Account) {
    const c = agent();
    const r = await c.post("/auth/login").send({ email: acct.email, password: PASSWORD });
    return { c, r };
  }
  async function mfaLogin(acct: Account) {
    const { c, r } = await passwordLogin(acct);
    expect(r.status).toBe(202);
    expect((await c.post("/auth/login/mfa").send({ code: await nextCode(acct) })).status).toBe(200);
    return c;
  }
  const activeAdmins = async () => Number((await pool.query("SELECT count(*)::int AS n FROM users WHERE platform_role = 'admin' AND status = 'active' AND deletion_requested_at IS NULL")).rows[0].n);
  const userState = async (id: string) => (await pool.query("SELECT status, platform_role, deletion_requested_at FROM users WHERE id = $1", [id])).rows[0];
  const auditCount = async (action: string, id: string) => Number((await pool.query("SELECT count(*)::int AS n FROM admin.audit_log WHERE action = $1 AND target_id = $2", [action, id])).rows[0].n);

  describe("1. double authentification liée à la session", () => {
    it("navigateurs A et B : activer le TOTP dans A ne donne jamais /admin à B (mot de passe seul), B est révoqué", async () => {
      const boss = await account("ab");
      const B = (await passwordLogin(boss)).c;
      await promoteInDb(boss.id);
      expect((await boss.a.get("/admin/users")).body.error).toBe("mfa_required");
      const enabled = await enableMfa(boss, boss.a);
      expect(enabled.body.revokedSessions).toBeGreaterThanOrEqual(1);
      expect((await B.get("/admin/users")).status).not.toBe(200);
      expect((await B.get("/auth/me")).status).toBe(401);
      expect((await boss.a.get("/admin/users")).status).toBe(200);
    });

    it("connexion par code TOTP ou de secours : /admin ; session partielle refusée ; session sans preuve (héritée) refusée", async () => {
      const boss = await account("login");
      await enableMfa(boss, boss.a);
      await promoteInDb(boss.id);
      const { c: partial, r } = await passwordLogin(boss);
      expect(r.status).toBe(202);
      expect((await partial.get("/admin/users")).status).toBe(404);
      expect((await partial.get("/auth/me")).status).toBe(401);
      expect((await partial.post("/auth/me/mfa/setup")).status).toBe(401);
      expect((await partial.post("/auth/login/mfa").send({ code: await nextCode(boss) })).status).toBe(200);
      expect((await partial.get("/admin/users")).status).toBe(200);
      const { c: viaRecovery } = await passwordLogin(boss);
      expect((await viaRecovery.post("/auth/login/mfa").send({ recoveryCode: boss.recovery[0] })).status).toBe(200);
      expect((await viaRecovery.get("/admin/users")).status).toBe(200);
      // Session héritée (antérieure à l'assurance de session) : aucune preuve → échec fermé, compte utilisable ailleurs.
      await pool.query("UPDATE sessions SET mfa_verified_at = NULL WHERE user_id = $1", [boss.id]);
      const legacy = await viaRecovery.get("/admin/users");
      expect(legacy.status).toBe(403);
      expect(legacy.body.error).toBe("mfa_session_required");
      expect((await viaRecovery.get("/auth/me")).status).toBe(200);
    });

    it("compte devenu administrateur : ses sessions antérieures ne deviennent jamais des sessions d'administration", async () => {
      const plain = await account("promu");
      await promoteInDb(plain.id);
      expect((await plain.a.get("/admin/users")).body.error).toBe("mfa_required");
      const withTotp = await account("promu-totp");
      const early = (await passwordLogin(withTotp)).c;
      await enableMfa(withTotp, withTotp.a);
      expect((await early.get("/auth/me")).status).toBe(401);
      const verified = await mfaLogin(withTotp);
      const boss = await account("promoteur");
      await enableMfa(boss, boss.a);
      await promoteInDb(boss.id);
      expect((await boss.a.patch(`/admin/users/${withTotp.id}/role`).send({ role: "admin" })).status).toBe(200);
      expect((await verified.get("/auth/me")).status).toBe(401);
      expect((await withTotp.a.get("/auth/me")).status).toBe(401);
      expect((await (await mfaLogin(withTotp)).get("/admin/users")).status).toBe(200);
    });

    it("désactiver puis réactiver le TOTP : autres sessions révoquées, aucune ancienne preuve ne revient", async () => {
      const acct = await account("reactive");
      await enableMfa(acct, acct.a);
      const other = await mfaLogin(acct);
      const off = await acct.a.post("/auth/me/mfa/disable").send({ password: PASSWORD, code: await nextCode(acct) });
      expect(off.status).toBe(200);
      expect((await other.get("/auth/me")).status).toBe(401);
      expect((await pool.query("SELECT count(*)::int AS n FROM sessions WHERE user_id = $1 AND mfa_verified_at IS NOT NULL", [acct.id])).rows[0].n).toBe(0);
      await promoteInDb(acct.id);
      expect((await acct.a.get("/admin/users")).body.error).toBe("mfa_required");
      await enableMfa(acct, acct.a);
      expect((await acct.a.get("/admin/users")).status).toBe(200);
    });
  });

  describe("2. garde du dernier administrateur, sous concurrence", () => {
    /** Deux administrateurs actifs (les seuls de la base), chacun avec une session prouvée. */
    async function twoAdmins() {
      const p = await account("p");
      const q = await account("q");
      for (const x of [p, q]) { await enableMfa(x, x.a); await promoteInDb(x.id); }
      expect(await activeAdmins()).toBe(2);
      return { p, q };
    }
    /** Exactement une des deux demandes passe ; l'autre est refusée `last_admin` sans aucun état partiel. */
    async function race(
      requests: [() => Promise<request.Response>, () => Promise<request.Response>],
      targets: [{ id: string; action: string }, { id: string; action: string }],
    ) {
      const before = await Promise.all(targets.map(async (t) => ({ row: await userState(t.id), audit: await auditCount(t.action, t.id) })));
      const results = await Promise.all(requests.map((f) => f()));
      const ok = results.map((r, i) => (r.status >= 200 && r.status < 300 ? i : -1)).filter((i) => i >= 0);
      const refused = results.map((r, i) => (r.status === 409 && r.body.error === "last_admin" ? i : -1)).filter((i) => i >= 0);
      expect({ ok: ok.length, refused: refused.length, statuses: results.map((r) => r.status) }).toMatchObject({ ok: 1, refused: 1 });
      expect(await activeAdmins()).toBe(1);
      const loser = refused[0]!;
      expect(await userState(targets[loser]!.id)).toEqual(before[loser]!.row);
      expect(await auditCount(targets[loser]!.action, targets[loser]!.id)).toBe(before[loser]!.audit);
    }

    it("deux auto-suppressions simultanées", async () => {
      const { p, q } = await twoAdmins();
      await race(
        [() => p.a.delete("/auth/me").send({ password: PASSWORD, confirm: "SUPPRIMER" }), () => q.a.delete("/auth/me").send({ password: PASSWORD, confirm: "SUPPRIMER" })],
        [{ id: p.id, action: "account.deletion.requested" }, { id: q.id, action: "account.deletion.requested" }],
      );
    });

    it("suppressions croisées par l'administration", async () => {
      const { p, q } = await twoAdmins();
      await race(
        [() => p.a.delete(`/admin/users/${q.id}`), () => q.a.delete(`/admin/users/${p.id}`)],
        [{ id: q.id, action: "admin.user.deletion_requested" }, { id: p.id, action: "admin.user.deletion_requested" }],
      );
    });

    it("auto-suppression contre suspension", async () => {
      const { p, q } = await twoAdmins();
      await race(
        [() => p.a.delete("/auth/me").send({ password: PASSWORD, confirm: "SUPPRIMER" }), () => p.a.post(`/admin/users/${q.id}/suspend`)],
        [{ id: p.id, action: "account.deletion.requested" }, { id: q.id, action: "admin.user.suspended" }],
      );
    });

    it("suppression contre rétrogradation", async () => {
      const { p, q } = await twoAdmins();
      await race(
        [() => p.a.delete(`/admin/users/${q.id}`), () => q.a.patch(`/admin/users/${p.id}/role`).send({ role: "user" })],
        [{ id: q.id, action: "admin.user.deletion_requested" }, { id: p.id, action: "admin.user.role_changed" }],
      );
    });
  });

  describe("4. revue Codex de fcb0dd1", () => {
    it("échecs de connexion simultanés : compteur incrémenté atomiquement, verrouillage atteint au seuil", async () => {
      const acct = await account("echecs");
      const attempts = await Promise.all(Array.from({ length: 5 }, () => agent().post("/auth/login").send({ email: acct.email, password: "mauvais-mot-de-passe-1" })));
      expect(attempts.every((r) => r.status === 401)).toBe(true);
      const row = (await pool.query("SELECT failed_login_count, locked_until FROM users WHERE id = $1", [acct.id])).rows[0];
      expect(row.failed_login_count).toBe(5);
      expect(row.locked_until).not.toBeNull();
      expect((await agent().post("/auth/login").send({ email: acct.email, password: PASSWORD })).status).toBe(401);
    });

    it("suppression sans courriel en file : le lien d'annulation est rendu, il annule vraiment la suppression", async () => {
      const acct = await account("annulation");
      const del = await acct.a.delete("/auth/me").send({ password: PASSWORD, confirm: "SUPPRIMER" });
      expect(del.status).toBe(202);
      expect(del.body.mail.queued).toBe(false);
      const link = del.body.mail.link as string;
      expect(link).toMatch(/#jeton=/);
      expect((await agent().post("/auth/login").send({ email: acct.email, password: PASSWORD })).status).toBe(403);
      const token = decodeURIComponent(link.split("#jeton=")[1]!);
      expect((await agent().post("/auth/cancel-deletion").send({ token })).status).toBe(200);
      expect((await agent().post("/auth/login").send({ email: acct.email, password: PASSWORD })).status).toBe(200);
      // Par l'administration : le lien revient à l'administrateur, à transmettre au titulaire.
      const boss = await account("admin-suppr");
      await enableMfa(boss, boss.a);
      await promoteInDb(boss.id);
      const target = await account("cible");
      const byAdmin = await boss.a.delete(`/admin/users/${target.id}`);
      expect(byAdmin.status).toBe(202);
      expect(byAdmin.body.mail.link).toMatch(/#jeton=/);
    });

    it("B7-4 : dernier administrateur GeoData signalé avant suspension ou suppression, relu au moment d'écrire", async () => {
      const boss = await account("b7-admin");
      await enableMfa(boss, boss.a);
      await promoteInDb(boss.id);
      const [un, deux] = [await account("b7-un"), await account("b7-deux")];
      const nommer = (id: string) => pool.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, 'administrateur')", [id]);
      const vu = async (x: Account) => [(await x.a.get("/auth/me/deletion-effects")).body.geodataLastAdmin, (await boss.a.get(`/admin/users/${x.id}`)).body.geodataLastAdmin];
      await pool.query("DELETE FROM geodata_roles WHERE role = 'administrateur'");
      expect(await vu(un)).toEqual([false, false]);
      await nommer(un.id);
      expect(await vu(un)).toEqual([true, true]);
      await nommer(deux.id);
      expect(await vu(un)).toEqual([false, false]);
      expect((await boss.a.post(`/admin/users/${deux.id}/suspend`).send({})).status).toBe(200);
      // Le second est suspendu : le premier redevient le dernier, et peut tout de même fermer son compte, une fois averti.
      expect(await vu(un)).toEqual([true, true]);
      for (const montre of [undefined, false, "true"]) {
        const corps = { geodataLastAdminConfirmed: montre };
        for (const r of [await un.a.delete("/auth/me").send({ password: PASSWORD, confirm: "SUPPRIMER", ...corps }), await boss.a.delete(`/admin/users/${un.id}`).send(corps), await boss.a.post(`/admin/users/${un.id}/suspend`).send(corps)]) {
          expect([r.status, r.body.error]).toEqual([409, "geodata_last_admin"]);
        }
      }
      expect((await un.a.get("/auth/me")).status).toBe(200);
      expect((await un.a.delete("/auth/me").send({ password: PASSWORD, confirm: "SUPPRIMER", geodataLastAdminConfirmed: true })).status).toBe(202);
      expect((await boss.a.get(`/admin/users/${un.id}`)).body.geodataLastAdmin).toBe(false);
      // Deux fermetures lancées ensemble, sans avertissement vu : l'une passe, l'autre redemande une confirmation.
      const [trois, quatre] = [await account("b7-trois"), await account("b7-quatre")];
      await pool.query("DELETE FROM geodata_roles WHERE role = 'administrateur'");
      await nommer(trois.id);
      await nommer(quatre.id);
      const r = await Promise.all([trois.a.delete("/auth/me").send({ password: PASSWORD, confirm: "SUPPRIMER" }), boss.a.post(`/admin/users/${quatre.id}/suspend`).send({})]);
      expect(r.map((x) => x.status).filter((s) => s === 409)).toHaveLength(1);
      expect(r.find((x) => x.status === 409)!.body.error).toBe("geodata_last_admin");
    });
  });

  describe("5. corbeille et « Anonymiser maintenant » (UM-27, amendement de D-5)", () => {
    async function admin() {
      const boss = await account("corbeille-admin");
      await enableMfa(boss, boss.a);
      await promoteInDb(boss.id);
      return boss;
    }
    async function inTrash(tag: string) {
      const acct = await account(tag);
      expect((await acct.a.delete("/auth/me").send({ password: PASSWORD, confirm: "SUPPRIMER" })).status).toBe(202);
      return acct;
    }

    it("corbeille : comptes en suppression programmée seulement, demandeur, date d'anonymisation ; non-admin 404", async () => {
      const boss = await admin();
      const self = await inTrash("titulaire");
      const other = await account("par-admin");
      expect((await boss.a.delete(`/admin/users/${other.id}`)).status).toBe(202);
      const plain = await account("hors-corbeille");
      const trash = await boss.a.get("/admin/trash");
      expect(trash.status).toBe(200);
      type Item = { id: string; anonymisationAt: string; requestedBy: Record<string, unknown> };
      const byId = new Map((trash.body.items as Item[]).map((i) => [i.id, i]));
      expect(byId.has(plain.id)).toBe(false);
      expect(byId.get(self.id)!.requestedBy.kind).toBe("user");
      expect(byId.get(other.id)!.requestedBy).toMatchObject({ kind: "admin", actorId: boss.id, actorEmail: boss.email });
      const requested = (await userState(self.id)).deletion_requested_at as Date;
      expect(new Date(byId.get(self.id)!.anonymisationAt).getTime()).toBe(requested.getTime() + 30 * 864e5);
      expect((await plain.a.get("/admin/trash")).status).toBe(404);
      expect((await plain.a.post(`/admin/users/${self.id}/anonymize`).send({ confirmEmail: self.email })).status).toBe(404);
    });

    it("refus : hors corbeille, soi-même, adresse non ressaisie, projets partagés ; aucun effet ni journal", async () => {
      const boss = await admin();
      const plain = await account("actif");
      expect((await boss.a.post(`/admin/users/${plain.id}/anonymize`).send({ confirmEmail: plain.email })).body.error).toBe("not_in_trash");
      expect((await boss.a.post(`/admin/users/${boss.id}/anonymize`).send({ confirmEmail: boss.email })).body.error).toBe("self_action");
      const target = await inTrash("cible");
      expect((await boss.a.post(`/admin/users/${target.id}/anonymize`).send({})).status).toBe(400);
      const wrong = await boss.a.post(`/admin/users/${target.id}/anonymize`).send({ confirmEmail: plain.email });
      expect(wrong.status).toBe(422);
      expect(wrong.body.error).toBe("confirmation_mismatch");
      const project = await pool.query("INSERT INTO projects (id, owner_id, code, name) VALUES ($1, $2, 'TR-1', 'Partagé') RETURNING id", [`prj_tr_${target.id}`, target.id]);
      await partagerEnBase(project.rows[0].id, plain.id, "lecteur");
      const shared = await boss.a.post(`/admin/users/${target.id}/anonymize`).send({ confirmEmail: target.email });
      expect(shared.status).toBe(409);
      expect(shared.body.error).toBe("owns_shared_projects");
      expect((await userState(target.id)).status).toBe("active");
      expect((await userState(plain.id)).status).toBe("active");
      expect(await auditCount("admin.user.anonymized_now", target.id)).toBe(0);
    });

    it("« Anonymiser maintenant » : même anonymisation que la tâche des 30 jours, journal nommant l'administrateur, double appel sans effet", async () => {
      const boss = await admin();
      const target = await inTrash("efface");
      const done = await boss.a.post(`/admin/users/${target.id}/anonymize`).send({ confirmEmail: target.email.toUpperCase() });
      expect(done.status).toBe(200);
      const row = (await pool.query("SELECT email, display_name, status, password_hash, totp_secret_enc FROM users WHERE id = $1", [target.id])).rows[0];
      expect(row).toMatchObject({ email: `deleted-${target.id}@invalid`, display_name: "Compte supprimé", status: "closed", password_hash: "!anonymised", totp_secret_enc: null });
      const entries = (await pool.query("SELECT actor_id, metadata FROM admin.audit_log WHERE action = 'admin.user.anonymized_now' AND target_id = $1", [target.id])).rows;
      expect(entries).toHaveLength(1);
      expect(entries[0].actor_id).toBe(boss.id);
      expect(JSON.stringify(entries[0].metadata)).not.toContain("@");
      expect(await auditCount("account.anonymized", target.id)).toBe(0);
      const again = await boss.a.post(`/admin/users/${target.id}/anonymize`).send({ confirmEmail: target.email });
      expect(again.status).toBe(409);
      expect(again.body.error).toBe("already_anonymized");
      expect(await auditCount("admin.user.anonymized_now", target.id)).toBe(1);
      expect((await boss.a.post(`/admin/users/${target.id}/restore`)).body.error).toBe("already_anonymized");
      expect(((await boss.a.get("/admin/trash")).body.items as { id: string }[]).some((i) => i.id === target.id)).toBe(false);
    });

    it("appels simultanés : un seul aboutit ; restaurer contre anonymiser : exactement l'un des deux", async () => {
      const boss = await admin();
      const target = await inTrash("double");
      const twice = await Promise.all([1, 2].map(() => boss.a.post(`/admin/users/${target.id}/anonymize`).send({ confirmEmail: target.email })));
      expect(twice.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await auditCount("admin.user.anonymized_now", target.id)).toBe(1);
      const raced = await inTrash("course");
      const [restore, erase] = await Promise.all([boss.a.post(`/admin/users/${raced.id}/restore`), boss.a.post(`/admin/users/${raced.id}/anonymize`).send({ confirmEmail: raced.email })]);
      expect([restore.status, erase.status].filter((s) => s === 200)).toHaveLength(1);
      const state = await userState(raced.id);
      if (restore.status === 200) expect(state).toMatchObject({ status: "active", deletion_requested_at: null });
      else expect(state.status).toBe("closed");
    });

    it("« Restaurer » : voie du lien d'annulation, statut antérieur (suspendu) rétabli, lien d'annulation consommé", async () => {
      const boss = await admin();
      const target = await account("suspendu");
      expect((await boss.a.post(`/admin/users/${target.id}/suspend`)).status).toBe(200);
      const del = await boss.a.delete(`/admin/users/${target.id}`);
      const token = decodeURIComponent((del.body.mail.link as string).split("#jeton=")[1]!);
      const restored = await boss.a.post(`/admin/users/${target.id}/restore`);
      expect(restored.status).toBe(200);
      expect(await userState(target.id)).toMatchObject({ status: "suspended", deletion_requested_at: null });
      expect(await auditCount("admin.user.deletion_cancelled", target.id)).toBe(1);
      expect((await agent().post("/auth/cancel-deletion").send({ token })).status).toBe(400);
      expect((await boss.a.post(`/admin/users/${target.id}/restore`)).body.error).toBe("not_in_trash");
    });

    it("lien d'annulation et « Restaurer » simultanés : exactement l'un des deux, jamais d'interblocage", async () => {
      const boss = await admin();
      for (let i = 0; i < 5; i += 1) {
        const target = await account(`lien-restaurer-${i}`);
        const del = await target.a.delete("/auth/me").send({ password: PASSWORD, confirm: "SUPPRIMER" });
        const token = decodeURIComponent((del.body.mail.link as string).split("#jeton=")[1]!);
        const [link, restore] = await Promise.all([agent().post("/auth/cancel-deletion").send({ token }), boss.a.post(`/admin/users/${target.id}/restore`)]);
        expect([link.status, restore.status].sort()).toEqual(link.status === 200 ? [200, 409] : [200, 400]);
        expect((await userState(target.id)).deletion_requested_at).toBeNull();
      }
    });

    it("dernier administrateur : un administrateur de la corbeille n'est plus actif, l'anonymiser ne retire personne (sous le verrou)", async () => {
      const boss = await admin();
      const other = await account("second-admin");
      await promoteInDb(other.id);
      expect((await boss.a.delete(`/admin/users/${other.id}`)).status).toBe(202);
      const before = await activeAdmins();
      expect((await boss.a.post(`/admin/users/${other.id}/anonymize`).send({ confirmEmail: other.email })).status).toBe(200);
      expect(await activeAdmins()).toBe(before);
      expect((await userState(other.id)).platform_role).toBe("user");
    });
  });

  describe("6. invitations renouvelées et comptes de test (UM-31)", () => {
    const tokenOf = (link: string) => decodeURIComponent(link.split("#jeton=")[1]!);

    it("« Renvoyer » : nouveau lien, l'ancien ne fonctionne plus ; seule l'empreinte du jeton est stockée", async () => {
      const boss = await account("um31-admin");
      await enableMfa(boss, boss.a);
      await promoteInDb(boss.id);
      const invitee = `um31-renvoi-${n}@example.test`;
      const first = await boss.a.post("/admin/users/invitations").send({ email: invitee });
      expect(first.status).toBe(201);
      const again = await boss.a.post("/admin/users/invitations").send({ email: invitee });
      expect(again.status).toBe(200);
      expect(again.body.resent).toBe(true);
      expect(again.body.invitation.id).toBe(first.body.invitation.id);
      const [oldToken, newToken] = [tokenOf(first.body.mail.link), tokenOf(again.body.mail.link)];
      expect(newToken).not.toBe(oldToken);
      expect((await agent().post("/auth/invitations/lookup").send({ token: oldToken })).status).toBe(404);
      const fresh = await agent().post("/auth/invitations/lookup").send({ token: newToken });
      // La fiche suit l'état du compte qui invite.
      const inconnue = await agent().post("/auth/invitations/lookup").send({ token: "x".repeat(40) });
      for (const [avant, apres] of [["status = 'suspended'", "status = 'active'"], ["deletion_requested_at = now()", "deletion_requested_at = NULL"]]) {
        await pool.query(`UPDATE users SET ${avant} WHERE id = $1`, [boss.id]);
        const lue = await agent().post("/auth/invitations/lookup").send({ token: newToken });
        expect([lue.status, lue.body], avant).toEqual([404, inconnue.body]);
        await pool.query(`UPDATE users SET ${apres} WHERE id = $1`, [boss.id]);
      }
      expect((await agent().post("/auth/invitations/lookup").send({ token: newToken })).status).toBe(200);
      expect(fresh.status).toBe(200);
      expect(fresh.body.invitation.email).toBe(invitee);
      // Le serveur ne garde ni l'un ni l'autre lien en clair : une seule ligne, dont le jeton est une empreinte.
      const rows = (await pool.query("SELECT row_to_json(i)::text AS r FROM auth.invitations i WHERE email = $1", [invitee])).rows as { r: string }[];
      expect(rows).toHaveLength(1);
      expect(rows[0]!.r).not.toContain(oldToken);
      expect(rows[0]!.r).not.toContain(newToken);
      // La liste des invitations ne rend jamais de lien ni de jeton.
      const list = await boss.a.get("/admin/invitations?status=pending");
      expect(JSON.stringify(list.body)).not.toContain(newToken);
      expect(await auditCount("invitation.resent", first.body.invitation.id as string)).toBe(1);
    });

    it("hideTest : comptes et invitations de domaine réservé masqués côté serveur, total exact, rien de supprimé", async () => {
      const boss = await account("um31-filtre");
      await enableMfa(boss, boss.a);
      await promoteInDb(boss.id);
      const real = await registerAndLogin(`um31-reel-${n}@fadimmo-recette.ch`);
      const realId = (await real.get("/auth/me")).body.id as string;
      for (const email of [`um31-inv-${n}@example.org`, `um31-inv-${n}@fadimmo-recette.ch`]) {
        expect((await boss.a.post("/admin/users/invitations").send({ email })).status).toBe(201);
      }
      const all = await boss.a.get("/admin/users?pageSize=100");
      const hidden = await boss.a.get("/admin/users?pageSize=100&hideTest=true");
      const shown = await boss.a.get("/admin/users?pageSize=100&hideTest=false");
      expect(hidden.status).toBe(200);
      const emails = (r: typeof all) => (r.body.users as { email: string }[]).map((u) => u.email);
      expect(emails(all)).toContain(boss.email);
      expect(emails(shown)).toEqual(emails(all));
      expect(emails(hidden)).toEqual([`um31-reel-${n}@fadimmo-recette.ch`]);
      expect(hidden.body.total).toBe(1);
      expect((hidden.body.users as { id: string }[])[0]!.id).toBe(realId);
      const inv = async (q: string) => ((await boss.a.get(`/admin/invitations${q}`)).body.invitations as { email: string }[]).map((i) => i.email);
      const visibles = await inv("?status=pending&hideTest=true");
      expect(visibles).toContain(`um31-inv-${n}@fadimmo-recette.ch`);
      expect(visibles).not.toContain(`um31-inv-${n}@example.org`);
      expect(await inv("?status=pending")).toEqual(expect.arrayContaining([`um31-inv-${n}@example.org`, `um31-inv-${n}@fadimmo-recette.ch`]));
      expect((await boss.a.get("/admin/users?hideTest=oui")).status).toBe(400);
      expect((await boss.a.get("/admin/invitations?hideTest=1")).status).toBe(400);
      // Le filtre n'efface rien.
      expect((await userState(boss.id)).status).toBe("active");
    });
  });

  describe("3. accès support : lecture seule, aucun export", () => {
    it("refuse documents, archive, téléchargements et copie (GET, HEAD, barre finale, casse, identifiant encodé) avant toute production ou copie ; lectures permises et journalisées", async () => {
      const owner = await account("proprio");
      const imported = await owner.a.post("/examples/p118-exemple-complet/import");
      expect(imported.status).toBe(201);
      // X.2-02 (P-12) : la référence importée ne se partage pas ; la recette porte sur sa copie de travail (même contenu).
      const copie = await owner.a.post(`/projects/${imported.body.id as string}/copies`).send({ name: "P.118 · support" });
      expect(copie.status).toBe(201);
      const pid = copie.body.id as string;
      const upload = await owner.a.post(`/projects/${pid}/steps/1/files`).set("Content-Type", "text/plain").set("X-File-Name", "note.txt").send("contenu confidentiel");
      expect(upload.status).toBe(201);
      const levels = ((await owner.a.get(`/projects/${pid}/documents`)).body.documents as { kind: string }[])
        .filter((d) => d.kind.startsWith("plan-lecture-")).map((d) => d.kind.slice("plan-lecture-".length));
      expect(levels.length).toBeGreaterThan(0);
      const reader = await account("lecteur");
      expect((await partager(owner.a, pid, reader.email, "lecteur")).status).toBeLessThan(300);
      const admin = await account("support");
      await enableMfa(admin, admin.a);
      await promoteInDb(admin.id);
      expect((await owner.a.post(`/projects/${pid}/support-grants`).send({ adminId: admin.id, hours: 2, purpose: "Recette de sécurité" })).status).toBe(201);

      const S = admin.a;
      const encoded = `%${pid.charCodeAt(0).toString(16)}${pid.slice(1)}`;
      const produced = async () => Number((await pool.query("SELECT count(*)::int AS n FROM produced_documents WHERE project_id = $1", [pid])).rows[0].n);
      const owned = async () => Number((await pool.query("SELECT count(*)::int AS n FROM projects WHERE owner_id = $1", [admin.id])).rows[0].n);
      const accessed = async () => Number((await pool.query("SELECT count(*)::int AS n FROM admin.audit_log WHERE action = 'support.accessed' AND target_id = $1", [pid])).rows[0].n);
      const paths = [
        "documents/surfaces", "documents/programme", "documents/fiches", "documents/dossier-exemple", `documents/plan/${levels[0]}`,
        "documents/atelier/modele.ifc", "archive", `steps/1/files/${upload.body.file.id}`, "design-review/rapport", "steps/harmonie/rapport",
        "steps/1/harmonie/rapport", "atelier/journal.csv",
      ];
      const producedBefore = await produced();
      const leaks: string[] = [];
      for (const path of paths) {
        for (const url of [`/projects/${pid}/${path}`, `/projects/${encoded}/${path}`, `/projects/${pid}/${path}/`, `/projects/${pid}/${path.replace(/^[a-z]+/, (s) => s.toUpperCase())}`]) {
          const r = await S.get(url);
          if (r.status !== 403 || r.headers["content-disposition"]) leaks.push(`GET ${url} → ${r.status}`);
        }
        const h = await S.head(`/projects/${encoded}/${path}`);
        if (h.status !== 403) leaks.push(`HEAD ${path} → ${h.status}`);
      }
      expect(leaks).toEqual([]);
      expect(await produced()).toBe(producedBefore);
      const refusal = await S.get(`/projects/${encoded}/documents/surfaces`);
      expect(refusal.body.error).toBe("support_no_export");
      const ownedBefore = await owned();
      for (const url of [`/projects/${pid}/copies`, `/projects/${encoded}/copies`, `/projects/${pid}/copies/`]) {
        expect((await S.post(url).send({ name: "copie support" })).status).toBe(403);
      }
      expect(await owned()).toBe(ownedBefore);
      const readsBefore = await accessed();
      const read = await S.get(`/projects/${encoded}`);
      expect(read.status).toBe(200);
      expect(read.body.id).toBe(pid);
      expect(await accessed()).toBeGreaterThan(readsBefore);
      expect((await S.get(`/projects/${pid}/steps`)).status).toBe(200);
      expect((await S.patch(`/projects/${encoded}/steps/1`).send({ fields: {} })).status).toBe(403);
      // Le propriétaire garde l'export ; un nouveau lecteur l'obtient quand le propriétaire le lui accorde (E2).
      expect((await owner.a.get(`/projects/${pid}/documents/surfaces`)).status).toBe(200);
      expect((await reader.a.get(`/projects/${pid}/documents/surfaces`)).status).toBe(403);
      expect((await reader.a.get(`/projects/${pid}/steps/1/files/${upload.body.file.id}`)).status).toBe(403);
      expect((await owner.a.patch(`/projects/${pid}/members/${reader.id}`).send({ canExport: true })).status).toBe(200);
      expect((await reader.a.get(`/projects/${pid}/documents/surfaces`)).status).toBe(200);
      expect((await reader.a.get(`/projects/${pid}/steps/1/files/${upload.body.file.id}`)).status).toBe(200);
    });
  });

  // Phase 3 bis (Issue #262, OP-D13 a) : journal d'activité consultable — chaque audience ne voit que son périmètre,
  // filtré par le serveur ; le journal reste append-only.
  describe("7. journal d'activité : administration, Mon historique, historique du projet", () => {
    type Entry = { id: number; action: string; actor: { kind: string; email?: string | null }; details: Record<string, unknown>; subjects: Record<string, { kind: string; email?: string | null }>; ip?: string | null; projectId: string | null };

    it("administration : tout le journal filtré (acteur, famille, action, cible, période), curseur, aucun export ; 404 pour un non-administrateur", async () => {
      const boss = await account("journal-admin");
      await enableMfa(boss, boss.a);
      await promoteInDb(boss.id);
      const someone = await account("journal-sujet");
      await someone.a.post("/auth/logout");
      expect((await someone.a.get("/admin/audit")).status).toBe(404);
      const other = await account("journal-autre");
      expect((await other.a.get("/admin/audit")).status).toBe(404);

      const all = await boss.a.get("/admin/audit").query({ actor: someone.email });
      expect(all.status).toBe(200);
      expect(all.body.export).toEqual({ available: false, reason: expect.stringContaining("UM-20") });
      const actions = (all.body.entries as Entry[]).map((e) => e.action);
      expect(actions).toEqual(expect.arrayContaining(["auth.logout", "auth.register"]));
      for (const e of all.body.entries as Entry[]) expect(e.actor).toMatchObject({ kind: "compte", email: someone.email });
      expect("ip" in (all.body.entries as Entry[])[0]!).toBe(true);
      // Récent d'abord, curseur : la deuxième page reprend après la dernière entrée de la première.
      const ids = (all.body.entries as Entry[]).map((e) => e.id);
      expect([...ids].sort((a, b) => b - a)).toEqual(ids);
      const first = await boss.a.get("/admin/audit").query({ actor: someone.id, limit: 1 });
      expect(first.body.entries).toHaveLength(1);
      expect(first.body.nextCursor).toBe(first.body.entries[0].id);
      const second = await boss.a.get("/admin/audit").query({ actor: someone.id, limit: 1, before: first.body.nextCursor });
      expect(second.body.entries[0].id).toBeLessThan(first.body.entries[0].id);
      // Famille, action exacte, cible, période.
      const fam = await boss.a.get("/admin/audit").query({ actor: someone.email, family: "auth" });
      expect((fam.body.entries as Entry[]).every((e) => e.action.startsWith("auth."))).toBe(true);
      const exact = await boss.a.get("/admin/audit").query({ action: "auth.register", targetType: "user", targetId: someone.id });
      expect((exact.body.entries as Entry[]).map((e) => e.action)).toEqual(["auth.register"]);
      expect((await boss.a.get("/admin/audit").query({ actor: someone.id, to: "2000-01-01" })).body.entries).toEqual([]);
      expect((await boss.a.get("/admin/audit").query({ actor: someone.id, from: "2000-01-01" })).body.entries.length).toBeGreaterThan(0);
      expect((await boss.a.get("/admin/audit").query({ from: "pas-une-date" })).status).toBe(400);
      expect((await boss.a.get("/admin/audit").query({ family: "inconnue" })).status).toBe(400);
      // Aucune route d'export du journal.
      expect((await boss.a.get("/admin/audit.csv")).status).toBe(404);
    });

    it("R.5-03 : surveillance d'exploitation réservée à l'administrateur (404 sinon) ; jobs Studio et file des courriels relus dans la base, règles avec seuil sourcé ou non évaluées", async () => {
      const boss = await account("surveillance-admin");
      await enableMfa(boss, boss.a);
      await promoteInDb(boss.id);
      const autre = await account("surveillance-autre");
      expect((await autre.a.get("/admin/surveillance")).status).toBe(404);
      const r = await boss.a.get("/admin/surveillance");
      expect(r.status).toBe(200);
      expect(r.body.schema).toBe("studio-surveillance/1");
      expect(r.body.observation.jobs).toMatchObject({ enCalcul: 0, fenetreMs: 86_400_000 });
      expect(typeof r.body.observation.courriels.enAttente).toBe("number");
      expect(r.body.resultats.find((x: { regle: string }) => x.regle === "job.en-calcul-persistant")).toMatchObject({ etat: "normal", valeur: 0, seuil: 1 });
      expect(r.body.regles.every((x: { seuil: { source?: string; raison?: string } }) => (x.seuil.source ?? x.seuil.raison ?? "").length > 20)).toBe(true);
    });

    it("Mon historique : ses actions, ce qui vise son compte, le support sur ses projets ; jamais l'IP ni un autre compte", async () => {
      const owner = await account("journal-moi");
      const stranger = await account("journal-inconnu");
      const created = await owner.a.post("/projects").send({ code: "JA.1", name: "Journal" });
      const pid = created.body.id as string;
      const admin = await account("journal-support");
      await enableMfa(admin, admin.a);
      await promoteInDb(admin.id);
      expect((await owner.a.post(`/projects/${pid}/support-grants`).send({ adminId: admin.id, hours: 1, purpose: "Diagnostic journal" })).status).toBe(201);
      expect((await admin.a.get(`/projects/${pid}`)).status).toBe(200);

      const mine = await owner.a.get("/auth/me/history");
      expect(mine.status).toBe(200);
      const entries = mine.body.entries as Entry[];
      const actions = entries.map((e) => e.action);
      expect(actions).toEqual(expect.arrayContaining(["auth.register", "support.granted", "support.accessed"]));
      for (const e of entries) expect(e.ip).toBeUndefined();
      expect(entries.find((e) => e.action === "support.granted")!.actor).toEqual({ kind: "vous" });
      expect(entries.find((e) => e.action === "support.accessed")!.actor).toMatchObject({ kind: "compte", email: admin.email });
      expect(mine.body.projects[pid]).toEqual({ code: "JA.1", name: "Journal" });
      // Rien de l'inconnu ; l'inconnu ne voit rien du propriétaire ni de son projet.
      const theirs = (await stranger.a.get("/auth/me/history")).body.entries as Entry[];
      expect(theirs.every((e) => e.projectId !== pid)).toBe(true);
      expect(theirs.map((e) => e.action)).toContain("auth.register");
      expect(theirs.some((e) => e.action.startsWith("support."))).toBe(false);
      expect((await agent().get("/auth/me/history")).status).toBe(401);
      // Une action de l'administration sur son compte : visible, l'administrateur n'est pas nommé.
      const boss = await account("journal-admin2");
      await enableMfa(boss, boss.a);
      await promoteInDb(boss.id);
      expect((await boss.a.post(`/admin/users/${stranger.id}/revoke-sessions`)).status).toBe(200);
      const relogged = await passwordLogin(stranger);
      const after = (await relogged.c.get("/auth/me/history")).body.entries as Entry[];
      expect(after.find((e) => e.action === "admin.user.sessions_revoked")?.actor).toEqual({ kind: "administrateur" });
    });

    it("historique du projet : responsables seulement (propriétaire, coordinateur) ; 403 lecteur, éditeur et support ; 404 sans accès", async () => {
      const owner = await account("journal-proprio");
      const editor = await account("journal-editeur");
      const reader = await account("journal-lecteur");
      const stranger = await account("journal-etranger");
      const pid = (await owner.a.post("/projects").send({ code: "JP.1", name: "Historique" })).body.id as string;
      const other = (await owner.a.post("/projects").send({ code: "JP.2", name: "Autre" })).body.id as string;
      expect((await partager(owner.a, pid, editor.email, "editeur")).status).toBeLessThan(300);
      expect((await partager(owner.a, pid, reader.email, "lecteur")).status).toBeLessThan(300);
      expect((await partager(owner.a, other, reader.email, "lecteur")).status).toBeLessThan(300);
      // Invitation d'une adresse sans compte (rattachée par metadata.projectId), puis annulée.
      const invitedEmail = `journal-invite-${n}@example.com`;
      const invited = await owner.a.post(`/projects/${pid}/members`).send({ email: invitedEmail, role: "lecteur" });
      expect(invited.status).toBeLessThan(300);
      // Phase 3 : les partages ci-dessus sont eux aussi des invitations (acceptées) — viser celle de cette adresse, en attente.
      const invitationId = (await pool.query("SELECT id FROM auth.invitations WHERE project_id = $1 AND email = $2 AND status = 'pending'", [pid, invitedEmail])).rows[0]?.id as string;
      expect(invitationId).toBeTruthy();
      expect((await owner.a.delete(`/projects/${pid}/members/invitations/${invitationId}`)).status).toBeLessThan(300);

      const view = await owner.a.get(`/projects/${pid}/journal`);
      expect(view.status).toBe(200);
      const entries = view.body.entries as Entry[];
      expect(entries.map((e) => e.action)).toEqual(expect.arrayContaining(["project.member.added", "invitation.created", "invitation.cancelled"]));
      for (const e of entries) {
        expect(e.ip).toBeUndefined();
        expect(e.projectId).toBe(pid);
      }
      // Phase 3 (OP-D2 a) : l'ajout du membre est écrit à l'acceptation, par le compte qui accepte (acteur nommé pour les
      // responsables) ; l'envoi reste l'acte du propriétaire (invitation.created, participation.created).
      const added = entries.filter((e) => e.action === "project.member.added");
      expect(added).toHaveLength(2);
      expect(added.map((e) => e.subjects["memberId"]?.email).sort()).toEqual([editor.email, reader.email].sort());
      expect(added.map((e) => (e.actor as { email?: string }).email).sort()).toEqual([editor.email, reader.email].sort());
      expect(added.every((e) => !("memberId" in e.details))).toBe(true);
      expect(entries.filter((e) => e.action === "participation.created").every((e) => e.actor.kind === "vous")).toBe(true);
      // L'autre projet n'apparaît jamais ; le filtre par famille reste côté serveur.
      const counts = entries.reduce<Record<string, number>>((acc, e) => ({ ...acc, [e.action]: (acc[e.action] ?? 0) + 1 }), {});
      expect(counts).toEqual({
        "invitation.created": 3, "invitation.accepted": 2, "invitation.cancelled": 1, "participation.created": 3, "person.contact_created": 1,
        "project.member.added": 2, "participation.activated": 2,
      });
      const inv = await owner.a.get(`/projects/${pid}/journal`).query({ family: "invitation" });
      expect((inv.body.entries as Entry[]).map((e) => e.action).sort()).toEqual(["invitation.accepted", "invitation.accepted", "invitation.cancelled", "invitation.created", "invitation.created", "invitation.created"]);

      for (const [who, status] of [[editor, 403], [reader, 403], [stranger, 404]] as const) {
        const r = await who.a.get(`/projects/${pid}/journal`);
        expect(r.status).toBe(status);
        if (status === 403) expect(r.body.motif).toBe("responsable-requis");
      }
      // Coordinateur à la portée projet (affectation explicite) : devient responsable.
      await pool.query(
        `INSERT INTO project_role_assignments (id, participation_id, role, scope_type, origin)
         SELECT 'pra_journal_' || $3::text, pp.id, 'coordinateur', 'projet', 'attribution' FROM project_participations pp
           JOIN people pe ON pe.id = pp.person_id WHERE pp.project_id = $1 AND pe.user_id = $2 AND pp.status = 'active'`,
        [pid, editor.id, String(n)],
      );
      expect((await editor.a.get(`/projects/${pid}/journal`)).status).toBe(200);
      // Accès support : lecture du projet, pas de l'historique de participation.
      const admin = await account("journal-support-p");
      await enableMfa(admin, admin.a);
      await promoteInDb(admin.id);
      expect((await owner.a.post(`/projects/${pid}/support-grants`).send({ adminId: admin.id, hours: 1, purpose: "Diagnostic historique" })).status).toBe(201);
      expect((await admin.a.get(`/projects/${pid}/journal`)).status).toBe(403);
      expect(((await owner.a.get(`/projects/${pid}/journal`)).body.entries as Entry[]).map((e) => e.action)).toEqual(expect.arrayContaining(["support.granted", "support.accessed"]));
    });

    it("le journal reste append-only : modification et suppression refusées, fadi_app sans UPDATE ni DELETE", async () => {
      const { rows } = await pool.query("INSERT INTO admin.audit_log (action) VALUES ('db3.journal.check') RETURNING id");
      // Refus par le déclencheur append-only, ou plus tôt par l'absence de droit du rôle de test (DB-3 : la garde masque
      // alors le message en QUERY_FAILED) : dans les deux cas la ligne n'est ni modifiée ni supprimée.
      await expect(pool.query("UPDATE admin.audit_log SET action = 'x' WHERE id = $1", [rows[0].id])).rejects.toThrow();
      await expect(pool.query("DELETE FROM admin.audit_log WHERE id = $1", [rows[0].id])).rejects.toThrow();
      const still = await pool.query("SELECT action FROM admin.audit_log WHERE id = $1", [rows[0].id]);
      expect(still.rows[0]).toEqual({ action: "db3.journal.check" });
      const app = await pool.query("SELECT 1 FROM pg_roles WHERE rolname = 'fadi_app'");
      if (app.rowCount) {
        const priv = await pool.query("SELECT has_table_privilege('fadi_app', 'admin.audit_log', 'UPDATE') AS u, has_table_privilege('fadi_app', 'admin.audit_log', 'DELETE') AS d, has_table_privilege('fadi_app', 'admin.audit_log', 'SELECT') AS s");
        expect(priv.rows[0]).toEqual({ u: false, d: false, s: true });
      }
    });
  });

  describe("8. séparation des responsabilités : auto-contrôle (OP-6, lot OP-AUTOCONTROLE)", () => {
    const participation = async (pid: string, userId: string) => (await pool.query(
      "SELECT pp.id FROM project_participations pp JOIN people pe ON pe.id = pp.person_id WHERE pp.project_id = $1 AND pe.user_id = $2 AND pp.status = 'active'", [pid, userId])).rows[0]?.id as string;

    it("option par défaut, administration (refuseSelf, audit), approbation signalée ou refusée (422), Studio et journal ; empreintes inchangées", async () => {
      const boss = await account("auto-admin");
      await enableMfa(boss, boss.a);
      await promoteInDb(boss.id);
      const owner = await account("auto-proprio");
      const eve = await account("auto-eve");
      const project = await owner.a.post("/projects").send({ code: "AC.1", name: "Auto-contrôle" });
      expect(project.status).toBe(201);
      const pid = project.body.id as string;
      await partagerEnBase(pid, eve.id, "editeur");
      const study = await owner.a.post(`/projects/${pid}/studio/studies`).send({ name: "Étude" });
      const vp = `/projects/${pid}/studio/studies/${study.body.study.id}/variants/${study.body.variant.id}`;
      const pubs = `/projects/${pid}/studio/studies/${study.body.study.id}/publications`;
      let head = study.body.revision.id as string;
      const draw = async (id: string) => {
        const r = await eve.a.post(`${vp}/commands`).send({ contractVersion: "studio-commands/1", requestId: `ac-${id}`, baseRevisionId: head, commands: [{ toolId: "studio.dessin.ligne", params: { id, type: "line", start: { x: 0, y: 0 }, end: { x: 4, y: 1 } } }] });
        expect(r.status).toBe(200);
        head = r.body.revision.id;
      };
      const dossier = async (title: string) => {
        const pub = await eve.a.post(`${vp}/publications`).send({ title });
        expect(pub.status).toBe(201);
        const sub = await eve.a.post(`${pubs}/${pub.body.id}/soumettre`).send({});
        expect(sub.status).toBe(200);
        return sub.body as { id: string; manifestHash: string; revisionId: string; documentHash: string };
      };
      const examine = (p: { manifestHash: string; revisionId: string; documentHash: string }) => ({ manifestHash: p.manifestHash, revisionId: p.revisionId, documentHash: p.documentHash });

      // Option activée par défaut, exposée par l'administration.
      expect((await boss.a.get(`/admin/users/${eve.id}`)).body.user.selfControlAllowed).toBe(true);
      await draw("l1");
      const d1 = await dossier("Dossier 1");
      // Le propriétaire n'a produit que l'initialisation vide (non comptée) et n'a pas soumis : pas d'auto-contrôle.
      expect((await owner.a.get(`${pubs}/${d1.id}/controle-approbation`)).body).toEqual({ autoControle: false, revisionsAuteur: 0, soumisParLui: false, autorise: true, approvers: [] });
      // Éditrice sans rôle Approbateur : même refus que l'approbation.
      expect((await eve.a.get(`${pubs}/${d1.id}/controle-approbation`)).status).toBe(403);
      expect((await owner.a.post(`/projects/${pid}/participants/${await participation(pid, eve.id)}/roles`).send({ role: "approbateur", scopeType: "projet" })).status).toBe(201);
      expect((await eve.a.get(`${pubs}/${d1.id}/controle-approbation`)).body).toEqual({ autoControle: true, revisionsAuteur: 1, soumisParLui: true, autorise: true, approvers: [] });

      // Administration : garde-fous, puis désactivation journalisée (from / to).
      expect((await boss.a.patch(`/admin/users/${boss.id}/self-control`).send({ allowed: false })).body.error).toBe("self_action");
      expect((await boss.a.patch(`/admin/users/${eve.id}/self-control`).send({ allowed: "non" })).status).toBe(400);
      expect((await owner.a.patch(`/admin/users/${eve.id}/self-control`).send({ allowed: false })).status).toBe(404);
      const off = await boss.a.patch(`/admin/users/${eve.id}/self-control`).send({ allowed: false });
      expect(off.status).toBe(200);
      expect(off.body.user.selfControlAllowed).toBe(false);
      const changed = await pool.query("SELECT actor_id, metadata FROM admin.audit_log WHERE action = 'admin.user.self_control_changed' AND target_id = $1", [eve.id]);
      expect(changed.rows).toEqual([{ actor_id: boss.id, metadata: { from: true, to: false } }]);

      // Option désactivée : approbation de son propre dossier refusée, autres approbateurs nommés, rien d'écrit.
      const refused = await eve.a.post(`${pubs}/${d1.id}/approuver`).send(examine(d1));
      expect(refused.status).toBe(422);
      expect(refused.body).toMatchObject({ error: "self_approval_forbidden", revisionsAuteur: 1, soumisParLui: true, approvers: [{ name: owner.email, role: "proprietaire" }] });
      expect((await eve.a.get(`${pubs}/${d1.id}/controle-approbation`)).body).toMatchObject({ autorise: false, approvers: [{ name: owner.email, role: "proprietaire" }] });
      expect((await owner.a.get(`${pubs}/${d1.id}`)).body.workStatus).toBe("en-revue");

      // Un autre approbateur : approbation non marquée ; journal du projet et audit portent la marque.
      const ok = await owner.a.post(`${pubs}/${d1.id}/approuver`).send(examine(d1));
      expect(ok.status).toBe(200);
      expect(ok.body.approvedSelfControl).toBe(false);
      // Rien de rétroactif : rétablir l'option ne re-marque pas l'approbation passée.
      expect((await boss.a.patch(`/admin/users/${eve.id}/self-control`).send({ allowed: true })).body.user.selfControlAllowed).toBe(true);
      expect((await owner.a.get(`${pubs}/${d1.id}`)).body.approvedSelfControl).toBe(false);

      // Option activée : Eve approuve son propre dossier, approbation signalée (évènement, vue, audit, journal).
      await draw("l2");
      const d2 = await dossier("Dossier 2");
      const before = (await pool.query("SELECT manifest_hash FROM studio_publications WHERE id = $1", [d2.id])).rows[0].manifest_hash;
      const self = await eve.a.post(`${pubs}/${d2.id}/approuver`).send(examine(d2));
      expect(self.status).toBe(200);
      expect(self.body.approvedSelfControl).toBe(true);
      expect((self.body.events as { action: string; selfControl: boolean | null }[]).find((e) => e.action === "approuver")!.selfControl).toBe(true);
      expect(self.body.manifestHash).toBe(before);
      expect(self.body.approval.manifestHash).toBe(before);
      // Le périmètre s'arrête à la révision déjà approuvée (dossier 1) : une seule révision d'Eve depuis.
      const audits = (await pool.query("SELECT actor_id, metadata FROM admin.audit_log WHERE action = 'review.approval.recorded' AND metadata->>'projectId' = $1 ORDER BY id", [pid])).rows;
      expect(audits.map((a) => [a.actor_id, a.metadata.selfControl, a.metadata.revisionsAuteur, a.metadata.soumisParLui])).toEqual([[owner.id, false, 0, false], [eve.id, true, 1, true]]);
      const journal = await owner.a.get(`/projects/${pid}/journal`);
      expect(journal.status).toBe(200);
      const marked = (journal.body.entries as { action: string; details: Record<string, unknown> }[]).filter((e) => e.action === "review.approval.recorded").map((e) => e.details["selfControl"]);
      expect(marked).toEqual([true, false]);
      // Le diffuseur n'est pas concerné : Eve n'est pas Diffuseur, le propriétaire diffuse sans contrôle ni marque.
      const diffused = await owner.a.post(`${pubs}/${d2.id}/diffuser`).send({});
      expect(diffused.status).toBe(200);
      expect(diffused.body.diffusion.manifestHash).toBe(before);
      expect(diffused.body.approvedSelfControl).toBe(true);
      const row = (await pool.query("SELECT approved_self_control, manifest_hash, approved_manifest_hash FROM studio_publications WHERE id = $1", [d2.id])).rows[0];
      expect(row).toEqual({ approved_self_control: true, manifest_hash: before, approved_manifest_hash: before });
    });
  });

  describe("9. catalogue des extensions : réglages de la plateforme (25 novembre 2026)", () => {
    const CORPS = { profil: "standard", barrePersonnelle: [], favoris: [], regroupements: [] };
    type Fiche = { id: string; etat: string; activeParDefaut: boolean; version: string; reglee?: boolean; updatedBy?: string | null };
    const fiche = (corps: { catalogue?: Fiche[]; addons?: Fiche[] }, id: string) => (corps.catalogue ?? corps.addons ?? []).find((f) => f.id === id);
    async function admin() {
      const boss = await account("addons-admin");
      await enableMfa(boss, boss.a);
      await promoteInDb(boss.id);
      return boss;
    }

    it("réservé à l'administrateur : 404 pour un compte ordinaire et pour une personne anonyme", async () => {
      const plain = await account("addons-simple");
      expect((await plain.a.get("/admin/addons")).status).toBe(404);
      expect((await plain.a.patch("/admin/addons/bois").send({ etat: "retiree" })).status).toBe(404);
      expect((await agent().get("/admin/addons")).status).toBe(404);
      expect(Number((await pool.query("SELECT count(*)::int AS n FROM addon_platform_settings")).rows[0].n)).toBe(0);
    });

    it("sans réglage : tout est disponible avec le réglage livré ; les préférences d'un compte portent le catalogue", async () => {
      const boss = await admin();
      const liste = await boss.a.get("/admin/addons");
      expect(liste.status).toBe(200);
      expect(fiche(liste.body, "bois")).toMatchObject({ etat: "disponible", activeParDefaut: true, reglee: false, updatedBy: null });
      expect(fiche(liste.body, "controle")).toMatchObject({ etat: "disponible", activeParDefaut: false, reglee: false });
      const user = await account("addons-lecteur");
      const prefs = await user.a.get("/sandbox/preferences");
      expect(prefs.status).toBe(200);
      expect(prefs.body.extensions).toEqual({});
      expect(fiche(prefs.body, "bois")).toMatchObject({ etat: "disponible", activeParDefaut: true });
      expect(fiche(prefs.body, "bois")!.version).toMatch(/^\d+\.\d+\.\d+$/);
    });

    it("retrait et réglage d'origine : vus par tous les comptes, choix du compte gardé, chaque changement journalisé une fois", async () => {
      const boss = await admin();
      const user = await account("addons-compte");
      expect((await user.a.put("/sandbox/preferences").send({ ...CORPS, extensions: { volumes: true } })).status).toBe(200);

      const retrait = await boss.a.patch("/admin/addons/volumes").send({ etat: "retiree" });
      expect(retrait.status).toBe(200);
      expect(retrait.body.addon).toMatchObject({ id: "volumes", etat: "retiree", activeParDefaut: true, reglee: true, updatedBy: boss.id });
      const origine = await boss.a.patch("/admin/addons/controle").send({ etat: "experimentale", activeParDefaut: true });
      expect(origine.body.addon).toMatchObject({ etat: "experimentale", activeParDefaut: true, activeParDefautLivre: false });

      const prefs = await user.a.get("/sandbox/preferences");
      expect(prefs.body.extensions).toEqual({ volumes: true });
      expect(fiche(prefs.body, "volumes")).toMatchObject({ etat: "retiree" });
      expect(fiche(prefs.body, "controle")).toMatchObject({ etat: "experimentale", activeParDefaut: true });
      // L'enregistrement des préférences renvoie le même catalogue.
      const ecrit = await user.a.put("/sandbox/preferences").send({ ...CORPS, extensions: { volumes: true, controle: false } });
      expect(ecrit.body.extensions).toEqual({ volumes: true, controle: false });
      expect(fiche(ecrit.body, "volumes")).toMatchObject({ etat: "retiree" });

      // Une demande qui ne change rien n'écrit pas au journal ; le rétablissement, si.
      expect((await boss.a.patch("/admin/addons/volumes").send({ etat: "retiree" })).status).toBe(200);
      expect(await auditCount("admin.addon.updated", "volumes")).toBe(1);
      expect((await boss.a.patch("/admin/addons/volumes").send({ etat: "disponible" })).body.addon).toMatchObject({ etat: "disponible", activeParDefaut: true });
      expect(await auditCount("admin.addon.updated", "volumes")).toBe(2);
      const journal = (await pool.query("SELECT actor_id, target_type, metadata FROM admin.audit_log WHERE action = 'admin.addon.updated' AND target_id = 'volumes' ORDER BY id")).rows;
      expect(journal[0]).toMatchObject({ actor_id: boss.id, target_type: "addon", metadata: { avant: { etat: "disponible", activeParDefaut: true }, apres: { etat: "retiree", activeParDefaut: true } } });
      expect(fiche((await user.a.get("/sandbox/preferences")).body, "volumes")).toMatchObject({ etat: "disponible" });
    });

    it("refus : extension inconnue → 404 ; corps invalide → 400 invalid_input ; rien n'est écrit", async () => {
      const boss = await admin();
      expect((await boss.a.patch("/admin/addons/fantome").send({ etat: "retiree" })).status).toBe(404);
      for (const corps of [{}, { etat: "supprimee" }, { activeParDefaut: "oui" }, { etat: "retiree", version: "2.0.0" }]) {
        const r = await boss.a.patch("/admin/addons/bois").send(corps);
        expect(r.status).toBe(400);
        expect(r.body.error).toBe("invalid_input");
      }
      expect(Number((await pool.query("SELECT count(*)::int AS n FROM addon_platform_settings")).rows[0].n)).toBe(0);
      expect(await auditCount("admin.addon.updated", "bois")).toBe(0);
    });

    describe("extensions installées (protocole des extensions, lot 3)", () => {
      // Extensions d'essai des recettes, hors dépôt : admises par le mode d'essai seulement (28 novembre 2026).
      beforeAll(() => void (process.env["FADI_EXTENSIONS_HORS_DEPOT"] = "essai"));
      afterAll(() => void delete process.env["FADI_EXTENSIONS_HORS_DEPOT"]);
      const paquet = (): { fiche: { id: string; version: string; commandes: { raccourci: string }[] }; code: string; pages: Record<string, string> } =>
        JSON.parse(readFileSync(new URL("../../web/e2e/donnees/essai-commandes.fadi-addon.json", import.meta.url), "utf8"));
      const nombre = async () => Number((await pool.query("SELECT count(*)::int AS n FROM addon_packages")).rows[0].n);

      it("réservé à l'administrateur ; la lecture par un compte exige une session", async () => {
        const plain = await account("paquets-simple");
        expect((await plain.a.get("/admin/addons/paquets")).status).toBe(404);
        expect((await plain.a.post("/admin/addons/paquets").send(paquet())).status).toBe(404);
        expect((await plain.a.delete("/admin/addons/paquets/essai-commandes")).status).toBe(404);
        expect((await agent().post("/admin/addons/paquets").send(paquet())).status).toBe(404);
        expect((await agent().get("/sandbox/preferences/extensions")).status).toBe(401);
        expect((await plain.a.get("/sandbox/preferences/extensions")).body).toEqual({ extensions: [] });
        expect(await nombre()).toBe(0);
      });

      it("import : validé, rangé, journalisé, puis rendu entier à tout compte ; un second import remplace", async () => {
        const boss = await admin();
        const importe = await boss.a.post("/admin/addons/paquets").send(paquet());
        expect(importe.status).toBe(201);
        expect(importe.body.paquet).toMatchObject({ id: "essai-commandes", version: "1.0.0", auteur: "Fadi", commandes: 7, servie: true, importedBy: boss.id, nom: { fr: "Essai des commandes" } });
        expect(JSON.stringify(importe.body)).not.toContain("planche.sur(");
        expect(await auditCount("admin.addon.package.imported", "essai-commandes")).toBe(1);

        const liste = await boss.a.get("/admin/addons/paquets");
        expect(liste.body.paquets.map((f: { id: string }) => f.id)).toEqual(["essai-commandes"]);
        const user = await account("paquets-compte");
        const recu = await user.a.get("/sandbox/preferences/extensions");
        expect(recu.status).toBe(200);
        expect(recu.headers["cache-control"]).toBe("private, no-store");
        expect(recu.body.extensions).toHaveLength(1);
        expect(recu.body.extensions[0]).toEqual(paquet());

        const suivant = paquet();
        suivant.fiche.version = "1.1.0";
        const remplace = await boss.a.post("/admin/addons/paquets").send(suivant);
        expect(remplace.status).toBe(200);
        expect(remplace.body.paquet.version).toBe("1.1.0");
        expect(await nombre()).toBe(1);
        const journal = (await pool.query("SELECT actor_id, target_type, metadata FROM admin.audit_log WHERE action = 'admin.addon.package.imported' AND target_id = 'essai-commandes' ORDER BY id")).rows;
        expect(journal).toHaveLength(2);
        expect(journal[0]).toMatchObject({ actor_id: boss.id, target_type: "addon", metadata: { version: "1.0.0", versionRemplacee: null, auteur: "Fadi", commandes: 7 } });
        expect(journal[1].metadata).toMatchObject({ version: "1.1.0", versionRemplacee: "1.0.0" });
        // Le journal ne garde pas le code.
        expect(JSON.stringify(journal)).not.toContain("planche.sur(");
        expect((await user.a.get("/sandbox/preferences/extensions")).body.extensions[0].fiche.version).toBe("1.1.0");
      });

      it("refus motivés : rien n'est rangé ni journalisé", async () => {
        const boss = await admin();
        const refus = async (corps: unknown, motif: string) => {
          const r = await boss.a.post("/admin/addons/paquets").send(corps as object);
          expect(r.status, motif).toBe(400);
          expect(r.body, motif).toMatchObject({ error: "invalid_package", motif });
          expect(typeof r.body.detail, motif).toBe("string");
        };
        await refus({ format: "fadi-addon/1" }, "forme_invalide");
        await refus({ ...paquet(), format: "fadi-addon/9" }, "version_non_prise_en_charge");
        await refus({ ...paquet(), code: "x".repeat(BORNES_EXTENSION.code + 1) }, "hors_bornes");
        const reserve = paquet();
        reserve.fiche.id = "bois";
        await refus(reserve, "identifiant_reserve");
        const pris = paquet();
        pris.fiche.commandes[0]!.raccourci = "Ctrl+G";
        await refus(pris, "raccourci_refuse");
        const icone = paquet();
        icone.pages["poser-boite.svg"] = "<p>pas un dessin</p>";
        await refus(icone, "icone_invalide");
        expect(await nombre()).toBe(0);
        // Un raccourci déjà tenu par une autre extension installée est refusé lui aussi.
        expect((await boss.a.post("/admin/addons/paquets").send(paquet())).status).toBe(201);
        const autre = paquet();
        autre.fiche.id = "autre-essai";
        await refus(autre, "raccourci_refuse");
        expect(await nombre()).toBe(1);
        expect(await auditCount("admin.addon.package.imported", "autre-essai")).toBe(0);
      });

      it("écran d'administration : essai sans écriture, réglage à l'ajout, réglage modifié et journalisé, paquet entier", async () => {
        const boss = await admin();
        // Le journal garde les lignes des essais précédents : les comptes se lisent par rapport au départ.
        const importsAvant = await auditCount("admin.addon.package.imported", "essai-commandes");
        const reglagesAvant = await auditCount("admin.addon.package.updated", "essai-commandes");
        const essai = await boss.a.post("/admin/addons/paquets?essai=1").send(paquet());
        expect(essai.status).toBe(200);
        expect(essai.body.paquet).toMatchObject({ id: "essai-commandes", commandes: 7, remplace: false });
        expect(await nombre()).toBe(0);
        expect(await auditCount("admin.addon.package.imported", "essai-commandes")).toBe(importsAvant);
        expect((await boss.a.post("/admin/addons/paquets?essai=1").send({ format: "fadi-addon/1" })).body).toMatchObject({ error: "invalid_package", motif: "forme_invalide" });
        for (const q of ["etat=retiree", "origine=ailleurs", "installee=peut-etre", "essai=2"]) expect((await boss.a.post(`/admin/addons/paquets?${q}`).send(paquet())).status, q).toBe(400);
        expect(await nombre()).toBe(0);

        const ajout = await boss.a.post("/admin/addons/paquets?etat=disponible&origine=creee&installee=non").send(paquet());
        expect(ajout.status).toBe(201);
        expect(ajout.body.paquet).toMatchObject({ etat: "disponible", activeParDefaut: false, origine: "creee" });
        const entier = await boss.a.get("/admin/addons/paquets/essai-commandes");
        expect(entier.body.paquet).toEqual(paquet());
        expect(entier.body.fiche).toMatchObject({ id: "essai-commandes", origine: "creee" });
        expect((await boss.a.get("/admin/addons/paquets/fantome")).status).toBe(404);

        const regle = await boss.a.patch("/admin/addons/paquets/essai-commandes").send({ etat: "experimentale", activeParDefaut: true });
        expect(regle.body.paquet).toMatchObject({ etat: "experimentale", activeParDefaut: true, origine: "creee", servie: true });
        expect(await auditCount("admin.addon.package.updated", "essai-commandes")).toBe(reglagesAvant + 1);
        expect((await boss.a.patch("/admin/addons/paquets/essai-commandes").send({ etat: "experimentale" })).status).toBe(200);
        expect(await auditCount("admin.addon.package.updated", "essai-commandes")).toBe(reglagesAvant + 1);
        expect((await boss.a.patch("/admin/addons/paquets/essai-commandes").send({ etat: "retiree" })).status).toBe(400);
        expect((await boss.a.patch("/admin/addons/paquets/fantome").send({ etat: "disponible" })).status).toBe(404);
        // Un remplacement garde le réglage en place et l'origine.
        const suivant = paquet();
        suivant.fiche.version = "1.2.0";
        expect((await boss.a.post("/admin/addons/paquets").send(suivant)).body.paquet).toMatchObject({ version: "1.2.0", etat: "experimentale", activeParDefaut: true, origine: "creee" });
        const plain = await account("paquets-reglage-simple");
        expect((await plain.a.get("/admin/addons/paquets/essai-commandes")).status).toBe(404);
        expect((await plain.a.patch("/admin/addons/paquets/essai-commandes").send({ etat: "disponible" })).status).toBe(404);
      });

      it("un compte ne reçoit que les extensions ajoutées qu'il a installées ; son choix est rangé à part", async () => {
        const boss = await admin();
        expect((await boss.a.post("/admin/addons/paquets?installee=non").send(paquet())).status).toBe(201);
        const user = await account("paquets-choix");
        expect((await agent().get("/sandbox/preferences/extensions/catalogue")).status).toBe(401);
        expect((await user.a.get("/sandbox/preferences/extensions")).body.extensions).toEqual([]);
        const catalogue = await user.a.get("/sandbox/preferences/extensions/catalogue");
        expect(catalogue.body.paquets).toEqual([expect.objectContaining({ id: "essai-commandes", etat: "experimentale", installee: false, commandes: 7 })]);
        expect(JSON.stringify(catalogue.body)).not.toContain("planche.sur(");
        // Écart 2 (28 novembre 2026) : commandes et outils nommés, sans code, pour la recherche d'outil de la Planche.
        expect(catalogue.body.paquets[0].entrees.filter((e: { genre: string }) => e.genre === "commande")).toHaveLength(7);
        expect(catalogue.body.paquets[0].entrees[0]).toEqual({ genre: "commande", id: expect.any(String), libelle: { fr: expect.any(String), en: expect.any(String) } });

        const installe = await user.a.put("/sandbox/preferences/extensions/essai-commandes").send({ installee: true });
        expect(installe.status).toBe(200);
        expect(installe.body.paquets[0]).toMatchObject({ id: "essai-commandes", installee: true });
        expect((await user.a.get("/sandbox/preferences/extensions")).body.extensions).toHaveLength(1);
        // Un autre compte suit le réglage d'origine ; la Planche, qui réécrit ses préférences, ne touche pas ce choix.
        const autre = await account("paquets-choix-autre");
        expect((await autre.a.get("/sandbox/preferences/extensions")).body.extensions).toEqual([]);
        expect((await user.a.put("/sandbox/preferences").send({ profil: "standard", barrePersonnelle: [], favoris: [], regroupements: [] })).status).toBe(200);
        expect((await user.a.get("/sandbox/preferences/extensions")).body.extensions).toHaveLength(1);

        expect((await boss.a.patch("/admin/addons/paquets/essai-commandes").send({ activeParDefaut: true })).status).toBe(200);
        expect((await autre.a.get("/sandbox/preferences/extensions")).body.extensions).toHaveLength(1);
        expect((await autre.a.put("/sandbox/preferences/extensions/essai-commandes").send({ installee: false })).body.paquets[0].installee).toBe(false);
        expect((await autre.a.get("/sandbox/preferences/extensions")).body.extensions).toEqual([]);

        expect((await user.a.put("/sandbox/preferences/extensions/fantome").send({ installee: true })).status).toBe(404);
        for (const corps of [{}, { installee: "oui" }, { installee: true, autre: 1 }]) expect((await user.a.put("/sandbox/preferences/extensions/essai-commandes").send(corps)).status).toBe(400);
      });

      it("protocole 1.2 : un fichier ouvert par une extension installée est archivé tel quel, une fois ; jamais vu d'un autre compte", async () => {
        const boss = await admin();
        expect((await boss.a.post("/admin/addons/paquets?installee=non").send(paquet())).status).toBe(201);
        const user = await account("fichiers-archives");
        const b64 = (t: string | Buffer) => (typeof t === "string" ? Buffer.from(t, "utf8") : t).toString("base64");
        const corps = { extension: "essai-commandes", nom: "regles.json", contenu: b64('{"seuils":[]}') };
        expect((await agent().post("/sandbox/preferences/fichiers").send(corps)).status).toBe(401);
        // Extension ajoutée mais pas installée par ce compte, ou inconnue : 404.
        expect((await user.a.post("/sandbox/preferences/fichiers").send(corps)).status).toBe(404);
        expect((await user.a.post("/sandbox/preferences/fichiers").send({ ...corps, extension: "fantome" })).status).toBe(404);
        expect((await user.a.put("/sandbox/preferences/extensions/essai-commandes").send({ installee: true })).status).toBe(200);

        const premier = await user.a.post("/sandbox/preferences/fichiers").send(corps);
        expect(premier.status).toBe(201);
        expect(premier.body.archive).toMatchObject({ id: expect.any(String), empreinte: expect.stringMatching(/^[0-9a-f]{64}$/), ajouteLe: expect.any(String) });
        const encore = await user.a.post("/sandbox/preferences/fichiers").send({ ...corps, nom: "copie.json" });
        expect(encore.status).toBe(200);
        expect(encore.body.archive).toEqual(premier.body.archive);
        // Rangé octet pour octet : la marque d'ordre UTF-8 fait un autre fichier, gardée telle quelle.
        const avecMarque = await user.a.post("/sandbox/preferences/fichiers").send({ ...corps, contenu: b64(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('{"seuils":[]}')])) });
        expect(avecMarque.status).toBe(201);
        expect(avecMarque.body.archive.empreinte).not.toBe(premier.body.archive.empreinte);
        expect((await user.a.get(`/sandbox/preferences/fichiers/${avecMarque.body.archive.id}`)).body).toMatchObject({ contenu: b64(Buffer.from([0xef, 0xbb, 0xbf, ...Buffer.from('{"seuils":[]}')])), taille: 16 });

        const liste = await user.a.get("/sandbox/preferences/fichiers?extension=essai-commandes");
        expect(liste.body.archives).toHaveLength(2);
        const lu = await user.a.get(`/sandbox/preferences/fichiers/${premier.body.archive.id}`);
        expect(lu.body).toMatchObject({ nom: "regles.json", texte: '{"seuils":[]}', contenu: corps.contenu, extension: "essai-commandes", version: "1.0.0" });

        const autre = await account("fichiers-archives-autre");
        expect((await autre.a.get(`/sandbox/preferences/fichiers/${premier.body.archive.id}`)).status).toBe(404);
        expect((await autre.a.get("/sandbox/preferences/fichiers")).body.archives).toEqual([]);

        for (const mauvais of [{}, { ...corps, nom: "../x.json" }, { ...corps, contenu: 3 }, { ...corps, contenu: "pas du base 64 !" }, { ...corps, contenu: b64(Buffer.from([0xff, 0xfe, 0x00])) }, { ...corps, texte: "{}" }]) expect((await user.a.post("/sandbox/preferences/fichiers").send(mauvais)).status).toBe(400);
        expect((await user.a.post("/sandbox/preferences/fichiers").send({ ...corps, contenu: b64("x".repeat(200_001)) })).status).toBe(413);
        // Un fichier dans la borne passe la lecture du corps même quand ses octets dépassent 256 ko : 150 000 « é » font
        // 300 000 octets, 400 000 caractères en base 64.
        expect((await user.a.post("/sandbox/preferences/fichiers").send({ ...corps, contenu: b64("é".repeat(150_000)) })).status).toBe(201);
      });

      it("extension livrée du Sandbox : son fichier de règles n'est archivé que si le compte l'a activée", async () => {
        const user = await account("fichiers-livree");
        const corps = { extension: "controle", nom: "pieces.json", contenu: Buffer.from('{"source":"essai","pieces":[]}', "utf8").toString("base64") };
        // « Contrôle et nettoyage » est inactive d'origine : 404 tant que le compte ne l'a pas activée.
        expect((await user.a.post("/sandbox/preferences/fichiers").send(corps)).status).toBe(404);
        expect((await user.a.put("/sandbox/preferences").send({ profil: "standard", barrePersonnelle: [], favoris: [], regroupements: [], extensions: { controle: true } })).status).toBe(200);
        const r = await user.a.post("/sandbox/preferences/fichiers").send(corps);
        expect(r.status).toBe(201);
        const lu = await user.a.get(`/sandbox/preferences/fichiers/${r.body.archive.id}`);
        expect(lu.body).toMatchObject({ extension: "controle", nom: "pieces.json", texte: '{"source":"essai","pieces":[]}' });
      });

      it("gabarit d'agence de la Planche (cas 2, lot 4) : rangé tel quel pour le compte, relu par la liste", async () => {
        const user = await account("fichiers-gabarit");
        const texte = '{"format":"fadi-gabarit/1","nom":"Agence","source":"essai","balises":[{"nom":"Existant","couleur":"#222222"}]}';
        const r = await user.a.post("/sandbox/preferences/fichiers").send({ extension: "planche-gabarit", nom: "agence.fadi-gabarit.json", contenu: Buffer.from(texte, "utf8").toString("base64") });
        expect(r.status).toBe(201);
        const liste = await user.a.get("/sandbox/preferences/fichiers?extension=planche-gabarit");
        expect(liste.body.archives).toHaveLength(1);
        expect(liste.body.archives[0]).toMatchObject({ extension: "planche-gabarit", version: "fadi-gabarit/1", nom: "agence.fadi-gabarit.json" });
        expect((await user.a.get(`/sandbox/preferences/fichiers/${r.body.archive.id}`)).body.texte).toBe(texte);
        // Un autre compte ne voit pas ce gabarit.
        const autre = await account("fichiers-gabarit-autre");
        expect((await autre.a.get("/sandbox/preferences/fichiers?extension=planche-gabarit")).body.archives).toEqual([]);
      });

      it("fichier importé dans la Planche et son rapport d'échange (cas 2, lot 6) : rangés tels quels sous « planche-echange »", async () => {
        const user = await account("fichiers-echange");
        const texte = "ISO-10303-21;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n";
        const r = await user.a.post("/sandbox/preferences/fichiers").send({ extension: "planche-echange", nom: "Immeuble.ifc", contenu: Buffer.from(texte, "utf8").toString("base64") });
        expect(r.status).toBe(201);
        const rapport = await user.a.post("/sandbox/preferences/fichiers").send({ extension: "planche-echange", nom: "Immeuble.ifc.rapport.txt", contenu: Buffer.from("Rapport d'échange — Import IFC\n", "utf8").toString("base64") });
        expect(rapport.status).toBe(201);
        const liste = await user.a.get("/sandbox/preferences/fichiers?extension=planche-echange");
        expect(liste.body.archives.map((a: { nom: string; version: string }) => [a.nom, a.version]).sort()).toEqual([["Immeuble.ifc", "fadi-echange/1"], ["Immeuble.ifc.rapport.txt", "fadi-echange/1"]]);
        expect((await user.a.get(`/sandbox/preferences/fichiers/${r.body.archive.id}`)).body.texte).toBe(texte);
      });

      it("fichier météo EPW (F17, lot 6) : rangé tel quel sous « planche-meteo » avec sa source obligatoire, borne de 2,5 Mo", async () => {
        const user = await account("fichiers-meteo");
        // Fichier synthétique (valeurs inventées), de la taille d'un vrai fichier annuel : 1,6 Mo.
        const texte = `LOCATION,Lieu fictif,XX,Pays fictif,Synthétique,000000,45,0,0,400\n${"2001,1,1,1,60,x,0,0,0,0,0,0,0,0,0,0\n".repeat(45_000)}`;
        const contenu = Buffer.from(texte, "utf8").toString("base64");
        const corps = { extension: "planche-meteo", nom: "exemple-fictif.epw", contenu };
        // Source absente, vide ou trop longue : 400.
        for (const mauvais of [corps, { ...corps, source: "  " }, { ...corps, source: 3 }, { ...corps, source: "x".repeat(501) }]) expect((await user.a.post("/sandbox/preferences/fichiers").send(mauvais)).status).toBe(400);
        const r = await user.a.post("/sandbox/preferences/fichiers").send({ ...corps, source: " Jeu fictif du test " });
        expect(r.status).toBe(201);
        expect(r.body.archive).toMatchObject({ extension: "planche-meteo", version: "fadi-meteo/1", nom: "exemple-fictif.epw", source: "Jeu fictif du test", taille: Buffer.byteLength(texte) });
        // Le même fichier avec une autre source : une seule archive, la dernière source saisie est gardée.
        const encore = await user.a.post("/sandbox/preferences/fichiers").send({ ...corps, source: "Autre source" });
        expect(encore.status).toBe(200);
        expect(encore.body.archive).toMatchObject({ id: r.body.archive.id, source: "Autre source" });
        const liste = await user.a.get("/sandbox/preferences/fichiers?extension=planche-meteo");
        expect(liste.body.archives).toHaveLength(1);
        expect((await user.a.get(`/sandbox/preferences/fichiers/${r.body.archive.id}`)).body.texte).toBe(texte);
        // Au-delà de 2,5 Mo : 413 ; la borne des autres identifiants ne change pas.
        expect((await user.a.post("/sandbox/preferences/fichiers").send({ ...corps, source: "s", contenu: Buffer.from("x".repeat(2_500_001)).toString("base64") })).status).toBe(413);
        expect((await user.a.post("/sandbox/preferences/fichiers").send({ extension: "planche-gabarit", nom: "g.json", contenu })).status).toBe(413);
        // Source facultative ailleurs, rangée si elle est donnée.
        const gabarit = await user.a.post("/sandbox/preferences/fichiers").send({ extension: "planche-gabarit", nom: "g.json", contenu: Buffer.from("{}").toString("base64") });
        expect(gabarit.body.archive.source).toBeNull();
      });

      it("fichier de composant d'agence (cas 2, lot 8) : rangé tel quel sous « planche-composant »", async () => {
        const user = await account("fichiers-composant");
        const texte = JSON.stringify({ format: "fadi-composant/1", source: "Agence (essai)", nom: "Fenêtre bois", genre: "fenetre", cadre: { largeur: 0.06, profondeur: 0.07 } });
        const r = await user.a.post("/sandbox/preferences/fichiers").send({ extension: "planche-composant", nom: "fenetre.json", contenu: Buffer.from(texte, "utf8").toString("base64") });
        expect(r.status).toBe(201);
        const liste = await user.a.get("/sandbox/preferences/fichiers?extension=planche-composant");
        expect(liste.body.archives.map((a: { nom: string; version: string }) => [a.nom, a.version])).toEqual([["fenetre.json", "fadi-composant/1"]]);
        expect((await user.a.get(`/sandbox/preferences/fichiers/${r.body.archive.id}`)).body.texte).toBe(texte);
      });

      it("un paquet de la taille maximale du protocole passe la lecture du corps ; au-delà, 413", async () => {
        const boss = await admin();
        const gros = paquet();
        gros.pages["notice.txt"] = "a".repeat(1_000_000 - gros.code.length - Object.values(gros.pages).reduce((n, t) => n + t.length, 0));
        expect((await boss.a.post("/admin/addons/paquets").send(gros)).status).toBe(201);
        gros.pages["trop.txt"] = "a".repeat(400_000);
        expect((await boss.a.post("/admin/addons/paquets").send(gros)).status).toBe(413);
      });

      it("retrait : l'extension n'est plus rendue aux comptes ; journalisé ; inconnue → 404", async () => {
        const boss = await admin();
        expect((await boss.a.post("/admin/addons/paquets").send(paquet())).status).toBe(201);
        expect((await boss.a.delete("/admin/addons/paquets/fantome")).status).toBe(404);
        expect((await boss.a.delete("/admin/addons/paquets/essai-commandes")).status).toBe(204);
        expect(await nombre()).toBe(0);
        expect(await auditCount("admin.addon.package.removed", "essai-commandes")).toBe(1);
        expect((await boss.a.get("/sandbox/preferences/extensions")).body).toEqual({ extensions: [] });
        expect((await boss.a.delete("/admin/addons/paquets/essai-commandes")).status).toBe(404);
      });
    });

    describe("extensions du dépôt de Fadi : rien à importer, rien d'autre admis (28 novembre 2026)", () => {
      const depot = () => extensionsDuDepot().paquets;
      const ids = () => depot().map((d) => d.paquet.fiche.id).sort();
      const ligne = async (id: string) => (await pool.query("SELECT version, state, default_active, origin, imported_by, package FROM addon_packages WHERE addon_id = $1", [id])).rows[0] as { version: string; state: string; default_active: boolean; origin: string; imported_by: string | null; package: { code: string } } | undefined;
      const essai = () => JSON.parse(readFileSync(new URL("../../web/e2e/donnees/essai-commandes.fadi-addon.json", import.meta.url), "utf8")) as Record<string, unknown>;

      it("dépôt : toutes les extensions ajoutées, disponibles et non installées d'origine ; un second dépôt n'écrit rien", async () => {
        expect(depot().length).toBeGreaterThanOrEqual(15);
        const bilan = await deposerExtensionsDuDepot(depot());
        expect([...bilan.ajoutees].sort()).toEqual(ids());
        expect(bilan.refusees).toEqual([]);
        const premiere = await ligne(ids()[0]!);
        expect(premiere).toMatchObject({ state: "disponible", default_active: false, origin: "importee", imported_by: null });
        expect(await auditCount("platform.addon.package.deposited", ids()[0]!)).toBe(1);
        const encore = await deposerExtensionsDuDepot(depot());
        expect(encore.ajoutees).toEqual([]);
        expect([...encore.inchangees].sort()).toEqual(ids());
        expect(await auditCount("platform.addon.package.deposited", ids()[0]!)).toBe(1);
        // Visibles de tout compte dans « Disponibles », reçues seulement une fois installées.
        const user = await account("depot-compte");
        const catalogue = (await user.a.get("/sandbox/preferences/extensions/catalogue")).body.paquets as { id: string; installee: boolean }[];
        expect(catalogue.map((f) => f.id).sort()).toEqual(ids());
        expect(catalogue.every((f) => !f.installee)).toBe(true);
        expect((await user.a.get("/sandbox/preferences/extensions")).body.extensions).toEqual([]);
        expect((await user.a.put(`/sandbox/preferences/extensions/${ids()[0]}`).send({ installee: true })).status).toBe(200);
        expect((await user.a.get("/sandbox/preferences/extensions")).body.extensions).toHaveLength(1);
      });

      it("preuve Escaliers : le paquet doit être actif et exactement identique au dépôt système", async () => {
        const url = "/sandbox/preferences/extensions/escaliers/preuve";
        expect((await agent().get(url)).status).toBe(401);
        const user = await account("preuve-escaliers");
        expect((await user.a.get(url)).status).toBe(404);
        const officiel = depot().find(({ paquet }) => paquet.fiche.id === "escaliers");
        expect(officiel).toBeDefined();
        await deposerExtensionsDuDepot(depot());
        expect((await user.a.get(url)).status).toBe(404);
        expect((await user.a.put("/sandbox/preferences/extensions/escaliers").send({ installee:true })).status).toBe(200);
        const preuve = await user.a.get(url);
        expect(preuve.status).toBe(200);
        expect(preuve.headers["cache-control"]).toContain("no-store");
        expect(preuve.body).toEqual({ empreinte: officiel!.empreinte });
        await pool.query("UPDATE addon_packages SET package = jsonb_set(package, '{code}', to_jsonb($1::text)) WHERE addon_id = 'escaliers'", [officiel!.paquet.code + "\n// altéré"]);
        expect((await user.a.get(url)).status).toBe(404);
      });

      it("nouvelle version : le paquet est remplacé, le réglage de l'administrateur gardé ; une extension retirée n'est pas remise", async () => {
        const boss = await admin();
        await deposerExtensionsDuDepot(depot());
        const [a, b] = ids() as [string, string];
        expect((await boss.a.patch(`/admin/addons/paquets/${a}`).send({ etat: "experimentale", activeParDefaut: true })).status).toBe(200);
        await pool.query("UPDATE addon_packages SET version = '0.0.1', package = jsonb_set(package, '{code}', '\"// ancien\"') WHERE addon_id = $1", [a]);
        expect((await boss.a.delete(`/admin/addons/paquets/${b}`)).status).toBe(204);
        const bilan = await deposerExtensionsDuDepot(depot());
        expect(bilan.remplacees).toEqual([a]);
        expect(bilan.retirees).toEqual([b]);
        expect(await ligne(a)).toMatchObject({ state: "experimentale", default_active: true, imported_by: null });
        expect((await ligne(a))!.package.code).not.toBe("// ancien");
        expect(await ligne(b)).toBeUndefined();
        // Importée de nouveau par l'administrateur : rétablie, et le dépôt la suit ensuite.
        const fichier = JSON.parse(readFileSync(new URL(`../../web/extensions/${b}/${b}.fadi-addon.json`, import.meta.url), "utf8")) as Record<string, unknown>;
        expect((await boss.a.post("/admin/addons/paquets").send(fichier)).status).toBe(201);
        expect(Number((await pool.query("SELECT count(*)::int AS n FROM addon_packages_retirees")).rows[0].n)).toBe(0);
        expect((await deposerExtensionsDuDepot(depot())).inchangees).toContain(b);
      });

      it("import : un fichier du dépôt passe (même réindenté) ; tout autre paquet est refusé « hors_depot », rien n'est écrit", async () => {
        delete process.env["FADI_EXTENSIONS_HORS_DEPOT"];
        const boss = await admin();
        const id = ids()[0]!;
        const fichier = JSON.parse(readFileSync(new URL(`../../web/extensions/${id}/${id}.fadi-addon.json`, import.meta.url), "utf8")) as Record<string, unknown>;
        // Le journal d'audit n'est pas vidé entre les tests : on compare au compte d'avant.
        const importsAvant = await auditCount("admin.addon.package.imported", "essai-commandes");
        expect((await boss.a.post("/admin/addons/paquets?essai=1").send(JSON.parse(JSON.stringify(fichier, null, 4)))).status).toBe(200);
        for (const corps of [essai(), { ...fichier, code: `${String(fichier["code"])}\n// modifié` }]) {
          for (const q of ["?essai=1", ""]) {
            const r = await boss.a.post(`/admin/addons/paquets${q}`).send(corps);
            expect(r.status, q).toBe(400);
            expect(r.body, q).toMatchObject({ error: "invalid_package", motif: "hors_depot" });
          }
        }
        expect(Number((await pool.query("SELECT count(*)::int AS n FROM addon_packages")).rows[0].n)).toBe(0);
        expect(await auditCount("admin.addon.package.imported", "essai-commandes")).toBe(importsAvant);
        expect((await boss.a.post("/admin/addons/paquets").send(fichier)).status).toBe(201);
      });

      it("une extension déjà en base qui tient un raccourci du dépôt fait écarter le paquet du dépôt, nommé au bilan", async () => {
        const id = ids()[0]!;
        const fichier = JSON.parse(readFileSync(new URL(`../../web/extensions/${id}/${id}.fadi-addon.json`, import.meta.url), "utf8")) as { fiche: { id: string; commandes: { raccourci: string }[] } };
        fichier.fiche.id = "occupante";
        await pool.query("INSERT INTO addon_packages (addon_id, version, package) VALUES ('occupante', '1.0.0', $1::jsonb)", [JSON.stringify(fichier)]);
        const bilan = await deposerExtensionsDuDepot(depot());
        expect(bilan.refusees.map((r) => r.id)).toEqual([id]);
        expect(bilan.refusees[0]!.detail).toMatch(/raccourci_refuse/);
        expect(await ligne(id)).toBeUndefined();
      });
    });
    describe("bibliothèque d'éléments de la Planche : import d'un fichier sourcé, lecture (écart 8, 28 novembre 2026)", () => {
      const b64 = (t: string) => Buffer.from(t, "utf8").toString("base64");
      const ENTETE = "identifiant;genre;nom;version;source;epaisseur;hauteur;reference;largeur;allege;vantaux";
      // Valeurs d'essai (aucun produit réel).
      const FICHIER = [ENTETE, "mur-essai;mur;Mur d'essai;1;Catalogue d'essai 2026;0,20;2,50;;;;", "f-essai;fenetre;Fenêtre d'essai;1;Catalogue d'essai 2026;;1,35;;1,20;0,95;2", "x;fenetre;Sans source;1;;;1,35;;1,2;0,9;2"].join("\n");
      const vider = async () => {
        await pool.query("DELETE FROM sandbox_bibliotheque_elements");
        await pool.query("DELETE FROM sandbox_bibliotheque_matieres");
        await pool.query("DELETE FROM sandbox_nuanciers_teintes");
        await pool.query("DELETE FROM sandbox_bibliotheque_fichiers");
      };
      beforeEach(vider);
      afterAll(vider);

      it("réservé à l'administrateur ; la lecture exige un compte ; tables livrées vides", async () => {
        const plain = await account("bib-simple");
        expect((await plain.a.post("/admin/addons/bibliotheque").send({ nom: "essai.csv", contenu: b64(FICHIER) })).status).toBe(404);
        expect((await plain.a.get("/admin/addons/bibliotheque/fichiers")).status).toBe(404);
        expect((await agent().get("/sandbox/bibliotheque")).status).toBe(401);
        expect((await plain.a.get("/sandbox/bibliotheque")).body).toEqual({ elements: [] });
      });

      it("essai : rien n'est écrit ; import : fichier archivé tel quel, éléments rangés, lignes refusées rendues, journalisé", async () => {
        const boss = await admin();
        const essai = await boss.a.post("/admin/addons/bibliotheque?essai=1").send({ nom: "essai.csv", contenu: b64(FICHIER) });
        expect(essai.status).toBe(200);
        expect(essai.body.nouveaux.map((e: { id: string }) => e.id)).toEqual(["mur-essai", "f-essai"]);
        expect(essai.body.refus).toEqual([{ ligne: 4, motif: "source" }]);
        expect(Number((await pool.query("SELECT count(*)::int AS n FROM sandbox_bibliotheque_fichiers")).rows[0].n)).toBe(0);
        expect(Number((await pool.query("SELECT count(*)::int AS n FROM admin.audit_log WHERE action = 'admin.bibliotheque.imported'")).rows[0].n)).toBe(0);

        const r = await boss.a.post("/admin/addons/bibliotheque").send({ nom: "essai.csv", contenu: b64(FICHIER) });
        expect(r.status).toBe(201);
        expect(r.body).toMatchObject({ ajoutes: 2, deja: 0, refus: [{ ligne: 4, motif: "source" }], versions: [], fichier: { nom: "essai.csv", elements: 2 } });
        const archive = await boss.a.get(`/admin/addons/bibliotheque/fichiers/${r.body.fichier.id as string}`);
        expect(Buffer.from(archive.body.contenu as string, "base64").toString("utf8")).toBe(FICHIER);
        expect(await auditCount("admin.bibliotheque.imported", r.body.fichier.id as string)).toBe(1);

        const plain = await account("bib-lecteur");
        const lu = await plain.a.get("/sandbox/bibliotheque");
        expect(lu.status).toBe(200);
        expect(lu.body.elements).toEqual([
          { id: "mur-essai", genre: "mur", nom: "Mur d'essai", version: 1, source: "Catalogue d'essai 2026", parametres: { epaisseur: 0.2, hauteur: 2.5, reference: "axe" }, fichier: { id: r.body.fichier.id, nom: "essai.csv", importeLe: expect.any(String) } },
          { id: "f-essai", genre: "fenetre", nom: "Fenêtre d'essai", version: 1, source: "Catalogue d'essai 2026", parametres: { largeur: 1.2, hauteur: 1.35, allege: 0.95, vantaux: 2 }, fichier: { id: r.body.fichier.id, nom: "essai.csv", importeLe: expect.any(String) } },
        ]);
      });

      it("versions : le même fichier n'ajoute rien ; une version rangée ne change jamais ; la plus haute est lue", async () => {
        const boss = await admin();
        expect((await boss.a.post("/admin/addons/bibliotheque").send({ nom: "essai.csv", contenu: b64(FICHIER) })).status).toBe(201);
        const encore = await boss.a.post("/admin/addons/bibliotheque").send({ nom: "essai.csv", contenu: b64(FICHIER) });
        expect(encore.body).toMatchObject({ ajoutes: 0, deja: 2 });
        expect(Number((await pool.query("SELECT count(*)::int AS n FROM sandbox_bibliotheque_fichiers")).rows[0].n)).toBe(1);
        const change = [ENTETE, "mur-essai;mur;Mur d'essai;1;Catalogue d'essai 2026;0,25;2,50;;;;", "mur-essai;mur;Mur d'essai;2;Catalogue d'essai 2027;0,25;2,50;;;;"].join("\n");
        const v2 = await boss.a.post("/admin/addons/bibliotheque").send({ nom: "essai-2.csv", contenu: b64(change) });
        expect(v2.body).toMatchObject({ ajoutes: 1, versions: [{ id: "mur-essai", version: 1, motif: "version-existante" }] });
        const lu = (await boss.a.get("/sandbox/bibliotheque")).body.elements as { id: string; version: number; parametres: { epaisseur?: number } }[];
        expect(lu.find((e) => e.id === "mur-essai")).toMatchObject({ version: 2, parametres: { epaisseur: 0.25 } });
        expect((await boss.a.get("/admin/addons/bibliotheque/fichiers")).body.fichiers.map((f: { nom: string; elements: number }) => [f.nom, f.elements])).toEqual([["essai-2.csv", 1], ["essai.csv", 2]]);
      });

      it("fichier illisible ou sans élément valable : 400 invalid_file avec son motif ; corps mal formé : 400", async () => {
        const boss = await admin();
        expect((await boss.a.post("/admin/addons/bibliotheque").send({ nom: "vide.csv", contenu: b64("") })).body).toMatchObject({ error: "invalid_file", motif: "vide" });
        expect((await boss.a.post("/admin/addons/bibliotheque").send({ nom: "a.csv", contenu: b64("nom;couleur") })).body).toMatchObject({ error: "invalid_file", motif: "en-tete" });
        expect((await boss.a.post("/admin/addons/bibliotheque").send({ nom: "a.csv", contenu: b64(`${ENTETE}\nx;mur;M;1;;0,2;2,5;;;;`) })).body).toMatchObject({ error: "invalid_file", motif: "aucun-element" });
        expect((await boss.a.post("/admin/addons/bibliotheque").send({ nom: "../a.csv", contenu: b64(FICHIER) })).status).toBe(400);
        expect((await boss.a.post("/admin/addons/bibliotheque").send({ nom: "a.csv", contenu: "%%%" })).status).toBe(400);
        expect((await boss.a.post("/admin/addons/bibliotheque?essai=oui").send({ nom: "a.csv", contenu: b64(FICHIER) })).status).toBe(400);
        expect(Number((await pool.query("SELECT count(*)::int AS n FROM sandbox_bibliotheque_fichiers")).rows[0].n)).toBe(0);
      });
    });
    describe("bibliothèque de matières de la Planche : import d'un fichier sourcé, lecture (F12, lot 2, validation #93)", () => {
      const b64 = (t: string) => Buffer.from(t, "utf8").toString("base64");
      const ENTETE = "identifiant;nom;categorie;couleur;version;source;opacite;epaisseur";
      // Valeurs d'essai (aucune matière réelle).
      const FICHIER = [ENTETE, "bois-essai;Bois d'essai;Bois;#A77A4A;1;Fiche d'essai 2026;;0,022", "verre-essai;Verre d'essai;Verre;#9cc3d8;1;Fiche d'essai 2026;40 %;", "x;Sans couleur;Métal;gris;1;Fiche d'essai 2026;;"].join("\n");
      const vider = async () => {
        await pool.query("DELETE FROM sandbox_bibliotheque_elements");
        await pool.query("DELETE FROM sandbox_bibliotheque_matieres");
        await pool.query("DELETE FROM sandbox_nuanciers_teintes");
        await pool.query("DELETE FROM sandbox_bibliotheque_fichiers");
      };
      beforeEach(vider);
      afterAll(vider);

      it("réservé à l'administrateur ; la lecture exige un compte ; table livrée vide", async () => {
        const plain = await account("bibm-simple");
        expect((await plain.a.post("/admin/addons/bibliotheque-matieres").send({ nom: "essai.csv", contenu: b64(FICHIER) })).status).toBe(404);
        expect((await plain.a.get("/admin/addons/bibliotheque-matieres/fichiers")).status).toBe(404);
        expect((await agent().get("/sandbox/bibliotheque/matieres")).status).toBe(401);
        expect((await plain.a.get("/sandbox/bibliotheque/matieres")).body).toEqual({ matieres: [] });
      });

      it("essai sans écriture ; import : fichier archivé, matières rangées, refus rendus, journalisé ; versions immuables", async () => {
        const boss = await admin();
        const essai = await boss.a.post("/admin/addons/bibliotheque-matieres?essai=1").send({ nom: "essai.csv", contenu: b64(FICHIER) });
        expect(essai.status).toBe(200);
        expect(essai.body.nouvelles.map((x: { id: string }) => x.id)).toEqual(["bois-essai", "verre-essai"]);
        expect(essai.body.refus).toEqual([{ ligne: 4, motif: "couleur" }]);
        expect(Number((await pool.query("SELECT count(*)::int AS n FROM sandbox_bibliotheque_fichiers")).rows[0].n)).toBe(0);

        const r = await boss.a.post("/admin/addons/bibliotheque-matieres").send({ nom: "essai.csv", contenu: b64(FICHIER) });
        expect(r.status).toBe(201);
        expect(r.body).toMatchObject({ ajoutees: 2, deja: 0, refus: [{ ligne: 4, motif: "couleur" }], versions: [], fichier: { nom: "essai.csv", matieres: 2 } });
        const archive = await boss.a.get(`/admin/addons/bibliotheque/fichiers/${r.body.fichier.id as string}`);
        expect(Buffer.from(archive.body.contenu as string, "base64").toString("utf8")).toBe(FICHIER);
        expect(await auditCount("admin.bibliotheque_matieres.imported", r.body.fichier.id as string)).toBe(1);
        // Les fichiers de matières ne se mêlent pas à la liste de la bibliothèque d'éléments.
        expect((await boss.a.get("/admin/addons/bibliotheque/fichiers")).body.fichiers).toEqual([]);
        expect((await boss.a.get("/admin/addons/bibliotheque-matieres/fichiers")).body.fichiers.map((f: { nom: string; matieres: number }) => [f.nom, f.matieres])).toEqual([["essai.csv", 2]]);

        const plain = await account("bibm-lecteur");
        const lu = await plain.a.get("/sandbox/bibliotheque/matieres");
        expect(lu.body.matieres).toEqual([
          { id: "bois-essai", version: 1, nom: "Bois d'essai", categorie: "Bois", couleur: "#a77a4a", epaisseur: 0.022, source: "Fiche d'essai 2026", fichier: { id: r.body.fichier.id, nom: "essai.csv", importeLe: expect.any(String) } },
          { id: "verre-essai", version: 1, nom: "Verre d'essai", categorie: "Verre", couleur: "#9cc3d8", opacite: 0.4, source: "Fiche d'essai 2026", fichier: { id: r.body.fichier.id, nom: "essai.csv", importeLe: expect.any(String) } },
        ]);

        const change = [ENTETE, "bois-essai;Bois d'essai;Bois;#000000;1;Fiche d'essai 2026;;", "bois-essai;Bois d'essai;Bois;#111111;2;Fiche d'essai 2027;;"].join("\n");
        const v2 = await boss.a.post("/admin/addons/bibliotheque-matieres").send({ nom: "essai-2.csv", contenu: b64(change) });
        expect(v2.body).toMatchObject({ ajoutees: 1, versions: [{ id: "bois-essai", version: 1, motif: "version-existante" }] });
        expect(((await plain.a.get("/sandbox/bibliotheque/matieres")).body.matieres as { id: string; version: number; couleur: string }[]).find((x) => x.id === "bois-essai")).toMatchObject({ version: 2, couleur: "#111111" });
      });

      it("fichier illisible ou sans matière valable : 400 invalid_file avec son motif", async () => {
        const boss = await admin();
        expect((await boss.a.post("/admin/addons/bibliotheque-matieres").send({ nom: "vide.csv", contenu: b64("") })).body).toMatchObject({ error: "invalid_file", motif: "vide" });
        expect((await boss.a.post("/admin/addons/bibliotheque-matieres").send({ nom: "a.csv", contenu: b64("nom;couleur") })).body).toMatchObject({ error: "invalid_file", motif: "en-tete" });
        expect((await boss.a.post("/admin/addons/bibliotheque-matieres").send({ nom: "a.csv", contenu: b64(`${ENTETE}\nx;M;C;rouge;1;s;;`) })).body).toMatchObject({ error: "invalid_file", motif: "aucune-matiere" });
        expect(Number((await pool.query("SELECT count(*)::int AS n FROM sandbox_bibliotheque_fichiers")).rows[0].n)).toBe(0);
      });

      it("(F12, lot 5a) textures : image jointe archivée par empreinte, taille et licence obligatoires, refus motivés, image servie", async () => {
        const boss = await admin();
        // En-tête PNG d'essai de 4 × 2 px (aucune image réelle).
        const png = Buffer.alloc(33);
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]).copy(png);
        png.writeUInt32BE(4, 16);
        png.writeUInt32BE(2, 20);
        const T = "identifiant;nom;categorie;couleur;version;source;image;largeur_m;hauteur_m;licence;auteur";
        const fichier = [
          T,
          "bois-texture;Bois texturé;Bois;#a77a4a;1;Fiche d'essai 2026;essai.png;0,5;0,25;Licence d'essai;Auteur d'essai",
          "sans-taille;Sans taille;Bois;#a77a4a;1;Fiche d'essai 2026;essai.png;;0,25;Licence d'essai;",
          "sans-licence;Sans licence;Bois;#a77a4a;1;Fiche d'essai 2026;essai.png;0,5;0,25;;",
          "image-absente;Image absente;Bois;#a77a4a;1;Fiche d'essai 2026;absente.png;0,5;0,25;Licence d'essai;",
          "image-texte;Image texte;Bois;#a77a4a;1;Fiche d'essai 2026;note.png;0,5;0,25;Licence d'essai;",
        ].join("\n");
        const images = [{ nom: "essai.png", contenu: png.toString("base64") }, { nom: "note.png", contenu: b64("pas une image") }];
        const essai = await boss.a.post("/admin/addons/bibliotheque-matieres?essai=1").send({ nom: "textures.csv", contenu: b64(fichier), images });
        expect(essai.status).toBe(200);
        expect(essai.body.refus).toEqual([{ ligne: 3, motif: "taille" }, { ligne: 4, motif: "licence" }, { ligne: 5, motif: "image" }, { ligne: 6, motif: "image-format" }]);
        expect(Number((await pool.query("SELECT count(*)::int AS n FROM sandbox_bibliotheque_fichiers")).rows[0].n)).toBe(0);

        const r = await boss.a.post("/admin/addons/bibliotheque-matieres").send({ nom: "textures.csv", contenu: b64(fichier), images });
        expect(r.status).toBe(201);
        expect(r.body.ajoutees).toBe(1);
        const empreinte = createHash("sha256").update(png).digest("hex");
        // Le fichier et la seule image employée sont archivés tels quels.
        expect(Number((await pool.query("SELECT count(*)::int AS n FROM sandbox_bibliotheque_fichiers")).rows[0].n)).toBe(2);
        const plain = await account("bibm-textures");
        const lu = (await plain.a.get("/sandbox/bibliotheque/matieres")).body.matieres;
        expect(lu[0].texture).toEqual({ empreinte, largeur: 0.5, hauteur: 0.25, licence: "Licence d'essai", auteur: "Auteur d'essai", largeurPx: 4, hauteurPx: 2, type: "image/png" });
        const img = await plain.a.get(`/sandbox/bibliotheque/textures/${empreinte}`).buffer(true).parse((res, cb) => { const o: Buffer[] = []; res.on("data", (c: Buffer) => o.push(c)); res.on("end", () => cb(null, Buffer.concat(o))); });
        expect(img.status).toBe(200);
        expect(img.headers["content-type"]).toContain("image/png");
        expect(Buffer.compare(img.body as Buffer, png)).toBe(0);
        // Le fichier CSV archivé n'est jamais servi comme image ; la lecture exige un compte.
        expect((await plain.a.get(`/sandbox/bibliotheque/textures/${r.body.fichier.empreinte as string}`)).status).toBe(404);
        expect((await agent().get(`/sandbox/bibliotheque/textures/${empreinte}`)).status).toBe(401);
        // Même version avec une autre texture : refusée, une version rangée ne change jamais.
        // Une ligne unie nouvelle accompagne la version refusée : sans aucune matière valable, le fichier serait refusé en entier.
        const autre = `${fichier.replace("0,5;0,25;Licence d'essai;Auteur d'essai", "1;1;Licence d'essai;Auteur d'essai")}\nbois-unie;Bois uni;Bois;#a77a4a;1;Fiche d'essai 2026;;;;;`;
        expect((await boss.a.post("/admin/addons/bibliotheque-matieres?essai=1").send({ nom: "t2.csv", contenu: b64(autre), images })).body.versions).toEqual([{ id: "bois-texture", version: 1, motif: "version-existante" }]);
        expect((await boss.a.post("/admin/addons/bibliotheque-matieres?essai=1").send({ nom: "t3.csv", contenu: b64(fichier), images: [{ nom: "a.png", contenu: "%%" }] })).status).toBe(400);
      });

      it("(FAB-176) rugosité et relief : images archivées et servies, sens du relief exigé, version rangée intacte", async () => {
        const boss = await admin();
        // En-têtes PNG d'essai, de tailles différentes (aucune image réelle).
        const png = (l: number) => {
          const o = Buffer.alloc(33);
          Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]).copy(o);
          o.writeUInt32BE(l, 16);
          o.writeUInt32BE(2, 20);
          return o;
        };
        const noms = ["couleur.png", "rugosite.png", "relief.png", "creux.png"], octets = noms.map((_, i) => png(i + 1)), empreintes = octets.map((o) => createHash("sha256").update(o).digest("hex"));
        const images = noms.map((nom, i) => ({ nom, contenu: octets[i]!.toString("base64") }));
        const T = "identifiant;nom;categorie;couleur;version;source;image;largeur_m;hauteur_m;licence;rugosite;image_rugosite;image_relief;sens_relief;image_creux;lue_le";
        const fichier = [
          T,
          "surface-essai;Surface d'essai;Essai;#a77a4a;1;https://exemple.test/s;couleur.png;0,5;0,25;Licence d'essai;0,4;rugosite.png;relief.png;directx;creux.png;2026-12-25",
          "surface-sans-sens;Sans sens;Essai;#a77a4a;1;Fiche d'essai;couleur.png;0,5;0,25;Licence d'essai;;;relief.png;;;",
        ].join("\n");
        const r = await boss.a.post("/admin/addons/bibliotheque-matieres").send({ nom: "surfaces.csv", contenu: b64(fichier), images });
        expect(r.status).toBe(201);
        expect(r.body.refus).toEqual([{ ligne: 3, motif: "sens-relief" }]);
        const plain = await account("bibm-surfaces");
        const lu = (await plain.a.get("/sandbox/bibliotheque/matieres")).body.matieres[0];
        const image = (i: number) => ({ empreinte: empreintes[i], largeurPx: i + 1, hauteurPx: 2, type: "image/png" });
        expect([lu.surface, lu.lueLe]).toEqual([{ rugosite: 0.4, imageRugosite: image(1), imageRelief: image(2), sensRelief: "directx", imageCreux: image(3) }, "2026-12-25"]);
        for (const e of empreintes) expect((await plain.a.get(`/sandbox/bibliotheque/textures/${e}`)).status).toBe(200);
        // Même version avec une autre rugosité : refusée. Même contenu : déjà rangé.
        const unie = "\nsurface-unie;Unie;Essai;#a77a4a;1;Fiche d'essai;;;;;;;;;;";
        const autre = await boss.a.post("/admin/addons/bibliotheque-matieres?essai=1").send({ nom: "s2.csv", contenu: b64(fichier.replace(";0,4;", ";0,5;") + unie), images });
        expect(autre.body.versions).toEqual([{ id: "surface-essai", version: 1, motif: "version-existante" }]);
        const meme = await boss.a.post("/admin/addons/bibliotheque-matieres?essai=1").send({ nom: "s3.csv", contenu: b64(fichier + unie), images });
        expect(meme.body.versions).toEqual([]);
      });
    });
    describe("nuanciers de la Planche : import d'un fichier sourcé, lecture (F12, lot 3, validation 98)", () => {
      const b64 = (t: string) => Buffer.from(t, "utf8").toString("base64");
      const ENTETE = "nuancier;code;nom;couleur;source;version";
      // Nuancier d'essai (aucun nuancier réel : RAL et NCS sont sous licence).
      const FICHIER = [ENTETE, "Essai;NE 101;Blanc craie;#EFEADF;Fichier d'essai 2026;", "Essai;NE 140;Terre cuite;#b4623f;Fichier d'essai 2026;1", "Essai;NE 140;Terre cuite;#b4623f;Fichier d'essai 2026;", "Essai;NE 9;Sans couleur;gris;Fichier d'essai 2026;"].join("\n");
      const vider = async () => {
        await pool.query("DELETE FROM sandbox_nuanciers_teintes");
        await pool.query("DELETE FROM sandbox_bibliotheque_elements");
        await pool.query("DELETE FROM sandbox_bibliotheque_matieres");
        await pool.query("DELETE FROM sandbox_bibliotheque_fichiers");
      };
      beforeEach(vider);
      afterAll(vider);

      it("réservé à l'administrateur ; la lecture exige un compte ; table livrée vide", async () => {
        const plain = await account("nua-simple");
        expect((await plain.a.post("/admin/addons/nuanciers").send({ nom: "essai.csv", contenu: b64(FICHIER) })).status).toBe(404);
        expect((await plain.a.get("/admin/addons/nuanciers/fichiers")).status).toBe(404);
        expect((await agent().get("/sandbox/bibliotheque/nuanciers")).status).toBe(401);
        expect((await plain.a.get("/sandbox/bibliotheque/nuanciers")).body).toEqual({ teintes: [] });
      });

      it("essai sans écriture ; import : fichier archivé, teintes rangées, refus rendus, journalisé ; versions immuables", async () => {
        const boss = await admin();
        const essai = await boss.a.post("/admin/addons/nuanciers?essai=1").send({ nom: "essai.csv", contenu: b64(FICHIER) });
        expect(essai.status).toBe(200);
        expect(essai.body.nouvelles.map((x: { code: string }) => x.code)).toEqual(["NE 101", "NE 140"]);
        expect(essai.body.refus).toEqual([{ ligne: 4, motif: "doublon" }, { ligne: 5, motif: "couleur" }]);
        expect(Number((await pool.query("SELECT count(*)::int AS n FROM sandbox_bibliotheque_fichiers")).rows[0].n)).toBe(0);

        const r = await boss.a.post("/admin/addons/nuanciers").send({ nom: "essai.csv", contenu: b64(FICHIER) });
        expect(r.status).toBe(201);
        expect(r.body).toMatchObject({ ajoutees: 2, deja: 0, versions: [], fichier: { nom: "essai.csv", teintes: 2, nuanciers: ["Essai"] } });
        const archive = await boss.a.get(`/admin/addons/bibliotheque/fichiers/${r.body.fichier.id as string}`);
        expect(Buffer.from(archive.body.contenu as string, "base64").toString("utf8")).toBe(FICHIER);
        expect(await auditCount("admin.nuancier.imported", r.body.fichier.id as string)).toBe(1);
        // Les fichiers de nuanciers ne se mêlent ni aux éléments ni aux matières.
        expect((await boss.a.get("/admin/addons/bibliotheque/fichiers")).body.fichiers).toEqual([]);
        expect((await boss.a.get("/admin/addons/bibliotheque-matieres/fichiers")).body.fichiers).toEqual([]);
        expect((await boss.a.get("/admin/addons/nuanciers/fichiers")).body.fichiers.map((f: { nom: string; teintes: number }) => [f.nom, f.teintes])).toEqual([["essai.csv", 2]]);

        const plain = await account("nua-lecteur");
        const lu = await plain.a.get("/sandbox/bibliotheque/nuanciers");
        expect(lu.body.teintes).toEqual([
          { nuancier: "Essai", code: "NE 101", version: 1, nom: "Blanc craie", couleur: "#efeadf", source: "Fichier d'essai 2026", fichier: { id: r.body.fichier.id, nom: "essai.csv", importeLe: expect.any(String) } },
          { nuancier: "Essai", code: "NE 140", version: 1, nom: "Terre cuite", couleur: "#b4623f", source: "Fichier d'essai 2026", fichier: { id: r.body.fichier.id, nom: "essai.csv", importeLe: expect.any(String) } },
        ]);

        const change = [ENTETE, "essai;ne 140;Terre cuite;#000000;Fichier d'essai 2026;1", "Essai;NE 140;Terre cuite;#b0603c;Fichier d'essai 2027;2"].join("\n");
        const v2 = await boss.a.post("/admin/addons/nuanciers").send({ nom: "essai-2.csv", contenu: b64(change) });
        expect(v2.body).toMatchObject({ ajoutees: 1, versions: [{ nuancier: "essai", code: "ne 140", version: 1, motif: "version-existante" }] });
        expect(((await plain.a.get("/sandbox/bibliotheque/nuanciers")).body.teintes as { code: string; version: number; couleur: string }[]).find((x) => x.code === "NE 140")).toMatchObject({ version: 2, couleur: "#b0603c" });
      });

      it("fichier illisible ou sans teinte : 400 avec motif, rien n'est archivé", async () => {
        const boss = await admin();
        expect((await boss.a.post("/admin/addons/nuanciers").send({ nom: "vide.csv", contenu: b64("") })).body).toMatchObject({ error: "invalid_file", motif: "vide" });
        expect((await boss.a.post("/admin/addons/nuanciers").send({ nom: "a.csv", contenu: b64("nuancier;code") })).body).toMatchObject({ error: "invalid_file", motif: "en-tete" });
        expect((await boss.a.post("/admin/addons/nuanciers").send({ nom: "a.csv", contenu: b64(`${ENTETE}\nE;1;N;rouge;s;`) })).body).toMatchObject({ error: "invalid_file", motif: "aucune-teinte" });
        expect((await boss.a.post("/admin/addons/nuanciers").send({ nom: "../a.csv", contenu: b64(FICHIER) })).status).toBe(400);
        expect((await boss.a.post("/admin/addons/nuanciers?essai=oui").send({ nom: "a.csv", contenu: b64(FICHIER) })).status).toBe(400);
        expect(Number((await pool.query("SELECT count(*)::int AS n FROM sandbox_bibliotheque_fichiers")).rows[0].n)).toBe(0);
      });
    });
    describe("textures des matières : original rangé par empreinte, dérivés à produire (F12, lot 5c, repris de #699)", () => {
      // Images d'essai réduites à leur en-tête (aucune image réelle) : PNG 4 096 × 2 048, dérivés WebP (VP8X) et KTX2.
      const png = (largeur: number, hauteur: number, graine = 0) => {
        const b = Buffer.alloc(40);
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
        b.writeUInt32BE(13, 8);
        b.write("IHDR", 12, "latin1");
        b.writeUInt32BE(largeur, 16);
        b.writeUInt32BE(hauteur, 20);
        b.writeUInt32BE(graine, 33);
        return b;
      };
      const webp = (largeur: number, hauteur: number) => {
        const b = Buffer.alloc(30);
        b.write("RIFF", 0, "latin1");
        b.write("WEBP", 8, "latin1");
        b.write("VP8X", 12, "latin1");
        b.writeUIntLE(largeur - 1, 24, 3);
        b.writeUIntLE(hauteur - 1, 27, 3);
        return b;
      };
      const ktx2 = (largeur: number, hauteur: number) => {
        const b = Buffer.alloc(80);
        Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
        b.writeUInt32LE(largeur, 20);
        b.writeUInt32LE(hauteur, 24);
        return b;
      };
      const deposer = (c: ReturnType<typeof agent>, octets: Buffer, nom = "brique-rouge.png") => c.post("/sandbox/textures").set("Content-Type", "application/octet-stream").set("X-Fadi-Nom", encodeURIComponent(nom)).send(octets);
      const vider = async () => {
        await pool.query("DELETE FROM sandbox_textures_derives");
        await pool.query("DELETE FROM sandbox_textures");
      };
      beforeEach(vider);
      afterAll(vider);

      it("compte exigé ; original rangé une fois par empreinte, avec ses tâches de dérivés ; servi tel quel", async () => {
        expect((await agent().post("/sandbox/textures").send(png(16, 16))).status).toBe(401);
        const u = await account("tex-auteur");
        const octets = png(4096, 2048);
        const r = await deposer(u.a, octets);
        expect(r.status).toBe(201);
        const empreinte = createHash("sha256").update(octets).digest("hex");
        expect(r.body.texture).toMatchObject({ empreinte, nom: "brique-rouge.png", type: "image/png", taille: octets.length, pixels: { largeur: 4096, hauteur: 2048 } });
        expect(r.body.texture.derives).toHaveLength(8);
        expect(r.body.texture.derives.every((d: { etat: string }) => d.etat === "a-produire")).toBe(true);
        expect(r.body.texture.derives.find((d: { niveau: string; format: string }) => d.niveau === "1k" && d.format === "webp")).toMatchObject({ largeur: 1024, hauteur: 512 });
        expect((await deposer(u.a, octets, "autre-nom.png")).status).toBe(200);
        expect(Number((await pool.query("SELECT count(*)::int AS n FROM sandbox_textures")).rows[0].n)).toBe(1);
        const autre = await account("tex-lecteur");
        const lu = await autre.a.get(`/sandbox/textures/${empreinte}/original`).buffer(true).parse((res, cb) => {
          const morceaux: Buffer[] = [];
          res.on("data", (c: Buffer) => morceaux.push(c));
          res.on("end", () => cb(null, Buffer.concat(morceaux)));
        });
        expect(lu.status).toBe(200);
        expect(lu.headers["content-type"]).toBe("image/png");
        expect(Buffer.compare(lu.body as Buffer, octets)).toBe(0);
        expect((await autre.a.get(`/sandbox/textures/${empreinte}/derives/1k.webp`)).status).toBe(404);
        expect((await autre.a.get(`/sandbox/textures/${"0".repeat(64)}`)).status).toBe(404);
      });

      it("refus : type reconnu dans les octets seulement, plus de 8 192 px, nom avec chemin", async () => {
        const u = await account("tex-refus");
        expect((await deposer(u.a, Buffer.from("GIF89a pas une texture"))).status).toBe(415);
        expect((await deposer(u.a, png(9000, 100))).body).toMatchObject({ error: "image_trop_grande" });
        expect((await deposer(u.a, png(16, 16), "../x.png")).status).toBe(400);
        expect(Number((await pool.query("SELECT count(*)::int AS n FROM sandbox_textures")).rows[0].n)).toBe(0);
      });

      it("dérivés : déposés par l'auteur ou le Compute Engine, contrôlés (format, dimensions), puis servis", async () => {
        const u = await account("tex-prod");
        const r = await deposer(u.a, png(2048, 1024, 7));
        const e = r.body.texture.empreinte as string;
        const put = (c: ReturnType<typeof agent>, fichier: string, octets: Buffer, producteur = "navigateur") => c.put(`/sandbox/textures/${e}/derives/${fichier}`).set("Content-Type", "application/octet-stream").set("X-Fadi-Producteur", producteur).send(octets);
        const intrus = await account("tex-intrus");
        expect((await put(intrus.a, "1k.webp", webp(1024, 512))).status).toBe(403);
        expect((await put(u.a, "1k.webp", webp(1000, 512))).body).toMatchObject({ error: "dimensions" });
        expect((await put(u.a, "1k.webp", ktx2(1024, 512))).body).toMatchObject({ error: "format" });
        expect((await put(u.a, "4k.webp", webp(4096, 2048))).status).toBe(404);
        expect((await put(u.a, "1k.webp", webp(1024, 512), "Mon Navigateur")).status).toBe(400);
        expect((await put(u.a, "1k.webp", webp(1024, 512))).body).toEqual({ etat: "pret", deja: false });
        expect((await put(u.a, "1k.webp", webp(1024, 512))).body).toEqual({ etat: "pret", deja: true });
        const sert = await intrus.a.get(`/sandbox/textures/${e}/derives/1k.webp`);
        expect(sert.status).toBe(200);
        expect(sert.headers["content-type"]).toBe("image/webp");

        // Compute Engine : un administrateur lit les tâches en attente et dépose le KTX2.
        expect((await u.a.get("/sandbox/textures/taches")).status).toBe(403);
        const boss = await admin();
        const taches = (await boss.a.get("/sandbox/textures/taches?format=ktx2")).body.taches as { niveau: string }[];
        expect(taches.map((t) => t.niveau).sort()).toEqual(["1k", "2k", "vignette"]);
        expect(taches[0]).toMatchObject({ methode: "texture.derive", version: 1, image: e, format: "ktx2" });
        expect((await put(boss.a, "2k.ktx2", ktx2(2048, 1024), "compute-engine")).body).toEqual({ etat: "pret", deja: false });
        const etat = (await u.a.get(`/sandbox/textures/${e}`)).body.texture.derives as { niveau: string; format: string; etat: string; producteur: string | null }[];
        expect(etat.find((d) => d.niveau === "2k" && d.format === "ktx2")).toMatchObject({ etat: "pret", producteur: "compute-engine" });
        expect(etat.filter((d) => d.etat === "pret")).toHaveLength(2);
      });
    });
    describe("tables de classification de la Planche : import d'une table sourcée, recherche (F16, lot 4, 30 novembre 2026)", () => {
      const b64 = (t: string) => Buffer.from(t, "utf8").toString("base64");
      // Table d'essai (aucune table réelle) : code ; libellé ; parent.
      const FICHIER = ["code;libellé;parent", "B;Gros œuvre;", "B 2;Poteaux;B", "B 2.1;Poteau porteur;B 2", "B 2.2;Poteau non porteur;B 2", "X 9.1;Orphelin;X 9", "B 2;Encore;B"].join("\n");
      const corps = (x: Record<string, unknown> = {}) => ({ table: "Table d'essai", edition: "2026", source: "Fichier d'essai", fichier: "essai.csv", contenu: b64(FICHIER), ...x });
      const vider = async () => {
        await pool.query("DELETE FROM sandbox_classification_codes");
        await pool.query("DELETE FROM sandbox_classification_tables");
      };
      beforeEach(vider);
      afterAll(vider);

      it("réservé à l'administrateur ; la recherche exige un compte ; aucune table livrée", async () => {
        const plain = await account("cls-simple");
        expect((await plain.a.post("/admin/addons/classifications").send(corps())).status).toBe(404);
        expect((await plain.a.get("/admin/addons/classifications")).status).toBe(404);
        expect((await agent().get("/sandbox/classifications?q=B")).status).toBe(401);
        expect((await plain.a.get("/sandbox/classifications?q=B")).body).toEqual({ tables: 0, resultats: [] });
      });

      it("essai sans écriture ; import : fichier archivé avec la table, codes rangés, refus motivés, journalisé ; table figée", async () => {
        const boss = await admin();
        const essai = await boss.a.post("/admin/addons/classifications?essai=1").send(corps());
        expect(essai.status).toBe(200);
        expect(essai.body).toEqual({ codes: 4, niveaux: 3, refus: [{ ligne: 6, code: "X 9.1", motif: "parent-inconnu" }, { ligne: 7, code: "B 2", motif: "doublon" }] });
        expect(Number((await pool.query("SELECT count(*)::int AS n FROM sandbox_classification_tables")).rows[0].n)).toBe(0);

        const r = await boss.a.post("/admin/addons/classifications").send(corps());
        expect(r.status).toBe(201);
        expect(r.body.table).toMatchObject({ nom: "Table d'essai", edition: "2026", source: "Fichier d'essai", fichier: "essai.csv", codes: 4 });
        const archive = await boss.a.get(`/admin/addons/classifications/${r.body.table.id as string}`);
        expect(Buffer.from(archive.body.contenu as string, "base64").toString("utf8")).toBe(FICHIER);
        expect(await auditCount("admin.classification.imported", r.body.table.id as string)).toBe(1);
        // Une table rangée ne change plus : même nom et même édition refusés ; une autre édition est une autre table.
        expect((await boss.a.post("/admin/addons/classifications").send(corps({ table: "TABLE D'ESSAI" }))).body).toMatchObject({ error: "invalid_file", motif: "table-existante" });
        expect((await boss.a.post("/admin/addons/classifications").send(corps({ edition: "2027" }))).status).toBe(201);
        expect((await boss.a.get("/admin/addons/classifications")).body.tables.map((t: { edition: string; codes: number }) => [t.edition, t.codes])).toEqual([["2027", 4], ["2026", 4]]);

        const plain = await account("cls-lecteur");
        const lu = await plain.a.get(`/sandbox/classifications?q=${encodeURIComponent("pote")}`);
        expect(lu.status).toBe(200);
        expect(lu.body.tables).toBe(2);
        expect(lu.body.resultats.filter((x: { edition: string }) => x.edition === "2026")).toEqual([
          { table: "Table d'essai", edition: "2026", source: "Fichier d'essai", code: "B 2", libelle: "Poteaux", niveau: 2 },
          { table: "Table d'essai", edition: "2026", source: "Fichier d'essai", code: "B 2.1", libelle: "Poteau porteur", niveau: 3 },
          { table: "Table d'essai", edition: "2026", source: "Fichier d'essai", code: "B 2.2", libelle: "Poteau non porteur", niveau: 3 },
        ]);
        // Par code : ceux qui commencent par le texte d'abord.
        expect((await plain.a.get("/sandbox/classifications?q=b%202.2")).body.resultats.map((x: { code: string }) => x.code)).toEqual(["B 2.2", "B 2.2"]);
        expect((await plain.a.get(`/sandbox/classifications?q=${"x".repeat(101)}`)).status).toBe(400);
      });

      it("fichier illisible, sans code ou entête manquant : 400 avec son motif ; rien n'est écrit", async () => {
        const boss = await admin();
        expect((await boss.a.post("/admin/addons/classifications").send(corps({ contenu: b64("") }))).body).toMatchObject({ error: "invalid_file", motif: "vide" });
        expect((await boss.a.post("/admin/addons/classifications").send(corps({ contenu: b64("nom;couleur") }))).body).toMatchObject({ error: "invalid_file", motif: "en-tete" });
        expect((await boss.a.post("/admin/addons/classifications").send(corps({ contenu: b64("code;libelle\n;x") }))).body).toMatchObject({ error: "invalid_file", motif: "aucun-code" });
        expect((await boss.a.post("/admin/addons/classifications").send(corps({ source: " " }))).status).toBe(400);
        expect((await boss.a.post("/admin/addons/classifications").send(corps({ fichier: "../a.csv" }))).status).toBe(400);
        expect(Number((await pool.query("SELECT count(*)::int AS n FROM sandbox_classification_tables")).rows[0].n)).toBe(0);
      });
    });
  });

  describe("10. revue Multi-Arena du module comptes (26 novembre 2026)", () => {
    const agentTokens = async (id: string) => (await pool.query("SELECT count(*)::int AS n FROM studio_agent_tokens WHERE user_id = $1 AND revoked_at IS NULL", [id])).rows[0].n as number;
    async function projetAvecJeton(acct: Account) {
      const pid = (await acct.a.post("/projects").send({ code: `AG.${n}`, name: "Agents" })).body.id as string;
      const refus = await acct.a.post(`/projects/${pid}/studio/agents/jetons`).send({ nom: "Agent", motDePasse: "pas-le-bon-mot-de-passe" });
      expect(refus.status).toBe(403);
      expect(refus.body.error).toBe("invalid_password");
      expect((await acct.a.post(`/projects/${pid}/studio/agents/jetons`).send({ nom: "Agent" })).status).toBe(400);
      const ok = await acct.a.post(`/projects/${pid}/studio/agents/jetons`).send({ nom: "Agent", motDePasse: PASSWORD });
      expect(ok.status).toBe(201);
      expect(await agentTokens(acct.id)).toBe(1);
      return ok.body.jeton as string;
    }

    it("accès support : un administrateur sans double authentification n'est ni proposé ni accordé ; une session sans preuve ne lit rien", async () => {
      const owner = await account("arena-proprio");
      const pid = (await owner.a.post("/projects").send({ code: "AR.1", name: "Support" })).body.id as string;
      const sansMfa = await account("arena-admin-sans");
      await promoteInDb(sansMfa.id);
      const avecMfa = await account("arena-admin-avec");
      await enableMfa(avecMfa, avecMfa.a);
      await promoteInDb(avecMfa.id);
      const liste = await owner.a.get(`/projects/${pid}/support-grants`);
      const proposes = (liste.body.admins as { id: string }[]).map((a) => a.id);
      expect(proposes).toContain(avecMfa.id);
      expect(proposes).not.toContain(sansMfa.id);
      const refus = await owner.a.post(`/projects/${pid}/support-grants`).send({ adminId: sansMfa.id, hours: 1, purpose: "Diagnostic" });
      expect(refus.status).toBe(422);
      expect(refus.body.error).toBe("admin_without_mfa");
      // Un accès accordé en base à un administrateur sans TOTP (état antérieur) n'ouvre rien.
      await pool.query("INSERT INTO project_support_grants (id, project_id, admin_id, granted_by, purpose, granted_at, expires_at) VALUES ($1, $2, $3, $4, 'ancien', now(), now() + interval '1 hour')", [`sg_arena_${n}`, pid, sansMfa.id, owner.id]);
      expect((await sansMfa.a.get(`/projects/${pid}`)).status).toBe(404);
      // Administrateur avec TOTP : la session prouvée lit ; une session sans preuve (héritée) est refusée.
      expect((await owner.a.post(`/projects/${pid}/support-grants`).send({ adminId: avecMfa.id, hours: 1, purpose: "Diagnostic" })).status).toBe(201);
      expect((await avecMfa.a.get(`/projects/${pid}`)).status).toBe(200);
      await pool.query("UPDATE sessions SET mfa_verified_at = NULL WHERE user_id = $1", [avecMfa.id]);
      const sansPreuve = await avecMfa.a.get(`/projects/${pid}`);
      expect(sansPreuve.status).toBe(403);
      expect(sansPreuve.body.error).toBe("mfa_session_required");
    });

    it("code TOTP : chaque code faux compte sur le compte, le bon mot de passe ne remet pas le compteur à zéro, le compte se verrouille", async () => {
      const acct = await account("arena-totp");
      await enableMfa(acct, acct.a);
      for (let i = 0; i < 4; i++) {
        const { c, r } = await passwordLogin(acct);
        expect(r.status).toBe(202);
        expect((await c.post("/auth/login/mfa").send({ code: "000000" })).status).toBe(401);
      }
      expect((await pool.query("SELECT failed_login_count FROM users WHERE id = $1", [acct.id])).rows[0].failed_login_count).toBe(4);
      const { c, r } = await passwordLogin(acct);
      expect(r.status).toBe(202);
      expect((await c.post("/auth/login/mfa").send({ code: "000000" })).status).toBe(401);
      const etat = (await pool.query("SELECT failed_login_count, locked_until FROM users WHERE id = $1", [acct.id])).rows[0];
      expect(etat.failed_login_count).toBe(5);
      expect(new Date(etat.locked_until).getTime()).toBeGreaterThan(Date.now());
      // Étape en cours close, et un bon code n'ouvre plus rien tant que le compte est verrouillé.
      expect((await c.post("/auth/login/mfa").send({ code: await nextCode(acct) })).body.error).toBe("mfa_session_expired");
      expect((await passwordLogin(acct)).r.status).toBe(401);
      expect(await auditCount("auth.login.locked", acct.id)).toBeGreaterThanOrEqual(1);
      // Après le verrouillage, un bon code remet le compteur à zéro.
      await pool.query("UPDATE users SET locked_until = NULL WHERE id = $1", [acct.id]);
      await mfaLogin(acct);
      expect((await pool.query("SELECT failed_login_count FROM users WHERE id = $1", [acct.id])).rows[0].failed_login_count).toBe(0);
    });

    it("activation du TOTP : le mot de passe est redemandé", async () => {
      const acct = await account("arena-enable");
      const setup = await acct.a.post("/auth/me/mfa/setup");
      acct.secret = setup.body.secret;
      expect((await acct.a.post("/auth/me/mfa/enable").send({ code: await nextCode(acct) })).status).toBe(400);
      const faux = await acct.a.post("/auth/me/mfa/enable").send({ password: "pas-le-bon-mot-de-passe", code: await nextCode(acct) });
      expect(faux.status).toBe(403);
      expect(faux.body.error).toBe("invalid_password");
      expect((await pool.query("SELECT totp_enabled_at FROM users WHERE id = $1", [acct.id])).rows[0].totp_enabled_at).toBeNull();
      expect((await acct.a.post("/auth/me/mfa/enable").send({ password: PASSWORD, code: await nextCode(acct) })).status).toBe(200);
    });

    it("jetons d'agent de Studio : mot de passe à la création, révoqués au changement ou à la réinitialisation du mot de passe, à la suspension et à la suppression", async () => {
      // Changement du mot de passe.
      const a = await account("arena-jeton-a");
      const jeton = await projetAvecJeton(a);
      expect((await a.a.post("/auth/me/password").send({ currentPassword: PASSWORD, newPassword: "une-autre-phrase-solide" })).status).toBe(200);
      expect(await agentTokens(a.id)).toBe(0);
      expect((await request(app).post("/mcp/studio").set("Authorization", `Bearer ${jeton}`).send({ jsonrpc: "2.0", id: 1, method: "tools/list" })).status).toBe(401);
      // Réinitialisation par lien.
      const b = await account("arena-jeton-b");
      await projetAvecJeton(b);
      const brut = `arena-reset-${n}-${randomBytes(8).toString("hex")}`;
      const { createHash } = await import("node:crypto");
      await pool.query("INSERT INTO auth.account_tokens (id, user_id, purpose, token_hash, expires_at) VALUES ($1, $2, 'reset_password', $3, now() + interval '1 hour')", [`tok_arena_${n}`, b.id, createHash("sha256").update(brut).digest("hex")]);
      expect((await request(app).post("/auth/reset-password").send({ token: brut, password: "une-autre-phrase-solide" })).status).toBe(200);
      expect(await agentTokens(b.id)).toBe(0);
      // Suppression programmée.
      const c = await account("arena-jeton-c");
      await projetAvecJeton(c);
      expect((await c.a.delete("/auth/me").send({ password: PASSWORD, confirm: "SUPPRIMER" })).status).toBeLessThan(300);
      expect(await agentTokens(c.id)).toBe(0);
      // Suspension par l'administration.
      const d = await account("arena-jeton-d");
      await projetAvecJeton(d);
      const boss = await account("arena-jeton-admin");
      await enableMfa(boss, boss.a);
      await promoteInDb(boss.id);
      expect((await boss.a.post(`/admin/users/${d.id}/suspend`).send({ reason: "Recette" })).status).toBeLessThan(300);
      expect(await agentTokens(d.id)).toBe(0);
    });

    it("inscription : une adresse connue répond comme une adresse nouvelle, sans mot de passe ni hachage (UM-33)", async () => {
      // L'inscription par lien (Issue #425) remplace l'égalisation du hachage : aucune des deux branches ne hache plus.
      const known = await account("arena-connu");
      const connu = await request(app).post("/auth/register").send({ email: known.email });
      const nouveau = await request(app).post("/auth/register").send({ email: "arena-nouveau@example.com" });
      expect([connu.status, nouveau.status]).toEqual([202, 202]);
      expect(connu.body).toEqual(nouveau.body);
    });
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Règles communes de collaboration — écarts graves E1, E2, E3 (cadrage PR #273, demande du maître d'ouvrage du
// 2026-10-24) : audience à l'intérieur d'un projet, export explicite du lecteur, journal des changements d'accès.
// ---------------------------------------------------------------------------------------------------------------------
describe("règles communes — E1 audience, E2 export du lecteur, E3 journal des accès", () => {
  type Who = { a: ReturnType<typeof agent>; id: string };
  async function who(email: string): Promise<Who> {
    const a = await registerAndLogin(email);
    return { a, id: (await a.get("/auth/me")).body.id as string };
  }
  // Journal du partage (E3). Les entrées `participation.*` de l'arrivée par invitation acceptée (phase 3 : fiche créée à
  // l'envoi, activation à l'acceptation) sont contrôlées par le bloc « Invitations acceptées » et laissées de côté ici.
  const auditOf = async (projectId: string) =>
    ((await pool.query("SELECT actor_id, action, metadata FROM admin.audit_log WHERE target_type = 'project' AND target_id = $1 ORDER BY id", [projectId])).rows as { actor_id: string; action: string; metadata: Record<string, unknown> }[])
      .filter((e) => !e.action.startsWith("participation."));
  async function team() {
    const owner = await who("cr-owner@example.com");
    const editor = await who("cr-editor@example.com");
    const reader = await who("cr-reader@example.com");
    const stranger = await who("cr-stranger@example.com");
    const created = await owner.a.post("/projects").send({ code: "CR.1", name: "Règles communes" });
    expect(created.status).toBe(201);
    const pid = created.body.id as string;
    expect((await partager(owner.a, pid, "cr-editor@example.com", "editeur")).status).toBe(201);
    expect((await partager(owner.a, pid, "cr-reader@example.com", "lecteur")).status).toBe(201);
    return { owner, editor, reader, stranger, pid };
  }

  it("E3 : ajout, changement de rôle et d'export, retrait, départ et transfert écrivent chacun leur entrée, sans adresse", async () => {
    const { owner, editor, reader, pid } = await team();
    let log = await auditOf(pid);
    expect(log.map((e) => e.action)).toEqual(["project.member.added", "project.member.added"]);
    // Phase 3 : l'ajout est écrit à l'acceptation, par le compte qui accepte, voie « invitation ».
    expect(log[1]).toMatchObject({ actor_id: reader.id, metadata: { memberId: reader.id, role: "lecteur", canExport: false, via: "invitation" } });
    // Même rôle redemandé à un membre : rôle changé directement (200), sans invitation ; rien ne change, rien n'est journalisé.
    expect((await partager(owner.a, pid, "cr-reader@example.com", "lecteur")).status).toBe(200);
    expect(await auditOf(pid)).toHaveLength(2);
    // Changement de rôle par le partage (ligne existante), puis par PATCH.
    expect((await partager(owner.a, pid, "cr-reader@example.com", "editeur")).body).toMatchObject({ role: "editeur", canExport: true });
    expect((await owner.a.patch(`/projects/${pid}/members/${reader.id}`).send({ role: "lecteur" })).body).toMatchObject({ role: "lecteur", canExport: false });
    log = await auditOf(pid);
    expect(log.slice(2).map((e) => [e.action, e.metadata])).toEqual([
      ["project.member.role_changed", { memberId: reader.id, roleBefore: "lecteur", roleAfter: "editeur", canExportBefore: false, canExportAfter: true }],
      ["project.member.role_changed", { memberId: reader.id, roleBefore: "editeur", roleAfter: "lecteur", canExportBefore: true, canExportAfter: false }],
    ]);
    // Export accordé puis retiré : une entrée chacun ; un éditeur n'a pas de droit d'export à régler (422, rien d'écrit).
    expect((await owner.a.patch(`/projects/${pid}/members/${reader.id}`).send({ canExport: true })).body).toMatchObject({ canExport: true });
    expect((await owner.a.patch(`/projects/${pid}/members/${reader.id}`).send({ canExport: false })).body).toMatchObject({ canExport: false });
    expect((await owner.a.patch(`/projects/${pid}/members/${editor.id}`).send({ canExport: false })).status).toBe(422);
    expect((await owner.a.patch(`/projects/${pid}/members/${editor.id}`).send({})).status).toBe(400);
    expect((await editor.a.patch(`/projects/${pid}/members/${reader.id}`).send({ canExport: true })).status).toBe(403);
    log = await auditOf(pid);
    expect(log.slice(4).map((e) => [e.action, e.metadata])).toEqual([
      ["project.member.export_changed", { memberId: reader.id, role: "lecteur", canExportBefore: false, canExportAfter: true }],
      ["project.member.export_changed", { memberId: reader.id, role: "lecteur", canExportBefore: true, canExportAfter: false }],
    ]);
    // Départ du lecteur, transfert à l'éditeur, retrait de l'ancien propriétaire (devenu éditeur) par le nouveau.
    expect((await reader.a.delete(`/projects/${pid}/members/${reader.id}`)).status).toBe(204);
    expect((await owner.a.post(`/projects/${pid}/members/${editor.id}/propriete`)).status).toBe(200);
    expect((await editor.a.delete(`/projects/${pid}/members/${owner.id}`)).status).toBe(204);
    log = await auditOf(pid);
    expect(log.slice(6).map((e) => [e.action, e.actor_id, e.metadata])).toEqual([
      ["project.member.left", reader.id, { memberId: reader.id, roleBefore: "lecteur", canExportBefore: false, releasedEditingLock: false, releasedFineLocks: 0 }],
      ["project.ownership.transferred", owner.id, { memberId: editor.id, fromOwnerId: owner.id, toOwnerId: editor.id, roleBefore: "editeur", roleAfter: "proprietaire", previousOwnerRoleAfter: "editeur" }],
      ["project.member.removed", editor.id, { memberId: owner.id, roleBefore: "editeur", canExportBefore: true, releasedEditingLock: false, releasedFineLocks: 0 }],
    ]);
    // Jamais d'adresse dans le journal.
    expect(JSON.stringify(log)).not.toContain("@example.com");
    // Un retrait refusé (inconnu) n'écrit rien.
    expect((await editor.a.delete(`/projects/${pid}/members/${reader.id}`)).status).toBe(404);
    expect(await auditOf(pid)).toHaveLength(9);
  });

  it("E2 : un nouveau lecteur n'exporte pas ; le propriétaire le lui accorde ; un lecteur antérieur (export NULL ou TRUE) le garde", async () => {
    const { owner, editor, reader, pid } = await team();
    const upload = await owner.a.post(`/projects/${pid}/steps/2/files`).set("X-File-Name", "note.txt").set("Content-Type", "text/plain").send("abc");
    expect(upload.status).toBe(201);
    const exports = [`/projects/${pid}/archive`, `/projects/${pid}/steps/2/files/${upload.body.file.id}`];
    for (const url of exports) {
      const r = await reader.a.get(url);
      expect([url, r.status, r.body.error]).toEqual([url, 403, "forbidden"]);
      expect((await editor.a.get(url)).status).toBe(200);
      expect((await owner.a.get(url)).status).toBe(200);
    }
    expect((await reader.a.post(`/projects/${pid}/copies`).send({})).status).toBe(403);
    expect((await reader.a.get(`/projects/${pid}`)).body).toMatchObject({ role: "lecteur", canExport: false });
    expect((await reader.a.get(`/projects/${pid}/collaboration`)).body.access).toMatchObject({ role: "lecteur", canExport: false });
    expect((await owner.a.get(`/projects/${pid}/members`)).body.members.find((m: { userId: string }) => m.userId === reader.id)).toMatchObject({ role: "lecteur", canExport: false });
    expect((await owner.a.patch(`/projects/${pid}/members/${reader.id}`).send({ canExport: true })).status).toBe(200);
    for (const url of exports) expect((await reader.a.get(url)).status).toBe(200);
    expect((await reader.a.post(`/projects/${pid}/copies`).send({})).status).toBe(201);
    // Lignes antérieures à la règle : la migration leur a donné TRUE (une ligne restaurée d'une archive antérieure, NULL,
    // vaut TRUE : `shareExportFlag`) ; depuis le lot OP-PONT l'export accordé est porté par la participation.
    await exportAccordeEnBase(pid, reader.id, true);
    expect((await reader.a.get(`/projects/${pid}/archive`)).status).toBe(200);
    expect((await reader.a.get(`/projects/${pid}`)).body.canExport).toBe(true);
    await exportAccordeEnBase(pid, reader.id, false);
    expect((await reader.a.get(`/projects/${pid}/archive`)).status).toBe(403);
  });

  it("E2 : migration additive — les lecteurs existants reçoivent TRUE, une nouvelle ligne FALSE", async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("CREATE TEMP TABLE pm_migration (user_id text, role text)");
      await client.query("INSERT INTO pm_migration VALUES ('ancien', 'lecteur')");
      // Les deux instructions d'init.sql, telles quelles.
      await client.query("ALTER TABLE pm_migration ADD COLUMN IF NOT EXISTS can_export boolean DEFAULT true");
      await client.query("ALTER TABLE pm_migration ALTER COLUMN can_export SET DEFAULT false");
      await client.query("INSERT INTO pm_migration (user_id, role) VALUES ('nouveau', 'lecteur')");
      // Rejouées (migration idempotente) : rien ne change.
      await client.query("ALTER TABLE pm_migration ADD COLUMN IF NOT EXISTS can_export boolean DEFAULT true");
      await client.query("ALTER TABLE pm_migration ALTER COLUMN can_export SET DEFAULT false");
      const rows = (await client.query("SELECT user_id, can_export FROM pm_migration ORDER BY user_id")).rows;
      expect(rows).toEqual([{ user_id: "ancien", can_export: true }, { user_id: "nouveau", can_export: false }]);
      const sqlText = readFileSync(new URL("./db/init.sql", import.meta.url), "utf8");
      expect(sqlText).toContain("ALTER TABLE project_members ADD COLUMN IF NOT EXISTS can_export boolean DEFAULT true;\nALTER TABLE project_members ALTER COLUMN can_export SET DEFAULT false;");
      // Lot OP-PONT : la table est devenue une vue de compatibilité ; un nouveau partage n'exporte pas (participation).
      expect((await client.query("SELECT relkind FROM pg_class WHERE relname = 'project_members' AND relnamespace = 'public'::regnamespace")).rows[0].relkind).toBe("v");
      const def = (await client.query("SELECT column_default FROM information_schema.columns WHERE table_name = 'project_participations' AND column_name = 'can_export'")).rows[0];
      expect(def.column_default).toBe("false");
      const aud = (await client.query("SELECT table_name, column_default FROM information_schema.columns WHERE column_name = 'audience' AND table_name IN ('project_comments', 'studio_comments') ORDER BY table_name")).rows;
      expect(aud).toEqual([{ table_name: "project_comments", column_default: "'equipe'::text" }, { table_name: "studio_comments", column_default: "'equipe'::text" }]);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });

  it("E1 : commentaires du projet — l'équipe par défaut, invisible au lecteur sur chaque route ; « Visible par les lecteurs » ; changement journalisé", async () => {
    const { owner, editor, reader, pid } = await team();
    const base = `/projects/${pid}/collaboration/comments`;
    const interne = await owner.a.post(base).send({ body: "Note interne : marge à négocier.", stepNumber: 3 });
    expect(interne.body).toMatchObject({ audience: "equipe" });
    const ouvert = await owner.a.post(base).send({ body: "Question pour tous : date de visite ?", audience: "projet" });
    expect(ouvert.body).toMatchObject({ audience: "projet" });
    // Lecteur : listes, fil d'une étape, vue Collaboration, journal et historique sans la note interne.
    const lus = (await reader.a.get(base)).body.map((c: { id: string }) => c.id);
    expect(lus).toEqual([ouvert.body.id]);
    expect((await reader.a.get(`${base}?step=3`)).body).toEqual([]);
    const collab = (await reader.a.get(`/projects/${pid}/collaboration`)).body;
    expect(collab.comments.map((c: { id: string }) => c.id)).toEqual([ouvert.body.id]);
    expect(JSON.stringify(collab.journal)).not.toContain("marge à négocier");
    expect(JSON.stringify((await reader.a.get(`/projects/${pid}/history`)).body)).not.toContain("marge à négocier");
    expect(JSON.stringify((await editor.a.get(`/projects/${pid}/history`)).body)).toContain("marge à négocier");
    // Ni réponse, ni changement, ni suppression : le fil n'existe pas pour lui (404).
    expect((await reader.a.post(base).send({ body: "Je réponds", parentId: interne.body.id })).status).toBe(404);
    expect((await reader.a.patch(`${base}/${interne.body.id}`).send({ audience: "projet" })).status).toBe(404);
    expect((await reader.a.delete(`${base}/${interne.body.id}`)).status).toBe(404);
    // Éditeur : lit tout ; notifications — l'éditeur reçoit les deux, le lecteur jamais la note interne ni son extrait.
    expect((await editor.a.get(base)).body).toHaveLength(2);
    const notesEditeur = (await editor.a.get("/notifications")).body.items.filter((n: { kind: string }) => n.kind === "commentaire");
    expect(notesEditeur).toHaveLength(2);
    const notesLecteur = (await reader.a.get("/notifications")).body.items;
    expect(notesLecteur.filter((n: { kind: string }) => n.kind === "commentaire").map((n: { id: string }) => n.id)).toEqual([`commentaire:${ouvert.body.id}`]);
    expect(JSON.stringify(notesLecteur)).not.toContain("marge à négocier");
    // Un lecteur écrit pour tout le projet ; il ne peut pas viser l'équipe. Une réponse suit son fil.
    expect((await reader.a.post(base).send({ body: "Vu." })).body).toMatchObject({ audience: "projet" });
    expect((await reader.a.post(base).send({ body: "Secret", audience: "equipe" })).body).toMatchObject({ error: "audience_interdite" });
    expect((await editor.a.post(base).send({ body: "Réponse", parentId: interne.body.id })).body).toMatchObject({ audience: "equipe", parentId: interne.body.id });
    expect((await editor.a.post(base).send({ body: "Réponse publique", parentId: interne.body.id, audience: "projet" })).body).toMatchObject({ error: "audience_du_fil" });
    // Changement d'audience : ni par un éditeur non auteur (403), ni sur une réponse (422) ; par le propriétaire, journalisé, réponses comprises.
    expect((await editor.a.patch(`${base}/${interne.body.id}`).send({ audience: "projet" })).status).toBe(403);
    const reponse = (await editor.a.get(base)).body.find((c: { parentId: string | null }) => c.parentId === interne.body.id);
    expect((await editor.a.patch(`${base}/${reponse.id}`).send({ audience: "projet" })).status).toBe(422);
    expect((await owner.a.patch(`${base}/${interne.body.id}`).send({ audience: "projet" })).body).toMatchObject({ id: interne.body.id, audience: "projet" });
    expect((await reader.a.get(base)).body.map((c: { id: string }) => c.id)).toEqual(expect.arrayContaining([interne.body.id, reponse.id]));
    const log = (await auditOf(pid)).filter((e) => e.action === "comment.audience_changed");
    expect(log).toEqual([{ actor_id: owner.id, action: "comment.audience_changed", metadata: { commentId: interne.body.id, module: "collaboration", audienceBefore: "equipe", audienceAfter: "projet", replies: 1 } }]);
    // Le lecteur répond dans ce fil : le réserver à nouveau à l'équipe lui retirerait son texte (409).
    expect((await reader.a.post(base).send({ body: "Merci", parentId: interne.body.id })).status).toBe(201);
    expect((await owner.a.patch(`${base}/${interne.body.id}`).send({ audience: "equipe" })).body).toMatchObject({ error: "audience_lecteur_dans_le_fil" });
  });

  it("E1 : fils Studio — commentaires, observations, passages, notifications et archive exportée suivent l'audience", async () => {
    const { owner, editor, reader, pid } = await team();
    const created = await owner.a.post(`/projects/${pid}/studio/studies`).send({ name: "Étude audience" });
    expect(created.status).toBe(201);
    const vp = `/projects/${pid}/studio/studies/${created.body.study.id}/variants/${created.body.variant.id}`;
    const interne = await owner.a.post(`${vp}/comments`).send({ body: "Interne : reprendre le mur" });
    expect(interne.body).toMatchObject({ audience: "equipe" });
    const ouvert = await owner.a.post(`${vp}/comments`).send({ body: "Pour tous : façade validée", audience: "projet" });
    const obs = await owner.a.post(`${vp}/observations`).send({ body: "Observation interne", responsableId: editor.id });
    expect(obs.status).toBe(201);
    const ids = (r: { body: { comments: { id: string }[] } }) => r.body.comments.map((c) => c.id);
    expect(ids(await reader.a.get(`${vp}/comments`))).toEqual([ouvert.body.id]);
    expect(ids(await editor.a.get(`${vp}/comments`))).toEqual([interne.body.id, ouvert.body.id, obs.body.id]);
    expect((await reader.a.get(`${vp}/observations`)).body.observations).toEqual([]);
    expect((await reader.a.get(`${vp}/observations/${obs.body.id}`)).status).toBe(404);
    expect((await reader.a.post(`${vp}/comments`).send({ body: "réponse", parentId: interne.body.id })).status).toBe(404);
    expect((await reader.a.post(`${vp}/comments/${obs.body.id}/observation/transitions`).send({ action: "corriger" })).status).toBe(404);
    expect((await reader.a.patch(`${vp}/comments/${interne.body.id}`).send({ audience: "projet" })).status).toBe(404);
    expect((await editor.a.get(`${vp}/observations/${obs.body.id}`)).status).toBe(200);
    // Notifications : l'éditeur reçoit les commentaires du propriétaire ; le lecteur seulement celui ouvert à tous.
    const studioNotes = async (w: Who) => (await w.a.get("/notifications")).body.items.filter((n: { kind: string }) => n.kind === "commentaire-studio").map((n: { id: string }) => n.id);
    expect(await studioNotes(editor)).toEqual(expect.arrayContaining([`commentaire-studio:${interne.body.id}`, `commentaire-studio:${ouvert.body.id}`, `commentaire-studio:${obs.body.id}`]));
    expect(await studioNotes(reader)).toEqual([`commentaire-studio:${ouvert.body.id}`]);
    // Archive exportée par le lecteur (export accordé) : sans les fils de l'équipe ; celle du propriétaire complète.
    await owner.a.patch(`/projects/${pid}/members/${reader.id}`).send({ canExport: true });
    const tablesOf = async (w: Who) => (await w.a.get(`/projects/${pid}/archive`)).body.studio.tables as Record<string, { id?: string; comment_id?: string }[]>;
    const lecteurArchive = await tablesOf(reader);
    expect(lecteurArchive.studio_comments!.map((c) => c.id)).toEqual([ouvert.body.id]);
    expect(lecteurArchive.studio_observations).toEqual([]);
    expect((await tablesOf(owner)).studio_comments).toHaveLength(3);
    // Un lecteur écrit pour tout le projet ; l'audience d'un fil change par son auteur ou le propriétaire, journalisée.
    expect((await reader.a.post(`${vp}/comments`).send({ body: "Vu" })).body).toMatchObject({ audience: "projet" });
    expect((await reader.a.post(`${vp}/comments`).send({ body: "x", audience: "equipe" })).body).toMatchObject({ error: "audience_interdite" });
    expect((await editor.a.patch(`${vp}/comments/${interne.body.id}`).send({ audience: "projet" })).status).toBe(403);
    expect((await owner.a.patch(`${vp}/comments/${obs.body.id}`).send({ audience: "projet" })).body).toMatchObject({ id: obs.body.id, audience: "projet" });
    expect((await reader.a.get(`${vp}/observations/${obs.body.id}`)).status).toBe(200);
    expect((await auditOf(pid)).filter((e) => e.action === "comment.audience_changed").map((e) => e.metadata)).toEqual([
      { commentId: obs.body.id, module: "studio", variantId: created.body.variant.id, audienceBefore: "equipe", audienceAfter: "projet", replies: 0 },
    ]);
  });
});

describe("Équipe et participants — bascule de l'accès sur les participations (Issue #262, phase 2)", () => {
  const meId = async (a: ReturnType<typeof agent>) => (await a.get("/auth/me")).body.id as string;
  /** Accès lu de la seule source (vue SQL) pour ce compte et ce projet. */
  const effective = async (pid: string, userId: string) =>
    (await pool.query("SELECT role, can_export, can_approve, can_publish FROM project_effective_access WHERE project_id = $1 AND user_id = $2", [pid, userId])).rows[0] ?? null;
  const participationOf = async (pid: string, userId: string) =>
    (await pool.query("SELECT pp.id FROM project_participations pp JOIN people pe ON pe.id = pp.person_id WHERE pp.project_id = $1 AND pe.user_id = $2 AND pp.status <> 'terminee'", [pid, userId])).rows[0]?.id as string;

  it("aucune perte d'accès des membres existants ; un contact sans compte n'a aucun droit", async () => {
    const owner = await registerAndLogin("op2-owner@example.com");
    const editor = await registerAndLogin("op2-editor@example.com");
    const reader = await registerAndLogin("op2-reader@example.com");
    const legacy = await registerAndLogin("op2-legacy@example.com");
    const pid = (await owner.post("/projects").send({ code: "P.OP2", name: "Bascule" })).body.id as string;
    await partager(owner, pid, "op2-editor@example.com", "editeur");
    await partager(owner, pid, "op2-reader@example.com", "lecteur");
    await partager(owner, pid, "op2-legacy@example.com", "lecteur");
    // Lecteur antérieur à l'écart E2 (NULL d'archive = TRUE) : l'export est conservé à travers la participation.
    await exportAccordeEnBase(pid, await meId(legacy), true);
    expect(await effective(pid, await meId(owner))).toEqual({ role: "proprietaire", can_export: true, can_approve: true, can_publish: true });
    expect(await effective(pid, await meId(editor))).toEqual({ role: "editeur", can_export: true, can_approve: false, can_publish: false });
    expect(await effective(pid, await meId(reader))).toEqual({ role: "lecteur", can_export: false, can_approve: false, can_publish: false });
    expect(await effective(pid, await meId(legacy))).toEqual({ role: "lecteur", can_export: true, can_approve: false, can_publish: false });
    expect((await editor.get(`/projects/${pid}`)).body).toMatchObject({ role: "editeur" });
    expect((await reader.get(`/projects/${pid}`)).body).toMatchObject({ role: "lecteur" });
    expect((await reader.get(`/projects/${pid}/archive`)).status).toBe(403);
    expect((await legacy.get(`/projects/${pid}/archive`)).status).toBe(200);
    // Contact sans compte : statut `contact`, aucune ligne d'accès, aucun rôle attribuable.
    const contact = await owner.post(`/projects/${pid}/participants/contacts`).send({ kind: "personne", displayName: "Contact sans compte", workEmail: "contact-op2@example.com" });
    expect(contact.status).toBe(201);
    expect(contact.body).toMatchObject({ status: "contact" });
    expect((await pool.query("SELECT count(*)::int AS n FROM project_effective_access WHERE project_id = $1", [pid])).rows[0].n).toBe(4);
    expect((await owner.post(`/projects/${pid}/participants/${contact.body.id}/roles`).send({ role: "concepteur" })).status).toBe(422);
    // Même un rôle inscrit directement en base ne donne rien à un contact sans compte.
    await pool.query("INSERT INTO project_role_assignments (id, participation_id, role, origin) VALUES ('pra_op2_contact', $1, 'concepteur', 'attribution')", [contact.body.id]);
    expect((await pool.query("SELECT count(*)::int AS n FROM project_effective_access WHERE project_id = $1", [pid])).rows[0].n).toBe(4);
    // Coordonnées : visibles du propriétaire, masquées pour un lecteur (OP-D9).
    const seen = (await reader.get(`/projects/${pid}/participants`)).body.participants.find((p: { id: string }) => p.id === contact.body.id);
    expect(seen.person).toMatchObject({ displayName: "Contact sans compte", workEmail: null, workPhone: null });
    expect((await owner.get(`/projects/${pid}/participants`)).body.participants.find((p: { id: string }) => p.id === contact.body.id).person.workEmail).toBe("contact-op2@example.com");
  });

  it("suspendre ou terminer retire l'accès à la requête suivante ; une participation active sans rôle de projet ne donne rien", async () => {
    const owner = await registerAndLogin("op2b-owner@example.com");
    const reader = await registerAndLogin("op2b-reader@example.com");
    const editor = await registerAndLogin("op2b-editor@example.com");
    const pid = (await owner.post("/projects").send({ code: "P.OP2B", name: "Fin" })).body.id as string;
    await partager(owner, pid, "op2b-reader@example.com", "lecteur");
    await partager(owner, pid, "op2b-editor@example.com", "editeur");
    const readerId = await meId(reader), editorId = await meId(editor);
    const rp = await participationOf(pid, readerId);
    expect((await reader.get(`/projects/${pid}`)).status).toBe(200);
    expect((await owner.post(`/projects/${pid}/participants/${rp}/status`).send({ change: "suspendre" })).body).toMatchObject({ status: "suspendue" });
    expect((await reader.get(`/projects/${pid}`)).status).toBe(404);
    expect((await reader.get("/projects")).body.some((p: { id: string }) => p.id === pid)).toBe(false);
    // Le partage reste listé (vue `project_members`) : un changement de partage ne réactive pas la participation.
    await owner.patch(`/projects/${pid}/members/${readerId}`).send({ role: "editeur" });
    expect((await reader.get(`/projects/${pid}`)).status).toBe(404);
    expect((await owner.post(`/projects/${pid}/participants/${rp}/status`).send({ change: "reactiver" })).body).toMatchObject({ status: "active" });
    expect((await reader.get(`/projects/${pid}`)).body).toMatchObject({ role: "editeur" });
    // Participation active sans aucun rôle de portée projet (« revue seule ») : aucun accès.
    await pool.query("DELETE FROM project_role_assignments WHERE participation_id = $1", [rp]);
    expect(await effective(pid, readerId)).toBeNull();
    expect((await reader.get(`/projects/${pid}`)).status).toBe(404);
    // Un rôle de portée plus étroite ne donne rien non plus ; Approbateur de portée projet : lecture et approbation.
    // (portées étroites : l'élément désigné doit exister dans le projet — une étude inconnue est refusée, 422)
    expect((await owner.post(`/projects/${pid}/participants/${rp}/roles`).send({ role: "relecteur", scopeType: "etude", scopeId: "etude-x" })).status).toBe(422);
    const etudeX = (await owner.post(`/projects/${pid}/studio/studies`).send({ name: "Étude X" })).body.study.id as string;
    expect((await owner.post(`/projects/${pid}/participants/${rp}/roles`).send({ role: "relecteur", scopeType: "etude", scopeId: etudeX })).status).toBe(201);
    expect(await effective(pid, readerId)).toBeNull();
    expect((await owner.post(`/projects/${pid}/participants/${rp}/roles`).send({ role: "approbateur", scopeType: "projet" })).status).toBe(201);
    expect(await effective(pid, readerId)).toEqual({ role: "lecteur", can_export: false, can_approve: true, can_publish: false });
    // Fin : accès et ligne de partage retirés, participation terminée et datée ; un retour ne restaure rien.
    const ep = await participationOf(pid, editorId);
    const impact = (await owner.get(`/projects/${pid}/participants/${ep}/impact?change=terminer`)).body;
    expect(impact).toMatchObject({ accessWithdrawn: true, access: { role: "editeur" } });
    expect((await owner.post(`/projects/${pid}/participants/${ep}/status`).send({ change: "terminer" })).body).toMatchObject({ status: "terminee" });
    expect((await editor.get(`/projects/${pid}`)).status).toBe(404);
    expect((await pool.query("SELECT count(*)::int AS n FROM project_members WHERE project_id = $1 AND user_id = $2", [pid, editorId])).rows[0].n).toBe(0);
    expect((await pool.query("SELECT status, ends_on IS NOT NULL AS dated FROM project_participations WHERE id = $1", [ep])).rows[0]).toEqual({ status: "terminee", dated: true });
    const back = await owner.post(`/projects/${pid}/participants/${ep}/return`);
    expect(back.body).toMatchObject({ status: "contact" });
    expect((await editor.get(`/projects/${pid}`)).status).toBe(404);
    // Le propriétaire ne se suspend pas ; journal sans adresse.
    expect((await owner.post(`/projects/${pid}/participants/${await participationOf(pid, await meId(owner))}/status`).send({ change: "suspendre" })).status).toBe(409);
    const journal = (await pool.query("SELECT action, metadata::text AS m FROM admin.audit_log WHERE target_type = 'project' AND target_id = $1", [pid])).rows as { action: string; m: string }[];
    expect(journal.map((r) => r.action)).toEqual(expect.arrayContaining(["participation.status_changed", "participation.role_assigned", "participation.created"]));
    expect(journal.every((r) => !r.m.includes("@"))).toBe(true);
  });

  it("la vue SQL et la règle pure `deriveAccess` rendent le même verdict", async () => {
    const { deriveAccess } = await import("./lib/participants.js");
    const owner = await registerAndLogin("op2c-owner@example.com");
    const member = await registerAndLogin("op2c-member@example.com");
    const pid = (await owner.post("/projects").send({ code: "P.OP2C", name: "Cohérence" })).body.id as string;
    await partager(owner, pid, "op2c-member@example.com", "lecteur");
    const memberId = await meId(member);
    const part = await participationOf(pid, memberId);
    const today = (await pool.query("SELECT current_date::text AS d")).rows[0].d as string;
    const cases: [string, string[], string | null][] = [
      ["active", ["lecteur:projet"], null], ["active", ["concepteur:projet"], null], ["active", ["diffuseur:projet", "relecteur:projet"], null],
      ["active", ["approbateur:etude"], null], ["active", [], null], ["suspendue", ["concepteur:projet"], null], ["active", ["lecteur:projet"], "2999-01-01"],
    ];
    for (const [status, roles, startsOn] of cases) {
      await pool.query("DELETE FROM project_role_assignments WHERE participation_id = $1", [part]);
      await pool.query("UPDATE project_participations SET status = $2, starts_on = $3, can_export = false WHERE id = $1", [part, status, startsOn]);
      for (const [i, r] of roles.entries()) {
        const [role, scope] = r.split(":");
        await pool.query("INSERT INTO project_role_assignments (id, participation_id, role, scope_type, scope_id, origin) VALUES ($1, $2, $3, $4, $5, 'attribution')", [`pra_op2c_${i}`, part, role, scope, scope === "projet" ? null : "x"]);
      }
      const sqlVerdict = await effective(pid, memberId);
      const pure = deriveAccess({
        isOwner: false, hasAccount: true, today,
        participation: { status: status as "active", startsOn, canExport: false },
        roles: roles.map((r) => ({ role: r.split(":")[0] as "lecteur", scopeType: r.split(":")[1] as "projet" })),
      });
      expect(sqlVerdict ? { role: sqlVerdict.role, canExport: sqlVerdict.can_export, canApprove: sqlVerdict.can_approve, canPublish: sqlVerdict.can_publish } : null, `${status} ${roles.join(",")} ${startsOn}`).toEqual(pure);
    }
  });

  it("lot OP-PONT : le partage s'écrit dans les participations — aucune perte d'accès, vue de compatibilité, plus aucun miroir", async () => {
    const owner = await registerAndLogin("pont-owner@example.com");
    const editor = await registerAndLogin("pont-editor@example.com");
    const reader = await registerAndLogin("pont-reader@example.com");
    const leaver = await registerAndLogin("pont-leaver@example.com");
    const [ownerId, editorId, readerId, leaverId] = [await meId(owner), await meId(editor), await meId(reader), await meId(leaver)];
    const pid = (await owner.post("/projects").send({ code: "P.PONT", name: "Retrait du pont" })).body.id as string;
    const compat = async () => (await pool.query("SELECT user_id, role, can_export, invited_by FROM project_members WHERE project_id = $1 ORDER BY user_id", [pid])).rows;
    // Plus aucun déclencheur ni fonction du miroir ; la participation du propriétaire est écrite par l'application.
    expect((await pool.query("SELECT count(*)::int AS n FROM pg_trigger WHERE tgname IN ('project_members_op_mirror', 'projects_op_owner_mirror')")).rows[0].n).toBe(0);
    expect((await pool.query("SELECT to_regprocedure('op_sync_access(text,text,date)') AS f")).rows[0].f).toBeNull();
    expect((await pool.query("SELECT relkind FROM pg_class WHERE relname = 'project_members' AND relnamespace = 'public'::regnamespace")).rows[0].relkind).toBe("v");
    const ownerPart = await participationOf(pid, ownerId);
    expect(ownerPart).toBeTruthy();
    expect(await effective(pid, ownerId)).toEqual({ role: "proprietaire", can_export: true, can_approve: true, can_publish: true });
    await partager(owner, pid, "pont-editor@example.com", "editeur");
    await partager(owner, pid, "pont-reader@example.com", "lecteur");
    await partager(owner, pid, "pont-leaver@example.com", "lecteur");
    expect(await compat()).toEqual([
      { user_id: editorId, role: "editeur", can_export: false, invited_by: "pont-owner@example.com" },
      { user_id: leaverId, role: "lecteur", can_export: false, invited_by: "pont-owner@example.com" },
      { user_id: readerId, role: "lecteur", can_export: false, invited_by: "pont-owner@example.com" },
    ].sort((a, b) => a.user_id.localeCompare(b.user_id)));
    expect(await effective(pid, editorId)).toEqual({ role: "editeur", can_export: true, can_approve: false, can_publish: false });
    expect(await effective(pid, readerId)).toEqual({ role: "lecteur", can_export: false, can_approve: false, can_publish: false });
    // Rôle de partage : origine `acces`, un seul par participation, portée projet.
    const accesRoles = async (userId: string) => (await pool.query("SELECT role FROM project_role_assignments WHERE participation_id = $1 AND origin = 'acces'", [await participationOf(pid, userId)])).rows.map((r) => r.role);
    expect(await accesRoles(editorId)).toEqual(["concepteur"]);
    // Export accordé puis rôle changé : écrits sur la participation, journalisés comme avant.
    expect((await owner.patch(`/projects/${pid}/members/${readerId}`).send({ canExport: true })).body).toMatchObject({ role: "lecteur", canExport: true });
    expect(await effective(pid, readerId)).toMatchObject({ role: "lecteur", can_export: true });
    expect((await owner.patch(`/projects/${pid}/members/${editorId}`).send({ role: "lecteur" })).body).toMatchObject({ role: "lecteur", canExport: false });
    expect(await accesRoles(editorId)).toEqual(["lecteur"]);
    expect((await owner.patch(`/projects/${pid}/members/${editorId}`).send({ role: "editeur" })).body).toMatchObject({ role: "editeur", canExport: true });
    expect(await accesRoles(editorId)).toEqual(["concepteur"]);
    // La vue est en lecture seule : aucune écriture directe n'y passe.
    await expect(pool.query("INSERT INTO project_members (project_id, user_id, role, invited_by) VALUES ($1, $2, 'lecteur', 'x')", [pid, ownerId])).rejects.toThrow();
    // Départ : participation terminée et datée, accès retiré, absent de la vue.
    const leaverPart = await participationOf(pid, leaverId);
    expect((await leaver.delete(`/projects/${pid}/members/${leaverId}`)).status).toBe(204);
    expect((await pool.query("SELECT status, ends_on IS NOT NULL AS dated FROM project_participations WHERE id = $1", [leaverPart])).rows[0]).toEqual({ status: "terminee", dated: true });
    expect(await effective(pid, leaverId)).toBeNull();
    expect((await compat()).some((r) => r.user_id === leaverId)).toBe(false);
    // Transfert : continuité des participations, le nouveau propriétaire sans rôle de partage, l'ancien éditeur.
    const editorPart = await participationOf(pid, editorId);
    expect((await owner.post(`/projects/${pid}/members/${editorId}/propriete`)).status).toBe(200);
    expect(await participationOf(pid, editorId)).toBe(editorPart);
    expect(await participationOf(pid, ownerId)).toBe(ownerPart);
    expect(await accesRoles(editorId)).toEqual([]);
    expect(await effective(pid, editorId)).toEqual({ role: "proprietaire", can_export: true, can_approve: true, can_publish: true });
    expect(await effective(pid, ownerId)).toEqual({ role: "editeur", can_export: true, can_approve: false, can_publish: false });
    expect((await compat()).find((r) => r.user_id === ownerId)).toEqual({ user_id: ownerId, role: "editeur", can_export: false, invited_by: "pont-editor@example.com" });
    expect((await compat()).some((r) => r.user_id === editorId)).toBe(false);
    // Retrait par le nouveau propriétaire ; 404 pour un compte sans partage.
    expect((await editor.delete(`/projects/${pid}/members/${readerId}`)).status).toBe(204);
    expect(await effective(pid, readerId)).toBeNull();
    expect((await editor.delete(`/projects/${pid}/members/${readerId}`)).status).toBe(404);
    const journal = (await pool.query("SELECT action, metadata::text AS m FROM admin.audit_log WHERE target_type = 'project' AND target_id = $1", [pid])).rows as { action: string; m: string }[];
    expect(journal.map((r) => r.action)).toEqual(expect.arrayContaining(["project.member.export_changed", "project.member.role_changed", "project.member.left", "project.ownership.transferred", "project.member.removed"]));
    expect(journal.every((r) => !r.m.includes("@"))).toBe(true);
  });
});

describe("Invitations acceptées liées à une participation — fin de l'ajout direct (Issue #262, phase 3, OP-D2 a)", () => {
  const meId = async (a: ReturnType<typeof agent>) => (await a.get("/auth/me")).body.id as string;
  const verify = (email: string) => pool.query("UPDATE users SET email_verified_at = now() WHERE email = $1", [email]);
  const accept = (a: ReturnType<typeof agent>, id: string) => a.post(`/notifications/invitations/${id}/accept`).send({});
  const invite = (owner: ReturnType<typeof agent>, pid: string, body: Record<string, unknown>) => owner.post(`/projects/${pid}/members`).send(body);

  it("compte existant : aperçu, invitation 202 sans accès, notification, adresse vérifiée exigée, acceptation idempotente, rôles et échéance d'accès", async () => {
    const owner = await registerAndLogin("p3-owner@example.com");
    const x = await registerAndLogin("p3-x@example.com");
    const other = await registerAndLogin("p3-other@example.com");
    const pid = (await owner.post("/projects").send({ code: "P.P3", name: "Invitations" })).body.id as string;
    const body = { email: "p3-x@example.com", roles: [{ role: "lecteur" }, { role: "approbateur" }], accessExpiresAt: "2999-12-31" };
    const preview = await owner.post(`/projects/${pid}/members/preview`).send(body);
    expect(preview.status).toBe(200);
    expect(preview.body.preview).toMatchObject({ accountExists: true, target: { kind: "nouvelle-fiche" }, pendingInvitation: null, access: { role: "lecteur", canApprove: true, canExport: false } });
    expect((await pool.query("SELECT count(*)::int AS c FROM auth.invitations WHERE project_id = $1", [pid])).rows[0].c).toBe(0);
    const sent = await invite(owner, pid, body);
    expect(sent.status).toBe(202);
    expect(sent.body).toMatchObject({ accountExists: true, invitation: { projectRole: "lecteur", participationId: sent.body.participationId } });
    const id = sent.body.invitation.id as string;
    // Renvoi : même invitation, aucun doublon ; aucun accès avant acceptation.
    expect((await invite(owner, pid, body)).body).toMatchObject({ resent: true, invitation: { id } });
    expect((await pool.query("SELECT count(*)::int AS c FROM auth.invitations WHERE project_id = $1 AND status = 'pending'", [pid])).rows[0].c).toBe(1);
    expect((await x.get(`/projects/${pid}`)).status).toBe(404);
    expect((await x.get("/notifications")).body.items.some((i: { invitation?: { id: string } }) => i.invitation?.id === id)).toBe(true);
    // Une autre adresse ne la voit pas ; une adresse non vérifiée ne l'accepte pas depuis la notification.
    expect((await accept(other, id)).status).toBe(404);
    // Compte antérieur à l'inscription par lien (Issue #425) : adresse jamais confirmée.
    await pool.query("UPDATE users SET email_verified_at = NULL WHERE email = $1", ["p3-x@example.com"]);
    expect((await accept(x, id)).body.error).toBe("email_unverified");
    await verify("p3-x@example.com");
    // Double soumission simultanée : une seule activation.
    const [a1, a2] = await Promise.all([accept(x, id), accept(x, id)]);
    expect([a1.status, a2.status]).toEqual([200, 200]);
    expect([a1.body.replay, a2.body.replay].sort()).toEqual([false, true]);
    expect(a1.body.projectId).toBe(pid);
    expect((await pool.query("SELECT count(*)::int AS c FROM admin.audit_log WHERE action = 'invitation.accepted' AND target_id = $1", [id])).rows[0].c).toBe(1);
    const xId = await meId(x);
    const parts = (await pool.query("SELECT pp.id, pp.status, pp.access_expires_at FROM project_participations pp JOIN people pe ON pe.id = pp.person_id WHERE pp.project_id = $1 AND pe.user_id = $2", [pid, xId])).rows;
    expect(parts).toHaveLength(1);
    expect(parts[0]).toMatchObject({ id: sent.body.participationId, status: "active" });
    expect(parts[0].access_expires_at).not.toBeNull();
    const roles = (await pool.query("SELECT role, origin FROM project_role_assignments WHERE participation_id = $1 ORDER BY role", [parts[0].id])).rows;
    expect(roles).toEqual([{ role: "approbateur", origin: "attribution" }, { role: "lecteur", origin: "acces" }]);
    expect((await x.get(`/projects/${pid}`)).body).toMatchObject({ role: "lecteur" });
    // Accès expiré : plus rien (vue) ; le propriétaire retire l'échéance.
    await pool.query("UPDATE project_participations SET access_expires_at = now() - interval '1 minute' WHERE id = $1", [parts[0].id]);
    expect((await x.get(`/projects/${pid}`)).status).toBe(404);
    expect((await pool.query("SELECT count(*)::int AS c FROM project_effective_access WHERE project_id = $1 AND user_id = $2", [pid, xId])).rows[0].c).toBe(0);
    expect((await owner.patch(`/projects/${pid}/members/${xId}`).send({ accessExpiresAt: null })).body).toMatchObject({ accessExpired: false });
    expect((await x.get(`/projects/${pid}`)).status).toBe(200);
    // Membre existant : seul le changement de rôle reste direct.
    expect((await invite(owner, pid, { email: "p3-x@example.com", role: "editeur" })).status).toBe(200);
  });

  it("refus v2.2 : expirée, annulée, déclinée, invitant révoqué, fiche liée à un autre compte, participation terminée, accès déjà expiré", async () => {
    const owner = await registerAndLogin("p3r-owner@example.com");
    const pid = (await owner.post("/projects").send({ code: "P.P3R", name: "Refus" })).body.id as string;
    const make = async (n: string) => { const a = await registerAndLogin(`p3r-${n}@example.com`); await verify(`p3r-${n}@example.com`); return a; };
    const send = async (n: string, extra: Record<string, unknown> = {}, project = pid) => (await invite(owner, project, { email: `p3r-${n}@example.com`, role: "lecteur", ...extra })).body;

    const e = await make("expire");
    const eInv = await send("expire");
    await pool.query("UPDATE auth.invitations SET expires_at = now() - interval '1 minute' WHERE id = $1", [eInv.invitation.id]);
    expect((await accept(e, eInv.invitation.id)).body.error).toBe("expired");

    const c = await make("annulee");
    const cInv = await send("annulee");
    expect((await owner.delete(`/projects/${pid}/members/invitations/${cInv.invitation.id}`)).status).toBe(204);
    expect((await accept(c, cInv.invitation.id)).body.error).toBe("cancelled");

    const d = await make("declin");
    const dInv = await send("declin");
    expect((await d.post(`/notifications/invitations/${dInv.invitation.id}/decline`).send({})).body).toEqual({ declined: true });
    expect((await accept(d, dInv.invitation.id)).body.error).toBe("declined");

    const t = await make("terminee");
    const tInv = await send("terminee");
    await pool.query("UPDATE project_participations SET status = 'terminee', ends_on = current_date WHERE id = $1", [tInv.participationId]);
    expect((await accept(t, tInv.invitation.id)).body.error).toBe("participation_unavailable");

    const ax = await make("acces");
    const axInv = await send("acces", { accessExpiresAt: "2999-01-01" });
    await pool.query("UPDATE auth.invitations SET access_expires_at = now() - interval '1 minute' WHERE id = $1", [axInv.invitation.id]);
    expect((await accept(ax, axInv.invitation.id)).body.error).toBe("access_expired");

    // Fiche visée liée entre-temps à un autre compte : l'adresse sans compte s'inscrit et accepte sa propre invitation.
    const fresh = await invite(owner, pid, { email: "p3r-nouveau@example.com", role: "lecteur", displayName: "Nouveau" });
    expect(fresh.body.accountExists).toBe(false);
    const q = await make("q");
    const qInv = await send("q", { participationId: fresh.body.participationId });
    expect(qInv.participationId).toBe(fresh.body.participationId);
    await registerAndLogin("p3r-nouveau@example.com");
    expect(await accepterEnBase(fresh.body.invitation.id)).toBeNull();
    const wrong = await accept(q, qInv.invitation.id);
    expect([wrong.status, wrong.body.error]).toEqual([403, "wrong_person"]);
    expect((await q.get(`/projects/${pid}`)).status).toBe(404);

    // Invitant révoqué entre l'envoi et l'acceptation : la propriété est transférée.
    const p2 = (await owner.post("/projects").send({ code: "P.P3S", name: "Transfert" })).body.id as string;
    const y = await make("y");
    const yInv = await send("y", {}, p2);
    const nextOwner = await make("next");
    const nInv = await send("next", {}, p2);
    expect((await accept(nextOwner, nInv.invitation.id)).status).toBe(200);
    expect((await owner.post(`/projects/${p2}/members/${await meId(nextOwner)}/propriete`)).status).toBe(200);
    expect((await accept(y, yInv.invitation.id)).body.error).toBe("inviter_not_authorized");
    expect((await y.get(`/projects/${p2}`)).status).toBe(404);

    // Journal : refus et acceptations journalisés, aucune adresse.
    const log = (await pool.query("SELECT action, metadata::text AS m FROM admin.audit_log WHERE action LIKE 'invitation.%' OR action LIKE 'participation.%'")).rows as { action: string; m: string }[];
    for (const a of ["invitation.created", "invitation.cancelled", "invitation.declined", "invitation.refused", "invitation.accepted", "participation.created", "participation.activated", "participation.linked"]) {
      expect(log.some((r) => r.action === a), a).toBe(true);
    }
    expect(log.every((r) => !r.m.includes("@"))).toBe(true);
  });
});

describe("règles communes — E6 fin de participation, E10 gardien du contenu, base d'autorité (CR-C2)", () => {
  type Who = { a: ReturnType<typeof agent>; id: string };
  // Identifiant lu en base, sans appel supplémentaire à /auth (limite d'appels partagée par tout le fichier).
  async function who(email: string): Promise<Who> {
    const a = await registerAndLogin(email);
    return { a, id: (await pool.query("SELECT id FROM users WHERE lower(email) = lower($1)", [email])).rows[0].id as string };
  }
  const participationOf = async (pid: string, userId: string) =>
    (await pool.query("SELECT pp.id FROM project_participations pp JOIN people pe ON pe.id = pp.person_id WHERE pp.project_id = $1 AND pe.user_id = $2 AND pp.status <> 'terminee'", [pid, userId])).rows[0]?.id as string;
  const auditOf = async (projectId: string, action: string) =>
    (await pool.query("SELECT actor_id, metadata FROM admin.audit_log WHERE target_type = 'project' AND target_id = $1 AND action = $2 ORDER BY id", [projectId, action])).rows as { actor_id: string; metadata: Record<string, unknown> }[];
  async function team(tag: string) {
    const owner = await who(`cr2-${tag}-owner@example.com`);
    const editor = await who(`cr2-${tag}-editor@example.com`);
    const reader = await who(`cr2-${tag}-reader@example.com`);
    const pid = (await owner.a.post("/projects").send({ code: `CR2.${tag}`, name: "Règles communes CR-C2" })).body.id as string;
    expect((await partager(owner.a, pid, `cr2-${tag}-editor@example.com`, "editeur")).status).toBe(201);
    expect((await partager(owner.a, pid, `cr2-${tag}-reader@example.com`, "lecteur")).status).toBe(201);
    const created = await owner.a.post(`/projects/${pid}/studio/studies`).send({ name: "Étude CR-C2" });
    expect(created.status).toBe(201);
    const study = created.body.study.id as string;
    const variant = created.body.variant.id as string;
    return { owner, editor, reader, pid, vp: `/projects/${pid}/studio/studies/${study}/variants/${variant}`, sp: `/projects/${pid}/studio/studies/${study}/publications` };
  }
  const examine = (v: Record<string, unknown>) => ({ manifestHash: v["manifestHash"], revisionId: v["revisionId"], documentHash: v["documentHash"] });

  it("base d'autorité : chaque transition de publication enregistre au titre de quoi elle a été permise", async () => {
    const { owner, editor, reader, pid, vp, sp } = await team("auth");
    const pub = await editor.a.post(`${vp}/publications`).send({ title: "Dossier R03" });
    expect(pub.status).toBe(201);
    const soumis = await editor.a.post(`${sp}/${pub.body.id}/soumettre`).send({});
    expect(soumis.status).toBe(200);
    // Le lecteur reçoit le rôle Approbateur (portée projet), l'éditeur le rôle Diffuseur (portée projet).
    expect((await owner.a.post(`/projects/${pid}/participants/${await participationOf(pid, reader.id)}/roles`).send({ role: "approbateur", scopeType: "projet" })).status).toBe(201);
    expect((await owner.a.post(`/projects/${pid}/participants/${await participationOf(pid, editor.id)}/roles`).send({ role: "diffuseur", scopeType: "projet" })).status).toBe(201);
    expect((await reader.a.post(`${sp}/${pub.body.id}/approuver`).send(examine(soumis.body))).status).toBe(200);
    expect((await editor.a.post(`${sp}/${pub.body.id}/diffuser`).send({})).status).toBe(200);
    const journal = (await owner.a.get(`${sp}/${pub.body.id}`)).body.events as { action: string; authority: Record<string, unknown> | null }[];
    expect(journal.map((e) => [e.action, e.authority])).toEqual([
      ["creer", { base: "role-projet", role: "editeur" }],
      ["soumettre", { base: "role-projet", role: "editeur" }],
      ["approuver", { base: "role-metier", role: "approbateur", portee: "projet" }],
      ["diffuser", { base: "role-metier", role: "diffuseur", portee: "projet" }],
    ]);
    // Le propriétaire retire au titre de son rôle de projet ; la base est écrite en base, append-only.
    expect((await owner.a.post(`${sp}/${pub.body.id}/retirer`).send({ comment: "Remplacé" })).status).toBe(200);
    const enBase = await pool.query("SELECT authority FROM studio_publication_events WHERE publication_id = $1 AND action = 'retirer'", [pub.body.id]);
    expect(enBase.rows[0].authority).toEqual({ base: "role-projet", role: "proprietaire" });
  });

  it("E10 : la responsabilité « garder » se déclare sur la participation, sans aucun droit", async () => {
    const { owner, reader, pid, vp, sp } = await team("e10");
    const rp = await participationOf(pid, reader.id);
    expect((await owner.a.patch(`/projects/${pid}/participants/${rp}`).send({ responsibilities: ["garder"] })).status).toBe(200);
    expect((await pool.query("SELECT responsibilities FROM project_participations WHERE id = $1", [rp])).rows[0].responsibilities).toEqual(["garder"]);
    // Aucun droit : ni écriture, ni export, ni approbation ; l'accès effectif est inchangé.
    expect((await pool.query("SELECT role, can_export, can_approve, can_publish FROM project_effective_access WHERE project_id = $1 AND user_id = $2", [pid, reader.id])).rows[0]).toEqual({ role: "lecteur", can_export: false, can_approve: false, can_publish: false });
    expect((await reader.a.patch(`/projects/${pid}/steps/2`).send({ fields: { f1: "x" } })).status).toBe(403);
    expect((await reader.a.get(`/projects/${pid}/archive`)).status).toBe(403);
    const pub = await owner.a.post(`${vp}/publications`).send({ title: "Dossier" });
    const soumis = await owner.a.post(`${sp}/${pub.body.id}/soumettre`).send({});
    expect((await reader.a.post(`${sp}/${pub.body.id}/approuver`).send(examine(soumis.body))).status).toBe(403);
  });

  it("E6 : le retrait libère réservation et verrous dans la transaction ; observations et tâches restent à réattribuer", async () => {
    const { owner, editor, reader, pid, vp } = await team("e6");
    expect((await editor.a.put(`/projects/${pid}/lock`)).status).toBe(200);
    await pool.query("INSERT INTO atelier_locks (project_id, cle, author_id, expires_at) VALUES ($1, 'objet-1', $2, now() + interval '20 minutes'), ($1, 'niveau:n0', $2, now() - interval '1 minute')", [pid, editor.id]);
    const obs = await owner.a.post(`${vp}/observations`).send({ body: "Reprendre l'acrotère", responsableId: editor.id });
    expect(obs.status).toBe(201);
    expect((await owner.a.post(`${vp}/observations/${obs.body.id}/taches`).send({ libelle: "Coter l'acrotère", assigneeId: editor.id })).status).toBe(201);
    const tacheId = (await pool.query("SELECT id FROM studio_observation_tasks WHERE observation_id = $1", [obs.body.id])).rows[0].id as string;
    expect((await owner.a.get(`/projects/${pid}/members`)).body.aReattribuer).toEqual([]);
    // Pendant la réservation, le propriétaire est bloqué (423) ; le retrait de l'éditeur la libère.
    expect((await owner.a.patch(`/projects/${pid}/steps/2`).send({ fields: { f1: "x" } })).status).toBe(423);
    expect((await owner.a.delete(`/projects/${pid}/members/${editor.id}`)).status).toBe(204);
    expect((await owner.a.patch(`/projects/${pid}/steps/2`).send({ fields: { f1: "y" } })).status).toBe(200);
    expect((await pool.query("SELECT count(*)::int AS n FROM atelier_locks WHERE project_id = $1", [pid])).rows[0].n).toBe(0);
    // Le verrou actif libéré est journalisé comme une libération ordinaire ; le verrou déjà expiré ne l'est pas.
    expect((await pool.query("SELECT cle, kind, author_id FROM atelier_lock_events WHERE project_id = $1", [pid])).rows).toEqual([{ cle: "objet-1", kind: "liberation", author_id: owner.id }]);
    expect((await auditOf(pid, "project.member.removed")).map((e) => e.metadata)).toEqual([
      { memberId: editor.id, roleBefore: "editeur", canExportBefore: true, releasedEditingLock: true, releasedFineLocks: 1 },
    ]);
    // Responsabilités : toujours confiées à l'ancien membre (rien n'est réécrit), listées au seul propriétaire.
    const liste = (await owner.a.get(`/projects/${pid}/members`)).body.aReattribuer as { nature: string; id: string; responsable: { id: string } }[];
    expect(liste.map((r) => [r.nature, r.id, r.responsable.id])).toEqual([["observation", obs.body.id, editor.id], ["tache", tacheId, editor.id]]);
    expect((await reader.a.get(`/projects/${pid}/members`)).body.aReattribuer).toBeUndefined();
    expect((await pool.query("SELECT responsable_id FROM studio_observations WHERE comment_id = $1", [obs.body.id])).rows[0].responsable_id).toBe(editor.id);
    // Réattribution explicite de la tâche au propriétaire : elle quitte la liste.
    const re = await owner.a.post(`${vp}/observations/${obs.body.id}/taches/${tacheId}/transitions`).send({ action: "reattribuer", assigneeId: owner.id });
    expect(re.status).toBe(200);
    expect(((await owner.a.get(`/projects/${pid}/members`)).body.aReattribuer as { nature: string }[]).map((r) => r.nature)).toEqual(["observation"]);
  });

  it("E6 : suspendre une participation libère aussi les verrous fins, journalisés", async () => {
    const { owner, editor, pid } = await team("e6s");
    expect((await editor.a.put(`/projects/${pid}/lock`)).status).toBe(200);
    await pool.query("INSERT INTO atelier_locks (project_id, cle, author_id, expires_at) VALUES ($1, 'objet-2', $2, now() + interval '20 minutes')", [pid, editor.id]);
    const ep = await participationOf(pid, editor.id);
    expect((await owner.a.post(`/projects/${pid}/participants/${ep}/status`).send({ change: "suspendre" })).status).toBe(200);
    expect((await pool.query("SELECT editing_lock FROM projects WHERE id = $1", [pid])).rows[0].editing_lock).toBeNull();
    expect((await pool.query("SELECT count(*)::int AS n FROM atelier_locks WHERE project_id = $1", [pid])).rows[0].n).toBe(0);
    expect((await auditOf(pid, "participation.status_changed")).map((e) => e.metadata)).toEqual([
      expect.objectContaining({ participationId: ep, to: "suspendue", releasedEditingLock: true, releasedFineLocks: 1 }),
    ]);
  });
});
