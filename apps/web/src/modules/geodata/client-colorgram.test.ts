/**
 * Client Colorgram (CG-C) : chaque fonction appelle la bonne route sous `/geodata/api`, avec la bonne méthode et le bon
 * corps ; un conflit 409 remonte en `ErreurGeoData` avec l'état courant (le brouillon local n'est pas perdu).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createColorgramSession, originalColorgramPalette } from "@parcours/geodata-model";
import { apiColorgram, ErreurGeoData } from "./client.js";

interface Appel { url: string; method: string; body: unknown }
function simuler(statut = 200, corps: unknown = {}) {
  const appels: Appel[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    appels.push({ url, method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : undefined });
    return new Response(statut === 204 ? null : JSON.stringify(corps), { status: statut, headers: { "Content-Type": "application/json" } });
  }));
  return appels;
}
afterEach(() => { vi.unstubAllGlobals(); });

describe("client Colorgram", () => {
  it("routes, méthodes et corps", async () => {
    const appels = simuler();
    const palette = originalColorgramPalette();
    const session = createColorgramSession("gdcarte_1", "2", { id: "h0", at: "2026-12-05T17:00:00Z", action: "ouvrir" });
    await apiColorgram.catalogue();
    await apiColorgram.brouillon("gdcarte_1");
    await apiColorgram.ecrireBrouillon("gdcarte_1", null, session);
    await apiColorgram.creerPalette("Nuit", palette);
    await apiColorgram.modifierPalette("p1", { revisionAttendue: 2, nom: "N" });
    await apiColorgram.ajouterFavori("demonstration", "demo-001");
    await apiColorgram.enregistrerStyleCarte("gdcarte_1", 3, palette);
    await apiColorgram.enregistrerStyleCarte("gdcarte_1", 4, null);
    expect(appels.map((a) => `${a.method} ${a.url}`)).toEqual([
      "GET /geodata/api/colorgram/catalogue",
      "GET /geodata/api/colorgram/brouillons/gdcarte_1",
      "PUT /geodata/api/colorgram/brouillons/gdcarte_1",
      "POST /geodata/api/colorgram/palettes",
      "PATCH /geodata/api/colorgram/palettes/p1",
      "PUT /geodata/api/colorgram/favoris/demonstration/demo-001",
      "PUT /geodata/api/cartes/gdcarte_1",
      "PUT /geodata/api/cartes/gdcarte_1",
    ]);
    expect(appels[2]!.body).toEqual({ revisionAttendue: null, session: JSON.parse(JSON.stringify(session)) });
    expect(appels[3]!.body).toEqual({ nom: "Nuit", palette });
    expect(appels[6]!.body).toEqual({ revisionAttendue: 3, colorgram: { palette } });
    expect(appels[7]!.body).toEqual({ revisionAttendue: 4, colorgram: null });
  });

  it("204 rend undefined ; 409 remonte le conflit avec l'état courant", async () => {
    simuler(204);
    await expect(apiColorgram.supprimerPalette("p1")).resolves.toBeUndefined();
    simuler(409, { error: "revision_conflict", message: "Conflit", revisionCourante: 5, brouillon: { revision: 5 } });
    const e = await apiColorgram.ecrireBrouillon("gdcarte_1", 4, createColorgramSession("gdcarte_1", "1", { id: "h0", at: "x", action: "a" })).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErreurGeoData);
    expect(e).toMatchObject({ statut: 409, code: "revision_conflict", corps: { revisionCourante: 5 } });
  });
});
