import { afterEach, describe, expect, it, vi } from "vitest";
import { BORNES_PLANCHE_SERVEUR, modeleVide, type Modele } from "@parcours/sandbox-planche-model";
import { envoyerPlanche } from "./planches-client";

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
    expect((await envoyerPlanche("p", "P", dessin(10), 0, [])).genre).toBe("trop-lourd");
  });
});
