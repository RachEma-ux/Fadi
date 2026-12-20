import { describe, expect, it } from "vitest";
import { mesureVolumeIfcQ12, type MaillageIfcQ12 } from "./ifc-q12-metres.js";

function tetra(origine: number, largeur: number, profondeur: number, hauteur: number): MaillageIfcQ12 {
  return {
    positions: [
      origine, origine, origine,
      origine + largeur, origine, origine,
      origine, origine + profondeur, origine,
      origine, origine, origine + hauteur,
    ],
    triangles: [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3],
  };
}

function relire(mesh: MaillageIfcQ12): MaillageIfcQ12 {
  return { ...mesh, positions: mesh.positions.map((coord) => Number(coord.toFixed(6))) };
}

function developperFaces(mesh: MaillageIfcQ12): MaillageIfcQ12 {
  const positions: number[] = [];
  for (let i = mesh.triangles.length - 3; i >= 0; i -= 3) {
    for (const j of [1, 2, 0]) {
      const offset = mesh.triangles[i + j]! * 3;
      positions.push(...mesh.positions.slice(offset, offset + 3));
    }
  }
  return { positions, triangles: Array.from({ length: mesh.triangles.length }, (_, i) => i) };
}

describe("preuve en mètres cubes du chemin IFC Q12", () => {
  it("propage l'arrondi demi-micromètre d'un corps éloigné de l'origine et relit les faces développées IFC2X3", () => {
    const source = tetra(6523806.25, 2.1234564, 3.125, 4.75);
    const volumeNatif = (source.positions[3]! - source.positions[0]!) * 3.125 * 4.75 / 6;
    const relu = developperFaces(relire(source));
    const volumeRelu = (Number(source.positions[3]!.toFixed(6)) - source.positions[0]!) * 3.125 * 4.75 / 6;
    const resultat = mesureVolumeIfcQ12(source, relu, volumeNatif);
    expect(resultat).toMatchObject({ ok: true, avant: volumeNatif, apres: volumeRelu, unite: "m3" });
    if (!resultat.ok) return;
    expect(resultat.ecart).toBeGreaterThan(0);
    expect(resultat.borne).toBeGreaterThanOrEqual(resultat.ecart);
    expect(mesureVolumeIfcQ12(source, relu, volumeNatif + 0.001)).toEqual({ ok: false, motif: "metre" });
  });

  it("additionne algébriquement le volume du corps et celui de la cavité", () => {
    const exterieur = tetra(0, 6, 6, 6);
    const cavite = tetra(1, 1, 1, 1);
    const trianglesInterieurs = [0, 1, 2, 0, 3, 1, 0, 2, 3, 1, 3, 2].map((i) => i + 4);
    const source = { positions: [...exterieur.positions, ...cavite.positions], triangles: [...exterieur.triangles, ...trianglesInterieurs] };
    const net = 36 - 1 / 6;
    const resultat = mesureVolumeIfcQ12(source, relire(source), net);
    expect(resultat.ok).toBe(true);
    if (!resultat.ok) return;
    expect(resultat.avant).toBeCloseTo(net, 13);
    expect(resultat.apres).toBeCloseTo(net, 13);
    expect(mesureVolumeIfcQ12(source, relire(source), 36)).toEqual({ ok: false, motif: "metre" });
  });

  it("refuse une face inversée, une enveloppe ouverte ou une autre position que celle émise", () => {
    const source = tetra(0, 1, 1, 1);
    const faceInverse = { ...source, triangles: [0, 1, 2, ...source.triangles.slice(3)] };
    const ouvert = { ...source, triangles: [...source.triangles.slice(0, 9), 0, 3, 1] };
    const autrePosition = tetra(1, 1, 1, 1);
    expect(mesureVolumeIfcQ12(source, faceInverse, 1 / 6)).toEqual({ ok: false, motif: "geometrie" });
    expect(mesureVolumeIfcQ12(ouvert, ouvert, 1 / 6)).toEqual({ ok: false, motif: "geometrie" });
    expect(mesureVolumeIfcQ12(source, autrePosition, 1 / 6)).toEqual({ ok: false, motif: "geometrie" });
  });

  it("refuse la fusion de deux sommets distincts à la précision STEP", () => {
    const source = tetra(0, 0.0000004, 1, 1);
    expect(mesureVolumeIfcQ12(source, relire(source), 0.0000004 / 6)).toEqual({ ok: false, motif: "geometrie" });
  });
});
