import { studioRingSimple, studioSignedArea } from "../courbes.js";
import type { StudioPoint } from "../noyau/types.js";
import { array, fail, finite, point, record } from "../noyau/validation.js";
import type { StudioSection } from "./types.js";

/**
 * Section d'un poteau ou d'une poutre (STW-1097) : **ronde**, **en I** ou **à contour saisi**. Absente, la section est le
 * rectangle largeur × profondeur (poteau) ou largeur × hauteur (poutre), comme avant ce lot. Les deux dimensions de
 * l'élément restent l'encombrement de sa section : une section ne le dépasse ni ne le laisse vide.
 *
 * Repère de la section : x selon la largeur, y selon la profondeur (poteau) ou vers le haut (poutre, vue depuis le début
 * de son axe, x vers la droite). Le milieu de l'encombrement est au point de pose. Aucun catalogue, aucune valeur par
 * défaut, aucune constante normative : tout est saisi. Pur : ni React, ni DOM.
 */
export const STUDIO_LIMITES_SECTION = Object.freeze({
  sommets: 256,
  /** Écart entre deux bords sous lequel un contour est refusé (m) : borne technique, pas une épaisseur minimale de calcul. */
  finesse: 1e-4,
  /** Côtés du polygone qui représente un rond dans le plan, la vue 3D et les échanges sans arc. */
  cotesRond: 64,
} as const);

const distance = (p: StudioPoint, a: StudioPoint, b: StudioPoint): number => {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};

/** Motif de refus d'un contour de section, ou null s'il est admis : phrase montrée telle quelle à côté de la saisie. */
export function motifContourSection(points: readonly StudioPoint[]): string | null {
  const n = points.length, fin = STUDIO_LIMITES_SECTION.finesse;
  if (n < 3) return "Contour refusé : trois points au moins sont nécessaires.";
  if (n > STUDIO_LIMITES_SECTION.sommets) return `Contour refusé : ${STUDIO_LIMITES_SECTION.sommets} points au plus.`;
  const TROP_FIN = "Contour refusé : trop fin, deux bords sont à moins de 0,1 mm l’un de l’autre.";
  if (points.every((p) => distance(p, points[0]!, points.reduce((a, b) => (Math.hypot(b.x - points[0]!.x, b.y - points[0]!.y) > Math.hypot(a.x - points[0]!.x, a.y - points[0]!.y) ? b : a))) < fin)) return TROP_FIN;
  if (points.some((p, i) => Math.hypot(p.x - points[(i + 1) % n]!.x, p.y - points[(i + 1) % n]!.y) < 1e-9)) return "Contour refusé : deux points qui se suivent sont confondus. Ne répétez pas le premier point à la fin.";
  if (!studioRingSimple(points)) return "Contour refusé : deux côtés se croisent ou se touchent. Revoyez l’ordre des points.";
  // Contour simple : l'écart entre deux côtés est atteint à un sommet.
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (j !== i && (j + 1) % n !== i && distance(points[i]!, points[j]!, points[(j + 1) % n]!) < fin) return TROP_FIN;
  return null;
}

/** Motif de refus d'une section en I, ou null : âme moins large que les ailes, ailes qui laissent une âme. */
export function motifSectionI(largeur: number, hauteur: number, ame: number, aile: number): string | null {
  if (ame >= largeur) return "Section en I refusée : l’âme doit être moins épaisse que la largeur des ailes.";
  if (2 * aile >= hauteur) return "Section en I refusée : les deux ailes occupent toute la hauteur de la section.";
  return null;
}

/** Encombrement d'un contour de section (m) : largeur et profondeur (ou hauteur) de l'élément qui le porte. */
export function encombrementSection(points: readonly StudioPoint[]): { largeur: number; hauteur: number } {
  const x = points.map((p) => p.x), y = points.map((p) => p.y);
  return { largeur: Math.max(...x) - Math.min(...x), hauteur: Math.max(...y) - Math.min(...y) };
}

