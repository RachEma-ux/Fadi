/** Un lecteur de fichier lent ou arrêté du dehors : 503 et `Retry-After`, jamais « trop lourd ». Vraies routes, sans base. */
import http from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ issue: vi.fn() }));
vi.mock("../db/client.js", () => ({ db: {}, pool: { query: vi.fn(), connect: vi.fn() } }));
vi.mock("../lib/owned-project.js", () => ({ projectOr404: async () => ({ id: "p", modelRevision: 0 }), loadProjectAccess: vi.fn(), projectAccessRefusal: vi.fn() }));
vi.mock("../lib/lecture-a-part.js", async (original) => ({ ...(await original<object>()), executerAPart: m.issue }));
import { atelierCommandsRouter } from "./atelier-commands.js";
import { sandboxReferencesRouter } from "./sandbox-references.js";

const STEP = "ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN'));\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n";
let serveur: http.Server, adresse = "";
beforeAll(async () => {
  const app = express();
  app.use((req, _res, next) => { req.user = { id: "a" } as never; next(); });
  app.use("/projects/:projectId/atelier", atelierCommandsRouter);
  app.use("/sandbox/references", sandboxReferencesRouter);
  serveur = app.listen(0);
  await new Promise((f) => serveur.once("listening", f));
  adresse = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((f) => serveur.close(f)));
beforeEach(() => vi.clearAllMocks());

const envoyer = (chemin: string) => fetch(adresse + chemin, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: STEP });

describe.each([
  ["IFC de l'Atelier", "/projects/p/atelier/import-ifc"],
  ["STEP de l'Atelier", "/projects/p/atelier/import-step?niveauId=n"],
  ["STEP de la Planche", "/sandbox/references/lire-step"],
])("%s", (_nom, chemin) => {
  it.each([["délai passé", { etat: "interrompue", cause: "delai" }], ["lecteur arrêté du dehors", { etat: "indisponible" }]])("%s : 503, à refaire", async (_cas, issue) => {
    m.issue.mockResolvedValue(issue);
    const r = await envoyer(chemin);
    expect([r.status, r.headers.get("retry-after")]).toEqual([503, "5"]);
    expect(JSON.stringify(await r.json())).toMatch(/lecture-indisponible.*Réessayez dans un instant|step_indisponible/);
  });

  it("mémoire du lecteur dépassée : 413, le fichier est trop lourd", async () => {
    m.issue.mockResolvedValue({ etat: "interrompue", cause: "memoire" });
    const r = await envoyer(chemin);
    expect([r.status, r.headers.get("retry-after")]).toEqual([413, null]);
    expect(JSON.stringify(await r.json())).toMatch(/fichier-trop-lourd|step_limite/);
  });
});
