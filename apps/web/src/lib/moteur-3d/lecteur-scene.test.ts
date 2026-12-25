import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Scene, type Camera } from "three";
import { LecteurScene3D, type RenduLecteur } from "./lecteur-scene";

describe("Lecteur A6 emprunté par un aperçu", () => {
  it("dessine la scène et la caméra de l'hôte sur son moteur sans le reconfigurer ni le détruire", () => {
    const scene = new Scene();
    const perspective = new PerspectiveCamera();
    const dessins: [Scene, Camera][] = [];
    const appels: string[] = [];
    const moteur: RenduLecteur = {
      localClippingEnabled: false,
      info: { render: { calls: 4, triangles: 19 } },
      render: (s, camera) => dessins.push([s, camera]),
      setPixelRatio: () => { appels.push("ratio"); },
      setSize: () => { appels.push("taille"); },
      dispose: () => { appels.push("dispose"); },
    };
    const lecteur = new LecteurScene3D({} as HTMLCanvasElement, {
      champDeVisionDeg: perspective.fov,
      planifier: () => 13,
      annulerPlan: (id) => { appels.push(String(id)); },
    }, { scene, perspective, moteur });
    lecteur.rendreImage();
    expect(dessins[0]?.[0]).toBe(scene);
    expect(dessins[0]?.[1]).toBe(perspective);
    expect(lecteur.mesures.appels).toBe(4);
    expect(lecteur.mesures.triangles).toBe(19);
    lecteur.rendre();
    lecteur.liberer();
    lecteur.liberer();
    lecteur.rendreImage();
    expect(dessins).toHaveLength(1);
    expect(appels).toEqual(["13"]);
  });

  it("libère toujours le moteur fourni pour un lecteur autonome", () => {
    let libere = 0;
    const moteur: RenduLecteur = {
      localClippingEnabled: false,
      info: { render: { calls: 0, triangles: 0 } },
      render: () => {},
      setPixelRatio: () => {},
      setSize: () => {},
      dispose: () => { libere++; },
    };
    const lecteur = new LecteurScene3D({} as HTMLCanvasElement, { champDeVisionDeg: 35 });
    lecteur.installerMoteur(moteur, "webgl2");
    lecteur.liberer();
    lecteur.liberer();
    expect(libere).toBe(1);
  });
});
