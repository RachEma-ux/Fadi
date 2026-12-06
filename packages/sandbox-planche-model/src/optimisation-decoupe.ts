/**
 * Optimisation de la découpe des panneaux (famille F08, lot 2 ; maquettes `f08-lot2a-plan-de-coupe.png` et
 * `f08-lot2b-porte-et-pdf.png`). Pur : ni React, ni DOM.
 *
 * Les pièces du débit des panneaux (lot 1) sont placées sur le **format brut** de leur matière, saisi par l'utilisateur,
 * en découpe **guillotine** par bandes : une bande court sur toute la longueur du format (refente), les pièces y sont
 * tronçonnées l'une après l'autre, une pièce moins large que sa bande est affleurée. Le **trait de scie** est saisi ; il
 * est retiré entre deux pièces et entre deux bandes. Le **fil du format** suit sa longueur : une pièce au fil verrouillé
 * garde son fil le long de celui du format, une pièce au fil libre peut tourner d'un quart de tour. Heuristique
 * « première bande qui convient », pièces triées de la plus large à la plus étroite, puis rangées dans leur bande de la
 * plus longue à la plus courte : même entrée, même plan.
 *
 * Rien n'est supposé : sans trait de scie, sans format brut, ou pour une pièce mise à l'échelle, le résultat est « non
 * évalué » et rien n'est placé. Aucun prix, aucune chute réutilisée.
 */
import type { Id, Modele } from "./geometrie-libre.js";
import type { LignePanneau } from "./debit-panneaux.js";

const TOL = 1e-9;
/** Plafond de pièces d'un calcul (annoncé dans l'interface) : au-delà, rien n'est placé. */
export const PIECES_DECOUPE_MAX = 2000;

/** Une pièce à découper : une occurrence d'une ligne du débit des panneaux. */
export interface PieceDecoupe {
  readonly repere: string | null;
  readonly designation: string;
  /** Cote de débit le long du fil de la pièce (m) — la longueur si le fil suit la longueur, sinon la largeur. */
  readonly alongFil: number;
  /** Cote de débit en travers du fil de la pièce (m). */
  readonly traversFil: number;
  /** Fil libre : la pièce peut tourner d'un quart de tour sur le format. */
  readonly rotation: boolean;
  /** Indice de la ligne du débit d'où vient la pièce. */
  readonly ligne: number;
}

/** Pièce posée sur un format (m, repère du format : x le long de sa longueur et de son fil, y le long de sa largeur). */
export interface PiecePlacee {
  readonly piece: PieceDecoupe;
  readonly x: number;
  readonly y: number;
  /** Étendue le long de x et le long de y. */
  readonly dx: number;
  readonly dy: number;
  /** La pièce a tourné : son fil est en travers de celui du format (fil libre seulement). */
  readonly tournee: boolean;
}

export type GenreCoupe = "refente" | "tronconnage" | "affleurage";

/** Coupe numérotée dans l'ordre d'exécution (m, repère du format). */
export interface CoupeFormat {
  readonly numero: number;
  readonly genre: GenreCoupe;
  readonly a: { readonly x: number; readonly y: number };
  readonly b: { readonly x: number; readonly y: number };
}

export interface FormatDecoupe {
  readonly pieces: readonly PiecePlacee[];
  readonly coupes: readonly CoupeFormat[];
  /** Surface du format moins les surfaces de débit placées (m²). */
  readonly chute: number;
}

export type MotifNonEvalue = "sans-format" | "sans-trait" | "echelle" | "plafond";

export interface DecoupeMatiere {
  readonly materiau: Id | null;
  /** Format brut saisi (m), ou `null`. */
  readonly format: { readonly longueur: number; readonly largeur: number } | null;
  /** `null` : la matière est évaluée ; sinon, rien n'est placé et le motif dit pourquoi. */
  readonly nonEvalue: MotifNonEvalue | null;
  readonly formats: readonly FormatDecoupe[];
  readonly pieces: number;
  /** Pièces plus grandes que le format dans tous les sens permis. */
  readonly tropGrandes: readonly PieceDecoupe[];
  /** Chute totale (m²) et taux (0 à 1) ; `null` si non évaluée. */
  readonly chute: number | null;
  readonly tauxChute: number | null;
}

