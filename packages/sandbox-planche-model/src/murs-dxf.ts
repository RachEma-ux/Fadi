/**
 * Murs depuis un DXF vectoriel (extension plomada, maquette M3 visée le 22.12.2026, décisions D-M3-1 à 4). Pur : ni React,
 * ni DOM.
 *
 * Même démarche que les murs depuis un plan scanné (`murs-scan.ts`), sur des segments au lieu de pixels :
 * - lecture d'un DXF ASCII : lignes, polylignes (segments droits) et arcs, par calque ; textes, blocs, segments courbes
 *   et autres entités sont comptés et ignorés ; l'unité vient de `$INSUNITS`, jamais supposée ;
 * - un mur est une paire de segments parallèles des calques cochés, d'écart dans la plage d'épaisseur cherchée, dont les
 *   distances aux deux bouts du recouvrement ne diffèrent pas de plus de l'écart admis, recouvrant au moins la longueur
 *   cherchée ; les paires sont cherchées par direction puis par position (tri et recherche dichotomique), jamais en
 *   comparant tous les segments entre eux ;
 * - deux tronçons alignés de même épaisseur (au mm) sont un seul mur : sans baie quand une de leurs faces continue entre
 *   eux (jonction en T), séparés quand un autre mur traverse l'interruption, avec une baie sinon — porte si un arc de
 *   battant part d'un tableau, fenêtre si des traits parallèles couvrent au moins la moitié du vide, « non qualifiée »
 *   sinon ;
 * - chaque bout de mur va jusqu'à l'axe du mur non parallèle qu'il touche ;
 * - les murs courbes ne sont pas proposés (D-M3-4).
 * Corrections M3-r1 (avis du 22.12.2026) :
 * - lecture linéaire, annulable et bornée (`MAX_ENTITES_LUES_DXF_MURS`) ; un fichier sans « 0 EOF » est refusé ;
 *   l'espace papier (67 = 1), les entités invisibles (60 = 1), les coordonnées vides et les entités hors du plan sont
 *   écartées et comptées ; l'extrusion (0, 0, −1) est appliquée (miroir en x) ;
 * - la recherche travaille dans un repère recentré sur le dessin ; une interruption plus large que la largeur maximale
 *   d'une baie (réglage saisi) sépare deux murs ; un trumeau court entre deux baies est gardé ; une fenêtre à traits
 *   d'appui et de vitrage reste une fenêtre (pas de faux murs minces, un mur contenu dans la bande d'un mur plus épais
 *   est écarté) ; un mur à plus de deux traits propose ses épaisseurs possibles, à choisir avant la pose ;
 * - le sens d'une porte est lu sur son arc (cercle exclu), sinon « non évalué » et la porte est posée en ouverture ;
 * - à la pose, l'allège n'est demandée qu'avec une fenêtre, et une baie refusée ne bloque pas le mur (motif rendu).
 * Rien n'est posé ici : chaque proposition est acceptée une à une (`poserPropositionDxf`), ou les restantes en un pas.
 */
import type { Id, Modele } from "./geometrie-libre.js";
import { rattacherOccurrencesNiveau } from "./geometrie-libre.js";
import { modifierAnnotations } from "./geometrie-libre.js";
import { poserMurs } from "./murs.js";
import { poserBaie } from "./baies.js";

export interface PointDxfMurs {
  readonly x: number;
  readonly y: number;
}

/** Taille maximale d'un fichier lu (octets). */
export const MAX_OCTETS_DXF_MURS = 32 * 1024 * 1024;
/** D-M3-3 : entités au plus sur les calques cochés. */
export const MAX_ENTITES_DXF_MURS = 20_000;

/** Unités de `$INSUNITS` reconnues, en mètres par unité. */
export const UNITES_DXF_MURS = { in: 0.0254, ft: 0.3048, mm: 0.001, cm: 0.01, m: 1 } as const;
export type UniteDxfMurs = keyof typeof UNITES_DXF_MURS;
const INSUNITS: Readonly<Record<string, UniteDxfMurs>> = { "1": "in", "2": "ft", "4": "mm", "5": "cm", "6": "m" };

export interface SegmentDxf {
  readonly a: PointDxfMurs;
  readonly b: PointDxfMurs;
  readonly calque: string;
}
export interface ArcDxf {
  readonly centre: PointDxfMurs;
  readonly rayon: number;
  readonly calque: string;
  /** Angles de début et de fin (radians, sens direct) ; absents pour un cercle, qui ne qualifie jamais une porte. */
  readonly angles?: readonly [number, number];
}
/** Entités d'un calque : segments droits retenus, arcs (qui ne qualifient que les portes) et entités ignorées. */
export interface CalqueDxfMurs {
  readonly nom: string;
  readonly segments: number;
  readonly arcs: number;
  readonly textes: number;
  readonly blocs: number;
  readonly autres: number;
}
/** Entités écartées à la lecture, comptées : espace papier (67), invisibles (60), coordonnée vide, hors du plan (210-230). */
export interface EcarteesDxfMurs {
  readonly papier: number;
  readonly invisibles: number;
  readonly incompletes: number;
  readonly horsPlan: number;
}
export interface LectureDxfMurs {
  /** Unité déclarée par `$INSUNITS`, `null` si elle manque ou n'est pas une longueur reconnue. */
  readonly unite: UniteDxfMurs | null;
  readonly calques: readonly CalqueDxfMurs[];
  readonly segments: readonly SegmentDxf[];
  readonly arcs: readonly ArcDxf[];
  readonly ecartees: EcarteesDxfMurs;
}
export type RefusLectureDxfMurs = "binaire" | "taille" | "illisible" | "vide" | "tronque" | "trop";
/** Borne de lecture : entités et sommets lus au plus, tous calques confondus (la borne D-M3-3 vaut pour les calques cochés). */
export const MAX_ENTITES_LUES_DXF_MURS = 400_000;

const entitesDuCalque = (c: CalqueDxfMurs) => c.segments + c.arcs + c.textes + c.blocs + c.autres;
/** Nombre d'un groupe DXF ; une valeur vide n'est jamais 0. */
const nombreDxf = (v: string | undefined): number => (v === undefined || v.trim() === "" ? Number.NaN : Number(v));

/**
 * Lit un DXF ASCII, en un seul passage (linéaire). Refus avec motif : binaire, trop lourd, illisible, tronqué (sans
 * `EOF`), trop d'entités, sans entité. `arret` interrompt la lecture (travailleur annulé) : rendu `null`.
 */
