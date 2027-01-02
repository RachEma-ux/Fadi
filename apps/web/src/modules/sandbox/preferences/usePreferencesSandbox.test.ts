/**
 * Un enregistrement de préférences commencé sous un compte s'arrête quand le compte de l'onglet change (BD-7.4) : ni
 * nouvel essai, ni relance au retour du réseau, ni copie locale écrite pour le compte suivant.
 * Le crochet est appelé une fois, sans affichage : seuls ses envois et sa copie locale comptent ici.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const serveur = vi.hoisted(() => ({ lire: vi.fn(), ecrire: vi.fn() }));
const effets = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock("./client", () => ({ lirePreferencesServeur: serveur.lire, enregistrerPreferencesServeur: serveur.ecrire }));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useState: (v: unknown) => [typeof v === "function" ? (v as () => unknown)() : v, () => undefined],
  useRef: (current: unknown) => ({ current }),
  useCallback: (f: unknown) => f,
  useEffect: (f: () => unknown) => { effets.push(f); },
}));
import { CATALOGUE_LIVRE, PREFERENCES_SANDBOX_DEFAUT, type PreferencesSandbox } from "@parcours/sandbox-planche-model";
import { oublierCompteDesEnvois, poserCompteDesEnvois } from "../../../lib/envois-du-compte";
import { CLE_PREFERENCES, usePreferencesSandbox } from "./usePreferencesSandbox";

const recu = (compte: string, preferences: PreferencesSandbox = PREFERENCES_SANDBOX_DEFAUT) => ({ compte, preferences, updatedAt: null, catalogue: CATALOGUE_LIVRE });
const RECENTE = "outil:mur";
let stock: Map<string, string>, fenetre: EventTarget;
const copie = () => JSON.parse(stock.get(CLE_PREFERENCES) ?? "null") as { compte: string | null; enAttente: boolean } | null;
const laisserFinir = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
/** Écran ouvert par le compte « a », lecture du serveur faite. */
const ouvrir = async () => {
  const etat = usePreferencesSandbox();
  for (const f of effets.splice(0)) f();
  await laisserFinir();
  return etat;
};

beforeEach(() => {
  stock = new Map();
  fenetre = new EventTarget();
  vi.stubGlobal("window", Object.assign(fenetre, { localStorage: { getItem: (k: string) => stock.get(k) ?? null, setItem: (k: string, v: string) => void stock.set(k, v) } }));
  vi.stubGlobal("BroadcastChannel", undefined);
  serveur.lire.mockReset().mockResolvedValue(recu("a"));
  serveur.ecrire.mockReset().mockImplementation(async (p: PreferencesSandbox) => recu("a", p));
  effets.length = 0;
  poserCompteDesEnvois("a");
});
afterEach(() => { oublierCompteDesEnvois(); vi.unstubAllGlobals(); });

describe("préférences d'outils au changement de compte", () => {
  it("même compte : un envoi manqué repart au retour du réseau", async () => {
    const etat = await ouvrir();
    serveur.ecrire.mockRejectedValueOnce(new Error("réseau"));
    etat.noterRecente(RECENTE);
    await laisserFinir();
    expect(copie()).toMatchObject({ compte: "a", enAttente: true });
    fenetre.dispatchEvent(new Event("online"));
    await laisserFinir();
    expect(serveur.ecrire).toHaveBeenCalledTimes(2);
    expect(copie()).toMatchObject({ compte: "a", enAttente: false });
  });
  it("compte changé après un envoi manqué : le retour du réseau ne renvoie rien", async () => {
    const etat = await ouvrir();
    serveur.ecrire.mockRejectedValueOnce(new Error("réseau"));
    etat.noterRecente(RECENTE);
    await laisserFinir();
    poserCompteDesEnvois("b");
    stock.clear();
    serveur.lire.mockResolvedValue(recu("b"));
    fenetre.dispatchEvent(new Event("online"));
    await laisserFinir();
    expect(serveur.ecrire).toHaveBeenCalledTimes(1);
    expect(copie()).toBeNull();
  });
  it("compte changé pendant l'envoi, avec un changement plus récent : la suite ne part pas", async () => {
    const etat = await ouvrir();
    serveur.ecrire.mockImplementationOnce(async () => {
      etat.noterRecente("outil:dalle");
      poserCompteDesEnvois("b");
      stock.clear();
      throw new Error("interrompu");
    });
    etat.noterRecente(RECENTE);
    await laisserFinir();
    expect(serveur.ecrire).toHaveBeenCalledTimes(1);
    expect(copie()).toBeNull();
  });
  it("compte changé pendant la lecture : le changement en attente n'est pas envoyé au suivant", async () => {
    serveur.lire.mockImplementationOnce(async () => { poserCompteDesEnvois("b"); stock.clear(); return recu("b"); });
    const etat = usePreferencesSandbox();
    etat.noterRecente(RECENTE);
    await laisserFinir();
    expect(serveur.ecrire).not.toHaveBeenCalled();
    expect(copie()).toBeNull();
  });
});