/** Repère propre d'une occurrence, retrouvée par son chemin depuis la racine (imbrications comprises). */
function repereDuChemin(m: Modele, chemin: readonly Id[]): string | null {
  let c = m.racine;
  for (let k = 0; k < chemin.length; k++) {
    const occ = c.occurrences[chemin[k]!];
    if (!occ) return null;
    if (k === chemin.length - 1) return occ.repere ?? null;
    const d = m.definitions[occ.definition];
    if (!d) return null;
    c = d.contenu;
  }
  return null;
}

/** Pièces d'une ligne du débit des panneaux, une par occurrence, chacune avec son propre repère. */
function piecesDeLigne(m: Modele, l: LignePanneau, i: number): PieceDecoupe[] {
  const alongFil = l.fil === "longueur" ? l.debit.longueur : l.debit.largeur;
  const traversFil = l.fil === "longueur" ? l.debit.largeur : l.debit.longueur;
  return l.chemins.map((ch) => ({ repere: repereDuChemin(m, ch), designation: l.designation, alongFil, traversFil, rotation: !l.filVerrouille, ligne: i }));
}

interface Bande {
  readonly y: number;
  readonly h: number;
  x: number;
  readonly pieces: PiecePlacee[];
}

/** Orientations permises d'une pièce : [étendue x, étendue y, tournée], la plus étroite en y d'abord. */
function orientations(p: PieceDecoupe): [number, number, boolean][] {
  const o: [number, number, boolean][] = [[p.alongFil, p.traversFil, false]];
  if (p.rotation && Math.abs(p.alongFil - p.traversFil) > TOL) o.push([p.traversFil, p.alongFil, true]);
  return o.sort((a, b) => a[1] - b[1]);
}

/** Place les pièces d'une matière sur des formats identiques (guillotine par bandes, première bande qui convient). */
export function placerSurFormats(pieces: readonly PieceDecoupe[], format: { readonly longueur: number; readonly largeur: number }, trait: number): { formats: FormatDecoupe[]; tropGrandes: PieceDecoupe[] } {
  const L = format.longueur;
  const W = format.largeur;
  const tropGrandes: PieceDecoupe[] = [];
  const ok: { p: PieceDecoupe; o: [number, number, boolean][] }[] = [];
  for (const p of pieces) {
    const o = orientations(p).filter(([dx, dy]) => dx <= L + TOL && dy <= W + TOL);
    if (o.length) ok.push({ p, o });
    else tropGrandes.push(p);
  }
  // Tri stable : la plus large (en y, meilleure orientation) d'abord, puis la plus longue, puis le repère.
  ok.sort((a, b) => b.o[0]![1] - a.o[0]![1] || b.o[0]![0] - a.o[0]![0] || (a.p.repere ?? "").localeCompare(b.p.repere ?? "", "fr", { numeric: true }) || a.p.ligne - b.p.ligne);
  const feuilles: { bandes: Bande[]; y: number }[] = [];
  for (const { p, o } of ok) {
    let pose = false;
    // Première bande existante où la pièce entre (dans une orientation permise).
    for (const f of feuilles) {
      for (const b of f.bandes)
        for (const [dx, dy, t] of o) {
          if (pose) break;
          const x = b.x === 0 ? 0 : b.x + trait;
          if (dy <= b.h + TOL && x + dx <= L + TOL) {
            b.pieces.push({ piece: p, x, y: b.y, dx, dy, tournee: t });
            b.x = x + dx;
            pose = true;
          }
        }
      if (pose) break;
    }
    if (pose) continue;
    // Sinon, une nouvelle bande sur le premier format qui a la place, ou un nouveau format.
    const [dx, dy, t] = o[0]!;
    let f = feuilles.find((g) => (g.y === 0 ? 0 : g.y + trait) + dy <= W + TOL);
    if (!f) {
      f = { bandes: [], y: 0 };
      feuilles.push(f);
    }
    const y = f.y === 0 && f.bandes.length === 0 ? 0 : f.y + trait;
    f.bandes.push({ y, h: dy, x: dx, pieces: [{ piece: p, x: 0, y, dx, dy, tournee: t }] });
    f.y = y + dy;
  }
  // Dans chaque bande, les pièces sont rangées de la plus longue à la plus courte (ordre de tronçonnage lisible).
  for (const f of feuilles)
    for (const b of f.bandes) {
      const triees = [...b.pieces].sort((u, v) => v.dx - u.dx || (u.piece.repere ?? "").localeCompare(v.piece.repere ?? "", "fr", { numeric: true }) || u.piece.ligne - v.piece.ligne);
      let x = 0;
      b.pieces.length = 0;
      for (const q of triees) {
        b.pieces.push({ ...q, x });
        x += q.dx + trait;
      }
    }
  const formats = feuilles.map((f) => {
    const coupes: CoupeFormat[] = [];
    const ajouter = (genre: GenreCoupe, a: { x: number; y: number }, b: { x: number; y: number }) => coupes.push({ numero: coupes.length + 1, genre, a, b });
    for (const b of f.bandes) {
      // Refente : bord haut de la bande, de bord à bord du format (s'il reste du format au-delà).
      if (b.y + b.h < W - TOL) ajouter("refente", { x: 0, y: b.y + b.h }, { x: L, y: b.y + b.h });
      for (const q of b.pieces) {
        if (q.x + q.dx < L - TOL) ajouter("tronconnage", { x: q.x + q.dx, y: b.y }, { x: q.x + q.dx, y: b.y + b.h });
      }
      for (const q of b.pieces) {
        if (q.dy < b.h - TOL) ajouter("affleurage", { x: q.x, y: b.y + q.dy }, { x: q.x + q.dx, y: b.y + q.dy });
      }
    }
    const pieces = f.bandes.flatMap((b) => b.pieces);
    return { pieces, coupes, chute: L * W - pieces.reduce((s, q) => s + q.dx * q.dy, 0) };
  });
  return { formats, tropGrandes };
}