const BORNE = 1e6;
function epaisseur(value: unknown, path: string): number {
  const v = finite(value, path);
  if (v <= 0 || v > BORNE) fail(path, "épaisseur strictement positive attendue (1 000 000 m au plus)");
  return v;
}
const proche = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/** Section facultative d'un élément, contrôlée avec ses deux dimensions d'encombrement. */
export function sectionRef(o: Record<string, unknown>, largeur: number, hauteur: number, chemin: string): { section?: StudioSection } {
  if (!Object.hasOwn(o, "section")) return {};
  const path = `${chemin}.section`, type = (o.section as { type?: unknown } | null | undefined)?.type;
  if (type === "round") {
    record(o.section, ["type"], path);
    if (largeur !== hauteur) fail(path, "section ronde : les deux dimensions de l'élément sont son diamètre et doivent être égales");
    return { section: { type } };
  }
  if (type === "i") {
    const s = record(o.section, ["type", "web", "flange"], path);
    const web = epaisseur(s.web, `${path}.web`), flange = epaisseur(s.flange, `${path}.flange`), motif = motifSectionI(largeur, hauteur, web, flange);
    if (motif) fail(path, motif);
    return { section: { type, web, flange } };
  }
  if (type === "contour") {
    const s = record(o.section, ["type", "points"], path), points = array(s.points, `${path}.points`);
    if (points.length > STUDIO_LIMITES_SECTION.sommets) fail(`${path}.points`, `${STUDIO_LIMITES_SECTION.sommets} points au plus`);
    const lus = points.map((p, i) => point(p, `${path}.points[${i}]`));
    if (lus.some((p) => Math.abs(p.x) > BORNE || Math.abs(p.y) > BORNE)) fail(`${path}.points`, "coordonnée de 1 000 000 m au plus en valeur absolue");
    const motif = motifContourSection(lus);
    if (motif) fail(`${path}.points`, motif);
    const e = encombrementSection(lus);
    if (!proche(e.largeur, largeur) || !proche(e.hauteur, hauteur)) fail(path, "les deux dimensions de l'élément doivent être l'encombrement du contour de sa section");
    return { section: { type, points: lus } };
  }
  return fail(`${path}.type`, "section « round », « i » ou « contour » attendue");
}

/**
 * Contour d'une section non rectangulaire, sens trigonométrique, centré sur le milieu de son encombrement. Un rond est
 * un polygone inscrit de `cotesRond` côtés (dessin seulement : son aire et son profil IFC restent exacts).
 */
export function contourSectionStructure(s: StudioSection, largeur: number, hauteur: number): StudioPoint[] {
  if (s.type === "round") return Array.from({ length: STUDIO_LIMITES_SECTION.cotesRond }, (_, i) => {
    const a = (2 * Math.PI * i) / STUDIO_LIMITES_SECTION.cotesRond;
    return { x: (largeur / 2) * Math.cos(a), y: (largeur / 2) * Math.sin(a) };
  });
  if (s.type === "i") {
    const l = largeur / 2, h = hauteur / 2, a = s.web / 2, y = h - s.flange;
    return [[-l, -h], [l, -h], [l, -y], [a, -y], [a, y], [l, y], [l, h], [-l, h], [-l, y], [-a, y], [-a, -y], [-l, -y]].map(([px, py]) => ({ x: px!, y: py! }));
  }
  const x0 = Math.min(...s.points.map((p) => p.x)), y0 = Math.min(...s.points.map((p) => p.y));
  const c = s.points.map((p) => ({ x: p.x - x0 - largeur / 2, y: p.y - y0 - hauteur / 2 }));
  return studioSignedArea(c) < 0 ? c.reverse() : c;
}

/** Aire exacte d'une section (m²) ; rectangle sans `section`. */
export function aireSection(s: StudioSection | undefined, largeur: number, hauteur: number): number {
  if (!s) return largeur * hauteur;
  if (s.type === "round") return (Math.PI * largeur * largeur) / 4;
  if (s.type === "i") return 2 * largeur * s.flange + (hauteur - 2 * s.flange) * s.web;
  return Math.abs(studioSignedArea(s.points));
}

/**
 * Dimensions et section après une similitude : `kx` selon la largeur, `ky` selon la profondeur ou la hauteur. Une
 * symétrie en plan renverse l'axe du repère de section qui n'est pas porté par l'élément (`miroir`).
 */
export function transformerSection(s: StudioSection, largeur: number, hauteur: number, kx: number, ky: number, miroir: "x" | "y" | null): { largeur: number; hauteur: number; section: StudioSection } {
  // Un rond reste rond : l'échelle en plan seule d'une poutre allonge son axe et garde son diamètre.
  if (s.type === "round") return { largeur: largeur * ky, hauteur: hauteur * ky, section: s };
  if (s.type === "i") return { largeur: largeur * kx, hauteur: hauteur * ky, section: { ...s, web: s.web * kx, flange: s.flange * ky } };
  const net = (v: number) => (Object.is(v, -0) ? 0 : v);
  const points = s.points.map((p) => ({ x: net(p.x * (miroir === "x" ? -kx : kx)), y: net(p.y * (miroir === "y" ? -ky : ky)) }));
  if (miroir) points.reverse();
  const e = encombrementSection(points);
  return { ...e, section: { type: "contour", points } };
}
