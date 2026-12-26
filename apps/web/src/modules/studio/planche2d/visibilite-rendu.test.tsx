import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StudioShape } from "@parcours/atelier-model";
import { indexSpatial } from "./index-spatial";
import { boiteFormeRendu, boiteRendu, zoneRendu } from "./visibilite-rendu";
import { Forme } from "./rendus/formes";
import { EnregistreurCanvas, type Primitive2D, type SceneSvg } from "./rendus/comparaison-moteurs";
import { primitivesDansCadre, rendrePlancheCanvas } from "./rendus/moteur-canvas";

const cadre = { x: 0, y: 0, w: 10, h: 10 };
const ligne = (id: string, x1: number, y1: number, x2: number, y2: number): StudioShape => ({
  id, type: "line", start: { x: x1, y: y1 }, end: { x: x2, y: y2 },
});

describe("X-406 — visibilité du rendu Studio 2D", () => {
  it("retient le débord de l’encre et les bandes latérales lors du centrage du SVG", () => {
    const zone = zoneRendu(cadre, 200, 100)!;
    expect(zone.min.x).toBeCloseTo(-6.4);
    expect(zone.max.x).toBeCloseTo(16.4);
    expect(zone.min.y).toBeCloseTo(-1.4);
    expect(zone.max.y).toBeCloseTo(11.4);
    expect(zoneRendu(cadre, 0, 100)).toBeNull();
  });

  it("garde les objets traversants, les arcs incertains et l’ordre à chaque déplacement du cadre", () => {
    const exterieur = ligne("exterieur", 30, 3, 31, 4);
    const traversant = ligne("traversant", -30, 5, 30, 5);
    const arc: StudioShape = {
      id: "arc", type: "arc", center: { x: 90, y: 90 }, radius: 1, startAngle: 0, endAngle: 1,
    };
    const encre = ligne("bord", 10.2, 1, 10.2, 2);
    const formes = [exterieur, traversant, arc, encre];
    const index = indexSpatial(formes, boiteFormeRendu);
    expect(index.chercher(zoneRendu(cadre, 100, 100)!).map((o) => o.id)).toEqual(["traversant", "arc", "bord"]);
    expect(index.chercher(zoneRendu({ ...cadre, x: 29 }, 100, 100)!).map((o) => o.id)).toEqual(["exterieur", "traversant", "arc"]);
    expect(formes.map((o) => o.id)).toEqual(["exterieur", "traversant", "arc", "bord"]);
    expect(boiteRendu([{ x: NaN, y: 0 }]).max.x).toBe(Infinity);
  });

  it("ne garde que les traits du cadre dans l’index d’un dessin à 20 000 objets", () => {
    const formes = Array.from({ length: 20_000 }, (_, i) => ligne(`ligne-${i}`, i, 0, i, 1));
    const index = indexSpatial(formes, boiteFormeRendu);
    expect(index.chercher(zoneRendu(cadre, 200, 200)!).map((o) => o.id))
      .toEqual(formes.slice(0, 11).map((o) => o.id));
    expect(index.taille).toBe(20_000);
  });

  it("garde le contrôle accessible et sélectionnable d’une forme hors cadre sans monter son tracé", () => {
    const o = ligne("hors-cadre", 30, 3, 31, 4);
    const panneau = renderToStaticMarkup(<svg><Forme o={o} noms={new Map([[o.id, { texte: "Trait extérieur", donnee: true }]])}
      choisie selectionnable surSelection={() => undefined} versPlanche={false} dessiner={false} /></svg>);
    expect(panneau).toContain('role="button"');
    expect(panneau).toContain('aria-label="Trait extérieur"');
    expect(panneau).toContain('aria-pressed="true"');
    expect(panneau).toContain('data-studio-selectionnable="true"');
    expect(panneau).not.toContain("<line");
  });

  it("filtre le rendu Canvas dans le repère retourné sans changer la scène d’export", () => {
    const commun = { visible: true, calque: "default", alpha: 1 };
    const interieur: Primitive2D = { ...commun, genre: "ligne", x1: 1, y1: -1, x2: 2, y2: -1 };
    const traverse: Primitive2D = { ...commun, genre: "ligne", x1: -30, y1: -5, x2: 30, y2: -5 };
    const derriere: Primitive2D = { ...commun, genre: "ligne", x1: 1, y1: 5, x2: 2, y2: 5 };
    const masque: Primitive2D = { ...interieur, visible: false };
    const inconnu: Primitive2D = { ...commun, genre: "texte", x: 90, y: 90, taille: 2, ancre: "start", rotation: 0, contenu: "Témoin" };
    const cheminHorsCadre: Primitive2D = {
      ...commun, genre: "chemin", commandes: [{ c: "M", x: 20, y: -1 }, { c: "C", x1: 21, y1: -2, x2: 22, y2: -2, x: 23, y: -1 }],
    };
    const originales = [interieur, traverse, derriere, masque, inconnu, cheminHorsCadre];
    const scene: SceneSvg = { viewBox: [0, -10, 10, 10], primitives: originales };
    expect(primitivesDansCadre(scene, cadre, 100, 100)).toEqual([interieur, traverse, inconnu]);
    const ctx = new EnregistreurCanvas();
    expect(rendrePlancheCanvas(ctx, scene, cadre, 100, 100)).toBe(3);
    expect(ctx.appels.filter((a) => a.f === "stroke")).toHaveLength(2);
    expect(scene.primitives).toBe(originales);
    expect(scene.primitives).toHaveLength(6);
  });
});
