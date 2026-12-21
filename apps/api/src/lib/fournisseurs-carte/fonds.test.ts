import { beforeEach, describe, expect, it, vi } from "vitest";

/** T11-4 : fonds `serveur:*` rendus par /geodata/espace et lus par l'export. */
const etat = vi.hoisted(() => ({ lignes: [] as Record<string, unknown>[], cles: new Map<string, string>(), illisible: false }));
vi.mock("./depot.js", () => ({
  lireFournisseursCarte: async () => etat.lignes.map((l) => ({ ligne: l, secrets: etat.cles.has(l["id"] as string) ? [{ nature: "cle-api", poseLe: "x" }] : [] })),
  lireFournisseurCarte: async (_ex: unknown, id: string) => {
    const l = etat.lignes.find((x) => x["id"] === id);
    return l ? { ligne: l, secrets: [] } : null;
  },
  ouvrirSecret: async (_ex: unknown, id: string) => { if (etat.illisible) throw new Error("illisible"); return etat.cles.get(id) ?? null; },
}));
const { fondServeurPourExport, fondsServeur, fournisseursFournis } = await import("./fonds.js");

const cond = (relais: boolean, exp = false) => ({ relaisAutorise: relais, exportAutorise: exp, reference: relais ? "r" : null, justification: exp ? "j" : null });
const maptiler = { id: "maptiler", nom: "MapTiler", type: "maptiler", mode: "cle-derivee", actif: true, attribution: "MapTiler", zoomMax: null, conditions: cond(false),
  styles: [{ id: "satellite", libelle: "Satellite", modele: "https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg?key={cle}" }, { id: "plan", libelle: "Plan", modele: "https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key={cle}" }] };
const osm = { id: "openstreetmap", nom: "OpenStreetMap", type: "xyz", mode: "relais", actif: true, attribution: "OSM", zoomMax: 19, conditions: cond(true, true),
  styles: [{ id: "plan", libelle: "Plan", modele: "https://tuiles.example.org/{z}/{x}/{y}.png" }] };
const ex = {} as never;

beforeEach(() => { etat.lignes = [maptiler, osm]; etat.cles = new Map([["maptiler", "cle derivee"]]); etat.illisible = false; });

describe("fondsServeur", () => {
  it("relais : adresse de Fadi sans clé ; clé dérivée : modèle avec la clé encodée", async () => {
    const f = await fondsServeur(ex, { relaisPermis: true });
    expect(f.map((x) => x.id)).toEqual(["serveur:maptiler:satellite", "serveur:maptiler:plan", "serveur:openstreetmap:plan"]);
    expect(f[0]).toMatchObject({ libelle: "MapTiler — Satellite", export: false, tuiles: ["https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg?key=cle%20derivee"] });
    expect(f[2]).toMatchObject({ libelle: "OpenStreetMap", export: true, zoomMax: 19, tuiles: ["/geodata/api/fonds-relais/openstreetmap/plan/{z}/{x}/{y}"] });
  });

  it("site privé actif : aucun fond relayé (les fonds à clé dérivée restent, demandés par le navigateur)", async () => {
    expect((await fondsServeur(ex, { relaisPermis: false })).map((x) => x.id)).toEqual(["serveur:maptiler:satellite", "serveur:maptiler:plan"]);
  });

  it("aucun fond pour un fournisseur inactif, sans la clé requise, ou dont la clé ne s'ouvre pas", async () => {
    etat.lignes = [{ ...maptiler, actif: false }, osm];
    expect((await fondsServeur(ex, { relaisPermis: true })).map((x) => x.id)).toEqual(["serveur:openstreetmap:plan"]);
    etat.lignes = [maptiler];
    etat.cles.clear();
    expect(await fondsServeur(ex, { relaisPermis: true })).toEqual([]);
    etat.cles.set("maptiler", "k");
    etat.illisible = true;
    expect(await fondsServeur(ex, { relaisPermis: true })).toEqual([]);
  });

  it("MapTiler n'est jamais relayé, même déclaré en relais", async () => {
    etat.lignes = [{ ...maptiler, mode: "relais", conditions: cond(true) }];
    expect(await fondsServeur(ex, { relaisPermis: true })).toEqual([]);
  });
});

describe("fondServeurPourExport", () => {
  it("rend libellé, attribution et droit d'export, sans clé ; null hors serveur:* ou inconnu", async () => {
    expect(await fondServeurPourExport(ex, "serveur:openstreetmap:plan")).toEqual({ libelle: "OpenStreetMap", attribution: "OSM", export: true });
    expect(await fondServeurPourExport(ex, "serveur:maptiler:satellite")).toEqual({ libelle: "MapTiler — Satellite", attribution: "MapTiler", export: false });
    expect(await fondServeurPourExport(ex, "serveur:maptiler:inconnu")).toBeNull();
    expect(await fondServeurPourExport(ex, "navigateur:maptiler:satellite")).toBeNull();
  });
});

describe("fournisseursFournis (Paramètres, T11 plan §9)", () => {
  it("mêmes règles que fondsServeur, résumé sans adresse ni clé", async () => {
    const f = await fournisseursFournis(ex, { relaisPermis: true });
    expect(f).toEqual([
      { id: "maptiler", nom: "MapTiler", styles: ["Satellite", "Plan"], mode: "cle-derivee", attribution: "MapTiler" },
      { id: "openstreetmap", nom: "OpenStreetMap", styles: ["Plan"], mode: "relais", attribution: "OSM" },
    ]);
    expect(JSON.stringify(f)).not.toMatch(/cle derivee|https?:|\{z\}/);
  });
  it("site privé actif : relais absents ; fournisseur sans clé lisible : absent", async () => {
    expect((await fournisseursFournis(ex, { relaisPermis: false })).map((x) => x.id)).toEqual(["maptiler"]);
    etat.cles.clear();
    expect((await fournisseursFournis(ex, { relaisPermis: false }))).toEqual([]);
  });
});