describe("deux onglets ouverts sur le même compte", () => {
  const script = { id: "mon-essai", nom: "Mon essai", code: "" };
  const avecScript: PreferencesSandbox = { ...PREFERENCES_SANDBOX_DEFAUT, scripts: [script] };
  const ici = () => (JSON.parse(stock.get(CLE_PREFERENCES)!) as { preferences: PreferencesSandbox }).preferences;
  let compte: PreferencesSandbox, canaux: { onmessage?: (e: unknown) => void }[];
  const annonce = () => canaux.forEach((c) => c.onmessage?.({ data: { de: "autre onglet" } }));
  beforeEach(() => {
    compte = avecScript;
    canaux = [];
    vi.stubGlobal("BroadcastChannel", class { onmessage?: (e: unknown) => void; constructor() { canaux.push(this); } postMessage() {} close() {} });
    serveur.lire.mockImplementation(async () => recu("a", structuredClone(compte)));
    serveur.ecrire.mockImplementation(async (p: PreferencesSandbox) => recu("a", structuredClone(compte = p)));
    let file = Promise.resolve<unknown>(undefined);
    vi.stubGlobal("navigator", { locks: { request: (_n: string, _o: unknown, f: () => Promise<unknown>) => { const suite = file.then(f); file = suite.catch(() => undefined); return suite; } } });
  });

  it("script supprimé pendant deux lectures : la seconde, partie avant, ne le rend pas", async () => {
    const rendre: (() => void)[] = [];
    const retenue = () => new Promise((ok) => { rendre.push(() => ok(recu("a", avecScript))); });
    serveur.lire.mockImplementationOnce(retenue).mockImplementationOnce(retenue);
    const etat = usePreferencesSandbox();
    for (const f of effets.splice(0)) f();
    etat.modifier({ ...PREFERENCES_SANDBOX_DEFAUT, recentes: [RECENTE] });
    await laisserFinir();
    expect(rendre).toHaveLength(2);
    rendre[0]!();
    await laisserFinir();
    expect(compte).toEqual({ ...avecScript, recentes: [RECENTE] }); // Modifié avant toute réponse : le reste du compte est gardé.
    rendre[1]!();
    await laisserFinir();
    expect(ici().recentes).toEqual([RECENTE]);
  });
  it("choix fait ailleurs pendant un envoi d'ici : le compte est relu une fois l'envoi accepté", async () => {
    const etat = await ouvrir();
    serveur.ecrire.mockImplementationOnce(async (p: PreferencesSandbox) => {
      const reponse = recu("a", p);
      compte = { ...p, favoris: ["outil:ligne"] };
      annonce();
      return reponse;
    });
    etat.noterRecente(RECENTE);
    await laisserFinir();
    expect(ici()).toMatchObject({ favoris: ["outil:ligne"], recentes: [RECENTE] });
  });
  it("deux lectures revenues dans le désordre : la dernière partie compte", async () => {
    await ouvrir();
    let ancienne = () => {};
    serveur.lire.mockImplementationOnce(() => new Promise((ok) => { const r = recu("a", compte); ancienne = () => ok(r); }));
    annonce();
    compte = { ...compte, favoris: ["outil:ligne"] };
    annonce();
    await laisserFinir();
    ancienne();
    await laisserFinir();
    expect(ici().favoris).toEqual(["outil:ligne"]);
  });
  it("deux changements en même temps : chacun reste sur le compte", async () => {
    const [un, deux] = [await ouvrir(), await ouvrir()];
    un.modifier({ ...PREFERENCES_SANDBOX_DEFAUT, favoris: ["outil:ligne"] });
    deux.noterRecente(RECENTE);
    await laisserFinir();
    await laisserFinir();
    expect(compte).toEqual({ ...avecScript, favoris: ["outil:ligne"], recentes: [RECENTE] });
  });
  it("ajout arrivé au compte mais réponse perdue, puis supprimé ici : il ne revient pas", async () => {
    const etat = await ouvrir();
    serveur.ecrire.mockImplementationOnce(async (p: PreferencesSandbox) => { compte = structuredClone(p); throw new Error("réponse perdue"); });
    etat.modifier({ ...PREFERENCES_SANDBOX_DEFAUT, favoris: ["outil:ligne"] });
    await laisserFinir();
    expect(compte.favoris).toEqual(["outil:ligne"]);
    etat.reinitialiser();
    await laisserFinir();
    expect(compte).toEqual(avecScript);
  });
  it("changement fait hors connexion, autre choix entre-temps sur le compte : les deux restent", async () => {
    const etat = await ouvrir();
    serveur.lire.mockRejectedValueOnce(new Error("réseau"));
    etat.noterRecente(RECENTE);
    await laisserFinir();
    compte = { ...compte, scripts: [], favoris: ["outil:ligne"] };
    await ouvrir(); // Page rouverte : la copie de l'appareil porte le changement et l'état d'où il part.
    await laisserFinir();
    expect(compte).toEqual({ ...PREFERENCES_SANDBOX_DEFAUT, favoris: ["outil:ligne"], recentes: [RECENTE] });
    expect(copie()).toMatchObject({ enAttente: false });
  });
});