export function lireDxfMurs(texte: string, arret: ArretDxfMurs = () => false): { readonly ok: true; readonly lecture: LectureDxfMurs } | { readonly ok: false; readonly raison: RefusLectureDxfMurs } | null {
  if (texte.length > MAX_OCTETS_DXF_MURS) return { ok: false, raison: "taille" };
  if (texte.startsWith("AutoCAD Binary DXF")) return { ok: false, raison: "binaire" };
  const l = texte.split(/\r?\n/);
  if (l.length < 4) return { ok: false, raison: "illisible" };
  const codes: number[] = [];
  const valeurs: string[] = [];
  for (let i = 0; i + 1 < l.length; i += 2) {
    const brut = l[i]!.trim();
    const code = brut === "" ? Number.NaN : Number(brut);
    if (!Number.isInteger(code)) return { ok: false, raison: "illisible" };
    codes.push(code);
    valeurs.push(l[i + 1]!.trim());
  }
  // Un fichier complet se termine par « 0 EOF » : sans lui, il est tronqué.
  let dernier = codes.length - 1;
  while (dernier >= 0 && codes[dernier] === 0 && valeurs[dernier] === "") dernier--;
  if (dernier < 0 || codes[dernier] !== 0 || valeurs[dernier] !== "EOF") return { ok: false, raison: "tronque" };
  let unite: UniteDxfMurs | null = null;
  const calques = new Map<string, { segments: number; arcs: number; textes: number; blocs: number; autres: number }>();
  const compter = (nom: string, genre: "segments" | "arcs" | "textes" | "blocs" | "autres", n = 1) => {
    let c = calques.get(nom);
    if (!c) calques.set(nom, (c = { segments: 0, arcs: 0, textes: 0, blocs: 0, autres: 0 }));
    c[genre] += n;
  };
  const ecartees = { papier: 0, invisibles: 0, incompletes: 0, horsPlan: 0 };
  const segments: SegmentDxf[] = [];
  const arcs: ArcDxf[] = [];
  let section = "";
  let lues = 0;
  const fini = (x: number) => Number.isFinite(x);
  const N = codes.length;
  for (let i = 0; i < N; i++) {
    if ((i & 0xffff) === 0 && arret()) return null;
    const code = codes[i]!;
    const val = valeurs[i]!;
    if (code === 9 && val === "$INSUNITS") {
      for (let j = i + 1; j < Math.min(N, i + 3); j++) if (codes[j] === 70) unite = INSUNITS[valeurs[j]!] ?? null;
      continue;
    }
    if (code !== 0) continue;
    if (val === "SECTION") {
      section = codes[i + 1] === 2 ? valeurs[i + 1]! : "";
      continue;
    }
    if (val === "ENDSEC") {
      section = "";
      continue;
    }
    if (section !== "ENTITIES" || val === "VERTEX" || val === "SEQEND") continue;
    if (++lues > MAX_ENTITES_LUES_DXF_MURS) return { ok: false, raison: "trop" };
    // Groupes de l'entité : de i + 1 au prochain code 0 ; une seule lecture, valeurs gardées par code (la dernière).
    let k = i + 1;
    while (k < N && codes[k] !== 0) k++;
    const g = new Map<number, string>();
    for (let j = i + 1; j < k; j++) g.set(codes[j]!, valeurs[j]!);
    const num = (c: number) => nombreDxf(g.get(c));
    const calque = g.get(8) ?? "0";
    const debut = i + 1;
    const suite = k;
    i = k - 1;
    if (g.get(67) === "1") {
      ecartees.papier++;
      continue;
    }
    if (g.get(60) === "1") {
      ecartees.invisibles++;
      continue;
    }
    // Repère d'objet (OCS) : normale (210, 220, 230), (0, 0, 1) si absente ; (0, 0, -1) est un miroir en x.
    const ex = g.has(210) ? num(210) : 0;
    const ey = g.has(220) ? num(220) : 0;
    const ez = g.has(230) ? num(230) : 1;
    const ocs = val === "LWPOLYLINE" || val === "ARC" || val === "CIRCLE";
    let miroir = false;
    if (ocs && !(Math.abs(ex) < 1e-9 && Math.abs(ey) < 1e-9 && Math.abs(Math.abs(ez) - 1) < 1e-9)) {
      ecartees.horsPlan++;
      continue;
    }
    if (ocs && ez < 0) miroir = true;
    const X = (x: number) => (miroir ? -x : x);
    if (val === "LINE") {
      const a = { x: num(10), y: num(20) };
      const b = { x: num(11), y: num(21) };
      if (![a.x, a.y, b.x, b.y].every(fini)) {
        ecartees.incompletes++;
        continue;
      }
      segments.push({ a, b, calque });
      compter(calque, "segments");
    } else if (val === "LWPOLYLINE" || val === "POLYLINE") {
      // Sommets (10, 20) et renflements (42), lus en un passage ; un segment renflé est un arc : compté, ignoré (D-M3-4).
      const sommets: { x: number; y: number; renfle: number }[] = [];
      const ferme = (Number(g.get(70) ?? 0) & 1) === 1;
      if (val === "LWPOLYLINE") {
        for (let j = debut; j < k; j++) {
          const c = codes[j]!;
          if (c === 10) sommets.push({ x: X(nombreDxf(valeurs[j])), y: Number.NaN, renfle: 0 });
          else if (c === 20 && sommets.length) sommets[sommets.length - 1]!.y = nombreDxf(valeurs[j]);
          else if (c === 42 && sommets.length) sommets[sommets.length - 1]!.renfle = nombreDxf(valeurs[j]);
        }
      } else {
        // POLYLINE : sommets VERTEX jusqu'à SEQEND.
        let v = suite;
        for (; v < N && !(codes[v] === 0 && valeurs[v] === "SEQEND"); v++) {
          if (!(codes[v] === 0 && valeurs[v] === "VERTEX")) continue;
          const s = { x: Number.NaN, y: Number.NaN, renfle: 0 };
          let w = v + 1;
          for (; w < N && codes[w] !== 0; w++) {
            if (codes[w] === 10) s.x = nombreDxf(valeurs[w]);
            else if (codes[w] === 20) s.y = nombreDxf(valeurs[w]);
            else if (codes[w] === 42) s.renfle = nombreDxf(valeurs[w]);
          }
          sommets.push(s);
          v = w - 1;
        }
        i = v - 1;
      }
      if (sommets.length > MAX_ENTITES_LUES_DXF_MURS) return { ok: false, raison: "trop" };
      if (!sommets.every((s) => fini(s.x) && fini(s.y) && fini(s.renfle)) || sommets.length < 2) {
        ecartees.incompletes++;
        continue;
      }
      const n = sommets.length;
      for (let j = 0; j < (ferme ? n : n - 1); j++) {
        const s = sommets[j]!;
        const t = sommets[(j + 1) % n]!;
        if (s.renfle !== 0) compter(calque, "arcs");
        else {
          segments.push({ a: { x: s.x, y: s.y }, b: { x: t.x, y: t.y }, calque });
          compter(calque, "segments");
        }
      }
    } else if (val === "ARC" || val === "CIRCLE") {
      const centre = { x: X(num(10)), y: num(20) };
      const rayon = num(40);
      const deg = Math.PI / 180;
      const a0 = num(50) * deg;
      const a1 = num(51) * deg;
      if (!(fini(centre.x) && fini(centre.y) && fini(rayon) && rayon > 0) || (val === "ARC" && !(fini(a0) && fini(a1)))) {
        ecartees.incompletes++;
        continue;
      }
      // Miroir : un angle θ devient π − θ et le sens direct s'inverse (début et fin échangés).
      const angles: readonly [number, number] | undefined = val === "ARC" ? (miroir ? [Math.PI - a1, Math.PI - a0] : [a0, a1]) : undefined;
      arcs.push({ centre, rayon, calque, ...(angles ? { angles } : {}) });
      compter(calque, "arcs");
    } else if (val === "TEXT" || val === "MTEXT" || val === "ATTRIB" || val === "ATTDEF") compter(calque, "textes");
    else if (val === "INSERT") compter(calque, "blocs");
    else compter(calque, "autres");
  }
  if (calques.size === 0) return { ok: false, raison: "vide" };
  const liste = [...calques].map(([nom, c]) => ({ nom, ...c })).sort((a, b) => a.nom.localeCompare(b.nom, "fr", { numeric: true }));
  return { ok: true, lecture: { unite, calques: liste, segments, arcs, ecartees } };
}

