import { describe, expect, it, vi } from "vitest";
import { courseSolaire, estMasque, positionSoleil, silhouetteMasques } from "@parcours/sandbox-planche-model";
import { creerCalculSoleil, type InstantsSolaires, type JourSoleil } from "./soleil";

const noyau = { positionSoleil, courseSolaire, silhouetteMasques, estMasque };
const point = { x: 0, y: 0, z: 0 };
const jour: JourSoleil = {
  annee: 2003, mois: 10, jour: 17, latitude: 39.742476, longitude: -105.1786, nord: 0,
  horloge: { mode: "legale", fuseau: "America/Denver" }, masques: { point, maillages: [] },
};
const decalageFixe = (minutes: number): InstantsSolaires => (_, a, m, j, h) =>
  [{ minutes, utc: Date.UTC(a, m - 1, j) + Math.round(h * 3_600_000) - minutes * 60_000 }];

describe("B9 · calcul solaire fourni par l’hôte", () => {
  it("retrouve le témoin NREL de Golden (Reda et Andreas, tableau A4.1) avec le décalage publié", () => {
    const h = 12 + 30 / 60 + 30 / 3600;
    const r = creerCalculSoleil(noyau, decalageFixe(-420)).position(jour, h);
    if (r.etat !== "evaluee") throw new Error(r.motif);
    expect(Math.abs(90 - r.valeur.soleil.hauteur - 50.11162 - 0.013)).toBeLessThan(0.05);
    expect(Math.abs(r.valeur.soleil.azimut - 194.34024)).toBeLessThan(0.05);
    expect(r.valeur.visibilite).toEqual({ etat: "evaluee", valeur: "visible" });
  });

  it("sépare UTC, heure solaire et décalage légal nul", () => {
    const lire = vi.fn(decalageFixe(0));
    const calcul = creerCalculSoleil(noyau, lire);
    for (const mode of ["utc", "solaire"] as const) {
      expect(calcul.position({ ...jour, horloge: { mode } }, 12)).toMatchObject({
        valeur: { mode, decalageMinutes: mode === "utc" ? 0 : null, soleil: { legale: mode === "utc" } },
      });
    }
    expect(lire).not.toHaveBeenCalled();
    expect(calcul.position(jour, 12)).toMatchObject({ valeur: { mode: "legale", decalageMinutes: 0 } });
  });

  it("refuse les heures non résolues avant le calcul NOAA", () => {
    const position = vi.fn(positionSoleil);
    const cas: [InstantsSolaires, string][] = [
      [() => undefined, "zone-inconnue"], [() => null, "decalage-indisponible"],
      [() => [], "heure-sautee"], [() => [{ utc: 0, minutes: 60 }, { utc: 1, minutes: 0 }], "heure-repetee"],
      [() => [{ utc: 0, minutes: 0 }], "decalage-indisponible"],
    ];
    for (const [lire, motif] of cas) {
      const calcul = creerCalculSoleil({ ...noyau, positionSoleil: position }, lire);
      expect(calcul.position(jour, 2)).toEqual({ etat: "non-evaluee", motif, instant: { annee: 2003, mois: 10, jour: 17, heure: 2 } });
    }
    expect(position).not.toHaveBeenCalled();
  });

  it("interroge F17 à chaque pas et ne mélange jamais les deux horloges dans une course", () => {
    const lire: InstantsSolaires = (...args) => args[2] === 10 && args[4] === 2 ? [] : decalageFixe(60)(...args);
    const r = creerCalculSoleil(noyau, lire).course(jour);
    if (r.etat !== "evaluee") throw new Error(r.motif);
    expect(r.valeur.courses).toHaveLength(3);
    expect(r.valeur.indisponibles).toMatchObject([{ motif: "heure-sautee", instant: { mois: 10, jour: 17, heure: 2 } }]);
  });

  it("préserve le 15 janvier 2022 à Téhéran malgré le saut du 21 mars à 24 h", () => {
    const d = { ...jour, annee: 2022, mois: 1, jour: 15, latitude: 35.7, longitude: 51.4,
      horloge: { mode: "legale", fuseau: "Asia/Tehran" } } as const;
    const lire: InstantsSolaires = (zone, a, m, j, h) => {
      if (zone !== "Asia/Tehran" || a !== 2022) return undefined;
      if (m === 3 && j === 21 && h === 24) return [];
      return decalageFixe(m === 6 ? 270 : 210)(zone, a, m, j, h);
    };
    const r = creerCalculSoleil(noyau, lire).course(d);
    if (r.etat !== "evaluee") throw new Error(r.motif);
    expect(r.valeur.indisponibles).toEqual([{ etat: "non-evaluee", motif: "heure-sautee",
      instant: { annee: 2022, mois: 3, jour: 21, heure: 24 } }]);
    expect(r.valeur.courses.map(c => c.mois)).toEqual([6, 12, 1]);
    const native = courseSolaire({ ...d, ...d.masques!, journee: { mois: 1, jour: 15 }, decalage: () => 210 });
    expect(r.valeur.courses.at(-1)).toEqual(native.courses.at(-1));
  });

  it("date les répétitions même si toutes les courbes sont indisponibles", () => {
    const calcul = creerCalculSoleil(noyau, (...args) => args[4] === 2.5
      ? [...decalageFixe(60)(...args)!, ...decalageFixe(0)(...args)!] : decalageFixe(60)(...args));
    const r = calcul.course(jour);
    expect(r).toMatchObject({ etat: "non-evaluee", motif: "heure-repetee",
      instant: { annee: 2003, mois: 10, jour: 17, heure: 2.5 } });
    expect(r.indisponibles).toHaveLength(4);
  });

  it("course vide avec un seul jour indisponible différent du jour demandé : état non évalué daté", () => {
    const courseVide: typeof courseSolaire = (args) => {
      args.decalage?.(3, 21, 24);
      return { ...courseSolaire({ ...args, decalage: () => 60 }), courses: [] };
    };
    const lire: InstantsSolaires = (...args) => args[2] === 3 && args[3] === 21 ? [] : decalageFixe(60)(...args);
    const r = creerCalculSoleil({ ...noyau, courseSolaire: courseVide }, lire).course(jour);
    expect(r).toMatchObject({ etat: "non-evaluee", motif: "heure-sautee",
      instant: { annee: 2003, mois: 3, jour: 21, heure: 24 } });
    expect(r.indisponibles).toHaveLength(1);
  });

  it.each([[0, 1, 2], [0, 1, 1]])("refuse les triangles dégénérés %i %i %i sans perdre la position", (a, b, c) => {
    const calcul = creerCalculSoleil(noyau, null);
    const d = { ...jour, annee: 2026, mois: 12, jour: 21, latitude: 40, longitude: 0,
      horloge: { mode: "solaire" }, masques: { point, maillages: [
        { positions: [0, -1, 0, 0, -1, 2, 0, -1, 4], triangles: [a, b, c] },
      ] } } as const;
    const erreur = { etat: "non-evaluee", motif: "masques-invalides" };
    expect(calcul.course(d)).toEqual(erreur);
    expect(calcul.position(d, 12)).toMatchObject({ valeur: { visibilite: erreur,
      soleil: positionSoleil({ ...d, heure: 12, decalageMinutes: null }) } });
  });

  it("conserve la course native, le nord vrai et les intervalles des masques", () => {
    const maillages = [{ positions: [-2, -1, 0, 2, -1, 0, 0, -1, 4], triangles: [0, 1, 2] }];
    const d = { ...jour, nord: 15, masques: { point, maillages }, horloge: { mode: "solaire" } } as const;
    const calcul = creerCalculSoleil(noyau, null);
    const attendu = courseSolaire({ ...d, ...d.masques, journee: { mois: d.mois, jour: d.jour } });
    expect(calcul.course(d)).toEqual({ etat: "evaluee", valeur: attendu });
    expect(calcul.position(d, 12)).toMatchObject({ valeur: { visibilite: { valeur: "masque" } } });
  });

  it("distingue nuit polaire, masque absent et horizon dégagé", () => {
    const calcul = creerCalculSoleil(noyau, null);
    const d = { ...jour, horloge: { mode: "solaire" }, masques: null } as const;
    expect(calcul.position({ ...d, latitude: 80, mois: 12, jour: 21 }, 12))
      .toMatchObject({ valeur: { visibilite: { valeur: "nuit" } } });
    expect(calcul.position(d, 12)).toMatchObject({ valeur: { visibilite: { motif: "masques-absents" } } });
    expect(calcul.course(d)).toEqual({ etat: "non-evaluee", motif: "masques-absents" });
  });

  it("rejette date, repère et indices invalides", () => {
    const calcul = creerCalculSoleil(noyau, decalageFixe(0));
    expect(calcul.position({ ...jour, mois: 2, jour: 29 }, 12)).toMatchObject({ motif: "date-invalide" });
    expect(calcul.position({ ...jour, longitude: NaN }, 12)).toMatchObject({ motif: "repere-invalide" });
    expect(calcul.position(jour, -1)).toMatchObject({ motif: "heure-invalide" });
    expect(calcul.course({ ...jour, masques: { point, maillages: [{ positions: [0, 0, 0], triangles: [0, 1, 2] }] } }))
      .toMatchObject({ motif: "masques-invalides" });
  });
});

