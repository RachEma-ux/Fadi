/**
 * Copie des dérivés et exports de terrain dans le stockage objet (E28). Volume réel, base et stockage objet simulés ; la
 * route de téléchargement est jouée avec ses vrais contrôles, base simulée.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const base = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("../../../db/client.js", () => ({ pool: base, db: {} }));
const droits = vi.hoisted(() => ({ refuse: null as string | null }));
vi.mock("./services.js", async (origine) => {
  const reel = await origine<typeof import("./services.js")>();
  return {
    ...reel, terrainActive: () => true, sourceRestituable: async () => ({}),
    exigerUsage: (_s: unknown, usage: string) => { if (usage === droits.refuse) throw new reel.ServiceRefuse(403, "droit_refuse", "Droit retiré."); },
  };
});

import { definirStockageFichiers } from "../../stockage-objet/index.js";
import type { PiloteObjet } from "../../stockage-objet/pilote.js";
import { terrainRouter } from "../../../routes/geodata/terrain.js";
import { StockageTerrain } from "./stockage.js";
import {
  AGE_EXPORT_INCONNU_MS, bilanEnDefaut, cleObjetTerrain, consignerCopie, decrireBilanDerives, lireConfigDerives, objetExportAPurger, piloteDerives, PREFIXE_OBJETS_TERRAIN,
  rapatrierDerives, suivreDefauts, synchroniserDerives, type DefautDerive, type EtatExport, type ReferenceTerrain,
} from "./stockage-derives.js";

const S3 = { FADI_S3_ENDPOINT: "https://s3.exemple.invalid", FADI_S3_REGION: "r", FADI_S3_BUCKET: "fadi-test", FADI_S3_ACCESS_KEY_ID: "id-test", FADI_S3_SECRET_ACCESS_KEY: "secret-test" };
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

class Objets implements PiloteObjet {
  m = new Map<string, { corps: Buffer; sha256: string; modifieLe: Date }>();
  appels: string[] = [];
  panne = false;
  private appel(x: string) { this.appels.push(x); if (this.panne) throw new Error("stockage objet : liste impossible (TimeoutError)"); }
  async deposer(cle: string, corps: Buffer, meta: { sha256: string }) { this.appel(`depot ${cle}`); this.m.set(cle, { corps, sha256: meta.sha256, modifieLe: new Date() }); }
  async deposerFichier(cle: string, chemin: string, meta: { mime: string; sha256: string; md5: string; taille: number }) {
    const corps = readFileSync(chemin);
    expect(createHash("md5").update(corps).digest("base64")).toBe(meta.md5);
    expect(corps.length).toBe(meta.taille);
    await this.deposer(cle, corps, meta);
  }
  async lire(cle: string) { return this.m.get(cle)!.corps; }
  async ouvrir(cle: string) {
    this.appel(`lecture ${cle}`);
    const o = this.m.get(cle);
    if (!o) throw new Error("NoSuchKey");
    return { flux: Readable.from([o.corps]), taille: o.corps.length, sha256: o.sha256 };
  }
  async decrire(cle: string) { this.appel(`description ${cle}`); const o = this.m.get(cle); return o ? { cle, taille: o.corps.length, sha256: o.sha256, modifieLe: o.modifieLe } : null; }
  async supprimer(cle: string) { this.appel(`suppression ${cle}`); this.m.delete(cle); }
  async *lister(prefixe: string) { this.appel(`liste ${prefixe}`); for (const [cle, o] of [...this.m]) if (cle.startsWith(prefixe)) yield { cle, taille: o.corps.length, sha256: null, modifieLe: o.modifieLe }; }
  async verifierAcces() { /* sans objet */ }
  /** Service figé pour les clés données : seul le signal rend la main. */
  figees = new Set<string>();
  refusees = new Set<string>();
  signaux = 0;
  sousSignal(signal: AbortSignal): PiloteObjet {
    this.signaux++;
    const attendre = (cle: string) => {
      if (signal.aborted) throw signal.reason;
      if (this.refusees.has(cle)) { this.appels.push(`refus ${cle}`); throw new Error("stockage objet : description impossible (AccessDenied)"); }
      return this.figees.has(cle) ? new Promise<never>((_, rejeter) => signal.addEventListener("abort", () => rejeter(signal.reason))) : undefined;
    };
    return {
      sousSignal: (s) => this.sousSignal(s), verifierAcces: () => this.verifierAcces(), lire: (cle) => this.lire(cle),
      deposer: (...a) => this.deposer(...a),
      deposerFichier: async (...a) => { await attendre(`depot ${a[0]}`); return this.deposerFichier(...a); },
      ouvrir: async (cle) => { await attendre(cle); return this.ouvrir(cle); },
      decrire: async (cle) => { await attendre(cle); return this.decrire(cle); },
      supprimer: async (cle) => { await attendre(cle); return this.supprimer(cle); },
      lister: (prefixe) => { const o = this; return (async function* () { await attendre(prefixe); yield* o.lister(prefixe); })(); },
    };
  }
}

