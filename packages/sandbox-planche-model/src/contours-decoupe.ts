import { calqueGabarit, COULEURS_DECOUPE_DEFAUT, EPAISSEUR_TRAIT_DEFAUT } from "./fabrication.js";
import { ecrivainDxf } from "./dxf-feuilles.js";

/**
 * G21-b (22.12.2026) : découpe laser des contours d'une couche du site. Pur, sans DOM : les polygones arrivent en mètres du
 * dessin (déjà découpés par l'emprise du site au serveur), sortent en millimètres à l'échelle 1:N, ramenés à l'origine.
 *
 * Ce qui est mesuré : taille découpée, plus petit côté, bande la plus fine (entre deux contours qui ne se touchent pas, et
 * entre un trou et son bord), contacts entre polygones (traits communs, coupés deux fois, contacts par un point et
 * chevauchements), bords créés
 * par l'emprise du site. Au-delà du budget de mesure, bandes et contacts sont « non évalués » (`null`). Rien n'est réparé,
 * fusionné ni corrigé ; un anneau ouvert ou dégénéré refuse la découpe avec son nombre.
 */
export interface Point2 { readonly x: number; readonly y: number }
export type ClasseContour = "exterieure" | "interieure";
export interface ContourDecoupe { readonly classe: ClasseContour; readonly polygone: number; readonly points: readonly Point2[] }

/** Paires de segments mesurées au plus (bandes fines et contacts) : au-delà, « non évalué ». */
export const BUDGET_PAIRES_DECOUPE = 4_000_000;
/** Tolérance de contact et de bord coupé, en mètres du dessin (arrondi des coordonnées servies, 1e-9 degré ≈ 0,1 mm). */
export const TOLERANCE_CONTACT_M = 1e-3;

export type AnalyseDecoupe =
  | { readonly ok: false; readonly motif: "vide" }
  | { readonly ok: false; readonly motif: "ouverts"; readonly ouverts: number; readonly total: number }
  | {
    readonly ok: true;
    /** Contours en mètres du dessin, ramenés à l'origine (le coin bas-gauche de l'ensemble). */
    readonly contours: readonly ContourDecoupe[];
    readonly empriseM: readonly [number, number];
    readonly exterieurs: number;
    readonly interieurs: number;
    readonly plusPetitCoteM: number;
    /** Bande la plus fine hors contacts ; `null` : non évaluée (budget), `Infinity` : un seul anneau. */
    readonly bandeM: number | null;
    /** Contacts entre polygones, un genre par paire ; `null` : non évalués (budget). */
    readonly contacts: { readonly traitsCommuns: number; readonly ponctuels: number; readonly chevauchements: number } | null;
    /** Segments qui suivent la limite de l'emprise du site : ils ne viennent pas de la couche. */
    readonly bordsCoupes: number;
    /** Portions réellement partagées par deux polygones (coupées deux fois) et segments créés par l'emprise, pour l'aperçu. */
    readonly segmentsCommuns: readonly (readonly [Point2, Point2])[];
    readonly segmentsBords: readonly (readonly [Point2, Point2])[];
  };

const dist2PtSeg = (p: Point2, a: Point2, b: Point2): number => {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
  const t = l === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l));
  const x = a.x + t * dx - p.x, y = a.y + t * dy - p.y;
  return x * x + y * y;
};
const orient = (a: Point2, b: Point2, c: Point2) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
/** Croisement propre (intérieur des deux segments), hors contact par une extrémité. */
const croisement = (a: Point2, b: Point2, c: Point2, d: Point2, eps: number): boolean => {
  const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
  const e1 = eps * Math.hypot(b.x - a.x, b.y - a.y), e2 = eps * Math.hypot(d.x - c.x, d.y - c.y);
  return ((o1 > e1 && o2 < -e1) || (o1 < -e1 && o2 > e1)) && ((o3 > e2 && o4 < -e2) || (o3 < -e2 && o4 > e2));
};
const distSegSeg = (a: Point2, b: Point2, c: Point2, d: Point2): number =>
  croisement(a, b, c, d, 0) ? 0 : Math.sqrt(Math.min(dist2PtSeg(a, c, d), dist2PtSeg(b, c, d), dist2PtSeg(c, a, b), dist2PtSeg(d, a, b)));
