/**
 * T11-5 : la clé MapTiler fournie par la plateforme passe d'abord (altimétrie, satellite, Parcelle), gardée en mémoire
 * seulement ; la clé personnelle reste le repli. Revue de A : usage déclaré, lecture en vol annulée à la déconnexion,
 * repli de Parcelle relu au moment même et coupé à la déconnexion du compte.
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
    expect(await cleMaptiler("fond")).toBe("cleFourniePlateforme");
    expect(await cleMaptiler("fond")).toBe("cleFourniePlateforme");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${ADRESSE_CLE_MAPTILER_FADI}?usage=fond`);
    // chaque usage est déclaré au serveur, qui le journalise
    expect(await cleMaptiler("altimetrie")).toBe("cleFourniePlateforme");
    expect(fetchMock.mock.calls[1]?.[0]).toBe(`${ADRESSE_CLE_MAPTILER_FADI}?usage=altimetrie`);
    expect(ADRESSE_CLE_MAPTILER_FADI).toBe("/geodata/api/cle-maptiler");
    expect(session.ecritures).toEqual([]);
    expect(local.ecritures).toEqual([]);
  });

  it("sans clé fournie (404), la clé personnelle sert de repli, et la plateforme est relue à l'appel suivant", async () => {
    const { CLE_LOCALE_MAPTILER } = await import("@parcours/geodata-model");
    local.store.setItem(CLE_LOCALE_MAPTILER, "clePersonnelle");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: "non_fournie" }), { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await cleMaptiler("fond")).toBe("clePersonnelle");
    expect(await cleMaptiler("fond")).toBe("clePersonnelle");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("réseau coupé : chaîne vide, jamais d'exception", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("réseau"))));
    expect(await cleMaptilerFadi("fond")).toBe("");
    expect(await cleMaptiler("fond")).toBe("");
  });

  it("oublierCleMaptilerFadi (déconnexion) force une nouvelle lecture", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ cle: "cleA12345" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await cleMaptilerFadi("fond");
    oublierCleMaptilerFadi();
    await cleMaptilerFadi("fond");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(lire("auth-context.tsx")).toMatch(/oublierCleMaptilerFadi\(\);/);
  });

  it("revue de A (P2) : une lecture en vol à la déconnexion est annulée et ne rend jamais sa clé, ni la clé personnelle", async () => {
    const { CLE_LOCALE_MAPTILER } = await import("@parcours/geodata-model");
    local.store.setItem(CLE_LOCALE_MAPTILER, "clePersonnelleCompteA");
    let repondre: (r: Response) => void = () => undefined;
    const signaux: AbortSignal[] = [];
    vi.stubGlobal("fetch", vi.fn((_url: string, init?: RequestInit) => {
      signaux.push(init!.signal!);
      return new Promise<Response>((ok) => { repondre = ok; });
    }));
    const enVol = cleMaptiler("altimetrie");
    const enVolFadi = cleMaptilerFadi("altimetrie");
    oublierCleMaptilerFadi();
    expect(signaux[0]?.aborted).toBe(true);
    repondre(new Response(JSON.stringify({ cle: "cleDuCompteA" }), { status: 200 }));
    expect(await enVol).toBe("");
    expect(await enVolFadi).toBe("");
    // le compte suivant relit : la lecture annulée n'a rien laissé en cache
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ cle: "cleDuCompteB" }), { status: 200 })));
    expect(await cleMaptiler("altimetrie")).toBe("cleDuCompteB");
  });
});

describe("appelants de la clé (témoins de source)", () => {
  it("altimétrie, satellite et revue de conception passent par cleMaptiler(usage)", () => {
    const carte = lire("../modules/parcours/MapTilerCard.tsx");
    expect(carte.match(/await cleMaptiler\("fond"\)/g)).toHaveLength(1);
    expect(carte.match(/await cleMaptiler\("altimetrie"\)/g)).toHaveLength(2);
    expect(carte).not.toMatch(/maptilerKey\(\)/);
    const revue = lire("../modules/atelier/DesignReview.tsx");
    expect(revue).toMatch(/await cleMaptiler\("fond"\)/);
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
    expect(parcelle).toMatch(/if\(!fournie&&!lectureSeule\)\{try\{if\(remember\)localStorage\.setItem\(KEY_STORAGE,key\)/);
    // arbitrage (revue de A) : le repli sur la clé mémorisée est en lecture seule, rien n'est réécrit sur l'appareil
    expect(parcelle).toMatch(/connectSatellite\(memorisee,true,false,true\)/);
    expect(parcelle).toMatch(/function showSatelliteDialog\(\)\{if\(activeKey&&!cleFournie\)/);
    expect(parcelle).toMatch(/connectSatellite\(cle,false,true\)/);
    // une seule écriture de la clé dans le stockage, celle de la clé personnelle
    expect(parcelle.match(/localStorage\.setItem\(KEY_STORAGE/g)).toHaveLength(1);
  });

  it("revue de A : usage déclaré, repli relu au moment même, connexion coupée à la déconnexion du compte", () => {
    expect(parcelle).toContain("fetch(CLE_FOURNIE_URL+'?usage=parcelle'");
    // le repli ne reprend plus la copie lue au chargement
    const repli = parcelle.slice(parcelle.indexOf("const connecterMemorisee="), parcelle.indexOf("fetch(CLE_FOURNIE_URL"));
    expect(repli).not.toMatch(/remembered/);
    expect(repli).toMatch(/memorisee=localStorage\.getItem\(KEY_STORAGE\)/);
    expect(repli).toMatch(/if\(oubliDepart!==oubliCompte\|\|activeKey\)return;/);
    expect(parcelle).toMatch(/cle&&oubliDepart===oubliCompte&&!activeKey\?connectSatellite/);
    expect(parcelle).toContain("parent.addEventListener('fadi-oubli-compte',oublierConnexionCompte)");
    expect(parcelle).toContain("e.key==='fadi.lastUser'");
    // la coupure ne touche pas au stockage (une clé rendue au compte suivant ne doit pas être effacée)
    const coupure = parcelle.slice(parcelle.indexOf("function oublierConnexionCompte(){"), parcelle.indexOf("try{if(parent!==window)"));
    expect(coupure).toMatch(/connectionSeq\+\+/);
    expect(coupure).not.toMatch(/Storage/);
  });

  it("le signal et la clé de compte lus par Parcelle sont ceux de l'application", async () => {
    const { EVENEMENT_OUBLI_COMPTE } = await import("./purge-stockage-compte");
    expect(EVENEMENT_OUBLI_COMPTE).toBe("fadi-oubli-compte");
    expect(lire("auth-context.tsx")).toMatch(/LAST_USER_KEY = "fadi\.lastUser"/);
  });

  it("un point d'ancrage absent fait échouer l'extraction", () => {
    expect(() => adapterCleFournie("<html></html>")).toThrow(/point d'ancrage/);
  });
});