/**
 * Découpe de chaque matière des lignes données. `trait` : trait de scie saisi (m), `null` si non saisi (rien n'est placé).
 * Les lignes mises à l'échelle rendent leur matière « non évaluée ».
 */
export function optimiserDecoupe(m: Modele, lignes: readonly LignePanneau[], trait: number | null): DecoupeMatiere[] {
  const mats = m.annotations?.materiaux ?? {};
  const parMatiere = new Map<string, { materiau: Id | null; lignes: { l: LignePanneau; i: number }[] }>();
  lignes.forEach((l, i) => {
    const k = l.materiau ?? "";
    const g = parMatiere.get(k) ?? { materiau: l.materiau, lignes: [] };
    g.lignes.push({ l, i });
    parMatiere.set(k, g);
  });
  const total = lignes.reduce((s, l) => s + l.nombre, 0);
  return [...parMatiere.values()].map(({ materiau, lignes: ls }) => {
    const format = materiau ? (mats[materiau]?.format ?? null) : null;
    const pieces = ls.flatMap(({ l, i }) => piecesDeLigne(m, l, i));
    const vide = (nonEvalue: MotifNonEvalue): DecoupeMatiere => ({ materiau, format, nonEvalue, formats: [], pieces: pieces.length, tropGrandes: [], chute: null, tauxChute: null });
    if (!format) return vide("sans-format");
    if (trait === null || !Number.isFinite(trait) || trait < 0) return vide("sans-trait");
    if (ls.some(({ l }) => l.miseAEchelle)) return vide("echelle");
    if (total > PIECES_DECOUPE_MAX) return vide("plafond");
    const r = placerSurFormats(pieces, format, trait);
    const chute = r.formats.reduce((s, f) => s + f.chute, 0);
    const surface = r.formats.length * format.longueur * format.largeur;
    return { materiau, format, nonEvalue: null, formats: r.formats, pieces: pieces.length, tropGrandes: r.tropGrandes, chute, tauxChute: surface > 0 ? chute / surface : null };
  });
}

/** Pièces d'un format groupées par repère et cotes placées, dans l'ordre de placement (« P1 600 × 399,2 · 2 »). */
export function groupesPiecesFormat(f: FormatDecoupe): { readonly piece: PieceDecoupe; readonly dx: number; readonly dy: number; readonly nombre: number }[] {
  const g: { piece: PieceDecoupe; dx: number; dy: number; nombre: number }[] = [];
  const cle = (q: PiecePlacee) => JSON.stringify([q.piece.repere ?? q.piece.designation, q.piece.ligne, Math.round(q.dx * 1e5), Math.round(q.dy * 1e5)]);
  const index = new Map<string, number>();
  for (const q of f.pieces) {
    const k = cle(q);
    const i = index.get(k);
    if (i === undefined) {
      index.set(k, g.length);
      g.push({ piece: q.piece, dx: q.dx, dy: q.dy, nombre: 1 });
    } else g[i]!.nombre++;
  }
  return g;
}