let racine: string, stockage: StockageTerrain, objets: Objets;
let refs: ReferenceTerrain[], exportsBase: (EtatExport & { id: string })[];
const ex = { query: vi.fn(async (t: string) => ({ rows: t.includes("UNION ALL") ? refs : exportsBase })) } as never;
const poser = (cle: string, contenu: string): ReferenceTerrain => {
  const p = stockage.chemin(cle);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, contenu);
  return { cle, empreinte: sha(contenu), taille: Buffer.byteLength(contenu) };
};
beforeEach(async () => {
  racine = mkdtempSync(join(tmpdir(), "fadi-derives-objet-"));
  stockage = new StockageTerrain(racine);
  await stockage.preparer();
  objets = new Objets();
  refs = []; exportsBase = []; droits.refuse = null;
});
afterEach(() => { definirStockageFichiers(null); vi.unstubAllEnvs(); rmSync(racine, { recursive: true, force: true }); });

describe("réglage FADI_TERRAIN_DERIVES", () => {
  it("absent ou « volume » : aucune copie, même avec FADI_STOCKAGE=s3", () => {
    for (const env of [{}, { FADI_TERRAIN_DERIVES: "volume" }, { FADI_STOCKAGE: "s3", ...S3 }]) {
      expect(lireConfigDerives(env)).toBeNull();
      expect(piloteDerives(env)).toBeNull();
    }
  });
  it("« miroir » : exige FADI_S3_* complet ; autre valeur refusée ; aucune valeur secrète citée", () => {
    expect(lireConfigDerives({ FADI_TERRAIN_DERIVES: "miroir", ...S3 })?.bucket).toBe("fadi-test");
    expect(() => lireConfigDerives({ FADI_TERRAIN_DERIVES: "miroir" })).toThrow(/FADI_S3_\*/);
    expect(() => lireConfigDerives({ FADI_TERRAIN_DERIVES: "objet", ...S3 })).toThrow(/« volume » ou « miroir »/);
    let message = "";
    try { lireConfigDerives({ FADI_TERRAIN_DERIVES: "miroir", ...S3, FADI_S3_REGION: "" }); } catch (e) { message = (e as Error).message; }
    expect(message).toContain("FADI_S3_REGION");
    expect(message).not.toContain("secret-test");
  });
});

