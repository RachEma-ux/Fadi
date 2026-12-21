/**
 * Banc B8.2f (CE-08) : actualité des publications Studio, calculée à chaque lecture (`studio-publications.ts`).
 * Base simulée en mémoire (aucune entrée-sortie PostgreSQL) : seul le calcul est mesuré. Lancer depuis apps/api :
 * B82F_BANC=1 [B82F_OBJETS=50] [B82F_TAILLES=10,100,500] [B82F_REPS=21] [B82F_SORTIE=fichier.json]
 * npx vitest run --config ../../scripts/bench/vitest-banc-api.config.mts
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("../../apps/api/src/db/client.js", async () => ({ db: (await import("../../apps/api/src/testing/studio-base-simulee.js")).baseSimulee() }));
vi.mock("../../apps/api/src/middleware/require-auth.js", async () => (await import("../../apps/api/src/testing/studio-base-simulee.js")).authSimulee());
vi.mock("../../apps/api/src/lib/owned-project.js", async (original) => (await import("../../apps/api/src/testing/studio-base-simulee.js")).accesSimule(await original<typeof import("../../apps/api/src/lib/owned-project.js")>()));
vi.mock("../../apps/api/src/lib/step-rows.js", () => ({ lockProject: vi.fn(async () => undefined) }));
vi.mock("../../apps/api/src/lib/atelier-exact.js", () => ({ TYPE_CREER_EXACT: "solideExact.creer", revaliderSolidesExacts: vi.fn() }));
vi.mock("../../apps/api/src/lib/atelier-events.js", () => ({ EVENEMENT_COMMANDE_VALIDEE: "atelier.commande.validee", enregistrerEvenement: vi.fn() }));
vi.mock("../../apps/api/src/lib/atelier-modele.js", () => ({ chargerModele: vi.fn(), creerModeleVide: vi.fn(), persisterDifferentiel: vi.fn() }));
vi.mock("../../apps/api/src/lib/atelier-refexterne.js", () => ({ controlerRattachements: vi.fn() }));
import express from "express";
import request from "supertest";
import { writeFileSync } from "node:fs";
import { STUDIO_CONTRACT } from "@parcours/atelier-model";
import { studioRouter } from "../../apps/api/src/routes/studio.js";
import { initialiserProjet } from "../../apps/api/src/testing/studio-base-simulee.js";

const app = express();
app.use("/projects/:projectId/studio", studioRouter);
const S = "/projects/p/studio", V = `${S}/studies/s/variants/v`, PUBS = `${S}/studies/s/publications`;
async function ok(m: "get" | "post", url: string, corps?: unknown) {
  const r = request(app)[m](url).set("x-acteur", "proprietaire");
  const res = corps === undefined ? await r : await r.send(corps as object);
  if (res.status >= 300) throw new Error(`${m} ${url} ${res.status} ${JSON.stringify(res.body).slice(0, 300)}`);
  return res.body as Record<string, any>;
}
const OBJ = Number(process.env.B82F_OBJETS ?? 50), TAILLES = (process.env.B82F_TAILLES ?? "10,100,500").split(",").map(Number), REPS = Number(process.env.B82F_REPS ?? 21);
const p95 = (t: number[]) => { const s = [...t].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]!; };
const med = (t: number[]) => { const s = [...t].sort((a, b) => a - b); return s[s.length >> 1]!; };
async function temps(fn: () => Promise<unknown>, reps: number) { const t: number[] = []; for (let i = 0; i < reps; i++) { const a = performance.now(); await fn(); t.push(performance.now() - a); } return { mediane: +med(t).toFixed(2), p95: +p95(t).toFixed(2) }; }

describe.skipIf(!process.env.B82F_BANC)("banc B8.2f", () => {
  const resultats: unknown[] = [];
  beforeAll(initialiserProjet);
  it("mesure", async () => {
    const v = await ok("get", V);
    const commands = Array.from({ length: OBJ }, (_, i) => ({ toolId: "studio.solide.boite", params: { id: `b${i}`, type: "box", placement: { origin: { x: (i % 10) * 3, y: Math.floor(i / 10) * 3, z: 0 }, rotation: 0 }, width: 2, depth: 1, height: 3 } }));
    await ok("post", `${V}/commands`, { contractVersion: STUDIO_CONTRACT, requestId: "banc", baseRevisionId: v["variant"]["headRevisionId"], commands });
    let n = 0;
    for (const taille of TAILLES) {
      const a = performance.now();
      while (n < taille) await ok("post", `${V}/publications`, { title: `D${String(n++).padStart(4, "0")}`, contenu: n % 2 ? "dessin-2d" : "complet" });
      const creation = +(performance.now() - a).toFixed(0);
      const liste = await ok("get", PUBS);
      // Lecture exacte d'un dossier complet (SVG, DXF, IFC, feuille PDF régénérés à chaque lecture).
      const id = (liste["publications"] as { id: string; contenu: string }[]).find((p) => p.contenu === "complet")!.id;
      const lList = await temps(() => ok("get", PUBS), REPS);
      const lUn = await temps(() => ok("get", `${PUBS}/${id}`), REPS);
      resultats.push({ dossiers: taille, objets: OBJ, creationMs: creation, liste: lList, lectureExacte: lUn });
      console.log(JSON.stringify(resultats.at(-1)));
    }
    if (process.env.B82F_SORTIE) writeFileSync(process.env.B82F_SORTIE, JSON.stringify(resultats, null, 2));
    expect(resultats.length).toBe(TAILLES.length);
  }, 3_600_000);
});