/** Point strictement dans un anneau (règle pair-impair), loin de son bord. */
const dedans = (p: Point2, anneau: readonly Point2[], eps: number): boolean => {
  let n = 0;
  for (let i = 0, j = anneau.length - 1; i < anneau.length; j = i++) {
    const a = anneau[i]!, b = anneau[j]!;
    if (dist2PtSeg(p, a, b) <= eps * eps) return false;
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) n++;
  }
  return n % 2 === 1;
};
/** Portion partagée par deux segments superposés (longueur supérieure à `eps`), dans le sens de [a, b] ; sinon `null`. */
const portionCommune = (a: Point2, b: Point2, c: Point2, d: Point2, eps: number): readonly [Point2, Point2] | null => {
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  if (l === 0) return null;
  const ux = (b.x - a.x) / l, uy = (b.y - a.y) / l;
  const tc = (c.x - a.x) * ux + (c.y - a.y) * uy, td = (d.x - a.x) * ux + (d.y - a.y) * uy;
  const t0 = Math.max(0, Math.min(tc, td)), t1 = Math.min(l, Math.max(tc, td));
  if (t1 - t0 <= eps) return null;
  const p = { x: a.x + ux * t0, y: a.y + uy * t0 }, q = { x: a.x + ux * t1, y: a.y + uy * t1 };
  return dist2PtSeg(p, c, d) <= eps * eps && dist2PtSeg(q, c, d) <= eps * eps ? [p, q] : null;
};
const aire = (p: readonly Point2[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]!; return s + a.x * b.y - b.x * a.y; }, 0) / 2;

/**
 * Analyse des polygones (anneaux fermés : premier point = dernier point ; le premier anneau est l'extérieur, les suivants
 * ses trous) et de l'emprise du site (ses quatre coins, en mètres du dessin).
 */
