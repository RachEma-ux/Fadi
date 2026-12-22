import { afterEach, describe, expect, it, vi } from "vitest";
import { BORNES_PLANCHE_SERVEUR, modeleVide, type Modele } from "@parcours/sandbox-planche-model";
import { envoyerPlanche, listerPlanchesServeur } from "./planches-client";

/** Dessin valide dont un composant porte une description de `n` caractères. */
const dessin = (n: number, c = "x"): Modele => ({ ...modeleVide(), definitions: { d1: { id: "d1", nom: "Lourd", genre: "composant", contenu: modeleVide().racine, description: c.repeat(n) } } });
const reponse = (status: number, corps: unknown) => vi.fn(async () => new Response(JSON.stringify(corps), { status, headers: { "Content-Type": "application/json" } }));

afterEach(() => vi.unstubAllGlobals());

describe("poids d'un enregistrement", () => {
  it("au-delà de la limite : taille et limite rendues, aucun envoi", async () => {
    const appel = reponse(200, {});
    vi.stubGlobal("fetch", appel);
    const r = await envoyerPlanche("p", "P", dessin(BORNES_PLANCHE_SERVEUR.octets), 0, []);
    expect(r).toMatchObject({ genre: "trop-lourd", limite: BORNES_PLANCHE_SERVEUR.octets });
    expect(r.genre === "trop-lourd" && r.octets).toBeGreaterThan(BORNES_PLANCHE_SERVEUR.octets);
    expect(appel).not.toHaveBeenCalled();
  });
  it("pesé en octets, pas en caractères : des lettres accentuées comptent double", async () => {
    const appel = reponse(200, {});
    vi.stubGlobal("fetch", appel);
    expect((await envoyerPlanche("p", "P", dessin(BORNES_PLANCHE_SERVEUR.octets / 2, "é"), 0, [])).genre).toBe("trop-lourd");
    expect(appel).not.toHaveBeenCalled();
  });
  it("refus 413 d'un serveur dont la limite est plus basse : une taille, jamais une relecture échouée", async () => {
    vi.stubGlobal("fetch", reponse(413, { error: "payload_too_large" }));
    expect(await envoyerPlanche("p", "P", dessin(10), 0, [])).toMatchObject({ genre: "trop-lourd", limite: null });
  });
  it("limite dite par le serveur : montrée si le dessin la dépasse, tue sinon", async () => {
    vi.stubGlobal("fetch", reponse(413, { limite: 1000 }));
    expect(await envoyerPlanche("p", "P", dessin(2000), 0, [])).toMatchObject({ genre: "trop-lourd", limite: 1000 });
    vi.stubGlobal("fetch", reponse(413, { limite: 16 * 1024 * 1024 }));
    expect(await envoyerPlanche("p", "P", dessin(10), 0, [])).toMatchObject({ genre: "trop-lourd" });
  });
  it("la liste du compte donne la limite : un dessin plus lourd que celle de cette version part si le serveur l'admet", async () => {
    vi.stubGlobal("fetch", reponse(200, { planches: [], octetsMax: 2 * BORNES_PLANCHE_SERVEUR.octets }));
    expect(await listerPlanchesServeur()).toEqual([]);
    const appel = reponse(200, { id: "p", nom: "P", version: 1, modifieLe: "2026-12-22T00:00:00.000Z" });
    vi.stubGlobal("fetch", appel);
    await envoyerPlanche("p", "P", dessin(BORNES_PLANCHE_SERVEUR.octets), 0, []);
    expect(appel).toHaveBeenCalledOnce();
    vi.stubGlobal("fetch", reponse(200, { planches: [], octetsMax: BORNES_PLANCHE_SERVEUR.octets }));
    await listerPlanchesServeur();
  });
});
