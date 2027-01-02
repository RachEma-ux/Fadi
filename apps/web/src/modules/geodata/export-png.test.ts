import { describe, expect, it, vi } from "vitest";
import { cadrerPng, composerPng } from "./export-png";

describe("GEO-105 · légende du PNG", () => {
  it("mesure, replie et peint un mot long sans perdre une lettre", async () => {
    const largeurTexte = (texte: string) => Array.from(texte).length * 6;
    const textes: { texte: string; x: number; y: number }[] = [];
    const mesures = { measureText: (texte: string) => ({ width: largeurTexte(texte) }),
      fillText: (texte: string, x: number, y: number) => textes.push({ texte, x, y }),
      drawImage() {}, fillRect() {}, strokeRect() {} };
    const sortie = { width: 0, height: 0, getContext: () => mesures, toBlob: (fn: (b: Blob) => void) => fn(new Blob([])) };
    vi.stubGlobal("document", { createElement: () => sortie });
    try {
      const taille = { largeur: 480, hauteur: 480 };
      const vue = { largeur: 800, hauteur: 600 };
      const mot = "W".repeat(80);
      const legende = { titre: mot, entrees: null };
      const p = { titre: "Carte témoin", date: new Date("2026-12-26T00:00:00Z"), metresParPixel: 1, revision: 1,
        legendes: [legende], attributions: ["A".repeat(90)] };

      const hauteur = cadrerPng(taille, vue, { ...p, legendes: [{ ...legende, titre: "W".repeat(1260) }] });
      expect("hauteurMin" in hauteur && hauteur.hauteurMin > taille.hauteur).toBe(true);
      const cadre = cadrerPng(taille, vue, p);
      if ("hauteurMin" in cadre) throw new Error("Les deux lignes tiennent dans l'image.");
      const carte = { width: cadre.largeur, height: cadre.hauteur } as HTMLCanvasElement;
      await composerPng({ ...p, cadre, carte });

      const lignes = textes.filter(({ texte }) => /^W+$/.test(texte));
      expect([sortie.width, sortie.height]).toEqual([480, 480]);
      expect(lignes).toHaveLength(2);
      expect(lignes.map(({ texte }) => texte).join("")).toBe(mot);
      expect(lignes.every(({ texte, x }) => x + largeurTexte(texte) <= sortie.width)).toBe(true);
      expect(lignes[1]!.y - lignes[0]!.y).toBe(15);

      const sources = textes.filter(({ texte }) => /^A+$/.test(texte));
      expect(sources).toHaveLength(2);
      expect(sources.map(({ texte }) => texte).join("")).toBe(p.attributions[0]);
      expect(sources.every(({ texte, x }) => x + largeurTexte(texte) <= sortie.width)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