export function analyserDecoupe(polygonesDessin: readonly (readonly (readonly Point2[])[])[], empriseDessin: readonly Point2[],
  budget = BUDGET_PAIRES_DECOUPE): AnalyseDecoupe {
  // Repère de la pièce : le premier côté de l'emprise du site posé sur l'axe X (nord tourné compris), pour que la taille
  // découpée se mesure sur les côtés de l'emprise et non sur une boîte tournée.
  const o = empriseDessin[0], f = empriseDessin[1];
  const angle = o && f ? Math.atan2(f.y - o.y, f.x - o.x) : 0, cos = Math.cos(-angle), sin = Math.sin(-angle);
  const tourner = (p: Point2): Point2 => ({ x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos });
  const polygones = polygonesDessin.map((anneaux) => anneaux.map((a) => a.map(tourner)));
  const emprise = empriseDessin.map(tourner);
  const bruts: { classe: ClasseContour; polygone: number; points: Point2[] }[] = [];
  let ouverts = 0, total = 0;
  polygones.forEach((anneaux, k) => anneaux.forEach((a, i) => {
    total++;
    const f = a[0], l = a[a.length - 1];
    const ferme = a.length >= 4 && f && l && f.x === l.x && f.y === l.y && a.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
    const points = ferme ? a.slice(0, -1) : [];
    if (!ferme || new Set(points.map((p) => `${p.x} ${p.y}`)).size < 3 || Math.abs(aire(points)) === 0) { ouverts++; return; }
    bruts.push({ classe: i === 0 ? "exterieure" : "interieure", polygone: k, points });
  }));
  if (total === 0) return { ok: false, motif: "vide" };
  if (ouverts > 0) return { ok: false, motif: "ouverts", ouverts, total };
  const tous = bruts.flatMap((c) => c.points);
  const [x0, y0, x1, y1] = tous.reduce(([a, b, c, d], p) => [Math.min(a, p.x), Math.min(b, p.y), Math.max(c, p.x), Math.max(d, p.y)],
    [Infinity, Infinity, -Infinity, -Infinity]);
  const vers = (p: Point2): Point2 => ({ x: p.x - x0, y: p.y - y0 });
  const contours: ContourDecoupe[] = bruts.map((c) => ({ ...c, points: c.points.map(vers) }));
  const segs = contours.map((c) => c.points.map((p, i) => [p, c.points[(i + 1) % c.points.length]!] as const));
  const plusPetitCoteM = segs.flat().reduce((m, [a, b]) => Math.min(m, Math.hypot(b.x - a.x, b.y - a.y)), Infinity);
  // Bords créés par l'emprise : les deux extrémités sur le même côté de l'emprise du site.
  const cotes = emprise.map((p, i) => [vers(p), vers(emprise[(i + 1) % emprise.length]!)] as const);
  const eps = TOLERANCE_CONTACT_M;
  const segmentsBords = segs.flat().filter(([a, b]) => cotes.some(([c, d]) => dist2PtSeg(a, c, d) <= eps * eps && dist2PtSeg(b, c, d) <= eps * eps));
  // Bandes fines et contacts : chaque paire de segments d'anneaux différents, triée par boîtes englobantes.
  const n = segs.flat().length;
  let bandeM: number | null = contours.length < 2 ? Infinity : null;
  let contacts: { traitsCommuns: number; ponctuels: number; chevauchements: number } | null = null;
  const segmentsCommuns: (readonly [Point2, Point2])[] = [];
  if (contours.length >= 2 && (n * (n - 1)) / 2 <= budget) {
    let bande = Infinity;
    const enContact = new Map<string, { commun: boolean; chevauche: boolean }>();
    // Côté de la matière le long d'un anneau (1 : à gauche) : deux matières du même côté d'un trait commun se superposent.
    const cote = contours.map((c) => Math.sign(aire(c.points)) * (c.classe === "exterieure" ? 1 : -1));
    /** Plus courte distance entre deux polygones différents ; retenue pour la bande seulement s'ils ne se touchent pas. */
    const paires = new Map<string, number>();
    for (let i = 0; i < contours.length; i++) for (let j = i + 1; j < contours.length; j++) {
      const ci = contours[i]!, cj = contours[j]!, memePolygone = ci.polygone === cj.polygone;
      const cle = `${Math.min(ci.polygone, cj.polygone)}:${Math.max(ci.polygone, cj.polygone)}`;
      for (const [a, b] of segs[i]!) for (const [c, d] of segs[j]!) {
        const dd = distSegSeg(a, b, c, d);
        if (dd > eps || memePolygone) { // un trou qui touche son bord : bande nulle
          if (memePolygone) { if (dd < bande) bande = dd; } else if (dd < (paires.get(cle) ?? Infinity)) paires.set(cle, dd);
          continue;
        }
        const e = enContact.get(cle) ?? { commun: false, chevauche: false };
        const portion = portionCommune(a, b, c, d, eps);
        if (croisement(a, b, c, d, eps)) e.chevauche = true;
        else if (portion) {
          e.commun = true;
          segmentsCommuns.push(portion);
          if (cote[i]! * cote[j]! * ((b.x - a.x) * (d.x - c.x) + (b.y - a.y) * (d.y - c.y)) > 0) e.chevauche = true;
        }
        enContact.set(cle, e);
      }
    }
    // Un sommet d'un polygone strictement dans la matière d'un autre (hors de ses trous) : chevauchement, même sans croisement.
    const exterieurs = contours.filter((c) => c.classe === "exterieure");
    const trous = contours.filter((c) => c.classe === "interieure");
    const dansMatiere = (p: Point2, b: ContourDecoupe) => dedans(p, b.points, eps) && !trous.some((t) => t.polygone === b.polygone
      && (dedans(p, t.points, eps) || t.points.some((q, k) => dist2PtSeg(p, q, t.points[(k + 1) % t.points.length]!) <= eps * eps)));
    for (let i = 0; i < exterieurs.length; i++) for (let j = 0; j < exterieurs.length; j++) {
      const a = exterieurs[i]!, b = exterieurs[j]!;
      if (a.polygone === b.polygone || !a.points.some((p) => dansMatiere(p, b))) continue;
      const cle = `${Math.min(a.polygone, b.polygone)}:${Math.max(a.polygone, b.polygone)}`;
      enContact.set(cle, { ...(enContact.get(cle) ?? { commun: false }), chevauche: true });
    }
    for (const [cle, dd] of paires) if (!enContact.has(cle) && dd < bande) bande = dd;
    bandeM = bande;
    const liste = [...enContact.values()];
    contacts = { traitsCommuns: liste.filter((e) => e.commun && !e.chevauche).length,
      ponctuels: liste.filter((e) => !e.commun && !e.chevauche).length, chevauchements: liste.filter((e) => e.chevauche).length };
  }
  return {
    ok: true, contours, empriseM: [x1 - x0, y1 - y0],
    exterieurs: contours.filter((c) => c.classe === "exterieure").length, interieurs: contours.filter((c) => c.classe === "interieure").length,
    plusPetitCoteM, bandeM, contacts, bordsCoupes: segmentsBords.length, segmentsCommuns, segmentsBords,
  };
}

