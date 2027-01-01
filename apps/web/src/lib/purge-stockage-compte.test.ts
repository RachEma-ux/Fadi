import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { maptilerKey, useMaptilerKey } from "./maptiler";
import { PREFIXE_CLE_MAPTILER_CONSERVEE, PREFIXES_DONNEES_COMPTE, oublierStockageCompte, purgerStockageCompte, rendreCleMaptiler } from "./purge-stockage-compte";

function stockage(entrees: Record<string, string>) {
  const m = new Map(Object.entries(entrees));
  return {
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => { m.delete(k); },
    restantes: () => [...m.keys()].sort(),
  };
}

describe("BD-1.7 — purge des données du compte dans le stockage local", () => {
  it("efface les clés du compte et du projet, garde les réglages de l'appareil", () => {
    const s = stockage({
      "fadi-atelier-presse-papiers": "{}",
      "fadi.atelier.prefs": "{}",
      "fadi.atelier.ensembles-sync": "{}",
      "geodata.derniere-carte": "c1",
      "geodata.barre-outils": "{}",
      "fadi.sandbox.contexte-travail.p1": "{}",
      "fadi-fuseau-solaire:Europe/Zurich:2026": "{}",
      "fadi.conflicts.proj": "[]",
      "parcelle-maptiler-key-v1": "secret",
      "fadi.langue": "fr",
      "fadi.planche.precision": "2",
      "fadi.occt.wasm": "x",
    });
    const effacees = purgerStockageCompte(s);
    expect(effacees.sort()).toEqual([
      "fadi-atelier-presse-papiers", "fadi-fuseau-solaire:Europe/Zurich:2026", "fadi.atelier.ensembles-sync", "fadi.atelier.prefs", "fadi.conflicts.proj",
      "fadi.sandbox.contexte-travail.p1", "parcelle-maptiler-key-v1",
    ]);
    expect(s.restantes()).toEqual(["fadi.langue", "fadi.occt.wasm", "fadi.planche.precision", "geodata.barre-outils", "geodata.derniere-carte"]);
  });

  it("un stockage absent ou qui lève n'est pas une erreur", () => {
    expect(purgerStockageCompte(null)).toEqual([]);
    const casse = { get length(): number { throw new Error("SecurityError"); }, key: () => null, removeItem: () => undefined };
    expect(purgerStockageCompte(casse)).toEqual([]);
  });

  it("la liste couvre la clé de session MapTiler", () => {
    expect(PREFIXES_DONNEES_COMPTE).toContain("fadi.maptiler.session-key");
  });

  it("efface les vues de carte de l'onglet (positions), garde les autres réglages GeoData (D-GD-61)", () => {
    const s = stockage({ "geodata.vues": "[]", "geodata.derniere-carte": "c1", "geodata.mini-carte": "1" });
    expect(purgerStockageCompte(s)).toEqual(["geodata.vues"]);
    expect(s.restantes()).toEqual(["geodata.derniere-carte", "geodata.mini-carte"]);
  });
});

describe("Clé MapTiler conservée à la demande de l'utilisateur", () => {
  const CLE = "parcelle-maptiler-key-v1";
  const complet = (m: Map<string, string>) => ({
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  });
  let local: Map<string, string>;
  let session: Map<string, string>;
  beforeEach(() => {
    local = new Map([[CLE, "secret"], ["fadi.atelier.prefs", "{}"]]);
    session = new Map([["fadi.maptiler.session-key", "secret"]]);
    vi.stubGlobal("window", { localStorage: complet(local), sessionStorage: complet(session), dispatchEvent: () => true });
  });
  afterEach(() => vi.unstubAllGlobals());

  const deCote = (compte: string) => PREFIXE_CLE_MAPTILER_CONSERVEE + compte;

  it("départ du compte : la clé est mise de côté et revient au même compte, le reste est purgé", () => {
    oublierStockageCompte("a");
    expect([...local]).toEqual([[deCote("a"), "secret"]]);
    expect(session.size).toBe(0);
    rendreCleMaptiler("a");
    expect([...local]).toEqual([[CLE, "secret"]]);
  });
  it("page de connexion rechargée sans session (compte inconnu) : la clé mise de côté reste à son compte", () => {
    oublierStockageCompte("a");
    oublierStockageCompte(null);
    expect([...local]).toEqual([[deCote("a"), "secret"]]);
  });
  it("chaque compte retrouve sa clé, jamais celle d'un autre", () => {
    oublierStockageCompte("a");
    rendreCleMaptiler("b");
    expect(local.get(CLE)).toBeUndefined();
    local.set(CLE, "secret-b");
    oublierStockageCompte("b");
    rendreCleMaptiler("a");
    expect(local.get(CLE)).toBe("secret");
    oublierStockageCompte("a");
    rendreCleMaptiler("b");
    expect(local.get(CLE)).toBe("secret-b");
  });
  it("clé oubliée par l'utilisateur : rien ne revient à la connexion suivante", () => {
    oublierStockageCompte("a");
    rendreCleMaptiler("a");
    local.delete(CLE);
    oublierStockageCompte("a");
    rendreCleMaptiler("a");
    expect(local.size).toBe(0);
  });
  it("clé remplacée sans conservation : elle vaut pour la session, et l'ancienne ne revient pas", () => {
    vi.stubGlobal("localStorage", complet(local));
    vi.stubGlobal("sessionStorage", complet(session));
    useMaptilerKey("nouvelle-cle", false);
    expect(maptilerKey()).toBe("nouvelle-cle");
    expect(local.get(CLE)).toBeUndefined();
    oublierStockageCompte("a");
    rendreCleMaptiler("a");
    expect(maptilerKey()).toBe("");
  });
  it("compte inconnu : la clé active est effacée, sans être mise de côté", () => {
    oublierStockageCompte(null);
    expect(local.size).toBe(0);
  });
  it("sans conservation demandée, la clé de session est oubliée", () => {
    local.delete(CLE);
    oublierStockageCompte("a");
    expect(local.size + session.size).toBe(0);
  });
});
