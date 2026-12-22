/**
 * Présentations 3D publiées (cas 4, lot C2, étape 5, point 61) — intégration contre PostgreSQL : publication relue,
 * lecture réservée au propriétaire et aux membres actifs de ses organisations (jamais sans compte), révocation,
 * échéance, plafond des actives.
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { FORMAT_PUBLICATION, ajouterRectangle, ambiancePubliee, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

async function compte(email: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, "correct-horse-battery");
  expect(r.status).toBe(201);
  const id = (await pool.query<{ id: string }>("SELECT id FROM users WHERE email = $1", [email])).rows[0]!.id;
  return { client, id };
}
const b64 = (n: number, v = 7) => Buffer.alloc(n, v).toString("base64");
const publication = (o: Record<string, unknown> = {}) => ({
  format: FORMAT_PUBLICATION,
  nom: " Maison exemple ",
  scenes: { complete: b64(120, 1), allegee: b64(60, 2) },
  ambiance: ambiancePubliee({ halo: false }),
  sons: { arrivee: { nom: "vent.wav", type: "audio/wav", donnees: `data:audio/wav;base64,${b64(30)}`, taille: 30, origine: "fichiers" } },
  soleil: { x: 0.3, y: -0.5, z: 0.8 },
  ...o,
});

/** Rend `id` membre actif de l'organisation `org` (sans passer par l'invitation). */
async function adherer(org: string, id: string) {
  await pool.query("INSERT INTO people (id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [`per_${id}`, id]);
  const personne = (await pool.query<{ id: string }>("SELECT id FROM people WHERE user_id = $1", [id])).rows[0]!.id;
  await pool.query("INSERT INTO organization_memberships (id, organization_id, person_id, role, status) VALUES ($1, $2, $3, 'membre', 'active')", [`orm_${id}`, org, personne]);
}

describe("Présentations publiées — /sandbox/presentations et /presentation/api", () => {
  it("publie une copie figée, réservée aux organisations du propriétaire, puis la révoque", async () => {
    const a = await compte("pres-a@example.com");
    const b = await compte("pres-b@example.com");
    const c = await compte("pres-c@example.com");
    expect((await a.client.get("/sandbox/presentations")).body).toEqual({ presentations: [], organisations: 0 });
    const p = await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null, plancheId: "p0" });
    expect(p.status).toBe(201);
    const jeton = p.body.presentation.jeton as string;
    expect(jeton).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(p.body.presentation).toMatchObject({ nom: "Maison exemple", echeance: null, revoqueLe: null, taille: 210 });
    // Sans compte : jamais lisible, et rien n'est dit du lien.
    const anonyme = await request(app).get(`/presentation/api/${jeton}`);
    expect(anonyme.status).toBe(401);
    expect(anonyme.body.error).toBe("connexion");
    expect(JSON.stringify(anonyme.body)).not.toContain("Maison");
    // Le propriétaire la lit, telle que publiée.
    const lu = await a.client.get(`/presentation/api/${jeton}`);
    expect(lu.status).toBe(200);
    expect(lu.headers["cache-control"]).toContain("no-store");
    expect(lu.body.publication).toEqual({ ...publication(), nom: "Maison exemple" });
    // Un compte connecté hors de ses organisations : indisponible.
    expect((await b.client.get(`/presentation/api/${jeton}`)).status).toBe(404);
    // Organisation commune : b la lit ; c, membre d'une autre organisation, non.
    const org = (await a.client.post("/organizations").send({ name: "Atelier A" })).body.organization.id as string;
    const autre = (await c.client.post("/organizations").send({ name: "Atelier C" })).body.organization.id as string;
    await adherer(org, b.id);
    expect((await a.client.get("/sandbox/presentations")).body.organisations).toBe(1);
    expect((await b.client.get(`/presentation/api/${jeton}`)).status).toBe(200);
    expect((await c.client.get(`/presentation/api/${jeton}`)).status).toBe(404);
    expect(autre).not.toBe(org);
    // Adhésion suspendue, puis organisation close : indisponible.
    await pool.query("UPDATE organization_memberships SET status = 'suspendue' WHERE id = $1", [`orm_${b.id}`]);
    expect((await b.client.get(`/presentation/api/${jeton}`)).status).toBe(404);
    await pool.query("UPDATE organization_memberships SET status = 'active' WHERE id = $1", [`orm_${b.id}`]);
    await pool.query("UPDATE organizations SET status = 'suspendue' WHERE id = $1", [org]);
    expect((await b.client.get(`/presentation/api/${jeton}`)).status).toBe(404);
    await pool.query("UPDATE organizations SET status = 'active' WHERE id = $1", [org]);
    // Elle suit l'état du compte qui l'a publiée : même réponse qu'une adresse inconnue, puis de nouveau lisible.
    const inconnue = await b.client.get(`/presentation/api/${"x".repeat(32)}`);
    expect(inconnue.status).toBe(404);
    for (const [ferme, ouvre] of [["deletion_requested_at = now()", "deletion_requested_at = NULL"], ["status = 'suspended'", "status = 'active'"]]) {
      await pool.query(`UPDATE users SET ${ferme} WHERE id = $1`, [a.id]);
      const lue = await b.client.get(`/presentation/api/${jeton}`);
      expect([lue.status, lue.body], ferme).toEqual([404, inconnue.body]);
      await pool.query(`UPDATE users SET ${ouvre} WHERE id = $1`, [a.id]);
      expect((await b.client.get(`/presentation/api/${jeton}`)).status, ouvre).toBe(200);
    }
    // Révoquée : indisponible pour tous, sans dire pourquoi ; un autre compte ne peut pas la révoquer.
    expect((await b.client.post(`/sandbox/presentations/${jeton}/revoquer`).send({})).status).toBe(404);
    const r = await a.client.post(`/sandbox/presentations/${jeton}/revoquer`).send({});
    expect(r.body.presentation.revoqueLe).not.toBeNull();
    const q = await b.client.get(`/presentation/api/${jeton}`);
    expect(q.status).toBe(404);
    expect(q.body.error).toBe("indisponible");
    expect((await a.client.get(`/presentation/api/${jeton}`)).status).toBe(404);
  });

  it("champ fautif nommé, échéance, plafond des publications actives", async () => {
    const a = await compte("pres-d@example.com");
    const pid = { plancheId: "p0" };
    expect((await a.client.post("/sandbox/presentations").send({ publication: publication({ nom: "" }), ...pid })).body.champs).toEqual(["publication.nom"]);
    expect((await a.client.post("/sandbox/presentations").send({ publication: publication({ scenes: { complete: "%%", allegee: b64(3) } }), ...pid })).body.champs).toEqual(["publication.scenes"]);
    expect((await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: "2026-02-31", ...pid })).body.champs).toEqual(["echeance"]);
    const passe = await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: "2020-01-01", ...pid });
    expect((await a.client.get(`/presentation/api/${passe.body.presentation.jeton}`)).status).toBe(404);
    const futur = await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: "2099-12-31", ...pid });
    expect((await a.client.get(`/presentation/api/${futur.body.presentation.jeton}`)).status).toBe(200);
    // 50 actives au plus (une active déjà : 49 de plus, puis refus).
    for (let i = 0; i < 49; i++) expect((await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null, ...pid })).status).toBe(201);
    const refus = await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null, ...pid });
    expect(refus.status).toBe(409);
    expect(refus.body.error).toBe("limite");
    // Les révoquées et échues restent listées.
    const liste = (await a.client.get("/sandbox/presentations")).body.presentations as { jeton: string }[];
    expect(liste).toHaveLength(51);
  });
  /** Lien publié avant 0143 (sans planche_id), écrit directement : l'API ne crée plus de lien sans Planche. */
  const ancien = async (id: string, nom: string) => {
    const jeton = `${nom.replace(/[^A-Za-z0-9]/g, "x")}${"0".repeat(32)}`.slice(0, 26) + Math.random().toString(36).slice(2, 8).padEnd(6, "0");
    await pool.query(
      "INSERT INTO sandbox_presentations (jeton, proprietaire_id, nom, scene_complete, scene_allegee, reglages, taille) VALUES ($1, $2, $3, '\\x00', '\\x00', '{}', 2)",
      [jeton, id, nom],
    );
    return jeton;
  };
  const dessinSimple = () => JSON.parse(JSON.stringify(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele));
  const actif = async (c: { client: request.Agent }, jeton: string) => (await c.client.get(`/presentation/api/${jeton}`)).status === 200;
  const revoque = async (jeton: string) => (await pool.query<{ r: boolean }>("SELECT revoque_le IS NOT NULL AS r FROM sandbox_presentations WHERE jeton = $1", [jeton])).rows[0]!.r;

  it("P.118 bis : supprimer une Planche révoque ses liens de présentation, et seulement les siens", async () => {
    const a = await compte("pres-e@example.com");
    const b = await compte("pres-f@example.com");
    expect((await a.client.put("/sandbox/planches/p1").send({ nom: "Maison", modele: dessinSimple(), versionBase: 0, operations: [] })).status).toBe(200);
    const publier = async (c: typeof a, plancheId: string) => {
      const r = await c.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null, plancheId });
      expect(r.status).toBe(201);
      return r.body.presentation.jeton as string;
    };
    const lien1 = await publier(a, "p1");
    const lien2 = await publier(a, "p1");
    const autrePlanche = await publier(a, "p2");
    const autreCompte = await publier(b, "p1");
    expect((await a.client.post("/sandbox/presentations").send({ publication: publication(), plancheId: "a b" })).body.champs).toEqual(["plancheId"]);
    // Planche encore sur le serveur : la révocation par la Planche est refusée, rien ne change.
    const tot = await a.client.post("/sandbox/presentations/planches/p1/revoquer").send({});
    expect(tot.status).toBe(409);
    expect(tot.body.error).toBe("planche_presente");
    expect(await actif(a, lien1)).toBe(true);
    // Suppression de la Planche : ses deux liens tombent, les autres restent.
    expect((await a.client.delete("/sandbox/planches/p1?version=1")).status).toBe(204);
    for (const j of [lien1, lien2]) expect(await actif(a, j)).toBe(false);
    expect(await actif(a, autrePlanche)).toBe(true);
    expect(await actif(b, autreCompte)).toBe(true);
    // Planche jamais envoyée au serveur (supprimée de ce navigateur) : ses liens se révoquent par la Planche.
    expect((await a.client.post("/sandbox/presentations/planches/p2/revoquer").send({})).body).toEqual({ revoquees: 1 });
    expect(await actif(a, autrePlanche)).toBe(false);
    expect((await a.client.post("/sandbox/presentations/planches/p2/revoquer").send({})).body).toEqual({ revoquees: 0 });
    expect(await actif(b, autreCompte)).toBe(true);
  });

  it("arbitrage : publication sans Planche refusée ; un lien de provenance non évaluée n'est jamais révoqué d'office", async () => {
    const a = await compte("pres-g@example.com");
    const sans = await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null });
    expect(sans.status).toBe(400);
    expect(sans.body.champs).toEqual(["plancheId"]);
    for (const [id, nom] of [["p1", "Villa"], ["p2", "Atelier"], ["p3", "Atelier"]] as const)
      expect((await a.client.put(`/sandbox/planches/${id}`).send({ nom, modele: dessinSimple(), versionBase: 0, operations: [] })).status).toBe(200);
    const villa = await ancien(a.id, "Villa");
    const atelier = await ancien(a.id, "Atelier");
    // Homonymes, nom unique, Planche locale retirée : aucun retrait ne révoque un lien sans planche_id.
    for (const id of ["p1", "p2", "p3"]) expect((await a.client.delete(`/sandbox/planches/${id}?version=1`)).status).toBe(204);
    expect((await a.client.post("/sandbox/presentations/planches/p4/revoquer").send({})).status).toBe(200);
    expect(await revoque(villa)).toBe(false);
    expect(await revoque(atelier)).toBe(false);
  });

  it("arbitrage : la migration 0143 n'écrit aucune donnée, aucun lien antérieur n'est rattaché par son titre", () => {
    const sql = readFileSync(new URL("../db/migrations/0143_sandbox_presentations_planche.sql", import.meta.url), "utf8");
    const code = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(code).not.toMatch(/^\s*(UPDATE\s|DELETE\s+FROM|INSERT\s+INTO)/im);
    expect(code).not.toMatch(/\bDO\s+\$\$/);
    expect(code).not.toMatch(/\bnom\b/);
    expect(sql).not.toMatch(/déduit plus bas/);
    // Revue de B (P3) : la validation du contrôle est dans sa propre migration, donc dans sa propre transaction.
    expect(code).toMatch(/NOT VALID;/);
    expect(code).not.toMatch(/VALIDATE\s+CONSTRAINT/i);
    const validation = readFileSync(new URL("../db/migrations/0144_sandbox_presentations_planche_validation.sql", import.meta.url), "utf8")
      .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").trim();
    expect(validation).toBe("ALTER TABLE sandbox_presentations\n  VALIDATE CONSTRAINT sandbox_presentations_planche_id_ck;");
  });

  it("revue de B : au-delà de 500 liens de provenance non évaluée, la liste de l'administrateur se dit tronquée", async () => {
    const saved = process.env["FADI_ADMIN_ENABLED"];
    process.env["FADI_ADMIN_ENABLED"] = "true";
    try {
      const a = await compte("pres-k@example.com");
      const adm = await compte("pres-admin-k@example.com");
      await pool.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() - interval '1 minute' WHERE id = $1", [adm.id]);
      await pool.query("UPDATE sessions SET mfa_verified_at = now() WHERE user_id = $1", [adm.id]);
      await pool.query(
        `INSERT INTO sandbox_presentations (jeton, proprietaire_id, nom, scene_complete, scene_allegee, reglages, taille)
         SELECT lpad(i::text, 32, 'a'), $1, 'Ancien ' || i, '\\x00', '\\x00', '{}', 2 FROM generate_series(1, 500) AS i`, [a.id]);
      const pleine = await adm.client.get("/admin/addons/presentations/provenance");
      expect(pleine.body.presentations).toHaveLength(500);
      expect(pleine.body.tronquee).toBe(false);
      await ancien(a.id, "Le cinq cent unième");
      const tronquee = await adm.client.get("/admin/addons/presentations/provenance");
      expect(tronquee.body.presentations).toHaveLength(500);
      expect(tronquee.body).toMatchObject({ tronquee: true, limite: 500 });
    } finally {
      if (saved === undefined) delete process.env["FADI_ADMIN_ENABLED"]; else process.env["FADI_ADMIN_ENABLED"] = saved;
    }
  });

  it("arbitrage : publication concurrente d'un retrait refusée, à la version 0 comme aux suivantes", async () => {
    const a = await compte("pres-i@example.com");
    expect((await a.client.put("/sandbox/planches/p1").send({ nom: "Villa", modele: dessinSimple(), versionBase: 0, operations: [] })).status).toBe(200);
    // Planche connue du navigateur à la version 1, retirée du serveur entre-temps : refus nommé, rien n'est publié.
    expect((await a.client.delete("/sandbox/planches/p1?version=1")).status).toBe(204);
    for (const plancheVersion of [1, 0]) {
      const tard = await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null, plancheId: "p1", plancheVersion });
      expect(tard.status).toBe(409);
      expect(tard.body.error).toBe("planche_absente");
    }
    // Planche locale (version 0) retirée de ce navigateur : publication refusée ensuite.
    expect((await a.client.post("/sandbox/presentations/planches/l1/revoquer").send({})).status).toBe(200);
    expect((await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null, plancheId: "l1", plancheVersion: 0 })).body.error).toBe("planche_absente");
    expect((await a.client.get("/sandbox/presentations")).body.presentations).toHaveLength(0);
    // Planche réenvoyée au serveur sous le même identifiant (par un autre navigateur) : publiable de nouveau.
    expect((await a.client.put("/sandbox/planches/p1").send({ nom: "Villa", modele: dessinSimple(), versionBase: 0, operations: [] })).status).toBe(200);
    expect((await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null, plancheId: "p1", plancheVersion: 1 })).status).toBe(201);
    // Publication partie de l'ancienne Planche, qui en savait la version 3 : la Planche recréée (version 1) ne la reçoit pas.
    const ancienne = await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null, plancheId: "p1", plancheVersion: 3 });
    expect(ancienne.status).toBe(409);
    expect(ancienne.body.error).toBe("planche_absente");
    // Retrait et publication lancés ensemble, dans les deux ordres, aux deux versions : jamais de lien actif vers la Planche retirée.
    const issues = new Set<string>();
    for (let i = 0; i < 8; i++) {
      const local = i % 2 === 1;
      const id = `q${i}`;
      if (!local) expect((await a.client.put(`/sandbox/planches/${id}`).send({ nom: `Q${i}`, modele: dessinSimple(), versionBase: 0, operations: [] })).status).toBe(200);
      const retirer = () => (local ? a.client.post(`/sandbox/presentations/planches/${id}/revoquer`).send({}) : a.client.delete(`/sandbox/planches/${id}?version=1`));
      const publier = () => a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null, plancheId: id, plancheVersion: local ? 0 : 1 });
      // Ordre imposé une fois sur deux (retrait d'abord), puis lancés ensemble.
      const [ret, pub] = i % 4 < 2 ? [await retirer(), await publier()] : await Promise.all([retirer(), publier()]);
      expect([200, 204]).toContain(ret.status);
      expect([201, 409]).toContain(pub.status);
      if (pub.status === 201) { issues.add("publiee-puis-revoquee"); expect(await actif(a, pub.body.presentation.jeton as string)).toBe(false); }
      else { issues.add("refusee"); expect(pub.body.error).toBe("planche_absente"); }
    }
    expect(issues.has("refusee")).toBe(true);
    const actives = (await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM sandbox_presentations WHERE proprietaire_id = $1 AND revoque_le IS NULL AND planche_id <> 'p1'", [a.id])).rows[0]!.n;
    expect(actives).toBe(0);
  });

  it("arbitrage : l'administrateur voit les liens de provenance non évaluée et les révoque un à un, journalisé", async () => {
    const saved = process.env["FADI_ADMIN_ENABLED"];
    process.env["FADI_ADMIN_ENABLED"] = "true";
    try {
      const a = await compte("pres-j@example.com");
      const adm = await compte("pres-admin@example.com");
      const ancienLien = await ancien(a.id, "Maison ancienne");
      const rattache = (await a.client.post("/sandbox/presentations").send({ publication: publication(), echeance: null, plancheId: "p1" })).body.presentation.jeton as string;
      // Non-administrateur : 404.
      expect((await a.client.get("/admin/addons/presentations/provenance")).status).toBe(404);
      await pool.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() - interval '1 minute' WHERE id = $1", [adm.id]);
      await pool.query("UPDATE sessions SET mfa_verified_at = now() WHERE user_id = $1", [adm.id]);
      const liste = await adm.client.get("/admin/addons/presentations/provenance");
      expect(liste.status).toBe(200);
      expect(liste.body.presentations.map((p: { jeton: string }) => p.jeton)).toEqual([ancienLien]);
      expect(liste.body.presentations[0]).toMatchObject({ nom: "Maison ancienne", compte: { id: a.id, adresse: "pres-j@example.com" } });
      expect(liste.body).toMatchObject({ tronquee: false, limite: 500 });
      // Un lien rattaché ne se révoque pas par cette voie.
      expect((await adm.client.post(`/admin/addons/presentations/${rattache}/revoquer`).send({})).status).toBe(404);
      const r = await adm.client.post(`/admin/addons/presentations/${ancienLien}/revoquer`).send({});
      expect(r.status).toBe(200);
      expect(r.body.presentation.revoqueLe).not.toBeNull();
      expect(await revoque(ancienLien)).toBe(true);
      expect((await adm.client.post(`/admin/addons/presentations/${ancienLien}/revoquer`).send({})).status).toBe(404);
      expect((await adm.client.get("/admin/addons/presentations/provenance")).body.presentations).toEqual([]);
      const journal = (await pool.query<{ actor_id: string; target_id: string; metadata: unknown }>("SELECT actor_id, target_id, metadata FROM admin.audit_log WHERE action = 'admin.presentation.revoked'")).rows;
      expect(journal).toEqual([{ actor_id: adm.id, target_id: a.id, metadata: {} }]);
      expect(JSON.stringify(journal)).not.toContain(ancienLien);
    } finally {
      if (saved === undefined) delete process.env["FADI_ADMIN_ENABLED"]; else process.env["FADI_ADMIN_ENABLED"] = saved;
    }
  });
});
