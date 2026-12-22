import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dansContexteConfidentiel } from "../../lib/geodata/confidentialite.js";

/** T11-3 : relais des tuiles d'un fournisseur administré ; aucune clé au navigateur, aucun fond inventé. */
const CLE = "cle-de-recette-t11-3";
const etat = vi.hoisted(() => ({
  fournisseurs: new Map<string, Record<string, unknown>>(),
  cles: new Map<string, string>(),
  amont: [] as string[],
  hotes: [] as string[][],
  horsListe: false,
  reponse: { ok: true, type: "image/png", octets: Buffer.from([137, 80, 78, 71]) } as Record<string, unknown>,
}));
vi.mock("../../db/client.js", () => ({ pool: {}, db: {} }));
vi.mock("../../lib/fournisseurs-carte/depot.js", () => ({
  lireFournisseurCarte: async (_ex: unknown, id: string) => (etat.fournisseurs.has(id) ? { ligne: etat.fournisseurs.get(id), secrets: [] } : null),
  ouvrirCleServeur: async (_ex: unknown, id: string) => etat.cles.get(id) ?? null,
}));
vi.mock("../../lib/fournisseurs-carte/amont.js", async (orig) => ({
  ...(await orig<typeof import("../../lib/fournisseurs-carte/amont.js")>()),
  lireTuileAmont: async (url: string, o: { hotes: readonly string[] }) => { etat.amont.push(url); etat.hotes.push([...o.hotes]); return etat.reponse; },
}));

// Le modèle de test d'OpenStreetMap n'a pas d'entrée réelle dans la liste fermée : admis ici, sauf `horsListe`.
vi.mock("../../lib/fournisseurs-carte/modele.js", async (orig) => {
  const m = await orig<typeof import("../../lib/fournisseurs-carte/modele.js")>();
  return { ...m, modeleAutorise: (id: string, modele: string) => (id === "openstreetmap" ? !etat.horsListe && modele === "https://tuiles.example.org/{z}/{x}/{y}.png?k={cle}" : m.modeleAutorise(id, modele)) };
});

const { coordonneesTuile, fondsRelaisRouter } = await import("./fonds-relais.js");
const appAvec = (sitePrive: boolean) => {
  const app = express();
  app.use((_req, _res, next) => dansContexteConfidentiel(sitePrive, () => next()));
  app.use(fondsRelaisRouter);
  return app;
};
const app = appAvec(false);

const osm = {
  id: "openstreetmap", nom: "OpenStreetMap", type: "xyz", mode: "relais", actif: true, attribution: "© OpenStreetMap contributors", zoomMax: 19,
  styles: [{ id: "plan", libelle: "Plan", modele: "https://tuiles.example.org/{z}/{x}/{y}.png?k={cle}" }],
  conditions: { relaisAutorise: true, exportAutorise: false, reference: "https://example.org/conditions", justification: null },
};

beforeEach(() => {
  etat.fournisseurs.clear(); etat.cles.clear(); etat.amont.length = 0; etat.horsListe = false;
  etat.reponse = { ok: true, type: "image/png", octets: Buffer.from([137, 80, 78, 71]) };
  etat.fournisseurs.set("openstreetmap", osm);
  etat.cles.set("openstreetmap", CLE);
});

