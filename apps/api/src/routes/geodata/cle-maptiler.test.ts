import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * T11-5 et revue de A (P1) : jeton navigateur MapTiler remis seulement à un compte GeoData actif, pour un usage déclaré ;
 * jamais la clé serveur ; chaque remise et chaque refus journalisés sans la valeur ; jamais en cache.
 */
const CLE = "jeton-restreint-de-recette-t11-5";
const etat = vi.hoisted(() => ({
  fournisseur: null as Record<string, unknown> | null, jeton: null as string | null, panne: false, prive: false,
  eligible: true, journal: [] as unknown[][], ouvertes: [] as string[],
}));
vi.mock("../../db/client.js", () => ({ pool: {}, db: {} }));
vi.mock("../../lib/fournisseurs-carte/depot.js", () => ({
  lireFournisseurCarte: async (_ex: unknown, id: string) => (id === "maptiler" && etat.fournisseur ? { ligne: etat.fournisseur, secrets: [] } : null),
  ouvrirJetonNavigateur: async () => { etat.ouvertes.push("jeton-navigateur"); if (etat.panne) throw new Error("chiffrement absent"); return etat.jeton; },
  ouvrirSecret: async () => { etat.ouvertes.push("cle-api"); return "CLE-SERVEUR-JAMAIS-RENDUE"; },
  ouvrirCleServeur: async () => { etat.ouvertes.push("cle-api"); return "CLE-SERVEUR-JAMAIS-RENDUE"; },
}));
vi.mock("../../lib/geodata/acces.js", async (orig) => ({
  ...(await orig<typeof import("../../lib/geodata/acces.js")>()),
  requete: async () => (etat.eligible ? [{ un: 1 }] : []),
  journal: async (...a: unknown[]) => { etat.journal.push(a); },
}));
vi.mock("../../lib/geodata/confidentialite.js", () => ({ sortieRefusee: () => (etat.prive ? "site_prive" : null) }));
vi.mock("../../lib/fournisseurs-carte/fonds.js", () => ({
  fournisseursFournis: async (_ex: unknown, o: { relaisPermis: boolean }) => [{ id: "maptiler", nom: "MapTiler", styles: ["Satellite"], mode: "cle-derivee", attribution: "MapTiler" }, ...(o.relaisPermis ? [{ id: "osm", nom: "OSM", styles: ["Plan"], mode: "relais", attribution: "OSM" }] : [])],
}));
const { cleMaptilerRouter, ACTION_REMISE, jetonPermisPourEspace } = await import("./cle-maptiler.js");
const { readFileSync } = await import("node:fs");
const app = express().use((req, _res, next) => { (req as unknown as { user: { id: string } }).user = { id: "u_compte" }; next(); }).use(cleMaptilerRouter);
const maptiler = { id: "maptiler", nom: "MapTiler", type: "maptiler", mode: "cle-derivee", actif: true, styles: [], attribution: "MapTiler", zoomMax: null, conditions: {} };

beforeEach(() => {
  etat.fournisseur = { ...maptiler }; etat.jeton = CLE; etat.panne = false; etat.prive = false; etat.eligible = true;
  etat.journal.length = 0; etat.ouvertes.length = 0;
});

describe("GET /cle-maptiler", () => {
  it("rend le jeton navigateur pour un usage déclaré, journalise la remise sans la valeur, jamais en cache", async () => {
    for (const usage of ["fond", "altimetrie", "parcelle"]) {
      etat.journal.length = 0;
      const r = await request(app).get(`/cle-maptiler?usage=${usage}`);
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ cle: CLE });
      expect(r.headers["cache-control"]).toBe("private, no-store");
      expect(etat.journal).toEqual([["u_compte", ACTION_REMISE, "maptiler", "succes", { usage }]]);
      expect(JSON.stringify(etat.journal)).not.toContain(CLE);
    }
    expect(etat.ouvertes.every((n) => n === "jeton-navigateur")).toBe(true);
  });

  it("usage absent ou inconnu : 400, refus journalisé, aucun secret ouvert", async () => {
    for (const q of ["", "?usage=geocodage", "?usage=fond&usage=altimetrie"]) {
      etat.journal.length = 0;
      const r = await request(app).get(`/cle-maptiler${q}`);
      expect(r.status).toBe(400);
      expect(r.body.error).toBe("usage_invalide");
      expect(etat.journal[0]?.[3]).toBe("refus");
    }
    expect(etat.ouvertes).toEqual([]);
  });

  it("compte sans espace ni rôle GeoData : 403, refus journalisé, aucun secret ouvert", async () => {
    etat.eligible = false;
    const r = await request(app).get("/cle-maptiler?usage=fond");
    expect(r.status).toBe(403);
    expect(r.body.error).toBe("compte_non_eligible");
    expect(etat.journal).toEqual([["u_compte", ACTION_REMISE, "maptiler", "refus", { usage: "fond", motif: "compte_non_eligible" }]]);
    expect(etat.ouvertes).toEqual([]);
  });

  it("même 404 sans fournisseur, inactif, hors clé dérivée, sans jeton confirmé ou illisible ; jamais la clé serveur", async () => {
    const cas: (() => void)[] = [
      () => { etat.fournisseur = null; },
      () => { etat.fournisseur = { ...maptiler, actif: false }; },
      () => { etat.fournisseur = { ...maptiler, mode: "relais" }; },
      () => { etat.jeton = null; },
      () => { etat.panne = true; },
    ];
    for (const poser of cas) {
      etat.fournisseur = { ...maptiler }; etat.jeton = CLE; etat.panne = false;
      poser();
      const r = await request(app).get("/cle-maptiler?usage=fond");
      expect(r.status).toBe(404);
      expect(r.body.error).toBe("non_fournie");
      expect(JSON.stringify(r.body)).not.toMatch(new RegExp(`${CLE}|CLE-SERVEUR`));
    }
    expect(etat.ouvertes).not.toContain("cle-api");
  });
});

describe("GET /espace : jeton navigateur aux conditions de /cle-maptiler (revue de A, P1)", () => {
  it("permis seulement pour l'usage fond déclaré et un compte GeoData actif", async () => {
    expect(await jetonPermisPourEspace("u_compte", "fond")).toBe(true);
    for (const usage of [undefined, "", "altimetrie", ["fond"]]) expect(await jetonPermisPourEspace("u_compte", usage)).toBe(false);
    etat.eligible = false;
    expect(await jetonPermisPourEspace("u_compte", "fond")).toBe(false);
  });

  it("l'éligibilité est lue AVANT la création de l'espace au premier accès, et passe aux fonds", () => {
    const source = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
    const route = source.slice(source.indexOf('geodataRouter.get("/espace"'));
    const garde = route.indexOf("jetonPermisPourEspace(req.user!.id, req.query[\"usage\"])");
    expect(garde).toBeGreaterThan(0);
    expect(garde).toBeLessThan(route.indexOf("espacePersonnel("));
    expect(route).toMatch(/fondsServeurEtRemises\(db, \{[^}]*jetonPermis \}\)/);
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
    // revue de A (P1) : la clé dérivée n'est annoncée qu'à un compte GeoData actif
    etat.prive = false; etat.eligible = false;
    r = await request(app).get("/fonds-fournis");
    expect(r.body.fournisseurs.map((f: { id: string }) => f.id)).toEqual(["osm"]);
    expect(etat.ouvertes).toEqual([]);
  });
});
