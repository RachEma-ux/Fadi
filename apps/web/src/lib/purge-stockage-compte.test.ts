import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLE_PROPRIETAIRE_MAPTILER, PREFIXES_DONNEES_COMPTE, oublierStockageCompte, purgerStockageCompte, rendreCleMaptiler } from "./purge-stockage-compte";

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
      "fadi.conflicts.proj": "[]",
      "parcelle-maptiler-key-v1": "secret",
      "fadi.langue": "fr",
      "fadi.planche.precision": "2",
      "fadi.occt.wasm": "x",
    });
    const effacees = purgerStockageCompte(s);
    expect(effacees.sort()).toEqual([
      "fadi-atelier-presse-papiers", "fadi.atelier.ensembles-sync", "fadi.atelier.prefs", "fadi.conflicts.proj",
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

  it("session expirée : la clé reste et revient au même compte, le reste est purgé", () => {
    oublierStockageCompte({ sessionExpiree: "a" });
    expect([...local]).toEqual([[CLE_PROPRIETAIRE_MAPTILER, "a"], [CLE, "secret"]]);
    expect(session.size).toBe(0);
    rendreCleMaptiler("a");
    expect([...local]).toEqual([[CLE, "secret"]]);
  });
  it("page de connexion rechargée sans session : la clé garde son compte d'origine", () => {
    oublierStockageCompte({ sessionExpiree: "a" });
    oublierStockageCompte({ sessionExpiree: null });
    expect(local.get(CLE_PROPRIETAIRE_MAPTILER)).toBe("a");
    expect(local.get(CLE)).toBe("secret");
  });
  it("un autre compte se connecte après l'expiration : la clé est effacée", () => {
    oublierStockageCompte({ sessionExpiree: "a" });
    rendreCleMaptiler("b");
    expect(local.size).toBe(0);
  });
  it("déconnexion, changement de compte ou compte inconnu : rien n'est conservé", () => {
    oublierStockageCompte();
    expect(local.size).toBe(0);
    local.set(CLE, "secret");
    oublierStockageCompte({ sessionExpiree: null });
    expect(local.size).toBe(0);
  });
  it("sans conservation demandée, la clé de session est oubliée à l'expiration", () => {
    local.delete(CLE);
    oublierStockageCompte({ sessionExpiree: "a" });
    expect(local.size + session.size).toBe(0);
  });
  it("sans expiration en cours, la connexion ne touche pas à la clé", () => {
    rendreCleMaptiler("b");
    expect(local.get(CLE)).toBe("secret");
  });
});