describe("passe de copie", () => {
  it("copie dérivés et exports avec la même empreinte, puis ne redépose rien", async () => {
    refs = [poser("derives/v1/altitude.tif", "altitude"), poser("exports/e1/1/courbes.geojson", "{}")];
    exportsBase = [{ id: "e1", etat: "pret", cle: "exports/e1/1/courbes.geojson", expire: false }];
    expect(await synchroniserDerives(ex, stockage, objets)).toMatchObject({ attendus: 2, copies: 2, conformes: 0, panne: null });
    expect(objets.m.get("geodata_terrain/derives/v1/altitude.tif")?.sha256).toBe(sha("altitude"));
    objets.appels = [];
    const b = await synchroniserDerives(ex, stockage, objets);
    expect(b).toMatchObject({ copies: 0, conformes: 2, purges: 0 });
    expect(objets.appels.filter((a) => a.startsWith("depot"))).toEqual([]);
    expect(bilanEnDefaut(b)).toBe(false);
  });

  it("un objet différent de la base est redéposé ; un fichier altéré sur le volume n'est jamais copié", async () => {
    refs = [poser("derives/v1/pente.tif", "pente"), { ...poser("derives/v1/ombrage.tif", "ombrage"), empreinte: sha("autre chose") }];
    await objets.deposer("geodata_terrain/derives/v1/pente.tif", Buffer.from("PENTE"), { sha256: sha("PENTE") });
    const b = await synchroniserDerives(ex, stockage, objets);
    expect(b).toMatchObject({ copies: 1, alteres: ["derives/v1/ombrage.tif"] });
    expect(objets.m.has("geodata_terrain/derives/v1/ombrage.tif")).toBe(false);
    expect(bilanEnDefaut(b)).toBe(true);
  });

  it("panne : dite dans le bilan, sans erreur levée ni fichier du volume touché ; reprise à la passe suivante", async () => {
    refs = [poser("derives/v1/altitude.tif", "altitude")];
    objets.panne = true;
    const b = await synchroniserDerives(ex, stockage, objets);
    expect(b).toMatchObject({ attendus: 1, copies: 0, enRetard: 1, suite: "derives/v1/altitude.tif" });
    expect(b.panne).toMatch(/TimeoutError/);
    expect(decrireBilanDerives(b)).toMatch(/PANNE du stockage objet/);
    expect(existsSync(stockage.chemin("derives/v1/altitude.tif"))).toBe(true);
    objets.panne = false;
    expect(await synchroniserDerives(ex, stockage, objets)).toMatchObject({ copies: 1, enRetard: 0, panne: null });
  });

  it("une erreur de la base remonte et n'efface rien", async () => {
    await objets.deposer("geodata_terrain/exports/e1/1/a.dxf", Buffer.from("a"), { sha256: sha("a") });
    const perdue = { query: async (t: string) => { if (t.includes("UNION ALL")) return { rows: [] }; throw new Error("Connection terminated"); } } as never;
    await expect(synchroniserDerives(perdue, stockage, objets)).rejects.toThrow(/Connection terminated/);
    expect(objets.m.size).toBe(1);
  });

  it("temps écoulé : le reste est compté en retard, sans être un défaut", async () => {
    refs = [poser("derives/v1/altitude.tif", "altitude"), poser("derives/v1/pente.tif", "pente")];
    const b = await synchroniserDerives(ex, stockage, objets, { dureeMaxMs: 0 });
    expect(b).toMatchObject({ copies: 0, enRetard: 2, panne: null });
    expect(bilanEnDefaut(b)).toBe(false);
  });
});