/** Entités des calques cochés (D-M3-3) et entités ignorées par genre. */
export function resumeCalquesDxf(l: LectureDxfMurs, coches: readonly string[]): { readonly entites: number; readonly segments: number; readonly ignorees: { readonly arcs: number; readonly textes: number; readonly blocs: number; readonly autres: number } } {
  const pris = l.calques.filter((c) => coches.includes(c.nom));
  const somme = (k: "segments" | "arcs" | "textes" | "blocs" | "autres") => pris.reduce((s, c) => s + c[k], 0);
  return { entites: pris.reduce((s, c) => s + entitesDuCalque(c), 0), segments: somme("segments"), ignorees: { arcs: somme("arcs"), textes: somme("textes"), blocs: somme("blocs"), autres: somme("autres") } };
}

export interface ReglagesDxfMurs {
  /** Plage d'épaisseur des murs cherchés (m). */
  readonly epaisseurMin: number;
  readonly epaisseurMax: number;
  /** Écart admis entre les distances des deux bouts d'une paire (m) : tolérance de parallélisme. */
  readonly ecartMax: number;
  /** Recouvrement au moins (m) ; un trumeau plus court est gardé s'il prolonge un mur plus long. */
  readonly longueurMin: number;
  /** Largeur maximale d'une baie (m), saisie : au-delà, deux tronçons alignés restent deux murs. */
  readonly largeurBaieMax: number;
}
export type GenreBaieDxf = "porte" | "fenetre" | "non-qualifiee";
/** Sens d'une porte, lu dans son arc : côté de poussée (gauche = à gauche de l'axe a → b) et main (charnière). */
export interface SensPorteDxf {
  readonly cote: "gauche" | "droite";
  readonly main: "gauche" | "droite";
}
export interface BaieDxf {
  readonly genre: GenreBaieDxf;
  /** Distance du début de l'axe au bord de la baie (m). */
  readonly distance: number;
  readonly largeur: number;
  /** Porte : sens lu dans l'arc, `null` s'il n'a pas pu l'être (« sens non évalué »). */
  readonly sens?: SensPorteDxf | null;
}
/** Épaisseur possible d'un mur à plusieurs traits : écart entre deux traits, axe décalé de `decalage` (m, vers la gauche). */
export interface EpaisseurPossibleDxf {
  readonly epaisseur: number;
  readonly decalage: number;
}
export interface PropositionDxf {
  readonly id: string;
  /** Bouts de l'axe dans le repère du fichier, en mètres. */
  readonly a: PointDxfMurs;
  readonly b: PointDxfMurs;
  /** Épaisseur relevée, arrondie au mm. */
  readonly epaisseur: number;
  readonly longueur: number;
  /** Plus grand écart relevé entre les distances aux bouts des paires du mur (m). */
  readonly ecart: number;
  readonly baies: readonly BaieDxf[];
  /** Mur à plus de deux traits : épaisseurs possibles, à choisir avant la pose (rien n'est tranché seul). */
  readonly epaisseurs?: readonly EpaisseurPossibleDxf[];
}
export type ErreurDxfMurs = "reglage" | "unite" | "calques" | "trop" | "aucun" | "annule";

interface Seg {
  readonly a: PointDxfMurs;
  readonly u: PointDxfMurs;
  readonly n: PointDxfMurs;
  readonly L: number;
  readonly angle: number;
}
interface Troncon {
  u: PointDxfMurs;
  n: PointDxfMurs;
  /** Axe : p(s) = u·s + n·c. */
  c: number;
  s0: number;
  s1: number;
  t: number;
  ecart: number;
  baies: { s0: number; s1: number; genre: GenreBaieDxf; sens?: SensPorteDxf | null }[];
  /** Plus court que la longueur cherchée : gardé seulement s'il prolonge un mur plus long. */
  court: boolean;
}

const dot = (a: PointDxfMurs, b: PointDxfMurs) => a.x * b.x + a.y * b.y;
const sub = (a: PointDxfMurs, b: PointDxfMurs): PointDxfMurs => ({ x: a.x - b.x, y: a.y - b.y });
const pt = (w: Troncon, s: number): PointDxfMurs => ({ x: w.u.x * s + w.n.x * w.c, y: w.u.y * s + w.n.y * w.c });
const SECTEURS = 180;
const ARRONDI = 1000;

/** Interrompt un calcul long : appelée régulièrement, elle rend `true` pour arrêter (travailleur annulé). */
export type ArretDxfMurs = () => boolean;

