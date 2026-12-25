import { describe, expect, it } from "vitest";
import { attenuerRelief, couleurMoyenne, extraireCanal, multiplierCouleur } from "./images-fabricant";

const px = (...p: number[][]) => Uint8ClampedArray.from(p.flatMap((x) => [...x, 255]));
describe("pixels des images d'un objet importé (X-398)", () => {
  it("la couleur du fichier multiplie en lumière linéaire", () => {
    const p = px([255, 188, 0]);
    multiplierCouleur(p, [0.5, 1, 1]);
    // Moitié de la lumière d'un blanc : 188 en sRGB, pas 128.
    expect([...p]).toEqual([188, 188, 0, 255]);
  });
  it("un canal devient une image grise ; uni, il devient une valeur", () => {
    const p = px([10, 51, 0], [10, 204, 0]);
    expect(extraireCanal(p, 1, (v) => v * 0.5)).toBeNull();
    expect([...p]).toEqual([26, 26, 26, 255, 102, 102, 102, 255]);
    expect(extraireCanal(px([10, 51, 0], [90, 51, 0]), 1, (v) => v)).toBe(0.2);
  });
  it("un relief atténué garde sa direction et baisse sa pente", () => {
    const p = px([218, 128, 218], [128, 128, 255]);
    attenuerRelief(p, 0.5);
    // Pente de 1 ramenée à 0,5 : 0,447 sur l'axe, soit 184.
    expect(p[0]).toBeCloseTo(184, -1);
    expect([p[4], p[5], p[6]]).toEqual([128, 128, 255]);
  });
  it("couleur moyenne, en lumière linéaire", () => {
    const p = new Uint8ClampedArray(128).fill(255);
    p.fill(0, 64);
    expect(couleurMoyenne(p)).toBe("#bcbcbc");
  });
});