describe("service lent ou qui refuse un fichier", () => {
  const O = PREFIXE_OBJETS_TERRAIN;
  const trois = () => [poser("derives/v1/a.tif", "a"), poser("derives/v1/b.tif", "b"), poser("derives/v1/c.tif", "c")];

  it("l'échéance coupe l'appel en cours ; la passe suivante reprend à ce fichier, et le dernier est vu", async () => {
    refs = trois();
    objets.figees.add(`${O}derives/v1/b.tif`);
    const debut = Date.now();
    const b = await synchroniserDerives(ex, stockage, objets, { dureeMaxMs: 80 });
    expect(Date.now() - debut).toBeLessThan(2000);
    expect(b).toMatchObject({ copies: 1, enRetard: 2, panne: null, tropLents: [], suite: "derives/v1/b.tif" });
    // Toujours figé : il prend cette passe entière, est nommé, et ne retient plus les autres.
    const b2 = await synchroniserDerives(ex, stockage, objets, { dureeMaxMs: 80, depuis: b.suite });
    expect(b2).toMatchObject({ copies: 0, enRetard: 2, tropLents: ["derives/v1/b.tif"], suite: "derives/v1/c.tif" });
    expect(bilanEnDefaut(b2)).toBe(true);
    const b3 = await synchroniserDerives(ex, stockage, objets, { dureeMaxMs: 80, depuis: b2.suite });
    expect(b3).toMatchObject({ copies: 1, conformes: 1, enRetard: 1, suite: "derives/v1/b.tif" });
    objets.figees.clear();
    expect(await synchroniserDerives(ex, stockage, objets, { depuis: b3.suite })).toMatchObject({ copies: 1, conformes: 2, enRetard: 0, suite: null });
  });

  it("un dépôt figé est coupé lui aussi ; la liste figée est une panne, rien n'est effacé", async () => {
    refs = trois();
    objets.figees.add(`depot ${O}derives/v1/a.tif`);
    expect(await synchroniserDerives(ex, stockage, objets, { dureeMaxMs: 80 })).toMatchObject({ copies: 0, tropLents: ["derives/v1/a.tif"], suite: "derives/v1/b.tif" });
    objets.figees = new Set([`${O}exports/`]);
    const b = await synchroniserDerives(ex, stockage, objets, { dureeMaxMs: 80 });
    expect(b).toMatchObject({ enRetard: 3, purges: 0, suite: "derives/v1/a.tif" });
    expect(b.panne).toMatch(/aucune réponse complète/);
  });

  it("les effacements regardent aussi l'échéance ; ceux qui restent sont comptés", async () => {
    for (const n of [1, 2]) await objets.deposer(`${O}exports/e${n}/1/a.dxf`, Buffer.from("a"), { sha256: sha("a") });
    exportsBase = [1, 2].map((n) => ({ id: `e${n}`, etat: "expire", cle: null, expire: true }));
    objets.figees.add(`${O}exports/e2/1/a.dxf`);
    const b = await synchroniserDerives(ex, stockage, objets, { dureeMaxMs: 80 });
    expect(b).toMatchObject({ purges: 1, purgesEnRetard: 1, panne: null });
    expect(decrireBilanDerives(b)).toContain("reste à effacer");
  });

  it("un fichier refusé est nommé et les autres sont copiés ; trois refus de suite sont une panne, reprise après eux", async () => {
    refs = [...trois(), poser("derives/v1/d.tif", "d")];
    objets.refusees.add(`${O}derives/v1/b.tif`);
    const b = await synchroniserDerives(ex, stockage, objets);
    expect(b).toMatchObject({ copies: 3, enRetard: 0, panne: null, suite: null });
    expect(b.refuses).toEqual([expect.stringMatching(/^derives\/v1\/b\.tif .*AccessDenied/)]);
    expect(bilanEnDefaut(b)).toBe(true);
    objets.refusees = new Set(["a", "b", "c"].map((n) => `${O}derives/v1/${n}.tif`));
    const p = await synchroniserDerives(ex, stockage, objets);
    expect(p.panne).toMatch(/AccessDenied/);
    expect(p).toMatchObject({ enRetard: 2, suite: "derives/v1/d.tif" });
    expect(await synchroniserDerives(ex, stockage, objets, { depuis: p.suite })).toMatchObject({ conformes: 1 });
  });

  it("une suite disparue de la base : la passe repart du début", async () => {
    refs = trois();
    expect(await synchroniserDerives(ex, stockage, objets, { depuis: "exports/parti/1/a.dxf" })).toMatchObject({ copies: 3, suite: null });
  });
});

