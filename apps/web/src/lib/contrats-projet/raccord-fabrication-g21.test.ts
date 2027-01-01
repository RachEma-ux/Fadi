import { describe, expect, it, vi } from "vitest";
import { exemple } from "./exemple-k1.test-utils";
import { controlerReliefG21, type DemandeReliefG21 } from "./raccord-fabrication-g21";
import { reliefPourImpression } from "../../components/terrain-a10/relief-impression";
import type { TerrainSceneA10 } from "./terrain-scene-a10";

/** G21-a : le contrôle relit le document au serveur, le compare au fichier et au dessin, puis contrôle l'impression. */
const { contrat: base, attendu: portee } = exemple();
const terrain = { ...base.terrain!, profils: base.terrain!.profils.map((rang) => rang.map((p) => ({ ...p, couverte: true }))) };
const contrat = { ...base, terrain };
const recu = (altitude: (i: number, j: number) => number | null = (i, j) => 10 + i + j) => ({
  versionId: terrain.versionId, empreinteVersion: terrain.empreinteVersion, produit: terrain.produit,
  systemeVertical: terrain.systemeVertical, empreinteSite: contrat.site.empreinte,
  profils: terrain.profils.map((rang, i) => rang.map((p, j) => ({ lon: p.lon, lat: p.lat, altitude: altitude(i, j) }))),
});
const dessin = { longitude: 0, latitude: 33, nord: 0, zero: 0, systemeVertical: terrain.systemeVertical };
// Grille de 0,01° (≈ 930 × 1 110 m) au 1:10 000 : ≈ 93 × 111 mm, socle de 2 mm.
const demande: DemandeReliefG21 = { echelle: 10_000, plateauMm: [220, 220, 250], seuilMm: 0.8, socleMm: 2 };
const relireAvec = (r = recu()) => vi.fn(async () => ({ contrat, portee, recu: r, qualification: null }));
const controler = (opts: { brut?: unknown; d?: typeof dessin | null; dem?: Partial<DemandeReliefG21>; relire?: ReturnType<typeof relireAvec>; signal?: AbortSignal; refus?: (e: unknown) => boolean } = {}) =>
  controlerReliefG21(opts.brut ?? contrat, opts.d === undefined ? dessin : opts.d, { ...demande, ...opts.dem },
    opts.relire ?? relireAvec(), opts.signal ?? new AbortController().signal, opts.refus ?? (() => false));