/** Propositions de murs sur les calques cochés. `metresParUnite` : unité du fichier ou unité saisie à défaut. */
export function detecterMursDxf(
  l: LectureDxfMurs,
  coches: readonly string[],
  metresParUnite: number,
  r: ReglagesDxfMurs,
  arret: ArretDxfMurs = () => false,
): { readonly ok: true; readonly propositions: readonly PropositionDxf[]; readonly arcsPortes: number } | { readonly ok: false; readonly erreur: ErreurDxfMurs } {
  const { epaisseurMin: eMin, epaisseurMax: eMax, ecartMax, longueurMin, largeurBaieMax } = r;
  if (![eMin, eMax, ecartMax, longueurMin, largeurBaieMax].every(Number.isFinite) || eMin <= 0 || eMax < eMin || ecartMax < 0 || longueurMin <= 0 || largeurBaieMax <= 0) return { ok: false, erreur: "reglage" };
  if (!Number.isFinite(metresParUnite) || metresParUnite <= 0) return { ok: false, erreur: "unite" };
  if (coches.length === 0) return { ok: false, erreur: "calques" };
  if (resumeCalquesDxf(l, coches).entites > MAX_ENTITES_DXF_MURS) return { ok: false, erreur: "trop" };
  const pris = new Set(coches);
  const k = metresParUnite;
  // Repère recentré sur le premier point retenu : loin de l'origine, les calculs gardent leur précision.
  const premier = l.segments.find((x) => pris.has(x.calque))?.a ?? l.arcs.find((x) => pris.has(x.calque))?.centre ?? { x: 0, y: 0 };
  const O = { x: premier.x * k, y: premier.y * k };
  const segs: Seg[] = [];
  for (const s of l.segments) {
    if (!pris.has(s.calque)) continue;
    let a = { x: s.a.x * k - O.x, y: s.a.y * k - O.y };
    let b = { x: s.b.x * k - O.x, y: s.b.y * k - O.y };
    let angle = Math.atan2(b.y - a.y, b.x - a.x);
    if (angle < 0) angle += Math.PI;
    if (angle >= Math.PI) angle -= Math.PI;
    // Sens canonique : angle dans [0, π).
    if (dot(sub(b, a), { x: Math.cos(angle), y: Math.sin(angle) }) < 0) [a, b] = [b, a];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (!(L > 1e-9)) continue;
    const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
    segs.push({ a, u, n: { x: -u.y, y: u.x }, L, angle });
  }
  // Un cercle (sans angles) ne qualifie jamais une porte.
  const arcs = l.arcs.filter((x) => pris.has(x.calque) && x.angles).map((x) => ({ centre: { x: x.centre.x * k - O.x, y: x.centre.y * k - O.y }, rayon: x.rayon * k, angles: x.angles! }));
  // Trumeau : un recouvrement plus court que la longueur cherchée est gardé s'il prolonge un mur plus long.
  const recouvrementMin = Math.min(longueurMin, eMin);
  if (arret()) return { ok: false, erreur: "annule" };

  // 1. Paires : par secteur de direction (1°), puis par position perpendiculaire triée.
  const secteurs: number[][] = Array.from({ length: SECTEURS }, () => []);
  segs.forEach((s, i) => secteurs[Math.min(SECTEURS - 1, Math.floor((s.angle / Math.PI) * SECTEURS))]!.push(i));
  const vues = new Set<string>();
  const candidats: { i: number; j: number; s0: number; s1: number; d0: number; d1: number }[] = [];
  for (let q = 0; q < SECTEURS; q++) {
    if (q % 30 === 0 && arret()) return { ok: false, erreur: "annule" };
    const ids = [...secteurs[q]!, ...secteurs[(q + 1) % SECTEURS]!];
    if (ids.length < 2) continue;
    const ref = ((q + 0.5) / SECTEURS) * Math.PI;
    const nr = { x: -Math.sin(ref), y: Math.cos(ref) };
    const tri = ids.map((i) => ({ i, c: dot(nr, segs[i]!.a) })).sort((x, y) => x.c - y.c);
    for (let p = 0; p < tri.length; p++) {
      const { i, c } = tri[p]!;
      const haut = c + eMax + ecartMax + segs[i]!.L * 0.02;
      for (let o = p + 1; o < tri.length && tri[o]!.c <= haut; o++) {
        const j = tri[o]!.i;
        const cle = i < j ? `${i}|${j}` : `${j}|${i}`;
        if (vues.has(cle)) continue;
        vues.add(cle);
        const x = paire(segs[i]!, segs[j]!);
        if (x) candidats.push({ i, j, ...x });
      }
    }
  }
  function paire(A: Seg, B: Seg): { s0: number; s1: number; d0: number; d1: number } | null {
    // Recouvrement de B sur A, distances de B à la droite de A aux deux bouts du recouvrement.
    const pa = dot(sub(B.a, A.a), A.u);
    const pb = pa + B.L * dot(B.u, A.u);
    const s0 = Math.max(0, Math.min(pa, pb));
    const s1 = Math.min(A.L, Math.max(pa, pb));
    if (s1 - s0 < recouvrementMin) return null;
    const da = dot(sub(B.a, A.a), A.n);
    const db = da + B.L * dot(B.u, A.n);
    const at = (s: number) => (pb === pa ? da : da + ((s - pa) / (pb - pa)) * (db - da));
    const d0 = at(s0);
    const d1 = at(s1);
    if (Math.sign(d0) !== Math.sign(d1) || d0 === 0) return null;
    const e0 = Math.abs(d0);
    const e1 = Math.abs(d1);
    if (e0 < eMin - ecartMax / 2 || e0 > eMax + ecartMax / 2 || e1 < eMin - ecartMax / 2 || e1 > eMax + ecartMax / 2) return null;
    if (Math.abs(e0 - e1) > ecartMax) return null;
    const e = (e0 + e1) / 2;
    if (e < eMin || e > eMax) return null;
    return { s0, s1, d0, d1 };
  }
  if (arret()) return { ok: false, erreur: "annule" };
  // Plus proche partenaire d'abord (la face d'en face), puis le plus long recouvrement.
  candidats.sort((x, y) => Math.abs(x.d0 + x.d1) - Math.abs(y.d0 + y.d1) || y.s1 - y.s0 - (x.s1 - x.s0));
  const pris2: [number, number][][] = segs.map(() => []);
  const restes = (a: number, b: number, occupes: readonly [number, number][]): [number, number][] => {
    let r: [number, number][] = [[a, b]];
    for (const [x, y] of occupes) r = r.flatMap(([p, q]) => (y <= p || x >= q ? [[p, q] as [number, number]] : [...(x > p ? [[p, x] as [number, number]] : []), ...(y < q ? [[y, q] as [number, number]] : [])]));
    return r;
  };
  const troncons: Troncon[] = [];
  for (const c of candidats) {
    const A = segs[c.i]!;
    const B = segs[c.j]!;
    // Intervalles déjà pris sur B, ramenés sur A.
    const pa = dot(sub(B.a, A.a), A.u);
    const sens = dot(B.u, A.u);
    const surA = pris2[c.j]!.map(([x, y]) => [pa + x * sens, pa + y * sens].sort((m, n) => m - n) as [number, number]);
    for (const [s0, s1] of restes(c.s0, c.s1, [...pris2[c.i]!, ...surA])) {
      if (s1 - s0 < recouvrementMin) continue;
      const d = (s: number) => c.d0 + ((s - c.s0) / (c.s1 - c.s0 || 1)) * (c.d1 - c.d0);
      const e0 = d(s0);
      const e1 = d(s1);
      const t = (Math.abs(e0) + Math.abs(e1)) / 2;
      // Axe au milieu des deux faces, dans le sens de A.
      const p0 = { x: A.a.x + A.u.x * s0 + A.n.x * (e0 / 2), y: A.a.y + A.u.y * s0 + A.n.y * (e0 / 2) };
      troncons.push({ u: A.u, n: A.n, c: dot(A.n, p0), s0: dot(A.u, p0), s1: dot(A.u, p0) + (s1 - s0), t: Math.round(t * ARRONDI) / ARRONDI, ecart: Math.abs(Math.abs(e0) - Math.abs(e1)), baies: [], court: s1 - s0 < longueurMin });
      pris2[c.i]!.push([s0, s1]);
      pris2[c.j]!.push([(s0 - pa) / (sens || 1), (s1 - pa) / (sens || 1)].sort((m, n) => m - n) as [number, number]);
    }
  }
  if (arret()) return { ok: false, erreur: "annule" };
  if (troncons.length === 0) return { ok: false, erreur: "aucun" };

  // 2. Tronçons alignés de même épaisseur : un mur, avec ou sans baie. Recherches par grille et par position triée.
  const maille = Math.max(eMax * 2, 1e-3);
  const bout = (s: Seg): PointDxfMurs => ({ x: s.a.x + s.u.x * s.L, y: s.a.y + s.u.y * s.L });
  const grilleSegs = new Grille(maille);
  segs.forEach((s, i) => grilleSegs.ajouter(i, s.a, bout(s)));
  const grilleArcs = new Grille(maille);
  arcs.forEach((x, i) => grilleArcs.ajouter(i, x.centre, x.centre));
  const grilleTr = new Grille(maille);
  troncons.forEach((w, i) => grilleTr.ajouter(i, pt(w, w.s0), pt(w, w.s1)));
  const PARALLELE = Math.sin(Math.PI / SECTEURS);
  const traverse = (w: Troncon, g0: number, g1: number) => [...grilleTr.autour(pt(w, g0), pt(w, g1))].some((i) => {
    const x = troncons[i]!;
    if (Math.abs(dot(x.u, w.n)) < PARALLELE * 2) return false;
    // Intersection des axes : sur l'interruption de w, et sur x prolongé de l'épaisseur de w.
    const den = x.u.x * w.u.y - x.u.y * w.u.x;
    if (Math.abs(den) < 1e-12) return false;
    const q = pt(x, x.s0);
    const ow = pt(w, 0);
    const t = ((ow.x - q.x) * w.u.y - (ow.y - q.y) * w.u.x) / den;
    const sx = x.s0 + t;
    const P = { x: q.x + x.u.x * t, y: q.y + x.u.y * t };
    const sw = dot(sub(P, ow), w.u);
    return sw > g0 + 1e-6 && sw < g1 - 1e-6 && sx >= x.s0 - w.t && sx <= x.s1 + w.t;
  });
  /** Segments parallèles à w, dans sa bande, et leur étendue le long de w. */
  const parallelesDans = (w: Troncon, g0: number, g1: number, garder: (decalage: number) => boolean): [number, number][] => {
    const r: [number, number][] = [];
    for (const i of grilleSegs.autour(pt(w, g0), pt(w, g1))) {
      const s = segs[i]!;
      if (Math.abs(dot(s.u, w.n)) > PARALLELE || !garder(dot(w.n, s.a) - w.c)) continue;
      const a = dot(s.a, w.u);
      const b = a + s.L * dot(s.u, w.u);
      r.push([Math.min(a, b), Math.max(a, b)]);
    }
    return r;
  };
  const tolFace = (_w: Troncon) => Math.max(ecartMax, 1e-6);
  /** Une face (côté +1 ou −1 de l'axe) continue sur [g0, g1]. */
  const faceCote = (w: Troncon, g0: number, g1: number, cote: 1 | -1) =>
    parallelesDans(w, g0, g1, (d) => Math.abs(d - (cote * w.t) / 2) <= tolFace(w)).some(([a, b]) => a <= g0 + 1e-6 && b >= g1 - 1e-6);
  /** Longueur couverte, sur [g0, g1], par des traits strictement entre les deux faces (vitrage). */
  const vitrage = (w: Troncon, g0: number, g1: number) =>
    parallelesDans(w, g0, g1, (d) => Math.abs(d) < w.t / 2 - tolFace(w)).reduce((m, [a, b]) => Math.max(m, Math.min(b, g1) - Math.max(a, g0)), 0);
  const arcsPortes = new Set<number>();
  /** Porte : arc (non cercle) centré sur un tableau, de rayon compatible ; son sens est lu dans l'arc. */
  const porte = (w: Troncon, g0: number, g1: number): { readonly sens: SensPorteDxf | null } | null => {
    const largeur = g1 - g0;
    for (const [j, charniereDebut] of [[pt(w, g0), true], [pt(w, g1), false]] as const)
      for (const i of grilleArcs.autour(j, j)) {
        const x = arcs[i]!;
        if (!(Math.hypot(x.centre.x - j.x, x.centre.y - j.y) <= w.t / 2 + ecartMax && x.rayon >= largeur / 2 - w.t && x.rayon <= largeur + w.t)) continue;
        arcsPortes.add(i);
        // Bout ouvert : celui des deux bouts de l'arc le plus loin de l'axe ; son côté donne la poussée.
        const bouts = x.angles.map((a) => dot(w.n, { x: x.centre.x + x.rayon * Math.cos(a), y: x.centre.y + x.rayon * Math.sin(a) }) - w.c);
        const ouvert = Math.abs(bouts[0]!) >= Math.abs(bouts[1]!) ? bouts[0]! : bouts[1]!;
        if (Math.abs(ouvert) < x.rayon / 2) return { sens: null };
        const cote = ouvert > 0 ? "gauche" : "droite";
        const autre = cote === "gauche" ? "droite" : "gauche";
        return { sens: { cote, main: charniereDebut ? cote : autre } };
      }
    return null;
  };
  const qualifier = (w: Troncon, g0: number, g1: number): Troncon["baies"][number] => {
    const p = porte(w, g0, g1);
    if (p) return { s0: g0, s1: g1, genre: "porte", sens: p.sens };
    const couvert = parallelesDans(w, g0, g1, (d) => Math.abs(d) <= w.t / 2).reduce((m, [a, b]) => Math.max(m, Math.min(b, g1) - Math.max(a, g0)), 0);
    return { s0: g0, s1: g1, genre: couvert >= (g1 - g0) / 2 ? "fenetre" : "non-qualifiee" };
  };
  /** Étendue d'un tronçon le long de w (sens quelconque : un mur proche de 180° peut être tracé à l'envers). */
  function projection(w: Troncon, x: Troncon): [number, number] {
    const a = dot(pt(x, x.s0), w.u);
    const b = dot(pt(x, x.s1), w.u);
    return [Math.min(a, b), Math.max(a, b)];
  }
  const versW = (w: Troncon, x: Troncon, s: number) => dot(pt(x, s), w.u);
  // Index des tronçons par secteur de direction, triés par position perpendiculaire dans le repère du secteur.
  const secteurDe = (u: PointDxfMurs) => {
    let a = Math.atan2(u.y, u.x);
    if (a < 0) a += Math.PI;
    return Math.min(SECTEURS - 1, Math.floor((a / Math.PI) * SECTEURS)) % SECTEURS;
  };
  const normaleSecteur = (q: number): PointDxfMurs => {
    const ref = ((q + 0.5) / SECTEURS) * Math.PI;
    return { x: -Math.sin(ref), y: Math.cos(ref) };
  };
  const milieu = (w: Troncon) => pt(w, (w.s0 + w.s1) / 2);
  const parSecteur = new Map<number, { i: number; c: number }[]>();
  troncons.forEach((w, i) => {
    const q = secteurDe(w.u);
    const liste = parSecteur.get(q) ?? [];
    liste.push({ i, c: dot(normaleSecteur(q), milieu(w)) });
    parSecteur.set(q, liste);
  });
  for (const l2 of parSecteur.values()) l2.sort((a, b) => a.c - b.c);
  let etendue = 0;
  for (const w of troncons) etendue = Math.max(etendue, Math.hypot(pt(w, w.s0).x, pt(w, w.s0).y), Math.hypot(pt(w, w.s1).x, pt(w, w.s1).y));
  const premierAuMoins = (l2: readonly { c: number }[], c: number) => {
    let lo = 0;
    let hi = l2.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (l2[m]!.c < c) lo = m + 1;
      else hi = m;
    }
    return lo;
  };
  const fait = new Set<number>();
  const murs: Troncon[] = [];
  const ordre = troncons.map((_, i) => i).sort((a, b) => troncons[a]!.s0 - troncons[b]!.s0);
  /** Tronçons libres dans l'alignement de `cur` et de même épaisseur, avec leur début le long de `cur`. */
  const alignes = (cur: Troncon): { i: number; debut: number }[] => {
    const q = secteurDe(cur.u);
    // Fenêtre perpendiculaire : tolérance du mur, plus l'écart d'un degré sur l'étendue du dessin.
    const tol = Math.max(ecartMax, cur.t / 2) + 2 * etendue * PARALLELE + 1e-6;
    const r: { i: number; debut: number }[] = [];
    for (const dq of [-1, 0, 1]) {
      const q2 = (q + dq + SECTEURS) % SECTEURS;
      const l2 = parSecteur.get(q2);
      if (!l2) continue;
      const c = dot(normaleSecteur(q2), milieu(cur));
      for (let k = premierAuMoins(l2, c - tol); k < l2.length && l2[k]!.c <= c + tol; k++) {
        const i = l2[k]!.i;
        if (fait.has(i)) continue;
        const x = troncons[i]!;
        if (Math.abs(dot(x.u, cur.n)) >= PARALLELE || Math.abs(x.t - cur.t) >= 0.5 / ARRONDI || Math.abs(dot(cur.n, milieu(x)) - cur.c) > Math.max(ecartMax, cur.t / 2)) continue;
        r.push({ i, debut: projection(cur, x)[0] });
      }
    }
    return r;
  };
  const retourne = (w: Troncon): Troncon => ({ ...w, u: { x: -w.u.x, y: -w.u.y }, n: { x: -w.n.x, y: -w.n.y }, c: -w.c, s0: -w.s1, s1: -w.s0 });
  /**
   * Premier tronçon du mur auquel `i` appartient, orienté comme `i`. Autour de 180°, deux tronçons du même mur peuvent être
   * de sens opposés : `ordre` les compare mal, et le mur se construit seulement vers l'avant.
   * Seuls comptent les tronçons alignés sur `i` lui-même, chacun une fois : de proche en proche, les facettes d'un mur rond
   * fermé ramèneraient au départ sans fin.
   */
  const debutDuMur = (i: number): { i: number; w: Troncon } => {
    let d = { i, w: troncons[i]! };
    const restants = new Set(alignes(d.w).map((x) => x.i));
    for (;;) {
      restants.delete(d.i);
      const avant = alignes(d.w).filter((x) => restants.has(x.i) && x.debut < d.w.s0 - 1e-6).sort((a, b) => b.debut - a.debut)[0];
      if (!avant) return d;
      const x = troncons[avant.i]!;
      d = { i: avant.i, w: dot(x.u, d.w.u) < 0 ? retourne(x) : x };
    }
  };
  for (let o = 0; o < ordre.length; ) {
    if (fait.has(ordre[o]!)) {
      o++;
      continue;
    }
    const { i: w0, w } = debutDuMur(ordre[o]!);
    fait.add(w0);
    let cur: Troncon = { ...w, baies: [...w.baies] };
    // Morceaux du mur (le long de cur) : un morceau vitré entre deux morceaux pleins est une fenêtre.
    const morceaux: { s0: number; s1: number; court: boolean }[] = [{ s0: w.s0, s1: w.s1, court: w.court }];
    for (;;) {
      let suivant: number | null = null;
      let debut = Infinity;
      for (const x of alignes(cur))
        if (x.debut >= cur.s0 - 1e-6 && x.debut < debut) {
          debut = x.debut;
          suivant = x.i;
        }
      if (suivant === null) break;
      const sv = troncons[suivant]!;
      const [x0, x1] = projection(cur, sv);
      let baie: Troncon["baies"][number] | null = null;
      if (x0 > cur.s1 + 1e-6) {
        const g0 = cur.s1;
        const g1 = x0;
        if (vitrage(cur, g0, g1) >= (g1 - g0) / 2) {
          // Fenêtre dessinée avec ses traits d'appui et son vitrage : une baie, jamais deux faux murs.
          if (g1 - g0 > largeurBaieMax) break;
          baie = { s0: g0, s1: g1, genre: "fenetre" };
        } else if (!faceCote(cur, g0, g1, 1) && !faceCote(cur, g0, g1, -1)) {
          if (traverse(cur, g0, g1) || g1 - g0 > largeurBaieMax) break;
          baie = qualifier(cur, g0, g1);
        }
        // Une face continue (jonction en T) ou les deux (mur continu) : pas de baie.
      }
      fait.add(suivant);
      const lc = cur.s1 - cur.s0;
      const ls = x1 - x0;
      const cs = dot(cur.n, milieu(sv));
      const reportees = sv.baies.map((b) => {
        const [p0, p1] = [versW(cur, sv, b.s0), versW(cur, sv, b.s1)].sort((m, n) => m - n);
        return { ...b, s0: p0!, s1: p1! };
      });
      morceaux.push({ s0: x0, s1: x1, court: sv.court });
      cur = { ...cur, c: (cur.c * lc + cs * ls) / (lc + ls), s1: Math.max(cur.s1, x1), ecart: Math.max(cur.ecart, sv.ecart), court: cur.court && sv.court, baies: [...cur.baies, ...(baie ? [baie] : []), ...reportees] };
    }
    // Un tronçon plein de même épaisseur mais vitré à l'intérieur, entre des morceaux qui ne le sont pas : une fenêtre.
    const vitres = morceaux.map((x) => x.s1 - x.s0 > 0 && vitrage(cur, x.s0, x.s1) >= (x.s1 - x.s0) / 2);
    if (vitres.some((v) => !v))
      morceaux.forEach((x, i) => {
        if (vitres[i] && i > 0 && i < morceaux.length - 1 && x.s1 - x.s0 <= largeurBaieMax) cur.baies.push({ s0: x.s0, s1: x.s1, genre: "fenetre" });
      });
    cur.baies.sort((a, b) => a.s0 - b.s0);
    // Un mur fait seulement de trumeaux trop courts n'est pas proposé.
    if (!cur.court) murs.push(cur);
  }
  if (arret()) return { ok: false, erreur: "annule" };
  // Un mur mince contenu dans la bande d'un mur plus épais (traits d'appui et vitrage d'une fenêtre) n'est pas un mur.
  const grilleLarges = new Grille(maille);
  murs.forEach((w, i) => grilleLarges.ajouter(i, pt(w, w.s0), pt(w, w.s1)));
  const contenus = new Set<number>();
  murs.forEach((x, i) => {
    for (const j of grilleLarges.autour(pt(x, x.s0), pt(x, x.s1))) {
      const y = murs[j]!;
      if (j === i || y.t <= x.t + 1e-6 || Math.abs(dot(x.u, y.n)) >= PARALLELE) continue;
      const [a, b] = projection(y, x);
      if (Math.abs(dot(y.n, milieu(x)) - y.c) + x.t / 2 <= y.t / 2 + Math.max(ecartMax, 1e-6) && a >= y.s0 - 1e-6 && b <= y.s1 + 1e-6) {
        contenus.add(i);
        break;
      }
    }
  });
  const gardes = murs.filter((_, i) => !contenus.has(i));
  murs.length = 0;
  murs.push(...gardes);
  if (murs.length === 0) return { ok: false, erreur: "aucun" };

  if (arret()) return { ok: false, erreur: "annule" };

  // 3. Bouts jusqu'à l'axe du mur non parallèle touché (grille des murs, même maille).
  const grilleMurs = new Grille(maille);
  murs.forEach((w, i) => grilleMurs.ajouter(i, pt(w, w.s0), pt(w, w.s1)));
  const voisins = (p: PointDxfMurs): Set<number> => grilleMurs.autour(p, p);
  const bouts = murs.map((w, i) => {
    const prolonger = (s: number, dehors: 1 | -1): number => {
      const E = pt(w, s);
      let meilleur = s;
      let d = Infinity;
      for (const j of voisins(E)) {
        if (j === i) continue;
        const x = murs[j]!;
        const den = w.u.x * x.u.y - w.u.y * x.u.x;
        if (Math.abs(den) < Math.sin((Math.PI / SECTEURS) * 2)) continue;
        const q = pt(x, x.s0);
        const t = ((q.x - E.x) * x.u.y - (q.y - E.y) * x.u.x) / den;
        const sx = dot(sub({ x: E.x + w.u.x * t, y: E.y + w.u.y * t }, pt(x, 0)), x.u);
        if (t * dehors < -1e-6 || Math.abs(t) > x.t + ecartMax || sx < x.s0 - w.t - ecartMax || sx > x.s1 + w.t + ecartMax) continue;
        if (Math.abs(t) < d) {
          d = Math.abs(t);
          meilleur = s + t;
        }
      }
      return meilleur;
    };
    return { s0: prolonger(w.s0, -1), s1: prolonger(w.s1, 1) };
  });

  /**
   * Mur à plus de deux traits (maçonnerie et isolant, par exemple) : traits parallèles qui longent au moins la moitié du
   * mur dans la plage d'épaisseur ; chaque paire de traits d'écart dans la plage est une épaisseur possible.
   */
  const epaisseursPossibles = (w: Troncon): EpaisseurPossibleDxf[] => {
    const L = w.s1 - w.s0;
    const couverture = new Map<number, number>();
    for (const i of grilleSegs.autour(pt(w, w.s0), pt(w, w.s1))) {
      const x = segs[i]!;
      if (Math.abs(dot(x.u, w.n)) > PARALLELE) continue;
      const d = dot(w.n, x.a) - w.c;
      if (Math.abs(d) > eMax + ecartMax) continue;
      const a = dot(x.a, w.u);
      const b = a + x.L * dot(x.u, w.u);
      const recouvre = Math.min(Math.max(a, b), w.s1) - Math.max(Math.min(a, b), w.s0);
      if (recouvre <= 0) continue;
      const cle = Math.round(d * ARRONDI);
      couverture.set(cle, (couverture.get(cle) ?? 0) + recouvre);
    }
    const traits = [...couverture].filter(([, c]) => c >= L / 2).map(([d]) => d / ARRONDI).sort((a, b) => a - b);
    if (traits.length < 3) return [];
    const r: EpaisseurPossibleDxf[] = [];
    for (let i = 0; i < traits.length; i++)
      for (let j = i + 1; j < traits.length; j++) {
        const e = Math.round((traits[j]! - traits[i]!) * ARRONDI) / ARRONDI;
        if (e >= eMin - 1e-9 && e <= eMax + 1e-9) r.push({ epaisseur: e, decalage: (traits[i]! + traits[j]!) / 2 });
      }
    return r.length > 1 ? r.sort((a, b) => a.epaisseur - b.epaisseur) : [];
  };
  const remis = (p: PointDxfMurs): PointDxfMurs => ({ x: p.x + O.x, y: p.y + O.y });
  const propositions = murs
    .map((w, i) => {
      const { s0, s1 } = bouts[i]!;
      const epaisseurs = epaisseursPossibles(w);
      return {
        a: remis(pt(w, s0)),
        b: remis(pt(w, s1)),
        epaisseur: w.t,
        longueur: s1 - s0,
        ecart: w.ecart,
        baies: w.baies.map((b) => ({ genre: b.genre, distance: b.s0 - s0, largeur: b.s1 - b.s0, ...(b.genre === "porte" ? { sens: b.sens ?? null } : {}) })),
        ...(epaisseurs.length ? { epaisseurs } : {}),
      };
    })
    .sort((p, q) => Math.max(q.a.y, q.b.y) - Math.max(p.a.y, p.b.y) || Math.min(p.a.x, p.b.x) - Math.min(q.a.x, q.b.x))
    .map((p, i) => ({ id: `d${i + 1}`, ...p }));
  return { ok: true, propositions, arcsPortes: arcsPortes.size };
}

