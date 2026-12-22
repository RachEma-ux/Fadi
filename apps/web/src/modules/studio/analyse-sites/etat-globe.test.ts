import { describe, expect, it } from "vitest";
import { cameraBornee, cameraOrigine, globeInitial, projeter, troncons, type Camera } from "./etat-globe";
import { lireBrouillonEtude } from "./references-etude";

const face: Camera = { lon: 0, lat: 0, zoom: 1 };
const dossier = {
  schema: "studio05-brouillon/1", cadre: { nom: "E", question: "", territoire: "", phase: "Opportunité", scenario: "A" },
  revision: 0, references: [], poids: [35, 30, 20, 15], contraintes: true, mode: "Environnemental", vue: "Perspective",
  couleurs: { "Bâti": "#c8c0b4", "Végétation": "#a1b59a", Eau: "#b5d3d6", Voirie: "#e5e2db" }, recit: [],
};

describe("Studio 05 · état du globe", () => {
  it("toute caméra atteinte par un geste est acceptée par le document de l'étude", () => {
    for (const camera of [{ lon: -541, lat: 120, zoom: 99 }, { lon: 180, lat: -91, zoom: 0 }, { lon: 899.5, lat: 0, zoom: 1 }, cameraOrigine]) {
      const etude = { ...dossier, globe: { ...globeInitial, camera: cameraBornee(camera) } };
      expect(lireBrouillonEtude(etude).globe).toEqual(etude.globe);
    }
    expect(cameraBornee({ lon: 190, lat: 10, zoom: 1 })).toEqual({ lon: -170, lat: 10, zoom: 1 });
    expect(cameraBornee(cameraOrigine)).toEqual(cameraOrigine);
  });

  it("projette le centre de la vue au milieu, le nord en haut, et cache l'autre face", () => {
    expect(projeter(face, 400, 300, 0, 0)).toEqual({ x: 200, y: 150, visible: true });
    expect(projeter(face, 400, 300, 0, 90).y).toBeCloseTo(150 - 126);
    expect(projeter(face, 400, 300, 90, 0).x).toBeCloseTo(200 + 126);
    expect(projeter(face, 400, 300, 180, 0).visible).toBe(false);
  });

  it("interrompt un contour derrière l'horizon, sans relier ses deux bouts", () => {
    const tour = Array.from({ length: 36 }, (_, i): [number, number] => [i * 10 + 5, 0]);
    const parts = troncons(tour, face, 400, 300);
    expect(parts).toHaveLength(2);
    expect(parts.map(p => p.length)).toEqual([9, 9]);
    expect(troncons([[170, 0], [180, 5], [-170, 0]], face, 400, 300)).toEqual([]);
  });

  it("garde à sa taille un très petit territoire : jamais agrandi au complément du globe", () => {
    const ilot: [number, number][] = [[0.1, 0.1], [0.12, 0.1], [0.12, 0.12], [0.1, 0.1]];
    const [trace] = troncons(ilot, face, 400, 300);
    expect(trace).toHaveLength(4);
    expect(Math.max(...trace!.map(p => p.x)) - Math.min(...trace!.map(p => p.x))).toBeLessThan(0.1);
  });
});
