/**
 * Assistant intégré de la Planche (F23.6), stockage contre PostgreSQL (DB-3, suivi de #877) : préparation sous les
 * droits du projet et l'identité exacte de la Planche, réglages et interdiction tracés au journal d'audit, aperçu à
 * usage unique (session, expiration, remplacement), cascade à la suppression du projet.
 */
import { createHash, randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ajouterRectangle, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";
import { bancAssistant, fixerPolitiqueProjetAssistant, sauverReglagesAssistant } from "./sandbox-assistant-stockage.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

const h = (t: string) => createHash("sha256").update(t).digest("hex");
const dessin = () => JSON.parse(JSON.stringify(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele));

async function compte(nom: string) {
  const client = request.agent(app);
  expect((await inscrire(client, `${nom}@example.com`, "correct-horse-battery")).status).toBe(201);
  return { client, id: String((await client.get("/auth/me")).body.id) };
}
async function situationDeRecette(nom: string) {
  const a = await compte(nom);
  const p = await a.client.post("/projects").send({ code: "P.877", name: "Projet de recette assistant" });
  expect(p.status).toBe(201);
  expect((await a.client.put("/sandbox/planches/maison").send({ nom: "Planche assistant", modele: dessin(), versionBase: 0, operations: [] })).status).toBe(200);
  const planche = (await a.client.get("/sandbox/planches/maison")).body as { version: number; incarnation: string };
  return { ...a, projet: String(p.body.id), portee: { planche: "maison", version: planche.version, incarnation: planche.incarnation } };
}
const audits = async (action: string) => (await pool.query(
  "SELECT actor_id, target_type, target_id, metadata FROM admin.audit_log WHERE action = $1 ORDER BY id", [action])).rows;

describe("Assistant intégré · stockage (F23.6, DB-3)", () => {
  it("prépare sous les droits du projet et l'identité exacte de la Planche", async () => {
    const a = await situationDeRecette("assistant-preparer");
    const b = await compte("assistant-tiers");
    const s = await bancAssistant.preparer(a.id, a.projet, a.portee);
    expect(s).toEqual({ reglages: null, projet: { id: a.projet, nom: "Projet de recette assistant", exportable: true, interdit: false, revision: null } });
    expect(await bancAssistant.preparer(a.id, a.projet, { ...a.portee, version: a.portee.version + 1 })).toBeNull();
    expect(await bancAssistant.preparer(a.id, a.projet, { ...a.portee, incarnation: randomUUID() })).toBeNull();
    // Un tiers sans droit sur le projet, ou avec la Planche d'autrui, n'obtient rien.
    expect(await bancAssistant.preparer(b.id, a.projet, a.portee)).toBeNull();
    // Sous verrou : la décision est rendue, une Planche périmée ne l'est pas.
    expect(await bancAssistant.verifier(a.id, a.projet, a.portee, async (x) => x.projet.id)).toBe(a.projet);
    expect(await bancAssistant.verifier(a.id, a.projet, { ...a.portee, version: 99 }, async () => "jamais")).toBeNull();
  });

  it("trace au journal d'audit les réglages de la plateforme et l'interdiction par projet", async () => {
    const a = await situationDeRecette("assistant-audit");
    const b = await compte("assistant-audit-tiers");
    const reglages = { service: "service-recette", plafondCentimes: 450, devise: "CHF", retentionMinutes: 37 };
    await sauverReglagesAssistant(reglages, { compte: a.id, ip: null });
    const lus = await bancAssistant.lire();
    expect(lus).toMatchObject(reglages);
    expect(lus!.revision).toMatch(/^[0-9a-f-]{36}$/);
    await sauverReglagesAssistant(null, { compte: a.id, ip: null });
    expect(await bancAssistant.lire()).toBeNull();
    expect(await audits("sandbox.assistant.settings_changed")).toEqual([
      { actor_id: a.id, target_type: "sandbox_assistant_reglages", target_id: "plateforme", metadata: { avant: null, apres: reglages } },
      { actor_id: a.id, target_type: "sandbox_assistant_reglages", target_id: "plateforme", metadata: { avant: reglages, apres: null } },
    ]);

    expect(await fixerPolitiqueProjetAssistant(a.projet, a.id, true)).toBeNull();
    expect((await bancAssistant.preparer(a.id, a.projet, a.portee))?.projet).toMatchObject({ interdit: true, revision: expect.stringMatching(/^[0-9a-f-]{36}$/) });
    // Un tiers ne fixe rien et rien n'est tracé pour lui.
    expect(await fixerPolitiqueProjetAssistant(a.projet, b.id, false)).not.toBeNull();
    expect(await audits("sandbox.assistant.project_policy_changed")).toEqual([
      { actor_id: a.id, target_type: "project", target_id: a.projet, metadata: { avant: { interdit: false }, apres: { interdit: true } } },
    ]);
  });

  it("consomme un aperçu une seule fois, dans sa session et avant son expiration ; un nouvel aperçu remplace l'ancien", async () => {
    const a = await situationDeRecette("assistant-apercu");
    const session = h("session-a");
    const apercu = (graine: string, expireLe = new Date(Date.now() + 60_000)) => ({
      compte: a.id, planche: "maison", projet: a.projet, identite: h(`apercu-${graine}`), session, engagement: h(`engagement-${graine}`), expireLe,
    });
    await bancAssistant.inscrire(apercu("1"));
    expect(await bancAssistant.prendre(h("apercu-1"), a.id, h("session-b"))).toBeNull();
    const [x, y] = await Promise.all([bancAssistant.prendre(h("apercu-1"), a.id, session), bancAssistant.prendre(h("apercu-1"), a.id, session)]);
    expect([x, y].filter(Boolean)).toEqual([h("engagement-1")]);

    await bancAssistant.inscrire(apercu("2"));
    await bancAssistant.inscrire(apercu("3"));
    expect(await bancAssistant.prendre(h("apercu-2"), a.id, session)).toBeNull();
    await bancAssistant.retirer(h("apercu-3"), a.id, session);
    expect(await bancAssistant.prendre(h("apercu-3"), a.id, session)).toBeNull();

    await bancAssistant.inscrire(apercu("4", new Date(Date.now() - 1_000)));
    expect(await bancAssistant.prendre(h("apercu-4"), a.id, session)).toBeNull();

    // La suppression du projet emporte l'aperçu en cours.
    await bancAssistant.inscrire(apercu("5"));
    expect((await a.client.delete(`/projects/${a.projet}`)).status).toBe(204);
    expect(Number((await pool.query("SELECT count(*) AS n FROM sandbox_assistant_consentements WHERE projet_id = $1", [a.projet])).rows[0].n)).toBe(0);
  });
});