/** Taille découpée en mm à l'échelle 1:N. */
export const tailleDecoupeMm = (empriseM: readonly [number, number], echelle: number): [number, number] =>
  [empriseM[0] * 1000 / echelle, empriseM[1] * 1000 / echelle];

/** Plus petite échelle 1:N entière qui tient sur le plateau ; proposée, jamais appliquée. */
export const echelleProposeeDecoupe = (empriseM: readonly [number, number], plateauMm: readonly [number, number]): number =>
  Math.ceil(Math.max(1, empriseM[0] * 1000 / plateauMm[0], empriseM[1] * 1000 / plateauMm[1]));

const nombre = (v: number): string => { const r = Math.round(v * 1000) / 1000; return Object.is(r, -0) ? "0" : String(r); };
const sansBalise = (t: string) => t.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);
const enMm = (contours: readonly ContourDecoupe[], echelle: number) =>
  contours.map((c) => ({ ...c, points: c.points.map((p) => ({ x: p.x * 1000 / echelle, y: p.y * 1000 / echelle })) }));

/**
 * SVG à 1:1 en mm, ramené à l'origine, calques et couleurs F22 (extérieur, intérieur). L'attribution de la source est
 * écrite dans `<desc>` ; ni nom de site ni coordonnée absolue.
 */
export function svgContours(contours: readonly ContourDecoupe[], echelle: number, attribution: string): string {
  const mm = enMm(contours, echelle);
  const [l, h] = mm.reduce(([a, b], c) => c.points.reduce(([x, y], p) => [Math.max(x, p.x), Math.max(y, p.y)], [a, b]), [0, 0]);
  const L = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${nombre(l)}mm" height="${nombre(h)}mm" viewBox="0 0 ${nombre(l)} ${nombre(h)}">`,
    `<desc>Contours de découpe, 1:1, unités : millimètres, échelle 1:${echelle}. Source : ${sansBalise(attribution)}</desc>`,
  ];
  for (const classe of ["exterieure", "interieure"] as const) {
    const liste = mm.filter((c) => c.classe === classe);
    if (!liste.length) continue;
    L.push(`<g id="${classe}" data-classe="${classe}">`);
    for (const c of liste) L.push(`<path d="M${c.points.map((p) => `${nombre(p.x)} ${nombre(h - p.y)}`).join(" L")} Z" fill="none" stroke="${COULEURS_DECOUPE_DEFAUT[classe]}" stroke-width="${nombre(EPAISSEUR_TRAIT_DEFAUT)}"/>`);
    L.push(`</g>`);
  }
  L.push(`</svg>`);
  return `${L.join("\n")}\n`;
}

/** DXF R2000 à 1:1 en mm, calques F22 ; l'attribution est un commentaire (code 999) en tête du fichier. */
export function dxfContours(contours: readonly ContourDecoupe[], echelle: number, attribution: string): string {
  const dxf = ecrivainDxf(4);
  for (const c of enMm(contours, echelle)) dxf.polyligne(dxf.calqueLibre(calqueGabarit(c.classe, null), c.classe === "exterieure" ? 1 : 5, 13), c.points, true);
  const ligne = (t: string) => t.replace(/[\r\n]+/g, " ").slice(0, 250);
  return `999\n${ligne(`Contours de découpe, 1:1, mm, échelle 1:${echelle}. Source : ${attribution}`)}\n${dxf.ecrire()}`;
}
