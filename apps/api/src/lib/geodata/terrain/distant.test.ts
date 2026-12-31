// Fond mondial à la demande (TER-09) — service terrain-distant et lecture par l'API, sans base ni réseau : l'origine est
// simulée (transport de test) et sert des dalles synthétiques « test seulement » ; aucune donnée réelle.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MOTIFS_ECHEC_EXPORT, CompteurBudget, type DeclarationTerrain } from "@parcours/geodata-model";
import { BUDGET_DISTANT_DEFAUT, ErreurDistante, lirePlageOrigine, ServiceDistant, fichesSansCopieNonTenues, serviceLitSansCopie, sourcesDistantes, TAILLE_BLOC } from "./distant.js";
import { courbesDistantes, grilleExportDistante, grilleMetrique, oublierDistants, statistiquesDistantes, valeursDistantes } from "./fond-mondial.js";
import { espacementMetrique, pente } from "@parcours/geodata-model";
import { invaliderCaches, tuileTerrain, type Executeur, type SourceTerrain } from "./services.js";
import { ACQ_TEST, centreTuile, ficheDistanteTest, HOTE_TEST, MODELE_TEST, octetsTuiles, origineTest, PAS_TEST, urlTest } from "./fixtures-distantes.js";
import { ecrireFixture, octetsFixture } from "./fixtures-synthetiques.js";
import { demanderExport, traiterUnExport } from "./exports.js";
import { comparerPoint, comparerZone } from "./comparaison.js";
import { StockageTerrain } from "./stockage.js";
import { pngTransparent } from "../raster.js";
import { dansContexteConfidentiel } from "../confidentialite.js";

const FICHE: DeclarationTerrain = ficheDistanteTest();
const SOURCES = sourcesDistantes([FICHE]);
const ACQ = ACQ_TEST;
const MODELE = MODELE_TEST;
const HOTE = HOTE_TEST;
const { fichiers: ORIGINE, etat: origine, transport } = origineTest();

type Epinglages = Map<string, { etag: string | null; last_modified: string | null; taille: string }>;

/** Connexion simulée : seulement l'épinglage par version (INSERT … ON CONFLICT DO NOTHING, puis SELECT). */
function executeur(pins: Epinglages = new Map()): Executeur {
  return {
    query: (async (sql: string, p: unknown[]) => {
      const k = `${p[0]}|${p[1]}`;
      if (sql.includes("INSERT INTO geodata_terrain_sources_distantes")) { if (!pins.has(k)) pins.set(k, { etag: p[3] as string | null, last_modified: p[4] as string | null, taille: String(p[5]) }); return { rows: [] }; }
      if (sql.includes("FROM geodata_terrain_sources_distantes")) return { rows: pins.has(k) ? [pins.get(k)] : [] };
      throw new Error(`requête inattendue : ${sql}`);
    }) as unknown as Executeur["query"],
  };
}

const source = (id = "gdtv_test"): SourceTerrain => ({
  id, cle: FICHE.cle, titre: FICHE.titre, produit: "MNT", niveau: "mondial", etat: "publie", etiquette: FICHE.etiquette, attribution: FICHE.attribution, licence: FICHE.licence,
  droits: FICHE.droits, srid: 4326, geographique: true, pas: 600, pasDeclare: FICHE.pasNatif, referenceVerticale: FICHE.referenceVerticale, precisionDeclaree: null, precisionMesuree: null,
  qualite: { etat: "non-evaluee", rmsez: null, p95: null, n: 0 }, date: null, edition: "1", publieeLe: new Date(0).toISOString(), doi: null, altitude: null, pente: null, ombrage: null, nodata: -9999,
  emprise: [-180, -90, 180, 90], bornes: [-180, -90, 180, 90], distant: ACQ,
});

let racine: string;
let service: ServiceDistant;
let serveur: Server;
const demarrer = async (o: { quotaCache?: number; budget?: Partial<typeof BUDGET_DISTANT_DEFAUT>; ttlMs?: number; sansCopie?: string[]; maintenant?: () => number } = {}) => {
  service = new ServiceDistant({ racine, sources: SOURCES, quotaCache: o.quotaCache ?? 1e9, quotaVolume: 2e9, budget: { ...BUDGET_DISTANT_DEFAUT, ...o.budget }, transport, ttlMs: o.ttlMs ?? null, sansCopie: o.sansCopie ?? [], maintenant: o.maintenant });
  await service.demarrer();
  serveur = service.serveur();
  await new Promise<void>((ok) => serveur.listen(0, "127.0.0.1", ok));
  process.env["GEODATA_TERRAIN_DISTANT_URL"] = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
};
const arreter = () => new Promise<void>((ok) => { serveur.closeAllConnections(); serveur.close(() => ok()); });

beforeAll(() => { invaliderCaches(); });
beforeEach(() => { racine = mkdtempSync(join(tmpdir(), "fadi-terrain-distant-")); origine.mode = "normal"; origine.requetes = 0; oublierDistants(); invaliderCaches(); });
afterEach(async () => { await arreter().catch(() => undefined); rmSync(racine, { recursive: true, force: true }); delete process.env["GEODATA_TERRAIN_DISTANT_URL"]; });
afterAll(() => { oublierDistants(); });