export interface ParametresAcceptationDxf {
  /** Hauteur des murs (m), saisie dans le panneau. */
  readonly hauteur: number;
  /** Hauteur des baies (exigée s'il y a une baie) et allège des fenêtres (exigée seulement s'il y a une fenêtre), en m. */
  readonly baie: { readonly hauteur: number; readonly allege: number | null } | null;
  /** Mur à plusieurs traits : l'épaisseur choisie parmi `epaisseurs`, exigée dans ce cas. */
  readonly epaisseur?: EpaisseurPossibleDxf;
  /** Altitude de pose (m) : celle du niveau de travail, 0 sans niveau. */
  readonly altitude: number;
  readonly niveau: Id | null;
}
export type ErreurAcceptationDxf = "hauteur" | "baie-saisie" | "allege" | "epaisseur" | "mur";
/** Champs que la pose d'une proposition exige : rien de plus (l'allège seulement s'il y a une fenêtre). */
export function exigencesPropositionDxf(p: PropositionDxf): { readonly hauteurBaie: boolean; readonly allege: boolean; readonly epaisseur: boolean } {
  return { hauteurBaie: p.baies.length > 0, allege: p.baies.some((b) => b.genre === "fenetre"), epaisseur: (p.epaisseurs?.length ?? 0) > 1 };
}

