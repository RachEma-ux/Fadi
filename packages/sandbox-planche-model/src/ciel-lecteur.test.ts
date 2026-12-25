import { describe, expect, it } from "vitest";
import { imageCiel } from "./ciel-lecteur.js";

const L = 64, H = 32;
/** Soleil à `hauteur` degrés, vers +X. */
const ciel = (hauteur: number, moyenne = 0.2) => imageCiel([Math.cos((hauteur * Math.PI) / 180), Math.sin((hauteur * Math.PI) / 180), 0], moyenne, L, H);
const pixel = (c: ReturnType<typeof imageCiel>, x: number, y: number) => [...c.pixels.slice(3 * (y * L + x), 3 * (y * L + x) + 3)] as [number, number, number];
const clarte = ([r, g, b]: [number, number, number]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** Colonne du soleil : azimut nul au milieu de l'image. */
const SOLEIL = L / 2, OPPOSE = 0;

describe("ciel de la présentation selon l'heure (F4-011)", () => {
  it("est bleu au zénith en plein jour, plus clair à l'horizon", () => {
    const c = ciel(45), [r, g, b] = pixel(c, OPPOSE, H - 1);
    expect(b).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(r);
    expect(clarte(pixel(c, OPPOSE, H / 2))).toBeGreaterThan(clarte([r, g, b]));
  });

  it("rougit à l'horizon quand le soleil baisse", () => {
    const rouge = (h: number) => { const [r, , b] = ciel(h).horizon; return r / b; };
    expect(rouge(45)).toBeLessThan(1);
    expect(rouge(10)).toBeGreaterThan(rouge(45));
    expect(rouge(3)).toBeGreaterThan(2 * rouge(10));
  });

  it("est plus clair du côté du soleil", () => {
    const c = ciel(10), y = H / 2 + 1;
    expect(clarte(pixel(c, SOLEIL, y))).toBeGreaterThan(2 * clarte(pixel(c, OPPOSE, y)));
  });

  it("donne à la voûte la clarté demandée, à toute heure", () => {
    for (const h of [2, 20, 60]) {
      const c = ciel(h, 0.3);
      let somme = 0, poids = 0;
      for (let y = H / 2; y < H; y++) {
        const e = ((y + 0.5) / H - 0.5) * Math.PI, p = Math.sin(e) * Math.cos(e);
        for (let x = 0; x < L; x++) { somme += p * clarte(pixel(c, x, y)); poids += p; }
      }
      expect(somme / poids).toBeCloseTo(0.3, 5);
    }
  });

  it("devient sous l'horizon une brume neutre, moins claire, sans couture", () => {
    for (const h of [45, 5]) {
      const c = ciel(h), bas = pixel(c, OPPOSE, 0), ecart = (p: readonly number[]) => (Math.max(...p) - Math.min(...p)) / Math.max(...p);
      pixel(c, 5, H / 2 - 1).forEach((v, k) => expect(v).toBeCloseTo(pixel(c, 5, H / 2)[k]!, 6));
      expect(pixel(c, SOLEIL, 0)).toEqual(bas);
      expect(ecart(bas)).toBeLessThan(ecart(c.horizon));
      expect(clarte(bas)).toBeLessThan(clarte([...c.horizon]));
      expect(c.pixels.every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
    }
  });

  it("reste calculable avec un soleil au zénith ou au ras de l'horizon", () => {
    for (const s of [[0, 1, 0], [1, 1e-4, 0]] as const) expect(imageCiel(s, 0.2, L, H).pixels.every(Number.isFinite)).toBe(true);
  });
});
