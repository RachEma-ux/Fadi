import { calqueGabarit, COULEURS_DECOUPE_DEFAUT, EPAISSEUR_TRAIT_DEFAUT } from "./fabrication.js";
import type { ContourDecoupe, Point2 } from "./contours-decoupe.js";
import { ecrivainDxf } from "./dxf-feuilles.js";
import type { ContourStrate, Strate } from "./strates-relief.js";

/**
 * GWS-274, GWS-290 : planches de découpe d'un relief en strates et tracés de fabrication communs aux formats SVG, DXF et
 * 3DM. Pur, sans DOM. Tout est en millimètres, à 1:1 ; une strate occupe un plateau, la suivante le plateau d'à côté.
 *
 * Le trait laser retire de la matière des deux côtés de sa ligne : chaque contour coupé est décalé de la moitié du trait
 * hors de la pièce (décalage calculé par l'appelant), la pièce finie garde donc sa taille. La gravure montre la place de
 * la strate suivante, à sa taille finie ; elle n'est jamais décalée ni coupée.
 */
export type ClasseTrace = "exterieure" | "interieure" | "gravure";
export interface TraceDecoupe { readonly classe: ClasseTrace; readonly points: readonly Point2[]; readonly ferme: boolean; /** 1 pour la strate du bas ; absent pour les contours d'une couche. */ readonly strate?: number }

const enMm = (p: Point2, echelle: number): Point2 => ({ x: p.x * 1000 / echelle, y: p.y * 1000 / echelle });
const aireSignee = (p: readonly Point2[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]!; return s + a.x * b.y - b.x * a.y; }, 0) / 2;

/** Contours finis d'une strate en millimètres, pour le décalage du trait. */
export const contoursStrateMm = (s: Strate, echelle: number): Point2[][] => s.contours.map((c) => c.points.map((p) => enMm(p, echelle)));

/** Contours décalés rendus par le moteur : l'orientation dit l'extérieur (direct) ou le trou (inverse). */
export const classerDecales = (anneaux: readonly (readonly Point2[])[]): ContourStrate[] =>
  anneaux.flatMap((points) => { const a = points.length >= 3 ? aireSignee(points) : 0; return a === 0 ? [] : [{ classe: a > 0 ? "exterieure" as const : "interieure" as const, points }]; });

/**
 * Traits gravés sur une strate : contour fini de la strate suivante, sans les morceaux qui suivent le bord du relief, déjà
 * coupés. Un contour entier reste fermé ; un contour interrompu par le bord devient un ou plusieurs traits ouverts.
 */
export function gravureSuivante(suivante: Strate, echelle: number, empriseM: readonly [number, number]): Pick<TraceDecoupe, "points" | "ferme">[] {
  const [l, h] = empriseM, t = Math.max(l, h) * 1e-9;
  const auBord = (a: Point2, b: Point2) => (["x", "y"] as const).some((c) => [0, c === "x" ? l : h].some((v) => Math.abs(a[c] - v) <= t && Math.abs(b[c] - v) <= t));
  return suivante.contours.flatMap(({ points }): Pick<TraceDecoupe, "points" | "ferme">[] => {
    const n = points.length, coupe = points.findIndex((p, i) => auBord(p, points[(i + 1) % n]!));
    if (coupe < 0) return [{ points: points.map((p) => enMm(p, echelle)), ferme: true }];
    const traits: Point2[][] = [];
    let trait: Point2[] = [];
    for (let k = 1; k <= n; k++) {
      const a = points[(coupe + k) % n]!, b = points[(coupe + k + 1) % n]!;
      if (auBord(a, b)) { if (trait.length) traits.push([...trait, a]); trait = []; } else trait.push(a);
    }
    return traits.map((p) => ({ points: p.map((q) => enMm(q, echelle)), ferme: false }));
  });
}

/** Traits d'une couche : les contours, sans décalage, comme dans l'export SVG et DXF de la couche. */
export const tracesContours = (contours: readonly ContourDecoupe[], echelle: number): TraceDecoupe[] =>
  contours.map((c) => ({ classe: c.classe, ferme: true, points: c.points.map((p) => enMm(p, echelle)) }));

