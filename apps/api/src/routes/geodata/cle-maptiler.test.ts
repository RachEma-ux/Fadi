import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** T11-5 : clé MapTiler fournie par la plateforme ; rien sans fournisseur actif en clé dérivée, jamais en cache. */
const CLE = "cle-restreinte-de-recette-t11-5";
const etat = vi.hoisted(() => ({ fournisseur: null as Record<string, unknown> | null, cle: null as string | null, panne: false, prive: false }));
vi.mock("../../db/client.js", () => ({ pool: {}, db: {} }));
vi.mock("../../lib/fournisseurs-carte/depot.js", () => ({
  lireFournisseurCarte: async (_ex: unknown, id: string) => (id === "maptiler" && etat.fournisseur ? { ligne: etat.fournisseur, secrets: [] } : null),
  ouvrirSecret: async () => { if (etat.panne) throw new Error("chiffrement absent"); return etat.cle; },
}));
vi.mock("../../lib/geodata/confidentialite.js", () => ({ sortieRefusee: () => (etat.prive ? "site_prive" : null) }));
vi.mock("../../lib/fournisseurs-carte/fonds.js", () => ({
  fournisseursFournis: async (_ex: unknown, o: { relaisPermis: boolean }) => [{ id: "maptiler", nom: "MapTiler", styles: ["Satellite"], mode: "cle-derivee", attribution: "MapTiler" }, ...(o.relaisPermis ? [{ id: "osm", nom: "OSM", styles: ["Plan"], mode: "relais", attribution: "OSM" }] : [])],
}));
const { cleMaptilerRouter } = await import("./cle-maptiler.js");
const app = express().use(cleMaptilerRouter);
const maptiler = { id: "maptiler", nom: "MapTiler", type: "maptiler", mode: "cle-derivee", actif: true, styles: [], attribution: "© MapTiler", zoomMax: null, conditions: {} };

beforeEach(() => { etat.fournisseur = { ...maptiler }; etat.cle = CLE; etat.panne = false; });

describe("GET /cle-maptiler", () => {
  it("rend la clé restreinte posée par l'admin, jamais mise en cache", async () => {
    const r = await request(app).get("/cle-maptiler");
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ cle: CLE });
    expect(r.headers["cache-control"]).toBe("private, no-store");
  });
  it("même 404 sans fournisseur, inactif, hors clé dérivée, sans clé ou clé illisible ; rien n'est révélé", async () => {
    const cas: (() => void)[] = [
      () => { etat.fournisseur = null; },
      () => { etat.fournisseur = { ...maptiler, actif: false }; },
      () => { etat.fournisseur = { ...maptiler, mode: "relais" }; },
      () => { etat.cle = null; },
      () => { etat.panne = true; },
    ];
    for (const poser of cas) {
      etat.fournisseur = { ...maptiler }; etat.cle = CLE; etat.panne = false;
      poser();
      const r = await request(app).get("/cle-maptiler");
      expect(r.status).toBe(404);
      expect(r.body.error).toBe("non_fournie");
      expect(JSON.stringify(r.body)).not.toContain(CLE);
    }
  });
});

describe("GET /fonds-fournis (Paramètres)", () => {
  it("résumé des fournisseurs fournis, jamais en cache ; relais retirés pendant un site privé", async () => {
    let r = await request(app).get("/fonds-fournis");
    expect(r.status).toBe(200);
    expect(r.headers["cache-control"]).toBe("private, no-store");
    expect(r.body.fournisseurs.map((f: { id: string }) => f.id)).toEqual(["maptiler", "osm"]);
    etat.prive = true;
    r = await request(app).get("/fonds-fournis");
    expect(r.body.fournisseurs.map((f: { id: string }) => f.id)).toEqual(["maptiler"]);
    etat.prive = false;
  });
});
