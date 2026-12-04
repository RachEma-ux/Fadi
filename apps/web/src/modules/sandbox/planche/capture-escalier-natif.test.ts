import { describe, expect, it } from "vitest";
import { avancerCaptureEscalier, captureEscalierInitiale } from "./capture-escalier-natif";

const sols = [0.08, 2.93] as const;
const clic = (x: number, y: number, z: number, dx = 0, dz = -1) => ({
  genre: "clic" as const,
  rayon: { origine: { x, y, z }, direction: { x: dx, y: 0, z: dz } },
  tolerance: 0.05,
});

describe("capture native éphémère de l’escalier", () => {
  it("renvoie un décalage en mètres, avec le rayon de chaque sol fini", () => {
    const a = avancerCaptureEscalier(captureEscalierInitiale, clic(-0.5, 2, 1.08, 1), sols);
    expect(a.etat.pied).toEqual([0.5, 2]);
    expect(a.points).toBeUndefined();
    const b = avancerCaptureEscalier(a.etat, clic(4, 2.5, 3.93, 1), sols);
    expect(b.points).toEqual([0.5, 2, 5, 2.5]);
    expect(captureEscalierInitiale.pied).toBeNull();
  });

  it("ignore le plan de visée derrière la caméra, les rayons parallèles et les coordonnées invalides", () => {
    for (const rayon of [clic(0, 0, -1), clic(0, 0, 1, 0, 0), clic(NaN, 0, 1), clic(2e6, 0, 1)]) {
      expect(avancerCaptureEscalier(captureEscalierInitiale, rayon, sols).etat).toBe(captureEscalierInitiale);
    }
  });

  it("ignore un glissement et un axe nul, puis accepte la reprise avec un nouvel appui", () => {
    const evenement = clic(0.5, 2, 6);
    const { etat } = avancerCaptureEscalier(captureEscalierInitiale, evenement, sols);
    expect(avancerCaptureEscalier(etat, evenement, sols).points).toBeUndefined();
    const infos = { rayon: evenement.rayon, tolerance: evenement.tolerance, ecran: { x: 0, y: 0 } };
    const appui = avancerCaptureEscalier(etat, { genre: "appui", ...infos }, sols);
    const bougePeu = avancerCaptureEscalier(appui.etat, { genre: "glisser", ...infos, ecran: { x: 1, y: 2 } }, sols);
    const arrivee = clic(5, 2, 6);
    expect(avancerCaptureEscalier(bougePeu.etat, arrivee, sols).points).toEqual([0.5, 2, 5, 2]);
    const glisse = avancerCaptureEscalier(appui.etat, { genre: "glisser", ...infos, ecran: { x: 5, y: 0 } }, sols);
    expect(avancerCaptureEscalier(glisse.etat, arrivee, sols).points).toBeUndefined();
    const relance = avancerCaptureEscalier(glisse.etat, { genre: "appui", ...infos }, sols);
    expect(avancerCaptureEscalier(relance.etat, arrivee, sols).points).toEqual([0.5, 2, 5, 2]);
  });
});