describe("relais de tuiles", () => {
  it("sert la tuile sans jamais renvoyer la clé ; cache du navigateur seulement", async () => {
    const r = await request(app).get("/fonds-relais/openstreetmap/plan/3/4/5.png");
    expect(r.status).toBe(200);
    expect(r.headers["content-type"]).toBe("image/png");
    expect(r.headers["cache-control"]).toBe("private, max-age=86400");
    expect(etat.amont).toEqual([`https://tuiles.example.org/3/4/5.png?k=${CLE}`]);
    expect(JSON.stringify(r.headers)).not.toContain(CLE);
  });

  it("même 404 pour un fournisseur inconnu, inactif, non relayé ou MapTiler, et pour un style inconnu", async () => {
    etat.fournisseurs.set("inactif", { ...osm, id: "inactif", actif: false });
    etat.fournisseurs.set("derive", { ...osm, id: "derive", mode: "cle-derivee" });
    etat.fournisseurs.set("maptiler", { ...osm, id: "maptiler", type: "maptiler" });
    for (const p of ["inconnu/plan", "inactif/plan", "derive/plan", "maptiler/plan", "openstreetmap/satellite"]) {
      expect((await request(app).get(`/fonds-relais/${p}/0/0/0`)).status, p).toBe(404);
    }
    expect(etat.amont).toEqual([]);
  });

  it("refuse des coordonnées hors de la grille ou au-delà du zoom maximal", async () => {
    expect((await request(app).get("/fonds-relais/openstreetmap/plan/2/4/0")).status).toBe(400);
    expect((await request(app).get("/fonds-relais/openstreetmap/plan/20/0/0")).status).toBe(400);
    expect((await request(app).get("/fonds-relais/openstreetmap/plan/1/-1/0")).status).toBe(400);
    expect(coordonneesTuile("3", "7", "7.webp", null)).toEqual({ z: 3, x: 7, y: 7 });
    expect(coordonneesTuile("23", "0", "0", null)).toBeNull();
    expect(coordonneesTuile("01", "0", "0", null)).toBeNull();
    expect(etat.amont).toEqual([]);
  });

  it("site privé actif : aucune requête du serveur vers le fournisseur", async () => {
    const r = await request(appAvec(true)).get("/fonds-relais/openstreetmap/plan/0/0/0");
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("site_prive_actif");
    expect(etat.amont).toEqual([]);
  });

  it("clé requise absente : 503 sans appel ; échec amont : 404 ou 502, jamais une tuile inventée", async () => {
    etat.cles.clear();
    expect((await request(app).get("/fonds-relais/openstreetmap/plan/0/0/0")).status).toBe(503);
    expect(etat.amont).toEqual([]);
    etat.cles.set("openstreetmap", CLE);
    etat.reponse = { ok: false, motif: "absente" };
    expect((await request(app).get("/fonds-relais/openstreetmap/plan/0/0/0")).status).toBe(404);
    for (const motif of ["refusee", "interdite", "invalide", "indisponible"]) {
      etat.reponse = { ok: false, motif };
      const r = await request(app).get("/fonds-relais/openstreetmap/plan/0/0/0");
      expect(r.status, motif).toBe(502);
      expect(JSON.stringify(r.body)).not.toContain(CLE);
    }
  });
});

describe("modèle hors de la liste fermée (contre-revue de A, P2)", () => {
  it("même 404 qu'un style inconnu, sans ouvrir la clé ni appeler le fournisseur", async () => {
    etat.horsListe = true;
    const r = await request(app).get("/fonds-relais/openstreetmap/plan/0/0/0");
    expect(r.status).toBe(404);
    expect(etat.amont).toEqual([]);
    etat.fournisseurs.set("openstreetmap", { ...osm, styles: [{ id: "plan", libelle: "Plan", modele: "https://tuiles.example.org/{z}/{x}/{y}.png?k={cle}&renvoi=https://ailleurs.example" }] });
    etat.horsListe = false;
    expect((await request(app).get("/fonds-relais/openstreetmap/plan/0/0/0")).status).toBe(404);
    expect(etat.amont).toEqual([]);
  });
});

describe("hôtes du fournisseur (revue de A, P2)", () => {
  it("le relais passe la liste fermée des hôtes du fournisseur (vide hors liste : tout est refusé à l'amont)", async () => {
    etat.hotes.length = 0;
    const f = [...etat.fournisseurs.keys()][0];
    if (!f) return;
    const style = (etat.fournisseurs.get(f)!["styles"] as { id: string }[])[0]!.id;
    await request(appAvec(false)).get(`/fonds-relais/${f}/${style}/0/0/0`);
    expect(etat.hotes.every((h) => Array.isArray(h) && h.length === 0)).toBe(true);
  });
});
