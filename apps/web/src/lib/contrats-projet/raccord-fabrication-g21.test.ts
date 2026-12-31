import { describe, expect, it, vi } from "vitest";
import { exemple } from "./exemple-k1.test-utils";
import { controlerReliefG21, controlerStratesG21, memeRepartitionDesTrous, type DemandeReliefG21, type DemandeStratesG21 } from "./raccord-fabrication-g21";
import { chargerManifold } from "../calcul/manifold";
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

describe("controlerStratesG21 (E65)", () => {
  it("un trait trop large peut fermer un trou ou réunir deux pièces et doit être détecté", async () => {
    const M = await chargerManifold();
    const rectangle = (xmin: number, ymin: number, xmax: number, ymax: number): [number, number][] =>
      [[xmin, ymin], [xmax, ymin], [xmax, ymax], [xmin, ymax]];
    const libres: { delete(): void }[] = [];
    const garder = <T extends { delete(): void }>(x: T): T => { libres.push(x); return x; };
    const trous = (section: InstanceType<typeof M.CrossSection>): number[] =>
      section.decompose().map(garder).map((piece) => piece.toPolygons().length - 1);
    try {
      const avecTrou = garder(new M.CrossSection([rectangle(0, 0, 5, 5), rectangle(2.45, 2.45, 2.55, 2.55).reverse()], "NonZero"));
      const deuxPieces = garder(new M.CrossSection([rectangle(0, 0, 2, 2), rectangle(2.1, 0, 4, 2)], "NonZero"));
      for (const [forme, attendu] of [[avecTrou, [1]], [deuxPieces, [0, 0]]] as const) {
        const origine = trous(forme);
        expect(origine).toEqual(attendu);
        expect(memeRepartitionDesTrous(origine, trous(garder(forme.offset(0.01, "Miter"))))).toBe(true);
        expect(memeRepartitionDesTrous(origine, trous(garder(forme.offset(0.1, "Miter"))))).toBe(false);
      }
    } finally {
      for (const section of libres) section.delete();
    }
  });


  // Relief de 2 m de haut (altitudes 10 à 12) au 1:10 000 : une matière de 0,1 mm vaut 1 m sur le terrain, deux strates.
  const demandeStrates: DemandeStratesG21 = { echelle: 10_000, plateauMm: [220, 220], epaisseurMm: 0.1, traitMm: 0.2, largeurMinMm: 1 };
  const strates = (opts: { dem?: Partial<DemandeStratesG21>; relire?: ReturnType<typeof relireAvec>; d?: typeof dessin; signal?: AbortSignal; refus?: () => boolean } = {}) =>
    controlerStratesG21(contrat, opts.d ?? dessin, { ...demandeStrates, ...opts.dem }, opts.relire ?? relireAvec(), opts.signal ?? new AbortController().signal, opts.refus ?? (() => false));

  it("strates relues : hauteur réelle, altitude du bas, ligne décalée d'un demi-trait et gravure de la suivante", async () => {
    const { resultat, analyse } = await strates();
    expect(resultat).toEqual({ ok: true });
    expect(analyse).toMatchObject({ epaisseurM: 1, altitudeBasM: 10, systemeVertical: terrain.systemeVertical, points: 4, piecesFines: null });
    expect(analyse!.strates.map((s) => s.traces.map((t) => [t.classe, t.ferme]))).toEqual([[["exterieure", true], ["gravure", false]], [["exterieure", true]]]);
    const [l, h] = analyse!.tailleMm, bas = analyse!.strates[0]!.traces[0]!.points;
    expect(Math.min(...bas.map((p) => p.x))).toBeCloseTo(-0.1, 6);
    expect(Math.max(...bas.map((p) => p.x))).toBeCloseTo(l + 0.1, 6);
    expect(Math.max(...bas.map((p) => p.y))).toBeCloseTo(h + 0.1, 6);
  });

  it("aucune valeur supposée : épaisseur, trait, plateau, échelle ou largeur absents, refus avant toute relecture", async () => {
    const relire = relireAvec();
    for (const dem of [{ epaisseurMm: Number.NaN }, { traitMm: 0 }, { largeurMinMm: Number.NaN }, { echelle: 0 }, { plateauMm: [220, Number.NaN] as const }])
      expect((await strates({ dem, relire })).resultat).toEqual({ ok: false, motif: "saisie" });
    expect(relire).not.toHaveBeenCalled();
  });

  it("le trait compte dans la place sur le plateau ; un dépassement garde le bilan pour proposer une échelle", async () => {
    const [l, h] = (await strates()).analyse!.tailleMm, plateau = (m: number) => ({ plateauMm: [l + m, h + m] as const });
    expect((await strates({ dem: plateau(0.21) })).resultat).toEqual({ ok: true });
    const juste = await strates({ dem: plateau(0.19) });
    expect(juste.resultat).toEqual({ ok: false, motif: "plateau" });
    expect(juste.analyse).not.toBeNull();
  });

  it("mêmes refus que l'impression : droits, site, lacune ; et trop de strates, avec les deux nombres", async () => {
    const interdit = vi.fn(async () => { throw new Error("403"); });
    expect((await strates({ relire: interdit, refus: () => true })).resultat).toEqual({ ok: false, motif: "droits" });
    expect((await strates({ d: { ...dessin, zero: 12 } })).resultat).toEqual({ ok: false, motif: "site" });
    expect((await strates({ relire: relireAvec(recu((i, j) => (i + j === 2 ? null : 5))) })).resultat).toEqual({ ok: false, motif: "couverture", manquants: 1, total: 4 });
    expect((await strates({ dem: { epaisseurMm: 0.0005 } })).resultat).toEqual({ ok: false, motif: "nombre", nombre: 400, max: 200 });
  });

  it("pièces partout plus étroites que la largeur saisie : comptées avec leur première strate, jamais retirées", async () => {
    const { resultat, analyse } = await strates({ dem: { largeurMinMm: 100 } });
    expect(resultat).toEqual({ ok: true });
    expect(analyse).toMatchObject({ piecesFines: { nombre: 2, premiere: 1 }, strates: [{ numero: 1 }, { numero: 2 }] });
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
