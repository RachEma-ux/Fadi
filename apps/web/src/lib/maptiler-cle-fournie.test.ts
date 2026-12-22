/**
 * T11-5 : la clé MapTiler fournie par la plateforme passe d'abord (altimétrie, satellite, Parcelle), gardée en mémoire
 * seulement ; la clé personnelle reste le repli. Revue de A : usage déclaré, lecture en vol annulée à la déconnexion,
 * repli de Parcelle relu au moment même et coupé à la déconnexion du compte.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { accesMaptiler, ADRESSE_CLE_MAPTILER_FADI, cleMaptiler, cleMaptilerFadi, collectElevationPoints, definirCompteOnglet, ecouterIdentiteChangee, generationCleMaptiler, operationLieeSession, oublierCleMaptilerFadi } from "./maptiler";
import { CLE_DERNIER_COMPTE, ecouterCompteAutreOnglet } from "./session-onglets";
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

/** Session du serveur (`GET /auth/me`) : le compte du cookie, partagé par tous les onglets. */
let session: { id: string | null | "muet" } = { id: "A" };
const reponseSession = () => session.id === "muet" ? Promise.reject(new TypeError("réseau")) : Promise.resolve(new Response(JSON.stringify(session.id ? { id: session.id } : { error: "authentication_required" }), { status: session.id ? 200 : 401 }));
type Appel = (url: string, init?: RequestInit) => Promise<Response>;
/** Pose un `fetch` d'essai ; les lectures d'identité sont servies par `session`, hors du compte des autres appels. */
const poserFetch = (f: Appel) => vi.stubGlobal("fetch", (url: string, init?: RequestInit) => url === "/auth/me" ? reponseSession() : f(url, init));
beforeEach(() => { session = { id: "A" }; definirCompteOnglet("A"); });
afterEach(() => definirCompteOnglet(null));

