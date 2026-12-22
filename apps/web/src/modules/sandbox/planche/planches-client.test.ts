import { afterEach, describe, expect, it, vi } from "vitest";
import { BORNES_PLANCHE_SERVEUR, modeleVide, type Modele } from "@parcours/sandbox-planche-model";
import { envoyerPlanche } from "./planches-client";

/** Dessin valide dont un composant porte une description de `n` caractères. */
const dessin = (n: number, c = "x"): Modele => ({ ...modeleVide(), definitions: { d1: { id: "d1", nom: "Lourd", genre: "composant", contenu: modeleVide().racine, description: c.repeat(n) } } });
const reponse = (status: number, corps: unknown) => vi.fn(async () => new Response(JSON.stringify(corps), { status, headers: { "Content-Type": "application/json" } }));

afterEach(() => vi.unstubAllGlobals());

describe("poids d'un enregistrement", () => {
  const envois = (appel: ReturnType<typeof reponse>) => (appel.mock.calls as unknown as [string, RequestInit?][]).filter(([, i]) => i?.method === "PUT");
  it("au-delà de la limite : taille et limite rendues, aucun envoi", async () => {
    const appel = reponse(200, { planches: [] });
    vi.stubGlobal("fetch", appel);
    const r = await envoyerPlanche("p", "P", dessin(BORNES_PLANCHE_SERVEUR.octets), 0, []);
    expect(r).toMatchObject({ genre: "trop-lourd", limite: BORNES_PLANCHE_SERVEUR.octets });
    expect(r.genre === "trop-lourd" && r.octets).toBeGreaterThan(BORNES_PLANCHE_SERVEUR.octets);
    expect(envois(appel)).toEqual([]);
  });
  it("limite abaissée depuis : un dessin déjà gardé plus lourd garde sa taille pour limite", async () => {
    const lourd = dessin(BORNES_PLANCHE_SERVEUR.octets), octets = JSON.stringify(lourd).length;
    const serveur = (taille: number) => vi.fn(async (_a: string, i?: RequestInit) => new Response(JSON.stringify(i?.method === "PUT" ? { id: "p", nom: "P", version: 2, modifieLe: "2026-12-22T00:00:00Z" } : { planches: [{ id: "autre", taille: 9e9 }, { id: "p", taille }] }), { status: 200 }));
    vi.stubGlobal("fetch", serveur(octets));
    expect((await envoyerPlanche("p", "P", lourd, 1, [])).genre).toBe("enregistre");
    vi.stubGlobal("fetch", serveur(octets - 1));
    expect(await envoyerPlanche("p", "P", lourd, 1, [])).toMatchObject({ genre: "trop-lourd", octets, limite: octets - 1 });
  }, 20_000);
  it("pesé en octets, pas en caractères : des lettres accentuées comptent double", async () => {
    const appel = reponse(200, {});
    vi.stubGlobal("fetch", appel);
    expect((await envoyerPlanche("p", "P", dessin(BORNES_PLANCHE_SERVEUR.octets / 2, "é"), 0, [])).genre).toBe("trop-lourd");
    expect(envois(appel)).toEqual([]);
  });
  it("refus 413 d'un serveur dont la limite est plus basse : une taille, jamais une relecture échouée", async () => {
    vi.stubGlobal("fetch", reponse(413, { error: "payload_too_large" }));
    expect((await envoyerPlanche("p", "P", dessin(10), 0, [])).genre).toBe("trop-lourd");
  });
});