describe("fond mondial à la demande : zone hors Benslimane", () => {
  it("altitude au point sur une dalle de Lucerne, lue par plages et servie ensuite depuis le cache", async () => {
    await demarrer();
    const ex = executeur();
    // Centre de la cellule (colonne 30, ligne 60) : lon = 8 + 30,5 / 120, lat = 48 − 60,5 / 120 → z = 400 + 30 + 120.
    const [v] = await valeursDistantes(ex, source(), [[8 + 30.5 / 120, 48 - 60.5 / 120]]);
    expect(v?.methode).toBe("bilineaire");
    expect(v?.valeur).toBeCloseTo(550, 6);
    const avant = origine.requetes;
    oublierDistants();
    const [w] = await valeursDistantes(ex, source(), [[8 + 30.5 / 120, 48 - 60.5 / 120]]);
    expect(w?.valeur).toBeCloseTo(550, 6);
    expect(origine.requetes).toBe(avant);
    expect(service.etat().compteurs.depuisCache).toBeGreaterThan(0);
    // Deux dalles voisines : chacune sa valeur ; dalle absente (océan, non publiée) : null, jamais 0.
    const [a, b, c] = await valeursDistantes(ex, source(), [[8.5, 47.5], [9.5, 47.5], [-30.5, 33.5]]);
    expect(a?.valeur).toBeCloseTo(400 + 59.5 + 119, 6);
    expect(b?.valeur).toBe(900);
    expect(c).toBeNull();
  });

  it("tuile d'altitude au zoom 12 sur Lucerne : pixels colorés ; sous le zoom minimal : transparente sans aucune lecture", async () => {
    await demarrer();
    const ex = executeur();
    // z 12, tuile qui contient (8,3 ; 47,05).
    const z = 12, x = Math.floor(((8.3 + 180) / 360) * 2 ** z), y = Math.floor(((1 - Math.log(Math.tan((47.05 * Math.PI) / 180) + 1 / Math.cos((47.05 * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z);
    const png = await tuileTerrain(ex, null, source(), "altitude", z, x, y, [400, 700]);
    expect(png.length).toBeGreaterThan(500);
    const avant = origine.requetes;
    const vide = await tuileTerrain(ex, null, source(), "altitude", 6, 33, 22, [400, 700]);
    expect(vide.equals(pngTransparent())).toBe(true);
    expect(origine.requetes).toBe(avant);
  });
});

describe("statistiques d'une zone à cheval sur deux dalles (X-219)", () => {
  it("additionne la surface dalle par dalle, même quand leurs pas diffèrent, et dans les deux sens de tracé", async () => {
    await demarrer();
    // Moitié sur N46E008 (600 cellules par degré), moitié sur N47E008 (120 cellules par degré).
    const anneau = [[8.2, 46.9], [8.4, 46.9], [8.4, 47.1], [8.2, 47.1], [8.2, 46.9]] as const;
    const r = await statistiquesDistantes(executeur(), source(), [anneau]);
    const m = espacementMetrique(47, 0.2, 0.2);
    expect(r.statistiques.cellulesValides).toBe(120 * 60 + 24 * 12);
    expect(Math.abs(r.surfaceValideM2 / (m.pasX * m.pasY) - 1)).toBeLessThan(0.001);
    const inverse = await statistiquesDistantes(executeur(), source(), [[...anneau].reverse()]);
    expect(inverse.surfaceValideM2).toBeCloseTo(r.surfaceValideM2, 3);
  });
});

describe("courbes raccordées entre dalles (GWS-449)", () => {
  const dalle = (lon: number, lat: number, valeur: (c: number, l: number) => number, demi = 0) =>
    ({ octets: octetsFixture({ geographique: true, largeur: 120, hauteur: 120, pas: PAS_TEST, origine: [lon - demi, lat + 1 + demi], valeur, nodata: -9999 }), etag: "\"g449\"" });
  /** Relief qui descend vers le sud, continu d'une dalle à l'autre : chaque courbe va d'ouest en est. */
  const versLeSud = (_c: number, l: number) => 1000 - 10 * l - 5;
  const emprise = [8.95, 47.45, 9.05, 47.55] as const;
  const voisines = async (est: { octets: Buffer; etag: string } | null, f: () => Promise<void>, ouest = dalle(8, 47, versLeSud)) => {
    const avant = new Map(ORIGINE);
    ORIGINE.set(urlTest("N47E008"), ouest);
    if (est) ORIGINE.set(urlTest("N47E009"), est); else ORIGINE.delete(urlTest("N47E009"));
    try { await demarrer(); await f(); } finally { ORIGINE.clear(); avant.forEach((v, k) => ORIGINE.set(k, v)); }
  };
  const lire = (e: readonly [number, number, number, number] = emprise) => courbesDistantes(executeur(), source(), 12, e, 50);

  it("une courbe traverse la limite d'une seule ligne, sans point ajouté hors des cellules", async () => {
    await voisines(dalle(9, 47, versLeSud), async () => {
      const courbes = await lire();
      expect(courbes.length).toBeGreaterThan(0);
      expect(new Set(courbes.map((k) => k.altitude)).size).toBe(courbes.length);
      for (const k of courbes) {
        expect(k.lignes).toHaveLength(1);
        const x = k.lignes[0]!.map((p) => p[0]).sort((a, b) => a - b);
        expect(x[0]).toBeLessThan(8.96);
        expect(x.at(-1)).toBeGreaterThan(9.04);
        expect(Math.max(...x.slice(1).map((v, i) => v - x[i]!))).toBeLessThan(PAS_TEST * 1.001);
      }
    });
  });

  it("des dalles décalées d'une demi-cellule se raccordent, même quand la vue s'arrête juste avant la limite", async () => {
    const demi = PAS_TEST / 2;
    await voisines(dalle(9, 47, versLeSud, demi), async () => {
      const [k] = await lire([8.95, 47.45, 9 - demi / 2, 47.55]);
      expect(Math.max(...k!.lignes.flat().map((p) => p[0]))).toBeGreaterThan(9 - demi / 2);
    }, dalle(8, 47, versLeSud, demi));
  });

  it("une dalle absente, une cellule sans valeur ou un autre pas laissent la courbe interrompue", async () => {
    await voisines(null, async () => {
      expect(Math.max(...(await lire()).flatMap((k) => k.lignes.flat().map((p) => p[0])))).toBeLessThan(9);
    });
    await arreter(); oublierDistants(); rmSync(racine, { recursive: true, force: true });
    await voisines(dalle(9, 47, (c, l) => (c === 0 ? -9999 : versLeSud(c, l))), async () => {
      for (const k of await lire()) expect(k.lignes).toHaveLength(2);
    });
    await arreter(); oublierDistants(); rmSync(racine, { recursive: true, force: true });
    // Pas deux fois plus large à l'est : aucune valeur n'est rééchantillonnée pour raccorder.
    const large = { octets: octetsFixture({ geographique: true, largeur: 60, hauteur: 60, pas: 2 * PAS_TEST, origine: [9, 48], valeur: (_c, l) => 1000 - 20 * l - 10, nodata: -9999 }), etag: "\"g449c\"" };
    await voisines(large, async () => {
      const lignes = (await lire()).flatMap((k) => k.lignes);
      expect(lignes.some((l) => l.every((p) => p[0] > 9))).toBe(true);
      expect(lignes.every((l) => l.every((p) => p[0] < 9) || l.every((p) => p[0] > 9))).toBe(true);
    });
  });
});

describe("export d'une zone du fond mondial (GWS-448)", () => {
  it("réunit les cellules natives de deux dalles ; une dalle absente reste sans donnée, jamais zéro", async () => {
    await demarrer();
    const g = (await grilleExportDistante(executeur(), source(), [8.951, 47.451, 9.049, 47.549]))!;
    expect([g.largeur, g.hauteur]).toEqual([12, 12]);
    expect([g.ouest, g.nord]).toEqual([expect.closeTo(8.95, 9), expect.closeTo(47.55, 9)]);
    // Cellule (colonne 114, ligne 54) de la première dalle, puis la seconde.
    expect(g.valeurs[0]).toBe(400 + 114 + 2 * 54);
    expect(g.valeurs[6]).toBe(900);
    const bord = (await grilleExportDistante(executeur(), source(), [8.95, 47.95, 9.05, 48.05]))!;
    expect(bord.valeurs.every((v) => v === 900 || v >= 400)).toBe(true);
    expect(await grilleExportDistante(executeur(), source(), [-30.6, 33.4, -30.5, 33.5])).toBeNull();
  });
  it("deux pas dans la même emprise : refusé, rien n'est rééchantillonné", async () => {
    await demarrer();
    await expect(grilleExportDistante(executeur(), source(), [8.2, 46.95, 8.3, 47.05])).rejects.toMatchObject({ code: "pas_differents" });
  });
});

describe("deux reliefs lus sur la même grille (GWS-421, GWS-450)", () => {
  it("écart = jeu comparé moins jeu de départ, au pas le plus grossier, signe gardé ; une dalle absente reste non évaluée", async () => {
    await demarrer();
    const stockage = new StockageTerrain(racine);
    await stockage.preparer();
    // Même plan que la dalle N47E008, trois mètres plus bas, deux fois plus fin.
    const cle = "originaux/ecart-essai.tif";
    ecrireFixture(stockage.chemin(cle), { geographique: true, largeur: 240, hauteur: 240, pas: PAS_TEST / 2, origine: [8, 48], valeur: (c, l) => 397 + c / 2 - 0.25 + 2 * (l / 2 - 0.25), nodata: -9999 });
    const local: SourceTerrain = { ...source("gdtv_local"), distant: null, altitude: cle, pas: 300, emprise: [8, 47, 9, 48], bornes: [8, 47, 9, 48] };
    const paire = (a: SourceTerrain, b: SourceTerrain) => ({ mode: "ecart" as const, a, b, refus: null });
    const zone = [8.3, 47.3, 8.5, 47.5] as const;
    const r = await comparerZone(executeur(), stockage, paire(source(), local), zone);
    expect(r).toMatchObject({ comparable: true, mode: "ecart", pas: 600 });
    if (!r.comparable || !r.bilan || !("moyenne" in r.bilan)) throw new Error("bilan d'écart attendu");
    expect(r.bilan.comparees).toBe(r.bilan.cellules);
    for (const v of [r.bilan.min, r.bilan.moyenne, r.bilan.max]) expect(v).toBeCloseTo(-3, 3);
    expect(await comparerPoint(executeur(), stockage, paire(local, source()), 8.4, 47.4)).toMatchObject({ mode: "ecart", ecart: expect.closeTo(3, 3) });
    // Référence différente ou inconnue : le motif, aucun écart.
    for (const refus of ["references-differentes", "reference-non-declaree"] as const) {
      const p = { ...paire(source(), local), refus };
      for (const x of [await comparerZone(executeur(), stockage, p, zone), await comparerPoint(executeur(), stockage, p, 8.4, 47.4)]) {
        expect(x).toMatchObject({ comparable: false, refus });
        expect(x).not.toHaveProperty("ecart");
        expect(x).not.toHaveProperty("bilan");
      }
    }
    // À l'ouest, la dalle n'existe pas : ces cellules ne comptent ni pour zéro ni pour un écart.
    const bord = await comparerZone(executeur(), stockage, paire(source(), local), [7.9, 47.3, 8.1, 47.5]);
    if (!bord.comparable || !bord.bilan) throw new Error("bilan attendu");
    expect(bord.bilan.comparees).toBeGreaterThan(0);
    expect(bord.bilan.comparees).toBeLessThan(bord.bilan.cellules * 0.6);
  });
});

describe("cache borné, évincé du moins récemment utilisé", () => {
  it("le cache ne dépasse jamais son quota ; un bloc évincé est relu à l'origine", async () => {
    // Chaque dalle synthétique (≈ 58 Ko) tient dans un bloc ; quota d'une dalle et demie : jamais deux gardées.
    const n = ORIGINE.values().next().value!.octets.length;
    expect(n).toBeLessThan(TAILLE_BLOC);
    await demarrer({ quotaCache: 1.5 * n });
    await service.lire(FICHE.cle, "N47E008", 0, 1023);
    await service.lire(FICHE.cle, "N47E009", 0, 1023);
    await service.evincer();
    expect(service.etat().cache.octets).toBeLessThanOrEqual(1.5 * n);
    expect(service.etat().compteurs.evinces).toBeGreaterThan(0);
    const avant = origine.requetes;
    await service.lire(FICHE.cle, "N47E008", 0, 1023);
    expect(origine.requetes).toBe(avant + 1);
    await service.evincer();
    const blocs = readdirSync(join(racine, "cache-distant", FICHE.cle), { recursive: true }).filter((f) => /(^|\/)b\d+$/.test(String(f)));
    expect(blocs.length).toBeLessThanOrEqual(1);
  });

  it("stockage hybride (SU-5) : un bloc dont la durée de vie est passée n'est plus servi ; relu à l'origine, il est évincé d'abord", async () => {
    let t = 1_000_000;
    await demarrer({ ttlMs: 60_000, maintenant: () => t });
    await service.lire(FICHE.cle, "N47E008", 0, 1023);
    const apres1 = origine.requetes;
    t += 30_000;
    expect((await service.lire(FICHE.cle, "N47E008", 0, 1023)).depuisCache).toBe(true);
    expect(origine.requetes).toBe(apres1);
    t += 31_000;
    const relu = await service.lire(FICHE.cle, "N47E008", 0, 1023);
    expect(relu.depuisCache).toBe(false);
    expect(origine.requetes).toBe(apres1 + 1);
    await service.lire(FICHE.cle, "N47E009", 0, 1023);
    t += 61_000;
    await service.evincer();
    expect(service.etat().cache.blocs).toBe(0);
    expect(service.etat().compteurs.evinces).toBeGreaterThanOrEqual(2);
  });

  it("lecture sans copie (GWS-517) : mêmes octets et même valeur, aucun bloc écrit, les anciens effacés, budget et changement de source tenus", async () => {
    const blocs = () => readdirSync(join(racine, "cache-distant"), { recursive: true }).filter((f) => /(^|\/)b\d+(\.|$)/.test(String(f)));
    await demarrer();
    await service.lire(FICHE.cle, "N47E008", 0, 1023);
    expect(blocs().length).toBeGreaterThan(0);
    await arreter();
    await demarrer({ sansCopie: [FICHE.cle], budget: { octetsParRequete: 300_000 } });
    expect(blocs()).toEqual([]);
    expect(await serviceLitSansCopie(FICHE.cle)).toBe(true);
    expect(await serviceLitSansCopie("autre-fiche")).toBe(false);
    const attendu = ORIGINE.get(urlTest("N46E008"))!.octets, avant = origine.requetes;
    const lu = await service.lire(FICHE.cle, "N46E008", 100, 700_000);
    expect(lu.octets.equals(attendu.subarray(100, 700_001))).toBe(true);
    expect(origine.requetes - avant).toBe(3);
    expect((await service.lire(FICHE.cle, "N46E008", attendu.length - 10, attendu.length + 500)).octets.equals(attendu.subarray(-10))).toBe(true);
    expect((await service.lire(FICHE.cle, "N46E008", attendu.length + 5, attendu.length + 9)).octets).toHaveLength(0);
    const [v] = await valeursDistantes(executeur(), source(), [[8 + 30.5 / 120, 48 - 60.5 / 120]]);
    expect(v?.valeur).toBeCloseTo(550, 6);
    expect(blocs()).toEqual([]);
    await expect(service.lire(FICHE.cle, "N10E010", 0, 10)).rejects.toMatchObject({ etat: "hors-couverture" });
    const garde = ORIGINE.get(urlTest("N46E008"))!;
    ORIGINE.set(urlTest("N46E008"), { ...garde, etag: "\"autre\"" });
    try { await expect(service.lire(FICHE.cle, "N46E008", 0, 10)).rejects.toMatchObject({ etat: "source-modifiee" }); } finally { ORIGINE.set(urlTest("N46E008"), garde); }
    expect(() => new ServiceDistant({ racine, sources: SOURCES, quotaCache: 1e9, quotaVolume: 2e9, budget: BUDGET_DISTANT_DEFAUT, sansCopie: ["fiche-inconnue"] })).toThrow(/inconnue/);
  });

  it("lectures concurrentes de plages qui se recouvrent : chaque bloc lu une fois, aucune écriture en conflit", async () => {
    await demarrer();
    const B = TAILLE_BLOC;
    await service.lire(FICHE.cle, "N46E008", 0, 10);
    const avant = origine.requetes;
    const [a, b] = await Promise.all([service.lire(FICHE.cle, "N46E008", B, 3 * B - 1), service.lire(FICHE.cle, "N46E008", B, 4 * B - 1)]);
    const attendu = ORIGINE.get(MODELE.replaceAll("{lat}", "N46").replaceAll("{lon}", "E008"))!.octets;
    expect(a.octets.equals(attendu.subarray(B, 3 * B))).toBe(true);
    expect(b.octets.equals(attendu.subarray(B, 4 * B))).toBe(true);
    // Blocs 1-2 lus une fois (requête partagée), bloc 3 une fois : jamais deux écritures du même bloc.
    expect(origine.requetes - avant).toBeLessThanOrEqual(2);
  });

  it("le quota du cache doit tenir dans celui du volume terrain", () => {
    expect(() => new ServiceDistant({ racine, sources: SOURCES, quotaCache: 3e9, quotaVolume: 2e9, budget: BUDGET_DISTANT_DEFAUT })).toThrow(/quota/i);
  });
});

describe("B6d : reconstruction du cache distant depuis un épinglage restauré", () => {
  it("reconstitue les octets et la valeur de la version épinglée, puis refuse une origine modifiée pour cette version", async () => {
    await demarrer();
    const dalle = "N47E008";
    const url = urlTest(dalle);
    const initiale = ORIGINE.get(url)!;
    const version = source();
    const points = [[8 + 30.5 * PAS_TEST, 48 - 60.5 * PAS_TEST]] as const;
    const pins: Epinglages = new Map();
    const [valeur] = await valeursDistantes(executeur(pins), version, points);
    expect(valeur?.valeur).toBeCloseTo(550, 6);
    expect(service.etat().cache.blocs).toBeGreaterThan(0);

    // La copie des lignes d'épinglage simule le point de reprise PostgreSQL, sans garder les octets du cache.
    const cleEpinglage = `${version.id}|${url}`;
    const sauvegarde = structuredClone(pins);
    const epingle = sauvegarde.get(cleEpinglage);
    expect(sauvegarde.size).toBe(1);
    expect(epingle).toEqual({ etag: initiale.etag, last_modified: expect.any(String), taille: String(initiale.octets.length) });
    const redemarrerSansCache = async () => {
      await arreter();
      rmSync(join(racine, "cache-distant"), { recursive: true, force: true });
      oublierDistants();
      await demarrer();
      expect(service.etat().cache.blocs).toBe(0);
    };

    await redemarrerSansCache();
    const avant = origine.requetes;
    const pinsRestaures = structuredClone(sauvegarde);
    const restaure = executeur(pinsRestaures);
    const [reconstruite] = await valeursDistantes(restaure, source(version.id), points);
    expect(reconstruite).toEqual(valeur);
    expect(origine.requetes).toBeGreaterThan(avant);
    const fichier = await service.lire(FICHE.cle, dalle, 0, initiale.octets.length - 1);
    expect(fichier.depuisCache).toBe(true);
    expect(fichier.octets.equals(initiale.octets)).toBe(true);
    expect(pinsRestaures).toEqual(sauvegarde);

    const modifiee = octetsFixture({ geographique: true, largeur: 120, hauteur: 120, pas: PAS_TEST, origine: [8, 48], valeur: () => 900 });
    ORIGINE.set(url, { octets: modifiee, etag: '"a2"' });
    try {
      await redemarrerSansCache();
      await expect(valeursDistantes(restaure, source(version.id), points)).rejects.toMatchObject({ etat: "source-modifiee" });
      expect(pinsRestaures).toEqual(sauvegarde);

      const nouvelle = source("gdtv_test_suivante");
      const [valeurNouvelle] = await valeursDistantes(restaure, nouvelle, points);
      expect(valeurNouvelle?.valeur).toBeCloseTo(900, 6);
      expect(pinsRestaures.get(`${nouvelle.id}|${url}`)?.etag).toBe('"a2"');
      expect(pinsRestaures.get(cleEpinglage)).toEqual(epingle);
      await expect(valeursDistantes(restaure, source(version.id), points)).rejects.toMatchObject({ etat: "source-modifiee" });
    } finally {
      ORIGINE.set(url, initiale);
    }
  });
});

describe("liste fermée, redirections, indisponibilité", () => {
  it("refuse un hôte ou un chemin hors fiche, une source inconnue, une redirection, une origine qui ignore les plages", async () => {
    const budget = new CompteurBudget(BUDGET_DISTANT_DEFAUT);
    await expect(lirePlageOrigine(SOURCES, "https://autre.exemple.test/DEM_N47_E008/DEM_N47_E008.tif", 0, 10, { budget, transport })).rejects.toMatchObject({ etat: "refuse" });
    await expect(lirePlageOrigine(SOURCES, `https://${HOTE}/DEM_N47_E008/autre.tif`, 0, 10, { budget, transport })).rejects.toMatchObject({ etat: "refuse" });
    expect(origine.requetes).toBe(0);
    await demarrer();
    const inconnue = await fetch(`${process.env["GEODATA_TERRAIN_DISTANT_URL"]}/source/autre-source/N47E008`, { headers: { Range: "bytes=0-9" } });
    expect(inconnue.status).toBe(403);
    origine.mode = "redirection";
    await expect(service.lire(FICHE.cle, "N47E008", 0, 10)).rejects.toMatchObject({ etat: "refuse" });
    origine.mode = "ignore-plage";
    await expect(lirePlageOrigine(SOURCES, MODELE.replaceAll("{lat}", "N47").replaceAll("{lon}", "E008"), 100, 200, { budget, transport })).rejects.toMatchObject({ etat: "indisponible" });
  });

  it("origine en panne ou trop lente : « indisponible », jamais une valeur ; dalle absente : hors couverture", async () => {
    await demarrer({ budget: { delaiMs: 200 } });
    const ex = executeur();
    origine.mode = "panne";
    await expect(valeursDistantes(ex, source(), [[8.5, 47.5]])).rejects.toBeInstanceOf(ErreurDistante);
    await expect(valeursDistantes(ex, source(), [[8.5, 47.5]])).rejects.toMatchObject({ etat: "indisponible" });
    origine.mode = "lent";
    oublierDistants();
    await expect(service.lire(FICHE.cle, "N47E008", 0, 10)).rejects.toMatchObject({ etat: "indisponible" });
    origine.mode = "normal";
    await expect(service.lire(FICHE.cle, "S35W059", 0, 10)).rejects.toMatchObject({ etat: "hors-couverture" });
  });

  it("budget de requêtes distantes atteint : refus motivé (429), sans requête vers l'origine", async () => {
    await demarrer({ budget: { parMinute: 1 } });
    await service.lire(FICHE.cle, "N47E008", 0, 10);
    const avant = origine.requetes;
    const r = await fetch(`${process.env["GEODATA_TERRAIN_DISTANT_URL"]}/source/${FICHE.cle}/N47E009`, { headers: { Range: "bytes=0-9" } });
    expect(r.status).toBe(429);
    expect(r.headers.get("x-terrain-etat")).toBe("budget");
    expect(origine.requetes).toBe(avant);
  });

  it("source modifiée depuis sa première lecture (ETag) : refusée, rien n'est mélangé", async () => {
    await demarrer();
    const ex = executeur();
    await valeursDistantes(ex, source(), [[8.5, 47.5]]);
    const url = MODELE.replaceAll("{lat}", "N47").replaceAll("{lon}", "E008");
    const ancien = ORIGINE.get(url)!;
    ORIGINE.set(url, { ...ancien, etag: "\"a2\"" });
    try {
      rmSync(join(racine, "cache-distant"), { recursive: true, force: true });
      await arreter();
      await demarrer();
      oublierDistants();
      // Le service n'a plus d'épinglage local (cache vidé) mais la version en a un : la nouvelle source est refusée.
      await expect(valeursDistantes(ex, source(), [[8.5, 47.5]])).rejects.toMatchObject({ etat: "source-modifiee" });
    } finally {
      ORIGINE.set(url, ancien);
    }
  });
});

describe("pente du fond mondial : pas métrique à la latitude de la fenêtre lue", () => {
  it("un plan est-ouest de 45° à la latitude de Lucerne reste à 45° (jamais calculé à 10° N, centre de l'emprise GEDTM30)", () => {
    const rx = 1 / 3600, ry = -1 / 3600, L = 8, H = 8;
    // Fenêtre près de 47,05° N : z croît d'un pas métrique est-ouest par colonne → pente exacte de 45°.
    const oy = 47.06, l0 = 0;
    const dx = espacementMetrique(oy + (l0 + 4 + 0.5) * ry, rx, -ry).pasX;
    const valeurs = new Float32Array(L * H);
    for (let l = 0; l < H; l++) for (let c = 0; c < L; c++) valeurs[l * L + c] = 400 + c * espacementMetrique(oy + (l0 + l + 0.5) * ry, rx, -ry).pasX;
    const p = pente(grilleMetrique({ oy, ry, rx, l0, largeur: L, hauteur: H, valeurs }, null));
    expect(p[4 * L + 4]).toBeCloseTo(45, 2);
    expect(dx).toBeGreaterThan(20);
  });
});

/**
 * Garde de confidentialité (lot SU-3) : pendant une requête d'un compte dont un site privé est actif, le serveur ne fait
 * aucune lecture distante — ni à l'origine, ni même au service `terrain-distant` —, quels que soient les points demandés
 * (une géométrie de site ne peut donc paramétrer aucune requête vers un fournisseur). Sans site actif, la même lecture sort.
 */
describe("garde de confidentialité des sites privés (SU-3)", () => {
  it("site privé actif : refus « refuse » avant tout appel, aucune requête à l'origine ni au service ; inactif : lecture normale", async () => {
    await demarrer();
    const ex = executeur();
    const point: [number, number] = [8 + 30.5 / 120, 48 - 60.5 / 120];
    const servies = () => service.etat().compteurs;
    const avantService = JSON.stringify(servies());
    await expect(dansContexteConfidentiel(true, () => valeursDistantes(ex, source(), [point]))).rejects.toMatchObject({ etat: "refuse" });
    expect(origine.requetes).toBe(0);
    expect(JSON.stringify(servies())).toBe(avantService);
    // Contexte d'une autre requête, sans site actif : la lecture sort normalement.
    oublierDistants();
    const [v] = await dansContexteConfidentiel(false, () => valeursDistantes(ex, source(), [point]));
    expect(v?.valeur).toBeCloseTo(550, 6);
    expect(origine.requetes).toBeGreaterThan(0);
  });

  /** Deux lecteurs d'un même fichier tuilé, déjà ouvert : plages envoyées au service et promesses rejetées sans écouteur. */
  const fichierPartage = async (f: (o: { lire: (sitePrive: boolean, tuile: number) => Promise<number | undefined>; blocs: () => string[]; appels: ReturnType<typeof vi.spyOn> }) => Promise<void>) => {
    const url = urlTest("N46E008"), ancien = ORIGINE.get(url)!;
    ORIGINE.set(url, { octets: octetsTuiles(), etag: "\"t1\"" });
    const rejets: unknown[] = [];
    const ecoute = (e: unknown) => { rejets.push(e); };
    process.on("unhandledRejection", ecoute);
    await demarrer();
    const ex = executeur();
    await valeursDistantes(ex, source(), [centreTuile(0)]);
    const appels = vi.spyOn(globalThis, "fetch");
    const plage = (i: unknown) => /^bytes=(\d+)-(\d+)$/.exec((i as { headers: Record<string, string> }).headers["Range"]!)!.slice(1).map(Number) as [number, number];
    try {
      await f({
        lire: async (sitePrive, tuile) => (await dansContexteConfidentiel(sitePrive, () => valeursDistantes(ex, source(), [centreTuile(tuile)])))[0]?.valeur,
        blocs: () => appels.mock.calls.map(([, i]) => { const [a, z] = plage(i); return `${a / TAILLE_BLOC}..${(z + 1) / TAILLE_BLOC - 1}`; }),
        appels,
      });
      // Un rejet sans écouteur est signalé par Node après la file des microtâches : un tour complet suffit à le voir.
      await new Promise((ok) => setImmediate(ok));
      expect(rejets).toEqual([]);
    } finally { appels.mockRestore(); process.off("unhandledRejection", ecoute); ORIGINE.set(url, ancien); }
  };

  it.each([
    ["compte sans site, puis compte au site privé", [false, true]],
    ["compte au site privé, puis compte sans site", [true, false]],
  ])("deux lectures simultanées du même fichier (%s) : chacune suit la règle de son compte", async (_nom, ordre) => {
    await fichierPartage(async ({ lire, blocs }) => {
      const r = await Promise.allSettled(ordre.map((prive) => lire(prive, prive ? 13 : 6)));
      ordre.forEach((prive, k) => expect(r[k]).toMatchObject(prive ? { status: "rejected", reason: { etat: "refuse" } } : { status: "fulfilled", value: 106 }));
      expect(blocs()).toEqual(["6..7"]);
    });
  });

  it("une lecture refusée puis une lecture permise du même fichier : seule la seconde est envoyée", async () => {
    await fichierPartage(async ({ lire, blocs }) => {
      await expect(lire(true, 13)).rejects.toMatchObject({ etat: "refuse" });
      expect(blocs()).toEqual([]);
      expect(await lire(false, 6)).toBe(106);
      expect(blocs()).toEqual(["6..7"]);
    });
  });

  it("service en échec pendant deux lectures qui partagent un bloc : chacune reçoit son motif, aucun rejet sans écouteur", async () => {
    await fichierPartage(async ({ lire, blocs, appels }) => {
      // Tuile 6 : blocs 6 et 7, réponse retenue. Tuile 7 : bloc 7 déjà demandé, bloc 8 refusé aussitôt.
      let lacher = () => {};
      const retenue = new Promise<void>((ok) => { lacher = ok; });
      const echec = () => new Response(JSON.stringify({ error: "indisponible", message: "service en échec" }), { status: 503 });
      appels.mockImplementation(async () => { if (appels.mock.calls.length === 1) await retenue; return echec(); });
      const premiere = lire(false, 6);
      await vi.waitFor(() => expect(blocs()).toEqual(["6..7"]));
      const seconde = lire(false, 7);
      await vi.waitFor(() => expect(blocs()).toEqual(["6..7", "8..8"]));
      const fin = Promise.allSettled([premiere, seconde]);
      await new Promise((ok) => setImmediate(ok));
      lacher();
      for (const r of await fin) expect(r).toMatchObject({ status: "rejected", reason: { etat: "indisponible", message: "service en échec" } });
    });
  });

  /** Base simulée d'un export mondial : la version publiée, l'état du site du demandeur, puis l'issue écrite. */
  const base = (siteActif: boolean | (() => boolean), emprise = [8.2, 47.2, 8.25, 47.25]) => {
    const actif = () => (typeof siteActif === "function" ? siteActif() : siteActif);
    const pins = executeur();
    const ecrites: { sql: string; p: unknown[] }[] = [];
    const ligne = {
      id: "gdtv_test", cle: FICHE.cle, produit: "MNT", niveau: "mondial", etat: "publie", declaration: FICHE, entete: { geographique: true, pas: [PAS_TEST, PAS_TEST], bornes: [-180, -90, 180, 90] },
      reference_verticale: FICHE.referenceVerticale, nodata: -9999, etiquette: FICHE.etiquette, etat_le: new Date(0), srid_natif: 4326, altitude: null, pente: null, ombrage: null, rapport: null, etat_qualite: null,
      ouest: -180, sud: -90, est: 180, nord: 90, lat: 47,
    };
    const pris = { id: "gdte_mondial", demandeur_id: "compte-essai", terrain_version_id: ligne.id, format: "geotiff", emprise, equidistance: null, tentatives: 0 };
    const query = async (sql: string, p: unknown[] = []) => {
      if (sql.includes("FROM geodata_terrain_versions v")) return { rows: [ligne], rowCount: 1 };
      if (sql.includes("FROM geodata_sites")) { expect(p).toEqual(["compte-essai"]); const rows = actif() ? [{}] : []; return { rows, rowCount: rows.length }; }
      if (sql.includes("FOR UPDATE SKIP LOCKED")) return { rows: [pris], rowCount: 1 };
      if (/^(INSERT INTO geodata_(terrain_exports|journal)|UPDATE geodata_terrain_exports)/.test(sql)) { ecrites.push({ sql, p }); return { rows: [], rowCount: 1 }; }
      if (/^(BEGIN|COMMIT|ROLLBACK)/.test(sql)) return { rows: [], rowCount: 0 };
      return pins.query(sql, p);
    };
    return { c: { query } as unknown as Parameters<typeof demanderExport>[0], ecrites };
  };
  const zone = [8.2, 47.2, 8.25, 47.25];

  it("export demandé avec un site privé actif : refusé avec son motif, rien n'est mis en file ni lu", async () => {
    await demarrer();
    const avant = JSON.stringify(service.etat().compteurs);
    const { c, ecrites } = base(true);
    for (const format of ["geotiff", "courbes-geojson", "courbes-dxf"]) {
      await expect(dansContexteConfidentiel(true, () => demanderExport(c, "gdtv_test", "compte-essai", format, zone, null)))
        .rejects.toMatchObject({ code: "site_prive_actif", message: MOTIFS_ECHEC_EXPORT["site-prive"] });
    }
    expect(ecrites).toEqual([]);
    expect(origine.requetes).toBe(0);
    expect(JSON.stringify(service.etat().compteurs)).toBe(avant);
  });

  it("site devenu actif avant la préparation : le travailleur ne lit rien et consigne le motif ; sans site, il lit", async () => {
    await demarrer();
    const stockage = new StockageTerrain(racine);
    await stockage.preparer();
    const avant = JSON.stringify(service.etat().compteurs);
    const actif = base(true);
    expect(await traiterUnExport(actif.c, stockage)).toBe(true);
    expect(origine.requetes).toBe(0);
    expect(JSON.stringify(service.etat().compteurs)).toBe(avant);
    expect(actif.ecrites.at(-1)!.sql).toMatch(/etat = 'echec'/);
    expect(actif.ecrites.at(-1)!.p).toContain(MOTIFS_ECHEC_EXPORT["site-prive"]);
    // Témoin : même export, aucun site actif, l'origine est bien lue.
    await traiterUnExport(base(false).c, stockage);
    expect(origine.requetes).toBeGreaterThan(0);
  });

  it("site devenu actif pendant la préparation : la dalle suivante n'est pas lue et le motif est consigné", async () => {
    await demarrer();
    const stockage = new StockageTerrain(racine);
    await stockage.preparer();
    // Deux dalles ; le site devient actif après la première.
    let relu = 0;
    const { c, ecrites } = base(() => ++relu > 1, [8.95, 47.2, 9.05, 47.25]);
    const appels = vi.spyOn(globalThis, "fetch");
    try {
      expect(await traiterUnExport(c, stockage)).toBe(true);
      const lues = appels.mock.calls.map(([u]) => String(u)).filter((u) => u.includes("/source/"));
      expect(lues.length).toBeGreaterThan(0);
      expect(new Set(lues.map((u) => u.split("/").at(-1)))).toEqual(new Set(["N47E008"]));
    } finally { appels.mockRestore(); }
    expect(ecrites.at(-1)!.p).toContain(MOTIFS_ECHEC_EXPORT["site-prive"]);
  });
});

describe("lecture sans copie : promesse relue, liens jamais suivis", () => {
  it("une fiche au plan « aucune copie » que le service ne lit plus ainsi est signalée", async () => {
    await demarrer({ sansCopie: [FICHE.cle] });
    const ex = { query: async () => ({ rows: [{ cle: FICHE.cle }] }) };
    expect(await fichesSansCopieNonTenues(ex)).toEqual([]);
    await arreter();
    await demarrer();
    expect(await fichesSansCopieNonTenues(ex)).toEqual([FICHE.cle]);
  });
  it("démarrage : un lien symbolique du cache est retiré, le dossier désigné garde ses fichiers", async () => {
    const ailleurs = mkdtempSync(join(tmpdir(), "fadi-ailleurs-"));
    mkdirSync(join(ailleurs, "h"));
    writeFileSync(join(ailleurs, "h", "b0"), "garde");
    mkdirSync(join(racine, "cache-distant"), { recursive: true });
    symlinkSync(ailleurs, join(racine, "cache-distant", FICHE.cle));
    await demarrer({ sansCopie: [FICHE.cle] });
    expect(existsSync(join(ailleurs, "h", "b0"))).toBe(true);
    expect(existsSync(join(racine, "cache-distant", FICHE.cle))).toBe(false);
    rmSync(ailleurs, { recursive: true, force: true });
  });
});
