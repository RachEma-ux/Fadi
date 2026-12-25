/**
 * Compute Engine, lot B8.2b (option A, 21.12.2026) : le partage d'une émission C5 régénère le lot hors de la boucle de
 * l'API et hors de toute transaction. Preuves sur base attestée (DB-3) :
 *  - pendant le calcul, le projet n'est pas verrouillé : une autre transaction prend son verrou d'écriture, et la route
 *    ne tient aucune connexion du pool (relecture P2-2) ;
 *  - un jalon changé entre les deux transactions (planche recréée : autre incarnation) donne 409 « jalon », rien n'est écrit ;
 *  - un délai ou une panne du travailleur donne 503 motivé, rien n'est écrit.
 * La caractérisation des codes et des octets reste celle de `sandbox-planches.test.ts` (inchangée).
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { creerFeuille, modeleVide, poserJalon, poserRevision, preparerEmissionC5, registreCompte, registreVide } from "@parcours/sandbox-planche-model";

const crochet = vi.hoisted(() => ({ avant: null as null | (() => Promise<void>), remplacer: null as null | unknown }));
vi.mock("../lib/planche-c5-emission-calcul.js", async (original) => {
  const reel = await original<typeof import("../lib/planche-c5-emission-calcul.js")>();
  return {
    ...reel,
    preparerEmissionC5HorsFil: async (...args: Parameters<typeof reel.preparerEmissionC5HorsFil>) => {
      await crochet.avant?.();
      return crochet.remplacer ?? reel.preparerEmissionC5HorsFil(...args);
    },
  };
});

// Connexions du pool prises par l'application et non rendues. Le pool attesté et ses clients sont figés : on les
// enveloppe sans les modifier (connect compté, le reste délégué).
const connexions = vi.hoisted(() => ({ tenues: 0 }));
vi.mock("../db/client.js", async (original) => {
  const reel = await original<typeof import("../db/client.js")>();
  const p = reel.pool;
  const enveloppe = {
    connect: async () => {
      const c = await p.connect();
      connexions.tenues++;
      let rendue = false;
      return { query: c.query, release: (...a: unknown[]) => { if (!rendue) { rendue = true; connexions.tenues--; } return (c.release as (...x: unknown[]) => void)(...a); } };
    },
    query: (...a: unknown[]) => (p.query as (...x: unknown[]) => unknown)(...a),
    end: () => p.end(),
    on: (...a: unknown[]) => (p.on as (...x: unknown[]) => unknown)(...a),
    get totalCount() { return p.totalCount; },
    reel: p,
  };
  return { ...reel, pool: enveloppe };
});

const { createApp } = await import("../app.js");
const { pool: enveloppe } = await import("../db/client.js");
const pool = (enveloppe as unknown as { reel: typeof enveloppe }).reel;
const { resetTestDatabase } = await import("../testing/guarded-test-pool.js");
const { inscrire } = await import("../test-helpers/inscription.js");

const app = createApp();
beforeEach(async () => { crochet.avant = null; crochet.remplacer = null; await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

async function scene(email: string) {
  const a = request.agent(app);
  expect((await inscrire(a, email, "correct-horse-battery")).status).toBe(201);
  const projet = (await a.post("/projects").send({ code: "P.B82", name: "Émission hors fil" })).body.id as string;
  const f = creerFeuille(modeleVide(), { numero: "A101", nom: "Plan initial" });
  if (!f.ok) throw new Error("feuille");
  const m = poserRevision(f.modele, { indice: "A", statut: "Partagé" }).modele;
  const date = "2026-12-20T09:10:00.000Z";
  const j = poserJalon(registreVide(), m, { id: "j1", nom: "Premier", date });
  await a.put("/sandbox/planches/p1").send({ nom: "Plan", modele: m, versionBase: 0, operations: [] }).expect(200);
  await a.put("/sandbox/planches/p1/versions").send({ infos: { altitudeRef: null }, registre: registreCompte(j.registre) }).expect(200);
  await a.put("/sandbox/planches/p1/jalons/j1").send({ contenu: j.contenu }).expect(201);
  const options = { date, sorties: ["pdf", "dxf"], jeu: "Jeu", destinataire: "", schema: "IFC4", georef: false } as const;
  const r = preparerEmissionC5(j.jalon, m, options);
  if (!r.ok) throw new Error(r.motif);
  const demande = { ...options, manifeste: r.lot.empreinteManifeste, sha256: r.sha256, planche: "p1", jalon: "j1", indice: "A", empreinte: j.jalon.empreinte };
  const url = "/sandbox/planches/emissions/projets/" + projet;
  const depot = () => a.post(url).set("Content-Type", "application/zip").set("X-Fadi-Emission", encodeURIComponent(JSON.stringify(demande))).send(Buffer.from(r.lot.octets));
  const emissions = async () => Number((await pool.query("SELECT count(*)::int AS n FROM sandbox_emissions WHERE projet_id=$1", [projet])).rows[0].n);
  return { projet, depot, emissions };
}

describe("B8.2b — émission C5 hors des verrous et de la boucle de l'API", () => {
  it("pendant le calcul, une autre transaction prend le verrou du projet ; le partage aboutit ensuite", async () => {
    const s = await scene("b82-verrou@example.com");
    let verrouPris = false;
    let connexionsTenues = -1;
    crochet.avant = async () => {
      connexionsTenues = connexions.tenues;
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        await c.query("SET LOCAL lock_timeout = '2s'");
        await c.query("SELECT id FROM projects WHERE id=$1 FOR UPDATE", [s.projet]);
        verrouPris = true;
        await c.query("COMMIT");
      } finally { c.release(); }
    };
    const r = await s.depot().expect(200);
    expect(verrouPris).toBe(true);
    expect(connexionsTenues).toBe(0);
    expect(r.body.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await s.emissions()).toBe(1);
  }, 60_000);

  it("planche recréée pendant le calcul (autre incarnation) : 409 « jalon », rien n'est écrit", async () => {
    const s = await scene("b82-jalon@example.com");
    crochet.avant = async () => { await pool.query("UPDATE sandbox_planches SET incarnation=gen_random_uuid() WHERE id='p1'"); };
    await s.depot().expect(409, { error: "jalon" });
    expect(await s.emissions()).toBe(0);
  }, 60_000);

  it("délai ou panne du travailleur : 503 motivé, rien n'est écrit", async () => {
    const s = await scene("b82-panne@example.com");
    for (const motif of ["emission_delai", "emission_indisponible"]) {
      crochet.remplacer = { ok: false, motif };
      await s.depot().expect(503, { error: motif });
    }
    expect(await s.emissions()).toBe(0);
  }, 60_000);
});
