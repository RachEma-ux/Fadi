import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BARRES_BASSES, depassementAvis, hauteurBarres } from "./barres-basses";

describe("barres basses du téléphone", () => {
  it("la hauteur prise va du volet au haut de la barre la plus haute", () => {
    expect(hauteurBarres(705, [])).toBe(0);
    expect(hauteurBarres(705, [{ top: 649.4, height: 47 }])).toBe(56);
    expect(hauteurBarres(705, [{ top: 649, height: 47 }, { top: 560, height: 80 }])).toBe(145);
  });
  it("une barre sans boîte ou placée sous le haut du volet ne prend rien", () => {
    expect(hauteurBarres(705, [{ top: 0, height: 0 }])).toBe(0);
    expect(hauteurBarres(705, [{ top: 720, height: 40 }])).toBe(0);
  });
  it("un message long compte ce qui dépasse au-dessus du volet ; au bureau, rien", () => {
    expect(depassementAvis({ top: 700, height: 70 }, { top: 612.4, height: 110 })).toBe(88);
    expect(depassementAvis({ top: 700, height: 70 }, { top: 702, height: 21 })).toBe(0);
    expect(depassementAvis({ top: 0, height: 0 }, { top: -40, height: 21 })).toBe(0);
  });
  it("toute barre flottante posée au-dessus du volet est suivie ; le bouton Agents et la colonne lisent la hauteur", () => {
    const css = readFileSync(new URL("../sandbox.css", import.meta.url), "utf8");
    const posees = [...css.matchAll(/\n {2}([^{}@]+) \{([^}]*)\}/g)]
      .filter((r) => /bottom: calc\(var\(--volet-h, 10rem\) \+/.test(r[2]!) && /left: calc\(var\(--colonne-l\)/.test(r[2]!))
      .map((r) => /\.(planche-[\w-]+)$/.exec(r[1]!.trim())![1]!);
    expect(posees.length).toBeGreaterThanOrEqual(2);
    for (const c of posees) expect(BARRES_BASSES).toContain(`.${c}`);
    expect(css.match(/var\(--barres-h, 0px\)/g)).toHaveLength(3);
  });
});
