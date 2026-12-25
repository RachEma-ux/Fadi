import { describe, expect, it } from "vitest";
import { avancerLecture, directionLecture, pointsGuide, type CurseurLecture } from "./lecture-immersive";
import type { PointImmersif } from "./navigation-immersive";

describe("Lecture des tronçons natifs A12", () => {
  const sol = (x: number, y: number, z = 0): PointImmersif => ({ x, y, z });
  const a = sol(0, 0), palier = sol(3, 0), b = sol(3, 3), haut = sol(3, 3, 3);
  function parcours(): CurseurLecture {
    const trajet = {
      troncons: [
        { source: "depart", appui: "depart", points: [a, palier] },
        { source: "baie", appui: "baie", points: [palier, b] },
        { source: "escalier", appui: "escalier", points: [b, haut] },
      ],
    };
    return { images: pointsGuide(trajet), indice: 0, sol: a };
  }

  it("suit les points à angle droit et la montée dans l'ordre des appuis", () => {
    const curseur = parcours();
    const appuis: string[] = [];
    expect(curseur.images.map((p) => p.sol)).toEqual([a, palier, b, haut]);
    expect(directionLecture(curseur)).toEqual(sol(3, 0));
    const image = avancerLecture(curseur, 4, (id) => appuis.push(id));
    expect(image).toEqual({ direction: sol(0, 3), dernierPoint: palier, arrivee: false });
    expect(curseur.sol).toEqual(sol(3, 1));
    const verticale = avancerLecture(curseur, 3, (id) => appuis.push(id));
    expect(verticale.dernierPoint).toEqual(b);
    expect(curseur.sol).toEqual(sol(3, 3, 1));
    expect(avancerLecture(curseur, 100, (id) => appuis.push(id)).arrivee).toBe(true);
    expect(curseur.sol).toEqual(haut);
    expect(appuis).toEqual(["depart", "depart", "baie", "escalier"]);
  });

  it("accepte une étape déjà atteinte sans créer une direction ou déplacer la vue", () => {
    const curseur: CurseurLecture = { images: [{ sol: a, appui: "local" }], indice: 0, sol: a };
    expect(directionLecture(curseur)).toBe(undefined);
    expect(avancerLecture(curseur, 0)).toEqual({ direction: null, dernierPoint: a, arrivee: true });
    expect(curseur.sol).toBe(a);
  });
});