describe("controlerReliefG21", () => {
  it("relief complet sur le site du dessin : tient sur le plateau, grille relue rendue", async () => {
    const { resultat, grille } = await controler();
    expect(resultat).toMatchObject({ ok: true });
    expect(grille?.flat().every((p) => p !== null)).toBe(true);
  });

  it("socle non saisi : refus avant toute relecture", async () => {
    const relire = relireAvec();
    expect((await controler({ dem: { socleMm: Number.NaN }, relire })).resultat).toEqual({ ok: false, motif: "socle" });
    expect(relire).not.toHaveBeenCalled();
  });

  it("site d'un autre dessin, ou ±0,00 différent : refus « site »", async () => {
    expect((await controler({ d: { ...dessin, latitude: 34 } })).resultat).toEqual({ ok: false, motif: "site" });
    expect((await controler({ d: { ...dessin, zero: 12 } })).resultat).toEqual({ ok: false, motif: "site" });
    expect((await controler({ d: null })).resultat).toEqual({ ok: false, motif: "site" });
  });

  it("403 du serveur : « droits » ; autre erreur : « document »", async () => {
    const relire = vi.fn(async () => { throw new Error("403"); });
    expect((await controler({ relire, refus: () => true })).resultat).toEqual({ ok: false, motif: "droits" });
    expect((await controler({ relire, refus: () => false })).resultat).toEqual({ ok: false, motif: "document" });
  });

  it("document modifié après l'ouverture : refus « document »", async () => {
    const brut = { ...contrat, repere: { ...contrat.repere, nord: 10 } };
    expect((await controler({ brut })).resultat).toEqual({ ok: false, motif: "document" });
  });

  it("annulation pendant la relecture : « annule », rien d'autre", async () => {
    const a = new AbortController();
    const relire = vi.fn(async () => { a.abort(); throw new Error("abandon"); });
    expect((await controler({ relire, signal: a.signal, refus: () => true })).resultat).toEqual({ ok: false, motif: "annule" });
  });

  it("lacune apparue à la relecture : refus avec le nombre de points manquants, rien n'est comblé", async () => {
    const relire = relireAvec(recu((i, j) => (i === 1 && j === 0 ? null : 5)));
    expect((await controler({ relire })).resultat).toEqual({ ok: false, motif: "couverture", manquants: 1, total: 4 });
  });

  // Mêmes refus que le relief affiché en 3D (`tuilage-k1.ts`) : un relief que la vue écarte ne se fabrique pas.
  it.each<[string, (r: ReturnType<typeof recu>) => ReturnType<typeof recu>]>([
    ["un autre site", (r) => ({ ...r, empreinteSite: "0".repeat(64) })],
    ["une autre version", (r) => ({ ...r, versionId: "autre-version" })],
    ["une autre empreinte de version", (r) => ({ ...r, empreinteVersion: "0".repeat(64) })],
    ["un autre produit", (r) => ({ ...r, produit: r.produit === "MNT" ? "MNS" : "MNT" })],
    ["un autre système vertical", (r) => ({ ...r, systemeVertical: "AUTRE" })],
    ["un point décalé", (r) => ({ ...r, profils: r.profils.map((rang, i) => rang.map((p, j) => (i + j ? p : { ...p, lon: p.lon + 0.001 }))) })],
    ["deux rangs inversés", (r) => ({ ...r, profils: [...r.profils].reverse() })],
    ["une altitude illisible", (r) => ({ ...r, profils: r.profils.map((rang, i) => rang.map((p, j) => (i + j ? p : { ...p, altitude: Number.NaN }))) })],
  ])("relief relu pour %s : refus « document », sans grille", async (_cas, changer) => {
    expect(await controler({ relire: relireAvec(changer(recu())) })).toEqual({ resultat: { ok: false, motif: "document" }, grille: null });
  });

  it("paroi : largeur ou longueur imprimée sous la paroi minimale = refus, même avec un socle épais", async () => {
    // Au 1:1 000 000, l'emprise imprimée est d'environ 0,9 × 1,1 mm : plus mince qu'une paroi de 1,2 mm.
    expect((await controler({ dem: { echelle: 1_000_000, socleMm: 5, seuilMm: 1.2 } })).resultat).toMatchObject({ ok: false, motif: "epaisseurs" });
    expect((await controler({ dem: { socleMm: 0.5, seuilMm: 0.8 } })).resultat).toMatchObject({ ok: false, motif: "epaisseurs" });
  });
});

describe("reliefPourImpression", () => {
  const scene = { etat: "evalue", qualification: { source: "MNT", versionId: "relief", empreinteVersion: "a".repeat(64), couverture: "3 / 4" } } as unknown as TerrainSceneA10;
  const fichier = new File([JSON.stringify(contrat)], "k1.json");

  it("n'est proposée qu'avec un relief évalué, qualifié et un document ouvert", () => {
    const args = [() => fichier, dessin, relireAvec(), () => false, () => {}] as const;
    expect(reliefPourImpression({ ...scene, etat: "site-different" } as unknown as TerrainSceneA10, ...args)).toBeNull();
    expect(reliefPourImpression(scene, () => null, dessin, relireAvec(), () => false, () => {})).toBeNull();
    const r = reliefPourImpression(scene, ...args);
    expect(r?.qualification).toMatchObject({ manquants: 1, total: 4 });
    expect(r?.empreinteDessin).toBe(JSON.stringify(dessin));
  });

  it("le contrôle relit le document ouvert au serveur", async () => {
    const relire = relireAvec();
    const r = reliefPourImpression(scene, () => fichier, dessin, relire, () => false, () => {});
    expect((await r!.controler(demande, new AbortController().signal)).resultat).toMatchObject({ ok: true });
    expect(relire).toHaveBeenCalledTimes(1);
  });
});