describe("purge : mêmes états que sur le volume", () => {
  const t = new Date("2026-12-25T12:00:00Z"), cle = "exports/e1/2/a.dxf";
  const cas: [string, EtatExport | undefined, Date, boolean][] = [
    ["prêt et courant", { etat: "pret", cle, expire: false }, t, false],
    ["prêt, échéance passée", { etat: "pret", cle, expire: true }, t, true],
    ["prise remplacée", { etat: "pret", cle: "exports/e1/3/a.dxf", expire: false }, t, true],
    ["expiré", { etat: "expire", cle, expire: true }, t, true],
    ["en échec", { etat: "echec", cle: null, expire: false }, t, true],
    ["en attente (issue inconnue)", { etat: "en_attente", cle: null, expire: false }, t, false],
    ["absent de la base, récent", undefined, t, false],
    ["absent de la base, plus vieux que la vie d'un export", undefined, new Date(t.getTime() - AGE_EXPORT_INCONNU_MS - 1), true],
  ];
  it.each(cas)("%s", (_n, ligne, date, attendu) => expect(objetExportAPurger(ligne, cle, date, t)).toBe(attendu));

  it("ne supprime que les exports finis, jamais un dérivé ni un autre espace du compartiment", async () => {
    const o = async (c: string) => objets.deposer(c, Buffer.from(c), { sha256: sha(c) });
    await o("geodata_terrain/exports/fini/1/a.dxf"); await o("geodata_terrain/exports/attente/1/a.dxf");
    await o("geodata_terrain/derives/inconnue/altitude.tif"); await o("volumes/ab/abc");
    exportsBase = [{ id: "fini", etat: "expire", cle: "exports/fini/1/a.dxf", expire: true }, { id: "attente", etat: "en_attente", cle: null, expire: false }];
    expect((await synchroniserDerives(ex, stockage, objets)).purges).toBe(1);
    expect([...objets.m.keys()]).toEqual(["geodata_terrain/exports/attente/1/a.dxf", "geodata_terrain/derives/inconnue/altitude.tif", "volumes/ab/abc"]);
  });

  it("clés : préfixe propre au terrain, traversée et originaux refusés", () => {
    expect(cleObjetTerrain("derives/v/altitude.tif")).toBe(`${PREFIXE_OBJETS_TERRAIN}derives/v/altitude.tif`);
    for (const c of ["derives/../originaux/x", `originaux/${"a".repeat(64)}`, "/etc/passwd"]) expect(() => cleObjetTerrain(c)).toThrow(/refusée/);
  });
});

describe("fichier illisible sur le volume", () => {
  const cles = ["derives/v1/a.tif", "derives/v1/b.tif", "derives/v1/c.tif"];
  /** Lien qui tourne en rond : ELOOP à chaque lecture, même pour root. */
  const casser = (cle: string) => { rmSync(stockage.chemin(cle)); symlinkSync(stockage.chemin(cle), stockage.chemin(cle)); };
  const tour = async (avant: readonly DefautDerive[] = [], o = {}) => { const b = await synchroniserDerives(ex, stockage, objets, o); return { b, defauts: suivreDefauts(avant, b) }; };
  beforeEach(() => { refs = cles.map((c) => poser(c, c)); });

  it("au milieu : sauté et nommé, les suivants sont copiés ; réparé, il est copié à la passe suivante", async () => {
    casser(cles[1]!);
    const un = await tour();
    expect(un.b).toMatchObject({ copies: 2, illisibles: ["derives/v1/b.tif (ELOOP)"], panne: null, suite: null, enRetard: 0 });
    expect(objets.m.has("geodata_terrain/derives/v1/c.tif")).toBe(true);
    expect(bilanEnDefaut(un.b)).toBe(true);
    expect(decrireBilanDerives(un.b)).toContain("derives/v1/b.tif (ELOOP)");
    expect(un.defauts).toEqual([{ cle: "derives/v1/b.tif", motif: "illisible", detail: "ELOOP" }]);
    rmSync(stockage.chemin(cles[1]!)); poser(cles[1]!, cles[1]!);
    const deux = await tour(un.defauts);
    expect(deux).toMatchObject({ b: { copies: 1, conformes: 2, illisibles: [] }, defauts: [] });
  });
  it("clé hors format en base : même traitement", async () => {
    refs.splice(1, 0, { cle: "ailleurs/x.tif", empreinte: sha("x"), taille: 1 });
    expect((await tour()).b).toMatchObject({ copies: 3, illisibles: ["ailleurs/x.tif (clé hors format)"], panne: null });
  });
  it("une passe coupée n'oublie pas un défaut qu'elle n'a pas revu ; un fichier que la base n'attend plus en sort", async () => {
    casser(cles[1]!);
    const { defauts } = await tour();
    const coupee = await tour(defauts, { dureeMaxMs: 0 });
    expect(coupee.b.suite).not.toBeNull();
    expect(coupee.defauts).toEqual(defauts);
    refs = refs.filter((r) => r.cle !== cles[1]);
    expect((await tour(defauts, { dureeMaxMs: 0 })).defauts).toEqual([]);
  });
  it("journal : une ligne par changement, le nouveau fichier en défaut compris ; sain seulement après une passe complète", async () => {
    const ecrits: { resultat: string; details: { nombre: number; fichiers: DefautDerive[] } }[] = [];
    const journal = { query: async (_t: string, v: unknown[]) => { ecrits.push({ resultat: String(v[1]), details: JSON.parse(String(v[2])) }); return { rows: [] }; } } as never;
    let etat: string | null = null, defauts: DefautDerive[] = [];
    const passer = async (o = {}) => { const t = await tour(defauts, o); defauts = t.defauts; etat = await consignerCopie(journal, etat, t.b, defauts); return ecrits.length; };
    expect(await passer({ dureeMaxMs: 0 })).toBe(0);
    casser(cles[1]!);
    expect([await passer(), await passer()]).toEqual([1, 1]);
    casser(cles[2]!); objets.m.clear();
    expect(await passer()).toBe(2);
    expect(ecrits[1]).toMatchObject({ resultat: "echec", details: { nombre: 2, fichiers: [{ cle: cles[1] }, { cle: cles[2] }] } });
    for (const c of [cles[1]!, cles[2]!]) { rmSync(stockage.chemin(c)); poser(c, c); }
    expect([await passer(), await passer()]).toEqual([3, 3]);
    expect(ecrits[2]).toMatchObject({ resultat: "succes", details: { nombre: 0, fichiers: [] } });
  });
});

