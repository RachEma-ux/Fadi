/** Source de l'image d'une texture pour le moteur 3D (F12, lot 5c) : sans réseau, accès simulés. */
import { describe, expect, it } from "vitest";
import { adressesTexturesConsultation } from "./consultations-client";
import { creerResolveurTextures, RELECTURE_MS } from "./textures-servies";
import type { TextureLue } from "./textures-client";

const E = "a".repeat(64);
const texture = (prets: readonly string[]): TextureLue => ({
  empreinte: E,
  nom: "brique.png",
  type: "image/png",
  taille: 10,
  pixels: { largeur: 4096, hauteur: 2048 },
  derives: (["vignette", "1k", "2k", "4k"] as const).map((niveau) => {
    const k = Math.min(1, ({ vignette: 256, "1k": 1024, "2k": 2048, "4k": 4096 } as const)[niveau] / 4096);
    return { niveau, format: "webp" as const, etat: prets.includes(niveau) ? ("pret" as const) : ("a-produire" as const), largeur: Math.round(4096 * k), hauteur: Math.round(2048 * k) };
  }),
});

describe("textures servies (F12, lot 5c)", () => {
  it("dérivé qui couvre le besoin, sinon le plus proche prêt, sinon l'original", async () => {
    let lu = texture(["vignette", "1k", "2k"]);
    let t = 0;
    const r = creerResolveurTextures({ lire: async () => lu, maintenant: () => t });
    expect(await r(E, 800)).toEqual({ cle: "1k.webp", url: `/sandbox/textures/${E}/derives/1k.webp` });
    expect(await r(E, 1500)).toEqual({ cle: "2k.webp", url: `/sandbox/textures/${E}/derives/2k.webp` });
    // 4K voulu, pas prêt : le 2K en attendant.
    expect((await r(E, 4000))?.cle).toBe("2k.webp");
    // L'état se relit au plus toutes les 30 s : le 4K prêt est vu après.
    lu = texture(["vignette", "1k", "2k", "4k"]);
    expect((await r(E, 4000))?.cle).toBe("2k.webp");
    t += RELECTURE_MS;
    expect((await r(E, 4000))?.cle).toBe("4k.webp");
    const aucun = creerResolveurTextures({ lire: async () => texture([]), maintenant: () => 0 });
    expect(await aucun(E, 800)).toEqual({ cle: "original", url: `/sandbox/textures/${E}/original` });
  });

  it("image inconnue du serveur : celle de la bibliothèque ; empreinte mal formée : rien", async () => {
    const r = creerResolveurTextures({ lire: async () => null, maintenant: () => 0 });
    expect(await r(E, 800)).toEqual({ cle: "bibliotheque", url: `/sandbox/bibliotheque/textures/${E}` });
    expect(await r("x", 800)).toBeNull();
  });

  it("par un lien de consultation : adresses du lien, aucune image de bibliothèque (compte exigé)", async () => {
    const adresses = adressesTexturesConsultation("j".repeat(32));
    const base = `/consultation/api/${"j".repeat(32)}/textures/${E}`;
    const r = creerResolveurTextures({ lire: async () => texture(["vignette", "1k"]), maintenant: () => 0, adresses });
    expect(await r(E, 800)).toEqual({ cle: "1k.webp", url: `${base}/derives/1k.webp` });
    const brut = creerResolveurTextures({ lire: async () => texture([]), maintenant: () => 0, adresses });
    expect(await brut(E, 800)).toEqual({ cle: "original", url: `${base}/original` });
    const inconnue = creerResolveurTextures({ lire: async () => null, maintenant: () => 0, adresses });
    expect(await inconnue(E, 800)).toBeNull();
  });
});