describe("B9-d · singularités solaires", () => {
  it("au pôle Nord le mur sud ne masque que midi parmi les quatre heures cardinales", () => {
    const calcul = creerCalculSoleil(noyau, null);
    const mur = { positions: [-1, -1, 0, 1, -1, 0, 0, -1, 2], triangles: [0, 1, 2] };
    const d = { ...jour, annee: 2026, mois: 6, jour: 21, latitude: 90, longitude: 0,
      horloge: { mode: "solaire" }, masques: { point, maillages: [mur] } } as const;
    for (const heure of [0, 6, 12, 18]) {
      expect(calcul.position(d, heure)).toMatchObject({ valeur: {
        soleil: { azimut: heure * 15 }, visibilite: { valeur: heure === 12 ? "masque" : "visible" },
      } });
    }
  });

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

describe("B9-e · alignement relatif des masques", () => {
  it.each([1, 1e-8, 1e8])("distingue le résidu décimal et une face étroite à l’échelle %s", echelle => {
    const calcul = creerCalculSoleil(noyau, null);
    const d = { ...jour, annee: 2026, mois: 12, jour: 21, latitude: 40, longitude: 0, horloge: { mode: "solaire" } } as const;
    const attendu = positionSoleil({ ...d, heure: 12, decalageMinutes: null });
    const face = (x: number, triangles: number[]) => ({ ...d, masques: { point, maillages: [{
      positions: [0, -1, 0, x, -1.1, 1, 0, -1.2, 2].map(n => n * echelle), triangles,
    }] } });
    for (const indices of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) {
      const alignee = face(0, indices);
      const erreur = { etat: "non-evaluee", motif: "masques-invalides" };
      expect(calcul.position(alignee, 12)).toMatchObject({ valeur: { soleil: attendu, visibilite: erreur } });
      expect(calcul.course(alignee)).toEqual(erreur);
      expect(calcul.position(face(1e-8, indices), 12)).toMatchObject({ valeur: { visibilite: { etat: "evaluee" } } });
    }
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
});
