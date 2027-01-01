import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TableFuseauSolaire } from "../planche/fuseau-solaire-serveur";
import { lireFuseauSolaireServeur } from "./client";

const zone = "Africa/Casablanca";
const table: TableFuseauSolaire = { format: "fuseau-solaire/1", etat: "qualifie", zone, tzdata: "2026c",
  deUtc: Date.UTC(2026, 0, 1), aUtc: Date.UTC(2027, 0, 1), initial: 60, transitions: [{ utc: Date.UTC(2026, 8, 20, 2), minutes: 0 }] };
const reponse = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { "content-type": "application/json" } });

const stockage = new Map<string, string>();
const localStorage = { getItem: (k: string) => stockage.get(k) ?? null, setItem: (k: string, v: string) => void stockage.set(k, v) };
beforeEach(() => { stockage.clear(); vi.stubGlobal("localStorage", localStorage); });
afterEach(() => { vi.unstubAllGlobals(); });

describe("CPT-073 : heure légale sans réseau, dernière table reçue du serveur", () => {
  it("sans réseau et sans copie : rien n'est inventé", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    expect(await lireFuseauSolaireServeur(zone, 2026)).toBeNull();
  });
  it("une réponse lue est gardée, puis relue sans réseau pour la même zone et la même année seulement", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reponse(table)));
    expect(await lireFuseauSolaireServeur(zone, 2026)).toEqual(table);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    expect(await lireFuseauSolaireServeur(zone, 2026)).toEqual(table);
    expect(await lireFuseauSolaireServeur(zone, 2027)).toBeNull();
    expect(await lireFuseauSolaireServeur("Europe/Zurich", 2026)).toBeNull();
  });
  it("un refus du serveur n'est jamais remplacé par la copie ; une copie illisible est écartée", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reponse(table)));
    await lireFuseauSolaireServeur(zone, 2026);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reponse({ error: "zone_inconnue" }, 422)));
    expect(await lireFuseauSolaireServeur(zone, 2026)).toBeNull();
    localStorage.setItem(`fadi-fuseau-solaire:${zone}:2026`, JSON.stringify({ ...table, format: "autre" }));
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    expect(await lireFuseauSolaireServeur(zone, 2026)).toBeNull();
  });
  it("la copie s'annonce, la réponse du serveur non", async () => {
    const surCopie = vi.fn();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reponse(table)));
    await lireFuseauSolaireServeur(zone, 2026, undefined, surCopie);
    expect(surCopie).not.toHaveBeenCalled();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await lireFuseauSolaireServeur(zone, 2026, undefined, surCopie);
    expect(surCopie).toHaveBeenCalledTimes(1);
  });
  it("une lecture abandonnée ne rend pas la copie ; un délai dépassé, si", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reponse(table)));
    await lireFuseauSolaireServeur(zone, 2026);
    vi.stubGlobal("fetch", vi.fn((_u: string, o: RequestInit) => Promise.reject(o.signal!.reason)));
    expect(await lireFuseauSolaireServeur(zone, 2026, AbortSignal.abort())).toBeNull();
    expect(await lireFuseauSolaireServeur(zone, 2026, AbortSignal.abort(new DOMException("délai", "TimeoutError")))).toEqual(table);
  });
  it("réseau revenu : la table du serveur remplace la copie, sans recharger la page", async () => {
    const { lireTable } = await import("../planche/use-fuseau-solaire");
    localStorage.setItem(`fadi-fuseau-solaire:${zone}:2026`, JSON.stringify(table));
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    expect(await lireTable(zone, 2026)).toEqual({ table, copie: true });
    const neuve = { ...table, tzdata: "2026d", initial: 0 };
    const fetch = vi.fn().mockResolvedValue(reponse(neuve));
    vi.stubGlobal("fetch", fetch);
    expect(await lireTable(zone, 2026)).toEqual({ table: neuve, copie: false });
    expect(await lireTable(zone, 2026)).toEqual({ table: neuve, copie: false });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("serveur en panne au retour du réseau : la copie reste, à relire ; sa vraie réponse la remplace ensuite", async () => {
    const { apresLecture } = await import("../planche/use-fuseau-solaire");
    const copie = { zone, annee: 2026, table, copie: true };
    expect(apresLecture(copie, zone, 2026, { table: null, copie: false })).toBe(copie);
    expect(apresLecture(copie, zone, 2027, { table: null, copie: false })).toEqual({ zone, annee: 2027, table: null, copie: false });
    const relue = apresLecture(copie, zone, 2026, { table: { ...table }, copie: false });
    expect(relue.table).toBe(table);
    expect(relue.copie).toBe(false);
    const neuve = { ...table, tzdata: "2026d" };
    expect(apresLecture(copie, zone, 2026, { table: neuve, copie: false }).table).toBe(neuve);
  });
});
