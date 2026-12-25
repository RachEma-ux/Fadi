/** Suivi de la préparation d'un export : lignes coupées n'importe où, billet, refus, connexion perdue. */
import { describe, expect, it, vi } from "vitest";
import { ApiError, lireSuiviExport } from "./api";

const reponse = (...morceaux: string[]) => new Response(new ReadableStream({ start(c) { for (const m of morceaux) c.enqueue(new TextEncoder().encode(m)); c.close(); } }));

describe("lireSuiviExport", () => {
  it("dit chaque étape et rend le billet, même si les lignes arrivent coupées", async () => {
    const dire = vi.fn();
    expect(await lireSuiviExport(reponse('{"suivi":"conn', 'exion"}\n{"suivi":"preparation"}\n{"bil', 'let":"b1"}\n'), dire)).toEqual({ billet: "b1" });
    expect(dire.mock.calls.flat()).toEqual(["connexion", "preparation"]);
  });

  it("rend un refus arrivé après l'attente avec son code et son texte, et une coupure comme un échec", async () => {
    const refus = await lireSuiviExport(reponse('{"suivi":"serveur"}\n{"error":"export_busy","message":"Réessayez dans 1 minute.","status":429}\n'), () => undefined).catch((e: unknown) => e);
    expect(refus).toBeInstanceOf(ApiError);
    expect(refus).toMatchObject({ status: 429, code: "export_busy", serverMessage: "Réessayez dans 1 minute." });
    await expect(lireSuiviExport(reponse('{"suivi":"connexion"}\n'), () => undefined)).rejects.toMatchObject({ code: "export_interrupted", serverMessage: null });
  });
});
