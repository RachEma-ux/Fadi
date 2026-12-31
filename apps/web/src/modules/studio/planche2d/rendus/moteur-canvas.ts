/**
 * Moteur Canvas de la planche 2D (F.1-02) — **renderer alternatif derrière la règle F.1-01** : il n'est employé que si
 * un rapport de comparaison qualifiant (TEST-025 : gain ET non-régression) l'autorise (`studioMoteurEffectif`) ; par
 * défaut, la planche reste en SVG (DEC-08, `STUDIO_MOTEURS_PAR_DEFAUT`).
 *
 * Il trace la scène du document telle que l'export SVG la décrit (`exportStudioSvg`, lue en primitives par
 * `lirePrimitivesSvg`, la même scène que TEST-025) sur un canevas posé au-dessus de la planche SVG, au cadre de la vue
 * courante (axe y retourné : `sy = −1`). La planche SVG reste l'interface : désignation, accrochage, aperçu et
 * accessibilité (éléments et textes dans le document) ne dépendent pas du moteur ; seuls ses traits deviennent
 * transparents. Pur : ni React ni DOM (le contexte est injecté).
 */
import { exportStudioSvg, STUDIO_MOTEURS_PAR_DEFAUT, studioMoteurEffectif, type StudioDocument, type StudioRapportAcceleration, type StudioVerdictAcceleration } from "@parcours/atelier-model";
import { locauxSuperposes } from "../../locaux/locaux-ui";
import type { Cadre } from "../geometrie-2d";
import { indexSpatial, type IndexSpatial } from "../index-spatial";
import { boiteRendu, zoneRendu } from "../visibilite-rendu";
import { dessinerCanvas, lirePrimitivesSvg, type Cadre2D, type Contexte2D, type Primitive2D, type SceneSvg } from "./comparaison-moteurs";
import { motifsVerdict } from "./motifs-acceleration";

/** Scène du document pour le moteur Canvas : primitives de l'export SVG (repère SVG, y retourné), sans les noms de locaux superposés. */
export function scenePlanche(doc: StudioDocument): SceneSvg {
  const svg = exportStudioSvg(doc);
  return lirePrimitivesSvg(locauxSuperposes(doc) ? svg.replace(/<text data-local="[^"]*"[^>]*>[^<]*<\/text>\n?/g, "") : svg);
}

/**
 * Cadre Canvas de la vue de la planche : même placement que la `viewBox` SVG (proportions préservées, centrée), axe y
 * retourné (l'export écrit y SVG = −y du document ; la planche affiche y du document vers le bas).
 */
export function cadrePlanche(c: Cadre, largeur: number, hauteur: number): Cadre2D {
  const echelle = Math.min(largeur / c.w, hauteur / c.h);
  return { echelle, ox: (largeur - c.w * echelle) / 2 - c.x * echelle, oy: (hauteur - c.h * echelle) / 2 - c.y * echelle, sy: -1 };
}

const indexPrimitives = new WeakMap<SceneSvg, IndexSpatial<Primitive2D>>();

function boitePrimitive(p: Primitive2D) {
  switch (p.genre) {
    case "ligne": return boiteRendu([{ x: p.x1, y: p.y1 }, { x: p.x2, y: p.y2 }]);
    case "rect": return boiteRendu([{ x: p.x, y: p.y }, { x: p.x + p.w, y: p.y + p.h }]);
    case "cercle": return boiteRendu([{ x: p.cx - p.r, y: p.cy - p.r }, { x: p.cx + p.r, y: p.cy + p.r }]);
    case "polygone": return boiteRendu(p.points.map(([x, y]) => ({ x, y })));
    case "chemin": {
      // Les points de contrôle bornent une Bézier. Un arc du SVG peut avoir un rayon réajusté.
      if (p.commandes[0]?.c !== "M" || p.commandes.some((c) => c.c === "A")) return boiteRendu([]);
      return boiteRendu(p.commandes.flatMap((c) => {
        if (c.c === "Z") return [];
        if (c.c === "C") return [{ x: c.x1, y: c.y1 }, { x: c.x2, y: c.y2 }, { x: c.x, y: c.y }];
        return [{ x: c.x, y: c.y }];
      }));
    }
    case "texte": return boiteRendu([]);
  }
}

export function primitivesDansCadre(scene: SceneSvg, c: Cadre, largeur: number, hauteur: number): Primitive2D[] {
  const zone = zoneRendu(c, largeur, hauteur);
  if (!zone) return scene.primitives.filter((p) => p.visible);
  let index = indexPrimitives.get(scene);
  if (!index) {
    index = indexSpatial(scene.primitives.filter((p) => p.visible), boitePrimitive);
    indexPrimitives.set(scene, index);
  }
  // La scène provient de l'export SVG dont l'ordonnée est inversée.
  return index.chercher({ min: { x: zone.min.x, y: -zone.max.y }, max: { x: zone.max.x, y: -zone.min.y } });
}

/** Trace la scène dans le cadre de la vue (fond transparent : la planche SVG reste visible dessous). */
export function rendrePlancheCanvas(ctx: Contexte2D & { clearRect?(x: number, y: number, w: number, h: number): void }, scene: SceneSvg, c: Cadre, largeur: number, hauteur: number): number {
  ctx.clearRect?.(0, 0, largeur, hauteur);
  const primitives = primitivesDansCadre(scene, c, largeur, hauteur);
  dessinerCanvas(ctx, { viewBox: scene.viewBox, primitives }, largeur, hauteur, cadrePlanche(c, largeur, hauteur));
  return primitives.length;
}

export interface MoteurPlanche {
  moteur: "svg" | "canvas";
  /** Verdict de la règle quand Canvas a été demandé (null : SVG demandé). */
  verdict: StudioVerdictAcceleration | null;
}

/** Moteur de la planche : Canvas seulement si un rapport est proposé ET que la règle F.1-01 l'autorise ; sinon SVG. */
export function moteurPlanche(rapport: StudioRapportAcceleration | null): MoteurPlanche {
  const demande = rapport ? "canvas" : STUDIO_MOTEURS_PAR_DEFAUT["planche-2d"];
  return studioMoteurEffectif("planche-2d", demande, rapport);
}

/** Texte d'état du moteur de la planche (rôle `status`). */
export function texteMoteurPlanche(m: MoteurPlanche): string {
  if (m.moteur === "canvas") return "Moteur de rendu de la planche : Canvas (rapport de comparaison qualifiant, règle F.1-01)";
  if (!m.verdict) return "Moteur de rendu de la planche : SVG (référence, DEC-08)";
  return `Moteur de rendu de la planche : SVG (référence) — Canvas refusé : ${motifsVerdict(m.verdict)}`;
}