/** Suites de coupes consécutives du même genre (« 2 à 5 tronçonnages »), dans l'ordre des numéros. */
export function suitesCoupes(coupes: readonly CoupeFormat[]): { readonly de: number; readonly a: number; readonly genre: GenreCoupe }[] {
  const r: { de: number; a: number; genre: GenreCoupe }[] = [];
  for (const c of coupes) {
    const der = r[r.length - 1];
    if (der && der.genre === c.genre && der.a === c.numero - 1) der.a = c.numero;
    else r.push({ de: c.numero, a: c.numero, genre: c.genre });
  }
  return r;
}

// ————————————————————————————————————————————————————————————— Plans de coupe en PDF (maquette 2b)

/** Textes des plans de coupe, fournis par l'interface (bilingue) ; les noms de matières et de pièces sont des données. */
export interface LibellesPlanDecoupe {
  readonly titre: (format: number, formats: number) => string;
  readonly matiere: string;
  readonly formatSaisi: string;
  readonly traitSaisi: string;
  readonly pieces: string;
  readonly coupes: string;
  readonly chute: string;
  readonly filDuFormat: string;
  /** Une suite de coupes : « 1 refente », « 2 à 5 tronçonnages ». */
  readonly suiteCoupes: (de: number, a: number, genre: GenreCoupe) => string;
  readonly projet: string;
  readonly pied: string;
  readonly separateur: "." | ",";
}

const A4 = { largeur: 297, hauteur: 210 } as const;
/** Ligne de base du pied du cartouche (nom du projet), en mm depuis le haut de la page. */
const PIED_Y = 192;

/**
 * Lignes du cartouche pour les pièces et les coupes, dans un budget commun : tout si cela tient ; sinon chaque liste
 * reçoit au moins deux lignes (une ligne et « + n »), le reste partagé, ce qu'une liste n'utilise pas allant à l'autre.
 */
export function repartirLignes(pieces: number, coupes: number, budget: number): [number, number] {
  if (pieces + coupes <= budget) return [pieces, coupes];
  const b = Math.max(budget, 4);
  const moitie = Math.floor(b / 2);
  if (pieces <= moitie) return [pieces, b - pieces];
  if (coupes <= b - moitie) return [b - coupes, coupes];
  return [moitie, b - moitie];
}

/**
 * Pages A4 paysage, une par format placé : plan à l'échelle de la page (pièces repérées et cotées, coupes
 * numérotées, fil du format), cartouche à droite (matière, format et trait de scie saisis, pièces, coupes, chute).
 */
