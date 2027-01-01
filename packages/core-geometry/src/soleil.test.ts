import { describe, expect, it } from "vitest";
import { azimutDeDirection, courseSolaire, estMasque, positionSoleil, silhouetteMasques } from "./soleil";

const point = { x: 0, y: 0, z: 0 };

describe("B9 · résultats ordinaires inchangés", () => {
  // Valeurs relevées avec le noyau d'avant les corrections (43eebe563), arrondies au milliardième de degré.
  it("position hors des pôles", () => {
    const p = positionSoleil({ annee: 2026, mois: 6, jour: 21, heure: 15.5, decalageMinutes: 60, latitude: 40, longitude: 0, nord: 17 });
    expect([p.hauteur, p.azimut, p.declinaison]).toEqual([54.755984395334266, 253.2753522833898, 23.43790478720383].map((v) => expect.closeTo(v, 9)));
  });

  it("durées au soleil d'un volume fermé, façade et pan de toit", () => {
    // Volume à deux pans : base 10 × 8 m, égout à 3 m, faîtage à 5,3 m.
    const positions = [0, 0, 0, 10, 0, 0, 10, 8, 0, 0, 8, 0, 0, 0, 3, 10, 0, 3, 10, 8, 3, 0, 8, 3, 0, 4, 5.3, 10, 4, 5.3];
    const triangles = [0, 2, 1, 0, 3, 2, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 1, 2, 6, 1, 6, 5, 3, 0, 4, 3, 4, 7, 4, 5, 9, 4, 9, 8, 6, 7, 8, 6, 8, 9, 5, 6, 9, 7, 4, 8];
    const visibles = (q: typeof point, nord: number) => courseSolaire({ point: q, maillages: [{ positions, triangles }], annee: 2026, latitude: 40, nord })
      .courses.map((c) => c.points.filter((p) => !p.masque).length);
    expect([0, 14.63, 90.37, 200.7].map((nord) => [visibles({ x: 4, y: 0, z: 1.5 }, nord), visibles({ x: 4, y: 2, z: 4.15 }, nord)])).toEqual([[[46, 70, 55], [75, 71, 55]], [[48, 63, 55], [75, 70, 55]], [[44, 36, 27], [72, 58, 42]], [[37, 12, 0], [89, 62, 5]]]);
  });
});

describe("B9-d · soleil au zénith", () => {
  it("au zénith exact le plafond masque le soleil et un ciel dégagé reste visible", () => {
    const plafond = { positions: [-2, -2, 3, 2, -2, 3, 0, 2, 3], triangles: [0, 1, 2] };
    const couvert = silhouetteMasques(point, [plafond], 0);
    const libre = silhouetteMasques(point, [], 0);
    for (const azimut of [0, 90, 180, 270]) {
      expect(estMasque(couvert, azimut, 90)).toBe(true);
      expect(estMasque(libre, azimut, 90)).toBe(false);
    }
    expect(estMasque(couvert, 0, 10)).toBe(false);
  });
});

it("au zénith sur l’arête du plafond, la verticale ne dépend pas de l’azimut", () => {
  const plafond = { positions: [-2, -2, 3, 2, -2, 3, 0, 2, 3], triangles: [0, 1, 2] };
  const bord = silhouetteMasques({ x: 0, y: -2, z: 0 }, [plafond], 0);
  for (const azimut of [0, 90, 180, 270]) expect(estMasque(bord, azimut, 90)).toBe(true);
  expect(estMasque(bord, 180, 89)).toBe(false);
});

describe("B9-f · intersection verticale", () => {
  it("inclut le bord et exclut le point juste extérieur pour les six permutations", () => {
    const positions = [0, 0, 3, 10, 0, 3, 0, 10, 3];
    for (const triangles of [[0, 1, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0], [0, 2, 1], [1, 0, 2]]) {
      for (const y of [0, -1e-12, 1e-12]) {
        const s = silhouetteMasques({ x: 1, y, z: 0 }, [{ positions, triangles }]);
        for (const azimut of [0, 90, 180, 270]) expect(estMasque(s, azimut, 90)).toBe(y >= 0);
      }
    }
  });

  it("conserve le petit plafond au zénith sans ajouter de tranche voisine", () => {
    const positions = [-0.01, -0.01, 3, 0.01, -0.01, 3, 0, 0.01, 3];
    const s = silhouetteMasques(point, [{ positions, triangles: [0, 1, 2] }]);
    expect(s.intervalles.every(l => !l.length)).toBe(true);
    for (const azimut of [0, 90, 180, 270]) {
      expect(estMasque(s, azimut, 90)).toBe(true);
      expect(estMasque(s, azimut, 89)).toBe(false);
    }
  });
});

