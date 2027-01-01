/** GWS-568 : `GEODATA_ENABLED=false` coupe toute l'API GeoData sans toucher aux données. Base simulée : aucune requête. */
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

const query = vi.fn(async () => ({ rows: [], rowCount: 0 })), connect = vi.fn(async () => ({ query, release: vi.fn() }));
vi.mock("../../db/client.js", () => ({ pool: { query, connect }, db: {} }));
const { geodataRouter } = await import("./index.js");

let base = "", fermer = () => {}, compte: { id: string } | null = null;
beforeAll(async () => {
  const serveur = express().use((req, _res, next) => { if (compte) (req as unknown as { user: unknown }).user = compte; next(); })
    .use("/geodata/api", geodataRouter).listen(0, "127.0.0.1");
  await once(serveur, "listening");
  base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}/geodata/api`;
  fermer = () => serveur.close();
});
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); compte = null; });
afterAll(() => fermer());

const DEMANDES = [
  ["GET", "/espace"], ["GET", "/couches"], ["GET", "/zones"], ["POST", "/zones"], ["DELETE", "/categories/c"], ["POST", "/decoupages"],
  ["GET", "/terrain/sources"], ["GET", "/prix/sources"], ["POST", "/admin/versions/v/publier"], ["POST", "/admin/versions/v/retirer"], ["GET", "/inconnue"],
] as const;

it("coupé : 404 partout, connecté ou non, sans une seule lecture ni écriture en base", async () => {
  vi.stubEnv("GEODATA_ENABLED", "false");
  for (const c of [null, { id: "u" }]) {
    compte = c;
    for (const [method, chemin] of DEMANDES) {
      const r = await fetch(base + chemin, { method, ...(method === "POST" ? { headers: { "Content-Type": "application/json" }, body: "{}" } : {}) });
      expect([chemin, r.status, await r.json()]).toEqual([chemin, 404, { error: "not_found", message: "GeoData n'est pas activé sur ce serveur." }]);
    }
  }
  expect(query).not.toHaveBeenCalled();
  expect(connect).not.toHaveBeenCalled();
});

it("la coupure se lève sans redémarrage : la garde du compte répond de nouveau", async () => {
  for (const valeur of ["", "true", "non"]) {
    vi.stubEnv("GEODATA_ENABLED", valeur);
    expect((await fetch(`${base}/espace`)).status).toBe(401);
  }
});
