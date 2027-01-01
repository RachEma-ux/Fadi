/** Ouverture d'une présentation par un autre compte que son auteur : même règle que le lien de consultation. Sans base. */
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ambiancePubliee } from "@parcours/sandbox-planche-model";

vi.mock("../db/client.js", () => ({ pool: { query: vi.fn() }, db: {} }));
const { pool } = await import("../db/client.js");
const { positionAccordee } = await import("../lib/position-accordee.js");
const { presentationLectureRouter } = await import("./sandbox-presentations.js");
const { montreLeLieu, scenesAvecTerrain } = await import("../test-helpers/scene-presentation.js");

const JETON = "a".repeat(32), scenes = scenesAvecTerrain();
const ligne = (o = {}) => ({
  proprietaire_id: "auteur", nom: "Maison", cree_le: new Date("2026-12-01T10:00:00Z"), scene_complete: Buffer.from(scenes.complete, "base64"), scene_allegee: Buffer.from(scenes.allegee, "base64"),
  scene_complete_sans_abords: null, scene_allegee_sans_abords: null, abords: null,
  reglages: { ambiance: ambiancePubliee(undefined), sons: {}, soleil: { x: 0.3, y: -0.5, z: 0.8 } }, ...o,
});
const lire = async (compte: string) => {
  const app = express();
  app.use((req, _res, next) => { (req as unknown as { user: object }).user = { id: compte }; next(); });
  app.use(presentationLectureRouter);
  vi.mocked(pool.query).mockResolvedValue({ rows: [{ ...rangee, mienne: compte === "auteur" }], rowCount: 1 } as never);
  return request(app).get(`/${JETON}`);
};
let rangee = ligne();
beforeEach(() => { rangee = ligne(); });

describe("présentation ouverte par un autre compte", () => {
  it("un membre la lit toujours sans le lieu", async () => {
    const r = await lire("membre");
    expect([r.status, r.headers["cache-control"], montreLeLieu(r.body.publication)]).toEqual([200, "private, no-store", false]);
  }, 30_000);

  it("sans droit relevé à la création, le contrôle commun refuse ; l'auteur relit sa présentation telle quelle", async () => {
    expect(await positionAccordee("auteur", null)).toBe(false);
    expect(await positionAccordee("auteur", { planche: "p", nom: "N", projets: [], dessin: {} as never })).toBe(false);
    expect(montreLeLieu((await lire("auteur")).body.publication)).toBe(true);
  });

  it("une copie dont le lieu ne se retire pas n'est pas montrée, et rien n'en sort", async () => {
    for (const o of [{ nom: "Terrain 111111.25 222222.75" }, { nom: "Site 30.76 / -20.12" }, { scene_complete: Buffer.alloc(40) }]) {
      rangee = ligne(o);
      const r = await lire("membre");
      expect([r.status, r.body.error, r.body.publication]).toEqual([409, "non_montrable", undefined]);
    }
  }, 30_000);
});
