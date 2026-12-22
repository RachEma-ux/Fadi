/** Orientation du plan : un dessin dissymétrique se lit dans le même sens à l'écran, dans l'export SVG et sur le canevas. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { applyStudioCommands, exportStudioSvg, newStudioDocument, type StudioCommand } from "@parcours/atelier-model";
import { Dessin2D } from "./Dessin2D";
import { aLEndroit, viewBox } from "./geometrie-2d";
import { cadrePlanche } from "./rendus/moteur-canvas";
import { ecranVersPlanche } from "./vue";
import { panoramiqueClavier } from "./vue-clavier";

const CADRE = { x: -1, y: -2, w: 10, h: 8 }, ECRAN = { left: 0, top: 0, width: 1000, height: 800 };
/** Un « L » : une branche courte à droite, une longue vers le haut (y croissant), un texte penché. */
const DOC = applyStudioCommands(newStudioDocument("l"), [
  { toolId: "studio.dessin.ligne", params: { id: "droite", type: "line", start: { x: 0, y: 0 }, end: { x: 2, y: 0 } } },
  { toolId: "studio.dessin.ligne", params: { id: "haut", type: "line", start: { x: 0, y: 0 }, end: { x: 0, y: 5 } } },
  { toolId: "studio.dessin.texte", params: { id: "t", type: "text", position: { x: 1, y: 3 }, content: "Nord", height: 0.5, rotation: Math.PI / 6, justification: "left" } },
] as StudioCommand[]);
type P = { x: number; y: number };
type M = [number, number, number, number, number, number];
const fois = ([a, b, c, d, e, f]: M, [g, h, i, j, k, l]: M): M => [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
const sur = ([a, b, c, d, e, f]: M, p: P): P => ({ x: a * p.x + c * p.y + e, y: b * p.x + d * p.y + f });
/** Matrice d'un attribut `transform` SVG (translate, scale, rotate). */
const matrice = (t: string): M => [...t.matchAll(/(\w+)\(([^)]*)\)/g)].reduce<M>((m, [, nom, args]) => {
  const v = args!.split(/[\s,]+/).map(Number);
  if (nom === "translate") return fois(m, [1, 0, 0, 1, v[0]!, v[1] ?? 0]);
  if (nom === "scale") return fois(m, [v[0]!, 0, 0, v[1] ?? v[0]!, 0, 0]);
  const r = (v[0]! * Math.PI) / 180, [x, y] = [v[1] ?? 0, v[2] ?? 0], c = Math.cos(r), s = Math.sin(r);
  return fois(fois(fois(m, [1, 0, 0, 1, x, y]), [c, s, -s, c, 0, 0]), [1, 0, 0, 1, -x, -y]);
}, [1, 0, 0, 1, 0, 0]);

const rien = () => {};
const html = renderToStaticMarkup(createElement(Dessin2D, {
  doc: DOC, cadre: CADRE, pas: 1, outil: "studio.dessin.selection", selection: new Set<string>(), trace: null, survol: null, rectangle: null,
  clicsVersPlanche: () => false, surPlanche: rien, surSurvol: rien, surPointeurBas: rien, surPointeurHaut: rien, surClicCapture: rien, surSelection: rien,
} as never));
/** Pixel d'un point du document, par la `viewBox` et le groupe du balisage rendu. */
function pixel(p: P): P {
  const [x, y, w] = /viewBox="([^"]+)"/.exec(html)![1]!.split(" ").map(Number) as [number, number, number, number], k = ECRAN.width / w;
  const q = sur(matrice(/<g transform="([^"]+)"/.exec(html)![1]!), p);
  return { x: (q.x - x) * k, y: (q.y - y) * k };
}

describe("orientation du plan 2D", () => {
  it("y du document monte à l'écran, comme dans l'export SVG", () => {
    const o = pixel({ x: 0, y: 0 }), droite = pixel({ x: 2, y: 0 }), haut = pixel({ x: 0, y: 5 });
    expect([droite.x - o.x, droite.y - o.y, haut.x - o.x, haut.y - o.y]).toEqual([200, 0, 0, -500]);
    const l = [...exportStudioSvg(DOC).matchAll(/<line[^>]*x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g)].map((m) => m.slice(1).map(Number));
    expect(l).toEqual([[0, 0, 2, 0], [0, 0, 0, -5]]);
  });

  it("le pointeur, le canevas et le dessin donnent le même point", () => {
    const k = cadrePlanche(CADRE, ECRAN.width, ECRAN.height);
    for (const p of [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 5 }, { x: 7.5, y: -1.25 }]) {
      const px = pixel(p), lu = ecranVersPlanche(CADRE, ECRAN, px);
      expect([lu.x, lu.y].map((v) => Math.round(v * 1e9) / 1e9 + 0)).toEqual([p.x, p.y]);
      expect(k.ox + p.x * k.echelle).toBeCloseTo(px.x, 9);
      expect(k.oy - p.y * k.echelle).toBeCloseTo(px.y, 9);
    }
  });

  it("un texte reste à l'endroit et monte vers la droite quand sa rotation est positive", () => {
    const m = fois(matrice("scale(1 -1)"), matrice(aLEndroit({ x: 1, y: 3 }, 30)));
    // Position inchangée ; déterminant positif : aucun miroir ; la ligne de base monte de 30° à l'écran.
    expect(sur(m, { x: 1, y: 3 }).x).toBeCloseTo(1, 12);
    expect(sur(m, { x: 1, y: 3 }).y).toBeCloseTo(-3, 12);
    expect(m[0] * m[3] - m[1] * m[2]).toBeCloseTo(1, 12);
    expect((Math.atan2(m[1], m[0]) * 180) / Math.PI).toBeCloseTo(-30, 9);
    expect(html).toContain(`transform="${aLEndroit({ x: 1, y: 3 }, 30)}"`);
  });

  it("la flèche du haut montre ce qui est plus haut", () => {
    expect(viewBox(panoramiqueClavier(CADRE, "ArrowUp")!).split(" ").map(Number)[1]).toBeLessThan(viewBox(CADRE).split(" ").map(Number)[1]!);
    expect(panoramiqueClavier(CADRE, "ArrowUp")!.y).toBeGreaterThan(CADRE.y);
  });
});
