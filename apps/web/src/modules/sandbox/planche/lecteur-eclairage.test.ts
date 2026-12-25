/**
 * P.118 bis, constat b : le lecteur prend son éclairage de `eclairageLecteur` (hauteur du soleil) et les étages coupés
 * ne portent plus d'ombre dans les locaux (`clipShadows`). Témoin de source : le rendu WebGL ne tourne pas sous vitest.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SOURCE = readFileSync(new URL("./lecteur-presentation.tsx", import.meta.url), "utf8");

describe("P.118 bis — lecteur : éclairage selon le soleil, ombres coupées avec les étages", () => {
  it("plus de ciel du soir ni de soleil orangé codés en dur", () => {
    expect(SOURCE).toContain("const ecl = uniforme ? eclairageUniforme(a.environnement) : eclairageLecteur(a.environnement, a.soleil);");
    expect(SOURCE).not.toContain('addColorStop(0, "#1b2336")');
    expect(SOURCE).not.toContain("0xffb27a");
    expect(SOURCE).not.toContain("new THREE.HemisphereLight(0x8a90b8");
  });
  it("matériaux coupés : la coupe vaut aussi pour les ombres", () => {
    const i = SOURCE.indexOf("mat.clippingPlanes = [coupe];");
    expect(i).toBeGreaterThan(0);
    expect(SOURCE.slice(i, i + 200)).toContain("mat.clipShadows = true;");
  });
});