/** Strates posées côte à côte, chacune dans le coin bas de son plateau, à un demi-trait des bords. */
export function tracesStrates(strates: readonly { readonly numero: number; readonly traces: readonly TraceDecoupe[] }[], plateauMm: readonly [number, number], traitMm: number): TraceDecoupe[] {
  return strates.flatMap((s, i) => s.traces.map((t) => ({ ...t, strate: s.numero, points: t.points.map((p) => ({ x: p.x + traitMm / 2 + i * plateauMm[0], y: p.y + traitMm / 2 })) })));
}

const nombre = (v: number): string => { const r = Math.round(v * 1000) / 1000; return Object.is(r, -0) ? "0" : String(r); };
const sansBalise = (t: string) => t.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);
const CLASSES: readonly ClasseTrace[] = ["gravure", "interieure", "exterieure"];
const entete = (nombreDeStrates: number, echelle: number, source: string) => `Relief en strates, ${nombreDeStrates} plateaux côte à côte, 1:1, mm, échelle 1:${echelle}. Source : ${source}`;
const numeros = (traces: readonly TraceDecoupe[]) => [...new Set(traces.map((t) => t.strate ?? 0))];

/** SVG des strates : un groupe par strate, puis par classe ; gravure d'abord, contour extérieur en dernier. */
export function svgStrates(traces: readonly TraceDecoupe[], plateauMm: readonly [number, number], echelle: number, attribution: string): string {
  const [, h] = plateauMm, nums = numeros(traces), l = nums.length * plateauMm[0];
  const L = [`<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${nombre(l)}mm" height="${nombre(h)}mm" viewBox="0 0 ${nombre(l)} ${nombre(h)}">`,
    `<desc>${sansBalise(entete(nums.length, echelle, attribution))}</desc>`];
  for (const n of nums) {
    L.push(`<g id="strate-${n}">`);
    for (const classe of CLASSES) for (const t of traces) if ((t.strate ?? 0) === n && t.classe === classe)
      L.push(`<path data-classe="${classe}" d="M${t.points.map((p) => `${nombre(p.x)} ${nombre(h - p.y)}`).join(" L")}${t.ferme ? " Z" : ""}" fill="none" stroke="${COULEURS_DECOUPE_DEFAUT[classe]}" stroke-width="${nombre(EPAISSEUR_TRAIT_DEFAUT)}"/>`);
    L.push(`</g>`);
  }
  return `${[...L, `</svg>`].join("\n")}\n`;
}

const ACI: Readonly<Record<ClasseTrace, number>> = { exterieure: 1, interieure: 5, gravure: 3 };

/** DXF R2000 des strates, mêmes calques que les gabarits ; l'attribution est un commentaire (code 999) en tête. */
export function dxfStrates(traces: readonly TraceDecoupe[], echelle: number, attribution: string): string {
  const dxf = ecrivainDxf(4);
  for (const t of traces) dxf.polyligne(dxf.calqueLibre(calqueGabarit(t.classe, null), ACI[t.classe], 13), t.points, t.ferme);
  return `999\n${entete(numeros(traces).length, echelle, attribution).replace(/[\r\n]+/g, " ").slice(0, 250)}\n${dxf.ecrire()}`;
}

/** Calques, couleurs et courbes d'un fichier 3DM, prêts pour la bibliothèque qui l'écrit. */
export function calques3dm(traces: readonly TraceDecoupe[]): { readonly nom: string; readonly couleur: { r: number; g: number; b: number; a: number }; readonly courbes: readonly { readonly nom: string; readonly points: readonly Point2[] }[] }[] {
  return (["exterieure", "interieure", "gravure"] as const).flatMap((classe) => {
    const liste = traces.filter((t) => t.classe === classe);
    if (!liste.length) return [];
    const c = COULEURS_DECOUPE_DEFAUT[classe], v = (i: number) => parseInt(c.slice(i, i + 2), 16);
    return [{ nom: calqueGabarit(classe, null), couleur: { r: v(1), g: v(3), b: v(5), a: 255 },
      courbes: liste.map((t) => ({ nom: t.strate ? `Strate ${t.strate}` : "", points: t.ferme ? [...t.points, t.points[0]!] : t.points })) }];
  });
}
