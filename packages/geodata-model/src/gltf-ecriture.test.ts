import { describe, expect, it } from "vitest";
import { couleurLineaire, empaqueterGlbDiagramme, MATRICE_Z_HAUT_VERS_GLTF } from "./gltf-ecriture.js";

describe("écriture glTF du diagramme", () => {
  it("couleur sRGB → linéaire : noir, blanc, gris moyen", () => {
    expect(couleurLineaire("#000000")).toEqual([0, 0, 0]);
    expect(couleurLineaire("#ffffff")).toEqual([1, 1, 1]);
    expect(couleurLineaire("#808080")).toEqual([0.215861, 0.215861, 0.215861]);
  });
  it("couleur sRGB → linéaire : composantes séparées, dont une sous le seuil (0,04045)", () => {
    expect(couleurLineaire("#ff0000")).toEqual([1, 0, 0]);
    expect(couleurLineaire("#0a0a0a")).toEqual([0.003035, 0.003035, 0.003035]);
    expect(couleurLineaire("#3366cc")).toEqual([0.033105, 0.132868, 0.603827]);
  });
  it("Z vers le haut devient Y vers le haut", () => {
    const m = MATRICE_Z_HAUT_VERS_GLTF;
    const z = [0, 0, 1];
    const y = [0, 1, 2].map((r) => z.reduce((s, v, c) => s + m[r * 4 + c]! * v, 0));
    expect(y).toEqual([0, 1, 0]);
  });
  it("GLB : en-tête, longueurs alignées sur 4 octets, bourrage JSON en espaces et binaire en zéros", () => {
    const glb = empaqueterGlbDiagramme({ asset: { version: "2.0" } }, [new Uint8Array([1, 2, 3])], 3);
    const dv = new DataView(glb.buffer);
    expect(dv.getUint32(0, true)).toBe(0x46546c67);
    expect(dv.getUint32(4, true)).toBe(2);
    expect(dv.getUint32(8, true)).toBe(glb.byteLength);
    const jsonLong = dv.getUint32(12, true);
    expect(jsonLong % 4).toBe(0);
    expect(JSON.parse(new TextDecoder().decode(glb.slice(20, 20 + jsonLong)).trimEnd())).toEqual({ asset: { version: "2.0" } });
    expect(dv.getUint32(20 + jsonLong, true)).toBe(4);
    expect([...glb.slice(28 + jsonLong)]).toEqual([1, 2, 3, 0]);
  });
});