describe("B9-g · verticale d’une face porteuse", () => {
  it("respecte le sens de la normale, le cas tangent et les intervalles voisins", () => {
    const positions = [-1, -1, -1, 0, 1, 0, 1, -1, 1];
    const dessous = { positions, triangles: [0, 1, 2] };
    const dessus = { positions, triangles: [0, 2, 1] };
    const mur = { positions: [0, -1, -1, 0, 1, 0, 0, -1, 1], triangles: [0, 1, 2] };
    const incline = silhouetteMasques(point, [dessous], 0);
    const inverse = silhouetteMasques(point, [dessus], 0);
    const tangent = silhouetteMasques(point, [mur], 0);
    const ensemble = silhouetteMasques(point, [dessous, dessus, mur], 0);
    for (const azimut of [0, 90, 180, 270]) {
      expect(estMasque(incline, azimut, 90)).toBe(true);
      expect(estMasque(inverse, azimut, 90)).toBe(false);
      expect(estMasque(tangent, azimut, 90)).toBe(false);
      expect(estMasque(ensemble, azimut, 90)).toBe(true);
    }
    expect(estMasque(incline, 270, 89)).toBe(true);
    // L5, silhouetteMasques (face porteuse) : le plan orienté cache tout le
    // demi-espace arrière. Le point est dans le triangle, à t = 0. Pour t > 0
    // et n = (1, 0, -1), n·(t r) = t (cos 89° - sin 89°) < 0 à l’est.
    expect(estMasque(incline, 90, 89)).toBe(true);
  });

  it("préserve les bords des deux plafonds sous six permutations et deux orientations du nord", () => {
    const plafond = [0, 0, 3, 10, 0, 3, 0, 10, 3];
    const petit = [-0.01, -0.01, 3, 0.01, -0.01, 3, 0, 0.01, 3];
    const cas: [number[], number, number, number, boolean][] = [
      [plafond, 1, 0, 90, true], [plafond, 1, 1e-12, 90, true], [plafond, 1, -1e-12, 90, false],
      [petit, 0, 0, 90, true], [petit, 0, -0.01, 90, true], [petit, 0, -0.01 + 1e-12, 90, true],
      [petit, 0, -0.01 - 1e-12, 90, false], [petit, 0, 0, 89, false],
    ];
    for (const triangles of [[0, 1, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0], [0, 2, 1], [1, 0, 2]]) {
      for (const nord of [0, 37]) {
        for (const [positions, x, y, hauteur, attendu] of cas) {
          const s = silhouetteMasques({ x, y, z: 0 }, [{ positions, triangles }], nord);
          for (const azimut of [0, 90, 180, 270]) expect(estMasque(s, azimut, hauteur)).toBe(attendu);
        }
      }
    }
  });
});

