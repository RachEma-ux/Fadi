import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";

const repondre = (corps: BodyInit, init?: ResponseInit) => vi.stubGlobal("fetch", vi.fn(async () => new Response(corps, init)));
afterEach(() => vi.unstubAllGlobals());

describe("sauvegarde d'un projet reçue par l'écran", () => {
  it("rend le fichier entier et son nom", async () => {
    repondre('{\n  "kind": "fadi-project-archive"\n}', { headers: { "content-disposition": 'attachment; filename="Parcours_V7_A.json"' } });
    const r = await api.getProjectArchive("p");
    expect(r.nom).toBe("Parcours_V7_A.json");
    expect(await r.blob.text()).toContain("fadi-project-archive");
  });

  it("refuse une archive coupée, que la coupure soit visible ou masquée par un relais", async () => {
    repondre('{\n  "kind": "fadi-project-archive",\n  "steps": [\n    {}');
    await expect(api.getProjectArchive("p")).rejects.toMatchObject({ code: "archive_incomplete" });
    repondre(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode("{\n")); c.error(new Error("coupée")); } }));
    await expect(api.getProjectArchive("p")).rejects.toMatchObject({ code: "archive_incomplete" });
  });

  it("garde le motif du serveur", async () => {
    repondre('{"error":"x","message":"Projet fermé."}', { status: 403 });
    await expect(api.getProjectArchive("p")).rejects.toMatchObject({ status: 403, serverMessage: "Projet fermé." });
  });
});
