import { describe, expect, it } from "vitest";
import type { TacheDerive } from "@parcours/sandbox-planche-model";
import { produireManquants, tachesManquantes, type ProducteurDerives } from "./producteur-derives";
import type { TextureLue } from "./textures-client";

const E = "a".repeat(64);
const texture = (derives: TextureLue["derives"] = []): TextureLue => ({ empreinte: E, nom: "brique.jpg", type: "image/jpeg", taille: 10, pixels: { largeur: 2000, hauteur: 1000 }, derives });

describe("producteur des dérivés (F12, lot 5c, repris de #699)", () => {
  it("ne garde que les tâches manquantes du format du producteur, jamais plus grandes que l'original", () => {
    const tout = tachesManquantes(texture(), ["webp"]);
    expect(tout.map((x) => `${x.niveau}:${x.largeur}x${x.hauteur}`)).toEqual(["vignette:256x128", "1k:1024x512", "2k:2000x1000"]);
    const reste = tachesManquantes(texture([{ niveau: "vignette", format: "webp", etat: "pret", largeur: 256, hauteur: 128 }]), ["webp"]);
    expect(reste.map((x) => x.niveau)).toEqual(["1k", "2k"]);
    expect(tachesManquantes(texture(), [])).toEqual([]);
  });

  it("produit et dépose chaque tâche ; un refus du producteur ne dépose rien", async () => {
    const deposes: string[] = [];
    const producteur: ProducteurDerives = { id: "essai", formats: ["webp"], produire: async (_o, x: TacheDerive) => (x.niveau === "2k" ? null : new Blob(["x"], { type: "image/webp" })) };
    const n = await produireManquants(texture(), { lireOriginal: async () => new Blob(["o"]), deposer: async (_e, x, _b, p) => (deposes.push(`${x.niveau}.${x.format}:${p}`), true) }, producteur);
    expect(n).toBe(2);
    expect(deposes).toEqual(["vignette.webp:essai", "1k.webp:essai"]);
  });

  it("hors ligne (original illisible) : rien n'est produit", async () => {
    const producteur: ProducteurDerives = { id: "essai", formats: ["webp"], produire: async () => new Blob(["x"]) };
    expect(await produireManquants(texture(), { lireOriginal: async () => null, deposer: async () => true }, producteur)).toBe(0);
  });
});