export function pagesPlansDecoupe(decoupes: readonly DecoupeMatiere[], trait: number, nomMatiere: (id: Id | null) => string, l: LibellesPlanDecoupe): import("./feuilles.js").CompositionFeuille[] {
  type Prim = import("./feuilles.js").PrimitiveFeuille;
  const mm = (x: number) => (Math.round(x * 10000) / 10).toFixed(1).replace(".", l.separateur);
  const pages: import("./feuilles.js").CompositionFeuille[] = [];
  for (const d of decoupes) {
    if (d.nonEvalue !== null || !d.format) continue;
    const F = d.format;
    d.formats.forEach((f, i) => {
      const prims: Prim[] = [];
      const cadre = { x: 10, y: 10, w: 277, h: 190 };
      prims.push({ genre: "cadre", x: cadre.x, y: cadre.y, largeur: cadre.w, hauteur: cadre.h, epaisseur: 0.35 });
      const xc = 222;
      prims.push({ genre: "trait", a: { x: xc, y: cadre.y }, b: { x: xc, y: cadre.y + cadre.h }, epaisseur: 0.35 });
      prims.push({ genre: "texte", x: 16, y: 19, taille: 4, texte: l.titre(i + 1, d.formats.length), gras: true });
      // Plan : échelle de la page, origine du format en bas à gauche (maquette 2b : bande du bas, fil en haut).
      const zone = { x: 16, y: 28, w: 200, h: 165 };
      const k = Math.min(zone.w / F.longueur, zone.h / F.largeur);
      const P = (x: number, y: number) => ({ x: zone.x + x * k, y: zone.y + (F.largeur - y) * k });
      const rect = (x: number, y: number, dx: number, dy: number) => [P(x, y), P(x + dx, y), P(x + dx, y + dy), P(x, y + dy)];
      prims.push({ genre: "cadre", x: zone.x, y: zone.y, largeur: F.longueur * k, hauteur: F.largeur * k, epaisseur: 0.5 });
      for (const q of f.pieces) {
        const r = rect(q.x, q.y, q.dx, q.dy);
        for (let j = 0; j < 4; j++) prims.push({ genre: "trait", a: r[j]!, b: r[(j + 1) % 4]!, epaisseur: 0.35 });
        const c = P(q.x + q.dx / 2, q.y + q.dy / 2);
        prims.push({ genre: "texte", x: c.x, y: c.y - 0.5, taille: 3, texte: q.piece.repere ?? q.piece.designation, gras: true, ancre: "milieu" });
        prims.push({ genre: "texte", x: c.x, y: c.y + 3.5, taille: 2.2, texte: `${mm(q.dx)} × ${mm(q.dy)}`, ancre: "milieu" });
      }
      for (const c of f.coupes) {
        const a = P(c.a.x, c.a.y);
        const b = P(c.b.x, c.b.y);
        prims.push({ genre: "trait", a, b, epaisseur: 0.5, couleur: [0.75, 0.22, 0.17] });
        prims.push({ genre: "texte", x: (a.x + b.x) / 2 + 1, y: (a.y + b.y) / 2 - 1, taille: 2.5, texte: String(c.numero), gras: true });
      }
      prims.push({ genre: "trait", a: P(F.longueur * 0.03, F.largeur * 0.95), b: P(F.longueur * 0.2, F.largeur * 0.95), epaisseur: 0.25, tirets: [2, 1.5] });
      prims.push({ genre: "texte", x: P(F.longueur * 0.21, 0).x, y: P(0, F.largeur * 0.95).y + 1, taille: 2.5, texte: l.filDuFormat });
      // Cartouche.
      let y = 18;
      const ligne = (t: string, o: { gras?: boolean; gris?: boolean; taille?: number } = {}) => {
        prims.push({ genre: "texte", x: xc + 3, y, taille: o.taille ?? 2.8, texte: t, ...(o.gras ? { gras: true } : {}), ...(o.gris ? { gris: true } : {}) });
        y += (o.taille ?? 2.8) + 1.6;
      };
      ligne(l.matiere, { gris: true, taille: 2.4 });
      ligne(nomMatiere(d.materiau), { gras: true });
      y += 2;
      ligne(l.formatSaisi, { gris: true, taille: 2.4 });
      ligne(`${mm(F.longueur)} × ${mm(F.largeur)} mm`, { gras: true });
      y += 2;
      ligne(l.traitSaisi, { gris: true, taille: 2.4 });
      ligne(`${mm(trait)} mm`, { gras: true });
      y += 2;
      // Budget vertical commun aux pièces et aux coupes (revue Codex de #697) : le cartouche s'arrête au-dessus du pied.
      const groupes = groupesPiecesFormat(f);
      const suites = suitesCoupes(f.coupes);
      const PAS = 2.5 + 1.6;
      const fixe = 2.4 + 1.6 + (2 + 2.4 + 1.6) + (2 + 2.4 + 1.6) + (2.8 + 1.6);
      const [nP, nC] = repartirLignes(groupes.length, suites.length, Math.floor((PIED_Y - 3 - y - fixe) / PAS));
      ligne(l.pieces, { gris: true, taille: 2.4 });
      const pieces = nP < groupes.length ? groupes.slice(0, nP - 1) : groupes;
      for (const g of pieces) ligne(`${g.piece.repere ?? g.piece.designation} ${mm(g.dx)} × ${mm(g.dy)}${g.nombre > 1 ? ` · ${g.nombre}` : ""}`, { taille: 2.5 });
      if (pieces.length < groupes.length) ligne(`+ ${groupes.length - pieces.length}`, { taille: 2.5 });
      y += 2;
      ligne(l.coupes, { gris: true, taille: 2.4 });
      const coupes = nC < suites.length ? suites.slice(0, nC - 1) : suites;
      for (const c of coupes) ligne(l.suiteCoupes(c.de, c.a, c.genre), { taille: 2.5 });
      if (coupes.length < suites.length) ligne(`+ ${suites.length - coupes.length}`, { taille: 2.5 });
      y += 2;
      ligne(l.chute, { gris: true, taille: 2.4 });
      ligne(`${Math.round((f.chute / (F.longueur * F.largeur)) * 100)} % · ${(Math.round(f.chute * 100) / 100).toFixed(2).replace(".", l.separateur)} m²`, { gras: true });
      prims.push({ genre: "texte", x: xc + 3, y: PIED_Y, taille: 2.4, texte: l.projet, gris: true });
      prims.push({ genre: "texte", x: xc + 3, y: 196.5, taille: 2.2, texte: l.pied, gris: true });
      pages.push({ largeur: A4.largeur, hauteur: A4.hauteur, primitives: prims, fenetres: [], echelles: [] });
    });
  }
  return pages;
}