describe("B9-h · demi-espace de la face porteuse", () => {
  it("évalue le rayon réel, y compris à la tangence et près de la limite de tranche", () => {
    const positions = [-1, -1, -1, 0, 1, 0, 1, -1, 1];
    for (const nord of [0, 37]) {
      for (const sens of [1, -1]) {
        const triangles = sens === 1 ? [0, 1, 2] : [0, 2, 1];
        const s = silhouetteMasques(point, [{ positions, triangles }], nord);
        // L5 : plan x - z = 0, normale sortante de sens choisi par les indices.
        // Le rayon part de l’intérieur du triangle. Le signe de x - z au
        // premier pas indique le côté du plan, le rayon tangent reste libre.
        for (let azimut = 0; azimut < 360; azimut++) {
          const a = (azimut + nord) * Math.PI / 180;
          // 360 azimuts × 2 nords = 720 rayons à 89° par sens.
          // Même le maximum horizontal cos(89°) est inférieur à sin(89°).
          expect(estMasque(s, azimut, 89)).toBe(sens === 1);
          for (const hauteur of [15, 44.999, 45, 45.001]) {
            const h = hauteur * Math.PI / 180;
            const signe = sens * (Math.sin(a) * Math.cos(h) - Math.sin(h));
            expect(estMasque(s, azimut, hauteur)).toBe(signe < -1e-14);
          }
        }
        expect(estMasque(s, 90 - nord, 45)).toBe(false);
      }
    }
  });

  it("conserve les masques des objets même devant une face porteuse", () => {
    const sol = { positions: [-1, -1, 0, 1, -1, 0, 0, 1, 0], triangles: [0, 1, 2] };
    const mur = { positions: [-2, -1, 0, 2, -1, 0, 0, -1, 2], triangles: [0, 1, 2] };
    const s = silhouetteMasques(point, [mur, sol]);
    expect(estMasque(s, 180, 20)).toBe(true);
    expect(estMasque(s, 180, 89)).toBe(false);
  });

  it("le diagramme dit la même chose que le rayon, y compris sous une face tournée vers le bas", () => {
    // Pentes de la face porteuse, sous-faces de surplomb comprises (z négatif) ; le point est dessus.
    for (const inclinaison of [0, 20, 45, 70, 90, 110, 135, 160, 180]) {
      for (const cap of [0, 90, 215]) {
        const i = inclinaison * Math.PI / 180, a = cap * Math.PI / 180;
        const n = [Math.sin(a) * Math.sin(i), Math.cos(a) * Math.sin(i), Math.cos(i)] as const;
        const u = [Math.cos(a), -Math.sin(a), 0] as const;
        const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]] as const;
        const sommet = (x: number, y: number) => [0, 1, 2].map((k) => u[k]! * x + v[k]! * y);
        const positions = [...sommet(-1, -1), ...sommet(1, -1), ...sommet(0, 1)];
        for (const nord of [0, 37]) {
          const s = silhouetteMasques(point, [{ positions, triangles: [0, 1, 2] }], nord);
          for (let k = 0; k < s.intervalles.length; k++) {
            for (let hauteur = 0.5; hauteur < 90; hauteur += 1) {
              const dessine = s.intervalles[k]!.some(([lo, hi]) => hauteur >= lo && hauteur < hi);
              expect(dessine).toBe(estMasque(s, (k + 0.5) * s.pas, hauteur));
            }
          }
        }
      }
    }
  });

  it("sous une sous-face inclinée à 45°, le haut du ciel est caché devant elle, le bas reste libre", () => {
    // Plan x - z = 0, normale (1, 0, -1) : vers l'est, on voit sous le surplomb jusqu'à 45°.
    const s = silhouetteMasques(point, [{ positions: [-1, -1, -1, 0, 1, 0, 1, -1, 1], triangles: [0, 1, 2] }]);
    const est = s.intervalles[45]!;
    expect(est).toHaveLength(1);
    expect(est[0]![0]).toBeCloseTo(45, 1);
    expect(est[0]![1]).toBe(90);
    expect(s.intervalles[135]).toEqual([[0, 90]]);
  });
});

describe("direction du soleil sans passer par l'azimut", () => {
  const JUIN = { annee: 2026, mois: 6, jour: 21 };
  it("suit la hauteur et l'azimut partout où il existe, le nord du dessin compris", () => {
    for (const latitude of [-89.99, -45, 0, 33.5, 46, 89.99]) for (const heure of [3, 8.25, 12.5, 17, 22]) for (const nord of [0, 37, 200]) {
      const p = positionSoleil({ ...JUIN, heure, latitude, nord });
      const a = (p.azimut! + nord) * Math.PI / 180, h = p.hauteur * Math.PI / 180;
      expect([p.direction.x, p.direction.y, p.direction.z]).toEqual([Math.sin(a) * Math.cos(h), Math.cos(a) * Math.cos(h), Math.sin(h)].map((v) => expect.closeTo(v, 7)));
      const ecart = Math.abs(azimutDeDirection(p.direction, nord) - p.azimut!);
      expect(Math.min(ecart, 360 - ecart)).toBeLessThan(1e-5);
    }
  });
  it("aux pôles, azimut non évalué mais direction unitaire, limite le long du méridien", () => {
    for (const [latitude, midi] of [[90, 180], [-90, 0]] as const) {
      const p = positionSoleil({ ...JUIN, heure: 12, latitude });
      expect(p.azimut).toBeNull();
      expect(Math.hypot(p.direction.x, p.direction.y, p.direction.z)).toBeCloseTo(1, 12);
      const ecart = Math.abs(azimutDeDirection(p.direction) - midi);
      expect(Math.min(ecart, 360 - ecart)).toBeLessThan(1e-9);
    }
  });
  it("au zénith, azimut non évalué et direction verticale", () => {
    const { declinaison } = positionSoleil({ ...JUIN, heure: 12, latitude: 0 });
    const p = positionSoleil({ ...JUIN, heure: 12, latitude: declinaison });
    expect([p.azimut, p.hauteur]).toEqual([null, 90]);
    expect([p.direction.x, p.direction.y, p.direction.z]).toEqual([0, 0, 1].map((v) => expect.closeTo(v, 9)));
  });
});
