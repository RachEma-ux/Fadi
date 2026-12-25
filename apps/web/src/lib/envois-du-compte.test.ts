import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EN_TETE_COMPTE, envoisDuCompteAffiche, installerEnvoisDuCompte, oublierCompteDesEnvois, poserCompteDesEnvois, signalDuCompte } from "./envois-du-compte";
import { EVENEMENT_IDENTITE_CHANGEE } from "./purge-stockage-compte";

const empreinte = (id: string) => createHash("sha256").update(id).digest("hex");
let vus: { adresse: string; init: RequestInit | undefined }[];
let repondre: (init: RequestInit | undefined) => Promise<Response>;
let cible: Window & typeof globalThis;
let changements: number;
const compteDit = (i = 0) => new Headers(vus[i]!.init?.headers).get(EN_TETE_COMPTE);

beforeEach(() => {
  oublierCompteDesEnvois();
  vus = [];
  changements = 0;
  repondre = () => Promise.resolve(new Response("{}"));
  const evenements = new EventTarget();
  evenements.addEventListener(EVENEMENT_IDENTITE_CHANGEE, () => { changements += 1; });
  cible = {
    location: { href: "https://fadi.test/sandbox", origin: "https://fadi.test" },
    dispatchEvent: (e: Event) => evenements.dispatchEvent(e),
    fetch: (entree: RequestInfo | URL, init?: RequestInit) => { vus.push({ adresse: String(entree), init }); return repondre(init); },
  } as unknown as Window & typeof globalThis;
  installerEnvoisDuCompte(cible);
});

describe("Un envoi commencé sous un compte ne part jamais sous un autre", () => {
  it("toute écriture dit son compte, par son empreinte seulement ; une lecture ne le dit pas", async () => {
    poserCompteDesEnvois("a");
    await cible.fetch("/sandbox/planches/p", { method: "PUT", headers: { "Content-Type": "application/json" }, body: "{}" });
    await cible.fetch("/sandbox/planches");
    expect(compteDit(0)).toBe(empreinte("a"));
    expect(new Headers(vus[0]!.init?.headers).get("Content-Type")).toBe("application/json");
    expect(compteDit(1)).toBeNull();
  });

  it("après une déconnexion, une écriture dit « aucun » : elle n'est jamais prise pour celle du compte suivant", async () => {
    poserCompteDesEnvois("a");
    poserCompteDesEnvois(null);
    await cible.fetch("/sandbox/planches/p", { method: "PUT" });
    expect(compteDit()).toBe("aucun");
  });

  it("les réglages du compte connecté portent l'en-tête ; sa lecture n'est ni marquée ni interrompue", async () => {
    poserCompteDesEnvois("a");
    await cible.fetch("/auth/me", { method: "PATCH" });
    await cible.fetch("/auth/me/sessions", { method: "DELETE" });
    await cible.fetch("/auth/me");
    expect(compteDit(0)).not.toBeNull();
    expect(compteDit(1)).toBe(compteDit(0));
    expect(compteDit(2)).toBeNull();
  });

  it("ni la connexion, ni une autre origine, ni une lecture ne reçoivent l'en-tête ; une page sans compte dit « inconnu »", async () => {
    await cible.fetch("/projects");
    poserCompteDesEnvois("a");
    await cible.fetch("/auth/login", { method: "POST" });
    await cible.fetch("https://tuiles.test/x", { method: "POST" });
    expect([compteDit(0), compteDit(1), compteDit(2)]).toEqual([null, null, null]);
    oublierCompteDesEnvois();
    await cible.fetch("/projects", { method: "POST" });
    expect(compteDit(3)).toBe("inconnu");
  });

  it("le compte change : ce qui est en vol est interrompu, lecture comprise ; le compte suivant repart à neuf", async () => {
    repondre = (init) => new Promise((_ok, ko) => { init!.signal!.addEventListener("abort", () => ko(init!.signal!.reason as Error)); });
    poserCompteDesEnvois("a");
    const signal = signalDuCompte();
    const [ecriture, lecture] = [cible.fetch("/sandbox/planches/p", { method: "PUT" }), cible.fetch("/sandbox/planches/p")];
    await vi.waitFor(() => expect(vus).toHaveLength(2));
    poserCompteDesEnvois("a");
    expect(signal.aborted).toBe(false);
    poserCompteDesEnvois("b");
    await expect(ecriture).rejects.toMatchObject({ name: "AbortError" });
    await expect(lecture).rejects.toMatchObject({ name: "AbortError" });
    expect(signal.aborted).toBe(true);
    expect(signalDuCompte().aborted).toBe(false);
  });

  it("l'arrêt demandé par l'appelant reste entendu", async () => {
    repondre = (init) => new Promise((_ok, ko) => { init!.signal!.addEventListener("abort", () => ko(new Error("arrêt"))); });
    poserCompteDesEnvois("a");
    const c = new AbortController();
    const envoi = cible.fetch("/x", { method: "POST", signal: c.signal });
    await vi.waitFor(() => expect(vus).toHaveLength(1));
    c.abort();
    await expect(envoi).rejects.toThrow("arrêt");
  });

  it("refus du serveur pour un autre compte : l'onglet relit son identité, une seule fois ; un autre 409 n'y change rien", async () => {
    poserCompteDesEnvois("a");
    repondre = () => Promise.resolve(new Response("{}", { status: 409 }));
    await cible.fetch("/x", { method: "PUT" });
    expect(changements).toBe(0);
    repondre = () => Promise.resolve(new Response("{}", { status: 409, headers: { [EN_TETE_COMPTE]: "autre" } }));
    await cible.fetch("/x", { method: "PUT" });
    await cible.fetch("/x", { method: "PUT" });
    expect(changements).toBe(1);
  });

  it("les envois donnés à un cadre restent ceux du compte affiché quand il s'est ouvert", async () => {
    poserCompteDesEnvois("a");
    const duCadre = envoisDuCompteAffiche(cible);
    await duCadre("/projects/p/parcels/x", { method: "PUT", body: "{}" });
    expect(compteDit()).toBe(empreinte("a"));
    poserCompteDesEnvois("b");
    await expect(duCadre("/projects/p/parcels/x", { method: "PUT", body: "{}" })).rejects.toThrow("Le compte a changé.");
    expect(vus).toHaveLength(1);
  });
});