/** La proposition telle qu'elle serait posée : son épaisseur choisie (mur à plusieurs traits) et l'axe qui va avec. */
export function propositionAvecEpaisseur(p: PropositionDxf, choix: EpaisseurPossibleDxf | undefined): PropositionDxf {
  if (!choix) return p;
  const L = Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y) || 1;
  const dx = (-(p.b.y - p.a.y) / L) * choix.decalage;
  const dy = ((p.b.x - p.a.x) / L) * choix.decalage;
  return { ...p, a: { x: p.a.x + dx, y: p.a.y + dy }, b: { x: p.b.x + dx, y: p.b.y + dy }, epaisseur: choix.epaisseur };
}

/**
 * Pose une proposition acceptée : un mur dans l'axe relevé (repère du fichier = repère du modèle, origine commune), marqué
 * « proposé depuis un DXF », et ses baies : porte (sens lu dans l'arc), fenêtre, ou ouverture pour une baie non qualifiée
 * ou une porte dont le sens n'a pas pu être lu. Une baie refusée n'empêche pas la pose du mur : elle est rendue avec son
 * motif (`refusees`).
 */
export function poserPropositionDxf(m: Modele, p: PropositionDxf, q: ParametresAcceptationDxf): { readonly ok: true; readonly modele: Modele; readonly mur: Id; readonly baies: readonly Id[]; readonly refusees: readonly { readonly genre: GenreBaieDxf; readonly erreur: string }[]; readonly sansSens: number } | { readonly ok: false; readonly erreur: ErreurAcceptationDxf; readonly detail?: string } {
  const exige = exigencesPropositionDxf(p);
  if (!(Number.isFinite(q.hauteur) && q.hauteur > 0)) return { ok: false, erreur: "hauteur" };
  if (exige.hauteurBaie && !(q.baie && Number.isFinite(q.baie.hauteur) && q.baie.hauteur > 0)) return { ok: false, erreur: "baie-saisie" };
  if (exige.allege && !(q.baie?.allege !== null && q.baie?.allege !== undefined && Number.isFinite(q.baie.allege) && q.baie.allege >= 0)) return { ok: false, erreur: "allege" };
  const choix = exige.epaisseur ? p.epaisseurs!.find((x) => q.epaisseur && Math.abs(x.epaisseur - q.epaisseur.epaisseur) < 1e-9 && Math.abs(x.decalage - q.epaisseur.decalage) < 1e-9) : undefined;
  if (exige.epaisseur && !choix) return { ok: false, erreur: "epaisseur" };
  const z = q.altitude;
  const { a, b, epaisseur } = propositionAvecEpaisseur(p, choix);
  const w = poserMurs(m, [[{ x: a.x, y: a.y, z }, { x: b.x, y: b.y, z }]], { epaisseur, hauteur: q.hauteur, reference: "axe" });
  if (!w.ok) return { ok: false, erreur: "mur", detail: w.erreur };
  const mur = w.ids[0]!;
  let modele = modifierAnnotations(w.modele, (a) => {
    a.murs![mur] = { ...a.murs![mur]!, provenance: "dxf" };
  }).modele;
  const baies: Id[] = [];
  const refusees: { genre: GenreBaieDxf; erreur: string }[] = [];
  let sansSens = 0;
  for (const x of p.baies) {
    const b = q.baie!;
    const fenetre = x.genre === "fenetre";
    const sens = x.genre === "porte" ? (x.sens ?? null) : null;
    if (x.genre === "porte" && !sens) sansSens++;
    const genre = fenetre ? "fenetre" : sens ? "porte" : "ouverture";
    const r = poserBaie(modele, mur, { genre, distance: x.distance, largeur: x.largeur, hauteur: b.hauteur, allege: fenetre ? b.allege! : 0, vantaux: 1, main: sens?.main ?? "gauche", cote: sens?.cote ?? "gauche" });
    if (!r.ok) {
      refusees.push({ genre: x.genre, erreur: r.erreur });
      continue;
    }
    modele = r.modele;
    baies.push(r.id);
  }
  if (q.niveau) modele = rattacherOccurrencesNiveau(modele, [modele.annotations!.murs![mur]!.occurrence], q.niveau).modele;
  return { ok: true, modele, mur, baies, refusees, sansSens };
}

