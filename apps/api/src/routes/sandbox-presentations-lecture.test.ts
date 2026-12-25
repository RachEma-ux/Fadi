/** Ouverture d'une présentation par un autre compte que son auteur : même règle que le lien de consultation. Sans base. */
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ambiancePubliee } from "@parcours/sandbox-planche-model";

vi.mock("../db/client.js", () => ({ pool: { query: vi.fn() }, db: {} }));
vi.mock("../lib/position-accordee.js", async (original) => ({ ...(await original<object>()), positionAccordee: vi.fn() }));
const { pool } = await import("../db/client.js");
const accord = vi.mocked((await import("../lib/position-accordee.js")).positionAccordee);
const { positionAccordee } = await vi.importActual<typeof import("../lib/position-accordee.js")>("../lib/position-accordee.js");
const { presentationLectureRouter } = await import("./sandbox-presentations.js");
const { montreLeLieu, scenesAvecTerrain } = await import("../test-helpers/scene-presentation.js");

const JETON = "a".repeat(32), scenes = scenesAvecTerrain();
const ligne = (o = {}) => ({
  proprietaire_id: "auteur", nom: "Maison", cree_le: new Date("2026-12-01T10:00:00Z"), scene_complete: Buffer.from(scenes.complete, "base64"), scene_allegee: Buffer.from(scenes.allegee, "base64"),
  reglages: { ambiance: ambiancePubliee(undefined), sons: {}, soleil: { x: 0.3, y: -0.5, z: 0.8 } }, ...o,
});
const lire = async (compte: string) => {
  const app = express();
  app.use((req, _res, next) => { (req as unknown as { user: object }).user = { id: compte }; next(); });
  app.use(presentationLectureRouter);
  return request(app).get(`/${JETON}`);
};
beforeEach(() => {
  accord.mockReset();
  vi.mocked(pool.query).mockResolvedValue({ rows: [ligne()], rowCount: 1 } as never);
});

describe("présentation ouverte par un autre compte", () => {
  it.each([["refusé", false], ["accordé", true]])("droit %s : la présentation suit la réponse du contrôle commun", async (_nom, droit) => {
    accord.mockResolvedValue(droit);
    const r = await lire("membre");
    expect(accord).toHaveBeenCalledWith("auteur", null);
    expect([r.status, r.headers["cache-control"], montreLeLieu(r.body.publication)]).toEqual([200, "private, no-store", droit]);
  }, 30_000);

  it("sans droit relevé à la création, le contrôle commun refuse ; l'auteur relit sa présentation telle quelle", async () => {
    expect(await positionAccordee("auteur", null)).toBe(false);
    expect(await positionAccordee("auteur", { planche: "p", nom: "N", projets: [], dessin: {} as never })).toBe(false);
    expect(montreLeLieu((await lire("auteur")).body.publication)).toBe(true);
    expect(accord).not.toHaveBeenCalled();
  });

  it("une copie dont le lieu ne se retire pas répond comme une adresse inconnue", async () => {
    accord.mockResolvedValue(false);
    for (const o of [{ nom: "Terrain 111111.25 222222.75" }, { nom: "Site 30.76 / -20.12" }, { scene_complete: Buffer.alloc(40) }]) {
      vi.mocked(pool.query).mockResolvedValue({ rows: [ligne(o)], rowCount: 1 } as never);
      const r = await lire("membre");
      expect([r.status, r.body]).toEqual([404, { error: "indisponible", message: "Présentation indisponible." }]);
    }
  }, 30_000);
});
