import { randomUUID } from "node:crypto";
import { afterAll, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { lecteurCatalogues } from "../lib/catalogues-db.js";
import { inscrire } from "../test-helpers/inscription.js";

vi.mock("../testing/test-database.js", async (importOriginal) => {
  const { createRuntimeTestPool } = await importOriginal<typeof import("../testing/test-database.js")>();
  return { createRuntimeTestPool: () => createRuntimeTestPool(1) };
});

afterAll(() => pool.end());

it("lit le catalogue et l’archive à cache froid avec un seul client DB-3", async () => {
  const client = request.agent(createApp());
  expect((await inscrire(client, `catalogue-archive-${randomUUID()}@example.com`, "correct-horse-battery")).status).toBe(201);
  const projet = await client.post("/projects").send({ code: "P.POOL", name: "Client DB-3 unique" });
  expect(projet.status).toBe(201);
  const url = `/projects/${projet.body.id as string}`;
  lecteurCatalogues.vider();
  const catalogue = await client.get(`${url}/documents`).timeout(8_000);
  expect(catalogue.status).toBe(200);
  expect(catalogue.body).toMatchObject({ modelRevision: 0, documents: expect.any(Array) });
  expect(lecteurCatalogues.versionEnCache("harmonie-profils")).toBeNull();

  lecteurCatalogues.vider();
  const archive = await client.get(`${url}/archive`).timeout(8_000);
  expect(archive.status).toBe(200);
  expect(archive.body).toMatchObject({ project: { modelRevision: 0 }, manifeste: { identites: { revision: 0 } } });
  expect(lecteurCatalogues.versionEnCache("harmonie-profils")).toBeNull();
});