describe("clé MapTiler fournie par la plateforme (T11-5)", () => {
  let stockSession: ReturnType<typeof stockage>;
  let local: ReturnType<typeof stockage>;
  beforeEach(() => {
    oublierCleMaptilerFadi();
    stockSession = stockage();
    local = stockage();
    vi.stubGlobal("sessionStorage", stockSession.store);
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
    poserFetch(fetchMock);
    expect(await cleMaptiler("fond")).toBe("cleFourniePlateforme");
    expect(await cleMaptiler("fond")).toBe("cleFourniePlateforme");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${ADRESSE_CLE_MAPTILER_FADI}?usage=fond`);
    // chaque usage est déclaré au serveur, qui le journalise
    expect(await cleMaptiler("altimetrie")).toBe("cleFourniePlateforme");
    expect(fetchMock.mock.calls[1]?.[0]).toBe(`${ADRESSE_CLE_MAPTILER_FADI}?usage=altimetrie`);
    expect(ADRESSE_CLE_MAPTILER_FADI).toBe("/geodata/api/cle-maptiler");
    expect(stockSession.ecritures).toEqual([]);
    expect(local.ecritures).toEqual([]);
  });

  it("sans clé fournie (404), la clé personnelle sert de repli, et la plateforme est relue à l'appel suivant", async () => {
    const { CLE_LOCALE_MAPTILER } = await import("@parcours/geodata-model");
    local.store.setItem(CLE_LOCALE_MAPTILER, "clePersonnelle");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: "non_fournie" }), { status: 404 }));
    poserFetch(fetchMock);
    expect(await cleMaptiler("fond")).toBe("clePersonnelle");
    expect(await cleMaptiler("fond")).toBe("clePersonnelle");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("réseau coupé : chaîne vide, jamais d'exception", async () => {
    poserFetch(vi.fn(async () => Promise.reject(new TypeError("réseau"))));
    expect(await cleMaptilerFadi("fond")).toBe("");
    expect(await cleMaptiler("fond")).toBe("");
  });

  it("oublierCleMaptilerFadi (déconnexion) force une nouvelle lecture", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ cle: "cleA12345" }), { status: 200 }));
    poserFetch(fetchMock);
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
    poserFetch(vi.fn((_url: string, init?: RequestInit) => {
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
    poserFetch(vi.fn(async () => new Response(JSON.stringify({ cle: "cleDuCompteB" }), { status: 200 })));
    expect(await cleMaptiler("altimetrie")).toBe("cleDuCompteB");
  });
});

describe("appelants de la clé (témoins de source)", () => {
  it("altimétrie, satellite et revue de conception passent par la clé vérifiée", () => {
    const carte = lire("../modules/parcours/MapTilerCard.tsx");
    expect(carte.match(/await accesMaptiler\("fond"\)/g)).toHaveLength(1);
    // contre-revue de A (P2) : les deux collectes passent par l'opération liée à la session (clé, requête, écriture)
    expect(carte.match(/operationLieeSession\(\s*"altimetrie"/g)).toHaveLength(2);
    expect(carte).not.toMatch(/await cleMaptiler\("altimetrie"\)/);
    expect(carte).toMatch(/collectElevationPoints\(center, points, key, signal\)/);
    expect(carte).toMatch(/collectCenterElevation\(center, key, signal\)/);
    expect(carte).not.toMatch(/maptilerKey\(\)/);
    const revue = lire("../modules/atelier/DesignReview.tsx");
    expect(revue).toMatch(/await accesMaptiler\("fond"\)/);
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

  it("Parcelle vérifie le compte affiché par l'onglet, pas celui que le stockage partagé nomme", () => {
    definirCompteOnglet("compte-de-l-onglet");
    expect((globalThis as { fadiCompteOnglet?: string | null }).fadiCompteOnglet).toBe("compte-de-l-onglet");
    const depart = parcelle.slice(parcelle.indexOf("let compteDepart=null"), parcelle.indexOf("async function verifierCompte"));
    const lire = (parent: object, stocke: string) => new Function("parent", "window", "localStorage", "compteDe", `${depart}return compteDepart;`)(
      parent, {}, { getItem: () => stocke }, (v: string) => (JSON.parse(v) as { id: string }).id) as string | null;
    expect(lire({ fadiCompteOnglet: "A" }, '{"id":"B"}')).toBe("A");
    expect(lire({ fadiCompteOnglet: null }, '{"id":"B"}')).toBeNull();
    expect(lire({}, '{"id":"B"}')).toBe("B");
  });

  it("un point d'ancrage absent fait échouer l'extraction", () => {
    expect(() => adapterCleFournie("<html></html>")).toThrow(/point d'ancrage/);
  });
});

describe("contre-revue de A (P2) : changement de compte dans un autre onglet pendant une collecte", () => {
  const compte = (id: string) => JSON.stringify({ id });
  const changement = (avant: string | null, apres: string | null) => Object.assign(new Event("storage"), { key: CLE_DERNIER_COMPTE, oldValue: avant, newValue: apres });
  let retirer: () => void = () => undefined;
  let onglet: EventTarget;
  beforeEach(() => {
    oublierCleMaptilerFadi();
    vi.stubGlobal("sessionStorage", stockage().store);
    vi.stubGlobal("localStorage", stockage().store);
    // même branchement que `AuthProvider` (témoin de source ci-dessous)
    onglet = new EventTarget();
    retirer = ecouterCompteAutreOnglet(onglet, () => oublierCleMaptilerFadi());
  });
  afterEach(() => {
    retirer();
    vi.unstubAllGlobals();
    oublierCleMaptilerFadi();
  });

  /** Clé fournie au premier appel ; requête altimétrique suspendue jusqu'à `repondre`, signal relevé. */
  function fetchSuspendu() {
    const etat = { signaux: [] as AbortSignal[], repondre: (_r: Response) => undefined as void, appels: [] as string[] };
    poserFetch(vi.fn((url: string, init?: RequestInit) => {
      etat.appels.push(url);
      if (url.startsWith(ADRESSE_CLE_MAPTILER_FADI)) return Promise.resolve(new Response(JSON.stringify({ cle: "cleDuCompteA" }), { status: 200 }));
      etat.signaux.push(init!.signal!);
      return new Promise<Response>((ok, ko) => {
        etat.repondre = ok;
        init!.signal!.addEventListener("abort", () => ko(new DOMException("annulé", "AbortError")), { once: true });
      });
    }));
    return etat;
  }

  it("la requête en vol est annulée et rien n'est enregistré", async () => {
    const f = fetchSuspendu();
    const enregistrer = vi.fn();
    const gen = generationCleMaptiler();
    const enCours = operationLieeSession("altimetrie", (cle, signal) => collectElevationPoints([6.6, 46.5], null, cle, signal), enregistrer);
    await vi.waitFor(() => expect(f.signaux).toHaveLength(1));
    expect(f.appels[1]).toContain("key=cleDuCompteA");
    onglet.dispatchEvent(changement(compte("A"), compte("B")));
    expect(generationCleMaptiler()).not.toBe(gen);
    expect(f.signaux[0]!.aborted).toBe(true);
    expect(await enCours).toEqual({ statut: "session-changee" });
    expect(enregistrer).not.toHaveBeenCalled();
  });

  it("une réponse arrivée malgré tout après la bascule n'est jamais enregistrée", async () => {
    const f = fetchSuspendu();
    const enregistrer = vi.fn();
    const enCours = operationLieeSession("altimetrie", async (cle, signal) => {
      const r = await collectElevationPoints([6.6, 46.5], null, cle).catch(() => null); // sans signal : la réponse arrive
      void signal;
      return r;
    }, enregistrer);
    await vi.waitFor(() => expect(f.signaux).toHaveLength(1));
    onglet.dispatchEvent(changement(compte("A"), null));
    f.repondre(new Response(JSON.stringify([[6.6, 46.5, 372]]), { status: 200 }));
    expect(await enCours).toEqual({ statut: "session-changee" });
    expect(enregistrer).not.toHaveBeenCalled();
  });

  it("même compte relu dans l'autre onglet : la collecte aboutit et s'enregistre une fois", async () => {
    const f = fetchSuspendu();
    const enregistrer = vi.fn(() => "enregistré");
    const enCours = operationLieeSession("altimetrie", (cle, signal) => collectElevationPoints([6.6, 46.5], null, cle, signal), enregistrer);
    await vi.waitFor(() => expect(f.signaux).toHaveLength(1));
    onglet.dispatchEvent(changement(compte("A"), compte("A")));
    f.repondre(new Response(JSON.stringify([[6.6, 46.5, 372]]), { status: 200 }));
    expect(await enCours).toEqual({ statut: "fait", resultat: "enregistré" });
    expect(enregistrer).toHaveBeenCalledWith([[6.6, 46.5, 372]]);
  });

  it("l'application branche l'écoute entre onglets et le constat fait à la collecte sur la même relecture du compte", () => {
    const auth = lire("auth-context.tsx");
    expect(auth).toMatch(/ecouterCompteAutreOnglet\(window, \(\) => \{ void relire\("autre-onglet"\); \}\), ecouterIdentiteChangee\(constater\)/);
    expect(auth).toMatch(/window\.addEventListener\(EVENEMENT_IDENTITE_CHANGEE, constater\)/);
  });
});

describe("relecture de T11 (P2) : l'identité est vérifiée au moment de la collecte", () => {
  let constats = 0;
  let retirer: () => void = () => undefined;
  let requetes: string[];
  beforeEach(async () => {
    const { CLE_SESSION_MAPTILER } = await import("@parcours/geodata-model");
    oublierCleMaptilerFadi();
    constats = 0;
    retirer = ecouterIdentiteChangee(() => { constats++; });
    const local = stockage().store;
    local.setItem(CLE_SESSION_MAPTILER, "cleDeSessionDuCompteA");
    vi.stubGlobal("sessionStorage", local);
    vi.stubGlobal("localStorage", stockage().store);
    requetes = [];
    poserFetch(async (url) => {
      requetes.push(url);
      return url.startsWith(ADRESSE_CLE_MAPTILER_FADI) ? new Response("{}", { status: 404 }) : new Response(JSON.stringify([[6.6, 46.5, 372]]), { status: 200 });
    });
  });
  afterEach(() => { retirer(); vi.unstubAllGlobals(); oublierCleMaptilerFadi(); });
  const maptiler = () => requetes.filter((u) => u.includes("api.maptiler.com"));
  const collecter = (enregistrer: () => unknown, pendant: () => void = () => undefined) => operationLieeSession("altimetrie", async (cle, signal) => {
    const points = await collectElevationPoints([6.6, 46.5], null, cle, signal);
    pendant();
    return points;
  }, enregistrer);

  it("même compte : la clé sert et le résultat s'enregistre", async () => {
    const enregistrer = vi.fn();
    expect((await collecter(enregistrer)).statut).toBe("fait");
    expect(maptiler()).toHaveLength(1);
    expect(enregistrer).toHaveBeenCalledTimes(1);
    expect(constats).toBe(0);
  });

  it.each([["autre compte", "B"], ["plus de session", null]])("%s, sans aucun signal entre onglets : rien ne part, rien ne s'enregistre, l'application est prévenue", async (_nom, id) => {
    session = { id };
    const enregistrer = vi.fn();
    expect(await collecter(enregistrer)).toEqual({ statut: "session-changee" });
    expect(await cleMaptiler("fond")).toBe("");
    expect(maptiler()).toEqual([]);
    expect(enregistrer).not.toHaveBeenCalled();
    expect(constats).toBeGreaterThan(0);
  });

  it("le compte change pendant la requête : la réponse n'est pas enregistrée", async () => {
    const enregistrer = vi.fn();
    expect(await collecter(enregistrer, () => { session = { id: "B" }; })).toEqual({ statut: "session-changee" });
    expect(enregistrer).not.toHaveBeenCalled();
  });

  it("serveur muet ou aucun compte affiché : refus dit comme tel, sans rien effacer", async () => {
    session = { id: "muet" };
    expect(await accesMaptiler("fond")).toEqual({ statut: "identite-non-verifiee" });
    session = { id: "A" };
    definirCompteOnglet(null);
    expect(await accesMaptiler("fond")).toEqual({ statut: "identite-non-verifiee" });
    expect(constats).toBe(0);
  });
});

/**
 * Contre-revue de A (P2) : géocodage et collecte de Parcelle, exécutés tels qu'ils sont dans `public/parcelle/index.html`
 * (code extrait du document, DOM réduit à des champs) ; l'oubli du compte est la fonction réelle de Parcelle.
 */
describe("Parcelle : géocodage et collecte liés au compte de départ", () => {
  const parcelle = lire("../../public/parcelle/index.html");
  const entre = (debut: string, fin: string) => {
    const i = parcelle.indexOf(debut);
    const j = parcelle.indexOf(fin, i);
    expect(i, debut).toBeGreaterThan(0);
    expect(j, fin).toBeGreaterThan(i);
    return parcelle.slice(i, j);
  };
  function harnais(compteAffiche = "A") {
    vi.stubGlobal("localStorage", { getItem: (k: string) => k === CLE_DERNIER_COMPTE ? JSON.stringify({ id: compteAffiche }) : null });
    const prevenus: string[] = [];
    const champs = new Map<string, Record<string, unknown>>();
    const evenements: string[] = [];
    const $ = (id: string) => {
      if (!champs.has(id)) champs.set(id, { id, value: "", textContent: "", hidden: false, disabled: false, checked: false, style: {}, classList: { add() {}, remove() {} }, click() {}, dispatchEvent: () => void evenements.push(id) });
      return champs.get(id)!;
    };
    const sauvegardes: string[] = [];
    const ctx = {
      $, map: { removeLayer() {} }, syncRoads() {}, setSatelliteStatus() {}, maptilerProps: (f: { commune?: string } | undefined) => ({ address: "Rue 1", commune: f?.commune ?? "", region: "", country: "" }),
      parcelCenterWgs84: () => ({ lng: 6.6, lat: 46.5 }), siteInfoSet() {}, designView: { refresh: () => void sauvegardes.push("dossier") },
      window: { ParcelProjectManager: { changed: () => void sauvegardes.push("projet") }, __parcelSiteInfo: { commune: "Lausanne" } },
    };
    const parent = { dispatchEvent: (e: Event) => { prevenus.push(e.type); return true; } };
    const code = [
      entre("  let oubliCompte=0", "\n  try{if(parent!==window)"),
      entre("  const compteDe=v=>", "\n  window.addEventListener('storage'"),
      entre("  let compteDepart=null;", "\n  function registerTools(){"),
      entre("    async function refreshSiteInfo(geste){", "\n    let siteCollectController=null"),
      entre("    let siteCollectController=null", "\n    $('site-info-collect').addEventListener"),
    ].join("\n");
    const fabrique = new Function("ctx", "parent", `let {$,map,syncRoads,setSatelliteStatus,maptilerProps,parcelCenterWgs84,siteInfoSet,designView,window}=ctx;let activeTile=null,activeKey='cleDuCompteA1',cleFournie=false,roadsView=null,connectionSeq=0;\n${code}\nreturn {refreshSiteInfo,collectSiteData,oublierConnexionCompte,cle:()=>activeKey};`);
    return { ...(fabrique(ctx, parent) as { refreshSiteInfo: (geste?: boolean) => Promise<void>; collectSiteData: () => Promise<void>; oublierConnexionCompte: () => void; cle: () => string }), $, evenements, sauvegardes, prevenus };
  }
  afterEach(() => vi.unstubAllGlobals());

  it("géocodage en vol : la requête est annulée à l'oubli et la réponse tardive ne touche aucun champ du projet", async () => {
    const h = harnais();
    let repondre: (r: Response) => void = () => undefined;
    const signaux: AbortSignal[] = [];
    poserFetch(vi.fn((_u: string, init?: RequestInit) => { signaux.push(init!.signal!); return new Promise<Response>((ok) => { repondre = ok; }); }));
    const enCours = h.refreshSiteInfo(true);
    await vi.waitFor(() => expect(signaux).toHaveLength(1));
    h.oublierConnexionCompte();
    expect(signaux[0]?.aborted).toBe(true);
    repondre(new Response(JSON.stringify({ features: [{ commune: "Lausanne" }] }), { status: 200 }));
    await enCours;
    expect(h.$("design-commune")["value"]).toBe("");
    expect(h.evenements).toEqual([]);
    expect(h.$("site-info-status")["textContent"]).toBe("Recherche abandonnée : le compte a changé. Rien n’est appliqué.");
  });

  it("sans oubli, le géocodage remplit la commune (témoin du harnais)", async () => {
    const h = harnais();
    poserFetch(vi.fn(async () => new Response(JSON.stringify({ features: [{ commune: "Lausanne" }] }), { status: 200 })));
    await h.refreshSiteInfo(true);
    expect(h.$("design-commune")["value"]).toBe("Lausanne");
    expect(h.evenements).toEqual(["design-commune"]);
  });

  it("lecture automatique à l'ouverture : la commune trouvée n'est pas écrite dans la parcelle", async () => {
    const h = harnais();
    poserFetch(vi.fn(async () => new Response(JSON.stringify({ features: [{ commune: "Lausanne" }] }), { status: 200 })));
    await h.refreshSiteInfo();
    expect(h.$("design-commune")["value"]).toBe("");
    expect(h.evenements).toEqual([]);
  });

  it("collecte en cours : l'oubli l'interrompt avant toute écriture du dossier et toute sauvegarde", async () => {
    const h = harnais();
    poserFetch(vi.fn(() => new Promise<Response>(() => undefined)));
    const enCours = h.collectSiteData();
    await Promise.resolve();
    h.oublierConnexionCompte();
    await enCours;
    expect(h.sauvegardes).toEqual([]);
    expect(h.$("design-commune")["value"]).toBe("");
    expect(h.$("site-info-status")["textContent"]).toBe("Collecte abandonnée : le compte a changé. Rien n’est enregistré.");
    expect(h.$("site-info-collect")["disabled"]).toBe(false);
  });

  it("relecture de T11 (P2) : session d'un autre compte, sans signal : ni géocodage ni collecte, clé oubliée, application prévenue", async () => {
    session = { id: "B" };
    for (const geste of ["refreshSiteInfo", "collectSiteData"] as const) {
      const h = harnais();
      const appels = vi.fn(async () => new Response("{}"));
      poserFetch(appels);
      await h[geste]();
      expect(appels).not.toHaveBeenCalled();
      expect(h.cle()).toBe("");
      expect(h.prevenus).toEqual(["fadi-identite-changee"]);
      expect(h.sauvegardes).toEqual([]);
      expect(h.$("site-info-status")["textContent"]).toMatch(/abandonnée : le compte a changé/);
    }
    expect((await import("./purge-stockage-compte")).EVENEMENT_IDENTITE_CHANGEE).toBe("fadi-identite-changee");
  });

  it("relecture de T11 (P2) : la session change pendant le géocodage : la réponse n'est pas appliquée", async () => {
    const h = harnais();
    poserFetch(async () => { session = { id: "B" }; return new Response(JSON.stringify({ features: [{ commune: "Lausanne" }] })); });
    await h.refreshSiteInfo(true);
    expect(h.$("design-commune")["value"]).toBe("");
    expect(h.prevenus).toEqual(["fadi-identite-changee"]);
  });

  it("relecture de T11 (P2) : serveur muet : refus dit, clé gardée", async () => {
    session = { id: "muet" };
    const h = harnais();
    const appels = vi.fn(async () => new Response("{}"));
    poserFetch(appels);
    await h.refreshSiteInfo(true);
    expect(appels).not.toHaveBeenCalled();
    expect(h.$("site-info-status")["textContent"]).toContain("identité du compte non vérifiée");
    expect(h.cle()).toBe("cleDuCompteA1");
  });
});
