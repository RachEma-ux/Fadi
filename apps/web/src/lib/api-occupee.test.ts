import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, estEtudeOccupee, request } from "./api";
import { oublierCompteDesEnvois, poserCompteDesEnvois } from "./envois-du-compte";
import { reachability } from "./reachability";

const MESSAGE = "Une autre écriture est en cours sur ce projet. Rien n'a été enregistré : réessayez dans un instant.";
const occupee = () => new Response(JSON.stringify({ error: "etude_occupee", message: MESSAGE }), { status: 503, headers: { "Content-Type": "application/json" } });
let injoignable: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers();
  injoignable = vi.spyOn(reachability, "markUnreachable").mockImplementation(() => undefined);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("étude occupée par une autre écriture", () => {
  it("refait la demande d'office et aboutit, sans déclarer le serveur injoignable", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(occupee()).mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const r = request("/essai", { method: "POST", body: "{}" });
    await vi.runAllTimersAsync();
    expect(await r).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(injoignable).not.toHaveBeenCalled();
  });

  it("s'arrête après quelques reprises, avec le message du serveur", async () => {
    const fetch = vi.fn().mockImplementation(async () => occupee());
    vi.stubGlobal("fetch", fetch);
    const r = request("/essai", { method: "POST", body: "{}" }).catch((e: unknown) => e);
    await vi.runAllTimersAsync();
    const err = await r;
    expect(estEtudeOccupee(err)).toBe(true);
    expect((err as Error).message).toBe(MESSAGE);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(injoignable).not.toHaveBeenCalled();
  });

  it("laisse la file de l'Atelier décider de ses reprises", async () => {
    const fetch = vi.fn().mockImplementation(async () => occupee());
    vi.stubGlobal("fetch", fetch);
    await expect(api.postAtelierCommands("p", { requestId: "r", baseRevision: 0, contract: "atelier-commands/3", label: "x", commands: [] })).rejects.toSatisfy(estEtudeOccupee);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("un relais en panne reste un serveur injoignable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("Service Unavailable", { status: 503 })));
    await expect(request("/essai")).rejects.toBeInstanceOf(TypeError);
    expect(injoignable).toHaveBeenCalledOnce();
  });

  it("ne refait pas la demande quand le compte de l'onglet a changé pendant l'attente", async () => {
    poserCompteDesEnvois("compte-a");
    const fetch = vi.fn().mockImplementation(async () => occupee());
    vi.stubGlobal("fetch", fetch);
    const r = request("/essai", { method: "POST", body: "{}" }).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1_000);
    poserCompteDesEnvois("compte-b");
    await vi.runAllTimersAsync();
    expect(estEtudeOccupee(await r)).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    oublierCompteDesEnvois();
  });
});