describe("rapatriement d'un dérivé perdu", () => {
  it("remis à l'identique ; une copie altérée n'est jamais remise", async () => {
    refs = [poser("derives/v1/altitude.tif", "altitude"), poser("derives/v1/pente.tif", "pente")];
    await synchroniserDerives(ex, stockage, objets);
    rmSync(join(racine, "derives"), { recursive: true });
    const b = await synchroniserDerives(ex, stockage, objets);
    expect(b.aRapatrier.map((r) => r.cle)).toEqual(refs.map((r) => r.cle));
    objets.m.get("geodata_terrain/derives/v1/pente.tif")!.corps = Buffer.from("PENTE");
    const horsFormat = { cle: "originaux/x", empreinte: sha("x"), taille: 1 };
    // L'altérée passe la première : les autres sont remises quand même.
    expect(await rapatrierDerives(stockage, objets, [b.aRapatrier[1]!, horsFormat, b.aRapatrier[0]!])).toEqual({
      remis: ["derives/v1/altitude.tif"], nonRemis: ["derives/v1/pente.tif (copie altérée)", expect.stringMatching(/^originaux\/x \(.*refusée/)],
    });
    expect(readFileSync(stockage.chemin("derives/v1/altitude.tif"), "utf8")).toBe("altitude");
    expect(existsSync(stockage.chemin("derives/v1/pente.tif"))).toBe(false);
    expect(readdirSync(join(racine, "travail"))).toEqual([]);
  });
});

describe("téléchargement d'un export dont le fichier manque sur le volume", () => {
  const cle = "exports/gdte_1/1/courbes.geojson", contenu = '{"type":"FeatureCollection"}';
  let ligne: Record<string, unknown>;
  async function telecharger(utilisateur = "u1") {
    base.query.mockImplementation(async (t: string, v?: unknown[]) => ({ rows: t.includes("FROM geodata_terrain_exports") && v?.[1] === "u1" ? [ligne] : [] }));
    const app = express();
    app.use((req, _res, next) => { (req as unknown as { user: { id: string } }).user = { id: utilisateur }; next(); });
    app.use(terrainRouter);
    app.use((_e: unknown, _q: express.Request, res: express.Response, _n: express.NextFunction) => void res.status(500).json({ error: "interne" }));
    const s = app.listen(0, "127.0.0.1");
    await new Promise((r) => s.once("listening", r));
    try {
      const r = await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/terrain/exports/gdte_1/fichier`);
      return { statut: r.status, corps: await r.text(), entetes: r.headers };
    } finally { s.close(); }
  }
  beforeEach(async () => {
    vi.stubEnv("GEODATA_TERRAIN_DIR", racine);
    for (const [k, v] of Object.entries({ FADI_TERRAIN_DERIVES: "miroir", ...S3 })) vi.stubEnv(k, v);
    definirStockageFichiers({ config: { ecriture: "base", s3: null }, objet: objets });
    await objets.deposer(cleObjetTerrain(cle), Buffer.from(contenu), { sha256: sha(contenu) });
    ligne = { id: "gdte_1", etat: "pret", format: "courbes-geojson", nom_fichier: "courbes.geojson", cle_stockage: cle, taille: contenu.length, empreinte: sha(contenu), motif_echec: null, expire_le: new Date(Date.now() + 3_600_000).toISOString(), terrain_version_id: "v1" };
    objets.appels = [];
  });

  it("rendu depuis la copie, privé, avec son nom", async () => {
    const r = await telecharger();
    expect(r).toMatchObject({ statut: 200, corps: contenu });
    expect(r.entetes.get("cache-control")).toBe("private, no-store");
    expect(r.entetes.get("content-disposition")).toContain("courbes.geojson");
  });
  it("le volume reste servi en premier quand le fichier y est", async () => {
    poser(cle, contenu);
    expect((await telecharger()).corps).toBe(contenu);
    expect(objets.appels).toEqual([]);
  });
  it("mêmes refus qu'au volume, sans lire la copie : autre compte, échéance passée, droit retiré", async () => {
    expect((await telecharger("u2")).statut).toBe(404);
    droits.refuse = "telechargement";
    expect((await telecharger()).statut).toBe(403);
    droits.refuse = null;
    ligne["expire_le"] = new Date(Date.now() - 1000).toISOString();
    expect((await telecharger()).statut).toBe(410);
    expect(objets.appels).toEqual([]);
  });
  it("panne du stockage objet : 503 motivé ; réglage absent : la copie n'est pas lue", async () => {
    objets.panne = true;
    const dit = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await telecharger();
    expect(dit.mock.calls.flat().join()).toMatch(/exports\/gdte_1\/1\/courbes\.geojson \(.+\)/);
    dit.mockRestore();
    expect(r.statut).toBe(503);
    expect(r.corps).toContain("fichier_indisponible");
    expect(r.entetes.get("content-disposition")).toBeNull();
    objets.panne = false; objets.appels = [];
    vi.stubEnv("FADI_TERRAIN_DERIVES", "");
    expect((await telecharger()).statut).not.toBe(200);
    expect(objets.appels).toEqual([]);
  });
});

describe("état de la copie pour l'administration GeoData", () => {
  const lire = async (role: string | null, ligne: unknown) => {
    base.query.mockImplementation(async (t: string) => ({ rows: t.includes("geodata_roles") ? (role ? [{ role }] : []) : t.startsWith("SELECT le, resultat") && ligne ? [ligne] : [] }));
    const app = express();
    app.use((req, _res, next) => { (req as unknown as { user: { id: string } }).user = { id: "u1" }; next(); });
    app.use(terrainRouter);
    const s = app.listen(0, "127.0.0.1");
    await new Promise((r) => s.once("listening", r));
    try {
      const r = await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/terrain/administration/copie`);
      return { statut: r.status, corps: await r.json() as Record<string, unknown> };
    } finally { s.close(); }
  };
  const fichiers = [{ cle: "derives/v1/b.tif", motif: "illisible", detail: "EACCES" }];
  const ligne = { le: new Date("2026-12-25T21:00:00Z"), resultat: "echec", details: { panne: null, attendus: 5, effacementsRefuses: 0, nombre: 1, fichiers } };

  it("réservé au responsable de publication ; fichiers nommés", async () => {
    expect(await lire(null, ligne)).toMatchObject({ statut: 403, corps: { error: "forbidden" } });
    expect(await lire("responsable-publication", ligne)).toEqual({ statut: 200, corps: { active: false, etat: { depuis: "2026-12-25T21:00:00.000Z", enDefaut: true, panne: null, attendus: 5, effacementsRefuses: 0, nombre: 1, fichiers } } });
  });
  it("copie activée sans rien de consigné ; ligne écrite avant ce lot, sans liste", async () => {
    for (const [k, v] of Object.entries({ FADI_TERRAIN_DERIVES: "miroir", ...S3 })) vi.stubEnv(k, v);
    expect((await lire("responsable-publication", null)).corps).toEqual({ active: true, etat: null });
    expect((await lire("responsable-publication", { ...ligne, details: { bilan: "x" } })).corps).toMatchObject({ etat: { enDefaut: true, nombre: 0, fichiers: [] } });
  });
});
