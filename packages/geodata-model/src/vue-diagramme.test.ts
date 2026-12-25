import { describe, expect, it } from "vitest";
import {
  AZIMUT_INITIAL, boiteVue, cadrerSur, directionRegard, empriseImage, fenetreImage, lireHauteurOeil, placerOeil, schemaVueDiagramme,
} from "./vue-diagramme.js";

/** Deux boîtes synthétiques : 40 m de large au nord, 10 m au sud ; hauteurs 20 m et 5 m. */
const boite = (x0: number, y0: number, x1: number, y1: number, h: number) => [x0, x1].flatMap(x => [y0, y1].flatMap(y => [0, h].map(z => [x, y, z]))).flat();
const nuages = [{ positions: boite(0, 20, 40, 30, 20) }, { positions: boite(10, 0, 20, 5, 5) }];

describe("point de vue d'un diagramme (GEO-100)", () => {
  it("place l'œil devant le diagramme, jamais dedans, à la hauteur comptée depuis le point le plus bas", () => {
    for (let azimut = 0; azimut < 360; azimut += 5) for (const h of [0, 1.6, 900]) {
      const { position: [x, y, z], proche } = placerOeil(nuages, azimut, h);
      expect(z).toBe(h);
      expect(x >= 0 && x <= 40 && y >= 0 && y <= 30).toBe(false);
      expect(proche).toBeGreaterThan(0);
    }
    expect(placerOeil(nuages, AZIMUT_INITIAL["un-point"], 1.6).position).toEqual([20, -40, 1.6]);
  });

  it("1 point de fuite : une face parallèle à l'image garde sa forme ; les fuyantes se rejoignent à hauteur d'œil", () => {
    const oeil = placerOeil(nuages, 270, 1.6), e = empriseImage([nuages[0]!], 270, oeil);
    // Façade de 40 × 20 m, à 60 m de l'œil.
    expect(e.demi[0]).toBeCloseTo(20 / 60, 12);
    const loin = empriseImage([{ positions: [35, 1e9, 1.6 + 7] }], 270, oeil);
    expect(loin.centre.map(Math.abs).every(v => v < 1e-6)).toBe(true);
  });

  it("remplit la largeur sur un écran étroit, la hauteur sur un écran large", () => {
    const oeil = placerOeil(nuages, 270, 1.6), e = empriseImage(nuages, 270, oeil);
    const occupe = (rapport: number) => {
      const f = fenetreImage(e, { zoom: 1, cadre: [0, 0] }, rapport);
      return [2 * e.demi[0] / (f.droite - f.gauche), 2 * e.demi[1] / (f.haut - f.bas)];
    };
    expect(occupe(1)[0]).toBeCloseTo(1 / 1.06, 9);
    expect(occupe(20)[1]).toBeCloseTo(1 / 1.06, 9);
    expect(Math.max(...occupe(1.7))).toBeCloseTo(1 / 1.06, 9);
  });

  it("cadrer sur des calques écartés les remplit, sans changer l'emprise de référence", () => {
    const oeil = placerOeil(nuages, 235, 10), reference = empriseImage(nuages, 235, oeil);
    const cible = empriseImage([nuages[0]!, { ...nuages[1]!, ecartM: 60 }], 235, oeil);
    const f = fenetreImage(reference, cadrerSur(reference, cible, 1), 1), attendue = fenetreImage(cible, { zoom: 1, cadre: [0, 0] }, 1);
    for (const k of ["gauche", "droite", "bas", "haut"] as const) expect(f[k]).toBeCloseTo(attendue[k], 9);
  });

  it("dit la direction du regard depuis le nord, et mesure la boîte écartée", () => {
    expect([270, 180, 235, 315, 0].map(directionRegard)).toEqual([0, 90, 35, 315, 270]);
    expect(boiteVue([{ positions: [0, 0, 0, 3, 4, 0], ecartM: 12 }])).toMatchObject({ centre: [1.5, 2, 12], rayon: 2.5 });
  });

  it("lit une hauteur avec virgule ou point et nomme chaque refus", () => {
    expect(["1,60", "1.6", " 1 250 ", "0"].map(lireHauteurOeil)).toEqual([1.6, 1.6, 1250, 0].map(hauteurOeilM => ({ ok: true, hauteurOeilM })));
    expect(["", "-1", "deux", "1,2,3", "10001"].map(t => lireHauteurOeil(t)))
      .toEqual(["vide", "negative", "illisible", "illisible", "trop-haute"].map(motif => ({ ok: false, motif })));
  });

  it("n'enregistre qu'une vue complète : pas de demi-tour à 1 point de fuite, pas de hauteur en axonométrie", () => {
    const vue = { type: "deux-points", azimutDeg: 235, hauteurOeilM: 1.6, zoom: 1, cadre: [0, 0] };
    expect(schemaVueDiagramme.parse(vue)).toEqual(vue);
    for (const v of [{ ...vue, type: "un-point" }, { ...vue, hauteurOeilM: -1 }, { ...vue, zoom: 0 }, { ...vue, azimutDeg: 360 },
      { ...vue, type: "axonometrie" }, { ...vue, hauteurOeilM: undefined }, { ...vue, autre: 1 }])
      expect(schemaVueDiagramme.safeParse(v).success).toBe(false);
  });
});
