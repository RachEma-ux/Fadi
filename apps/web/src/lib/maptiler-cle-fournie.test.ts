/**
 * T11-5 : la clé MapTiler fournie par la plateforme passe d'abord (altimétrie, satellite, Parcelle), gardée en mémoire
 * seulement ; la clé personnelle reste le repli.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ADRESSE_CLE_MAPTILER_FADI, cleMaptiler, cleMaptilerFadi, oublierCleMaptilerFadi } from "./maptiler";
// @ts-expect-error module .mjs du script d'extraction, sans déclaration de types
import { adapterCleFournie, REMPLACEMENTS_CLE_FOURNIE } from "../../scripts/parcelle-cle-fournie.mjs";

const ici = dirname(fileURLToPath(import.meta.url));
const lire = (chemin: string) => readFileSync(join(ici, chemin), "utf8");

function stockage() {
  const valeurs = new Map<string, string>();
  const ecritures: string[] = [];
  return {
    ecritures,
    store: {
      getItem: (k: string) => valeurs.get(k) ?? null,
      setItem: (k: string, v: string) => {
        ecritures.push(`${k}=${v}`);
        valeurs.set(k, v);
      },
      removeItem: (k: string) => void valeurs.delete(k),
    },
  };
}

describe("clé MapTiler fournie par la plateforme (T11-5)", () => {
  let session: ReturnType<typeof stockage>;
  let local: ReturnType<typeof stockage>;
  beforeEach(() => {
    oublierCleMaptilerFadi();
    session = stockage();
    local = stockage();
    vi.stubGlobal("sessionStorage", session.store);
    vi.stubGlobal("localStorage", local.store);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    oublierCleMaptilerFadi();
  });

  it("passe avant la clé personnelle, lue une fois, sans rien écrire dans le stockage", async () => {
    local.store.setItem("x", "y");
    local.ecritures.length = 0;
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ cle: "cleFourniePlateforme" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await cleMaptiler()).toBe("cleFourniePlateforme");
    expect(await cleMaptiler()).toBe("cleFourniePlateforme");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(ADRESSE_CLE_MAPTILER_FADI);
    expect(ADRESSE_CLE_MAPTILER_FADI).toBe("/geodata/api/cle-maptiler");
    expect(session.ecritures).toEqual([]);
    expect(local.ecritures).toEqual([]);
  });

  it("sans clé fournie (404), la clé personnelle sert de repli, et la plateforme est relue à l'appel suivant", async () => {
    const { CLE_LOCALE_MAPTILER } = await import("@parcours/geodata-model");
    local.store.setItem(CLE_LOCALE_MAPTILER, "clePersonnelle");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: "non_fournie" }), { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await cleMaptiler()).toBe("clePersonnelle");
    expect(await cleMaptiler()).toBe("clePersonnelle");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("réseau coupé : chaîne vide, jamais d'exception", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("réseau"))));
    expect(await cleMaptilerFadi()).toBe("");
    expect(await cleMaptiler()).toBe("");
  });

  it("oublierCleMaptilerFadi (déconnexion) force une nouvelle lecture", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ cle: "cleA12345" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await cleMaptilerFadi();
    oublierCleMaptilerFadi();
    await cleMaptilerFadi();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(lire("auth-context.tsx")).toMatch(/oublierCleMaptilerFadi\(\);/);
  });
});

describe("appelants de la clé (témoins de source)", () => {
  it("altimétrie, satellite et revue de conception passent par cleMaptiler()", () => {
    const carte = lire("../modules/parcours/MapTilerCard.tsx");
    expect(carte.match(/await cleMaptiler\(\)/g)).toHaveLength(3);
    expect(carte).not.toMatch(/maptilerKey\(\)/);
    const revue = lire("../modules/atelier/DesignReview.tsx");
    expect(revue).toMatch(/await cleMaptiler\(\)/);
    expect(revue).not.toMatch(/maptilerKey\(\)/);
  });
});

describe("outil Parcelle : adaptation 3 (clé fournie)", () => {
  const parcelle = lire("../../public/parcelle/index.html");

  it("index.html porte l'adaptation, appliquée par le script d'extraction", () => {
    for (const [, remplacement] of REMPLACEMENTS_CLE_FOURNIE as [string, string][]) expect(parcelle).toContain(remplacement);
    expect(lire("../../scripts/extract-parcelle.mjs")).toMatch(/doc = adapterCleFournie\(doc\);/);
  });

  it("la clé fournie n'est jamais écrite sur l'appareil ni préremplie dans la boîte de connexion", () => {
    expect(parcelle).toMatch(/if\(!fournie\)\{try\{if\(remember\)localStorage\.setItem\(KEY_STORAGE,key\)/);
    expect(parcelle).toMatch(/function showSatelliteDialog\(\)\{if\(activeKey&&!cleFournie\)/);
    expect(parcelle).toMatch(/connectSatellite\(cle,false,true\)/);
    // une seule écriture de la clé dans le stockage, celle de la clé personnelle
    expect(parcelle.match(/localStorage\.setItem\(KEY_STORAGE/g)).toHaveLength(1);
  });

  it("un point d'ancrage absent fait échouer l'extraction", () => {
    expect(() => adapterCleFournie("<html></html>")).toThrow(/point d'ancrage/);
  });
});