/** Grille de mailles carrées : chaque objet est inscrit dans les mailles le long de son segment. */
class Grille {
  private readonly mailles = new Map<string, number[]>();
  constructor(private readonly maille: number) {}
  private cles(a: PointDxfMurs, b: PointDxfMurs): string[] {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / this.maille));
    const r = new Set<string>();
    for (let k = 0; k <= n; k++) r.add(`${Math.floor((a.x + ((b.x - a.x) * k) / n) / this.maille)},${Math.floor((a.y + ((b.y - a.y) * k) / n) / this.maille)}`);
    return [...r];
  }
  ajouter(id: number, a: PointDxfMurs, b: PointDxfMurs): void {
    for (const k of this.cles(a, b)) {
      const l = this.mailles.get(k);
      if (l) l.push(id);
      else this.mailles.set(k, [id]);
    }
  }
  /** Objets des mailles traversées par le segment [a, b] et de leurs voisines. */
  autour(a: PointDxfMurs, b: PointDxfMurs): Set<number> {
    const r = new Set<number>();
    for (const k of this.cles(a, b)) {
      const [gx, gy] = k.split(",").map(Number) as [number, number];
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const i of this.mailles.get(`${gx + dx},${gy + dy}`) ?? []) r.add(i);
    }
    return r;
  }
}
