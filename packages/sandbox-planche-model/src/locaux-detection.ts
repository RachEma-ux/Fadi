/** F11.5 : les vides bornés par l'empreinte raccordée des murs natifs du niveau, jamais par leur axe. */
import { ajouterFaceContour, positionsFace, type Id, type Modele } from "./geometrie-libre.js";
import { creerLocal, localDeLaFace, numeroSuivant } from "./locaux.js";
import { empreinteMur, geometrieMurIntacte, mursDuModele } from "./murs.js";
import { v3, type Vec3 } from "./vecteur.js";

const EPS = 1e-6;
const MAX_SEGMENTS = 600;
const MAX_ARCS = 3200;
type Ligne = { a: Vec3; b: Vec3 };
type Empreinte = { contour: readonly Vec3[]; minX: number; minY: number; maxX: number; maxY: number };
export interface PieceDetectee {
  readonly id: string;
  readonly contour: readonly Vec3[];
  readonly surface: number;
}
export interface DetectionPieces {
  readonly pieces: readonly PieceDetectee[];
  readonly ouvertures: readonly Vec3[];
  readonly ecarts: readonly Vec3[];
  readonly limite: boolean;
}
const vide = (limite = false): DetectionPieces => ({ pieces: [], ouvertures: [], ecarts: [], limite });
const point = (l: Ligne, t: number): Vec3 => v3(l.a.x + t * (l.b.x - l.a.x), l.a.y + t * (l.b.y - l.a.y), l.a.z);
const croix = (x: number, y: number, u: number, v: number) => x * v - y * u;
const distance2 = (a: Vec3, b: Vec3) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const cle = (p: Vec3) => `${Math.round(p.x / EPS)}:${Math.round(p.y / EPS)}`;
const cleContour = (vs: readonly Vec3[]) => `${Math.round(vs[0]!.z / EPS)}|${vs.map(cle).sort().join("|")}`;
const bords = (vs: readonly Vec3[]): Ligne[] => vs.map((a, i) => ({ a, b: vs[(i + 1) % vs.length]! })).filter(l => distance2(l.a, l.b) > EPS ** 2);
function aire(vs: readonly Vec3[]): number {
  if (vs.length < 3) return 0;
  const o = vs[0]!;
  return bords(vs).reduce((acc, { a, b }) => acc + croix(a.x - o.x, a.y - o.y, b.x - o.x, b.y - o.y), 0) / 2;
}
function dedans(p: Vec3, vs: readonly Vec3[]): boolean {
  let interieur = false;
  for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
    const a = vs[i]!, b = vs[j]!;
    if ((a.y > p.y) !== (b.y > p.y) && p.x - a.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y)) interieur = !interieur;
  }
  return interieur;
}
function parametre(l: Ligne, p: Vec3): number {
  return ((p.x - l.a.x) * (l.b.x - l.a.x) + (p.y - l.a.y) * (l.b.y - l.a.y)) / distance2(l.a, l.b);
}
function surSegment(l: Ligne, p: Vec3): boolean {
  const t = parametre(l, p);
  return t >= -EPS && t <= 1 + EPS && distance2(p, point(l, t)) <= EPS ** 2;
}
function emprise(contour: readonly Vec3[]): Empreinte {
  return { contour, minX: Math.min(...contour.map(p => p.x)), minY: Math.min(...contour.map(p => p.y)), maxX: Math.max(...contour.map(p => p.x)), maxY: Math.max(...contour.map(p => p.y)) };
}
const dansEmpreinte = (p: Vec3, e: Empreinte) => p.x >= e.minX && p.x <= e.maxX && p.y >= e.minY && p.y <= e.maxY && dedans(p, e.contour);
const separables = (l: Ligne, m: Ligne) =>
  Math.max(l.a.x, l.b.x) + EPS < Math.min(m.a.x, m.b.x) || Math.max(m.a.x, m.b.x) + EPS < Math.min(l.a.x, l.b.x) ||
  Math.max(l.a.y, l.b.y) + EPS < Math.min(m.a.y, m.b.y) || Math.max(m.a.y, m.b.y) + EPS < Math.min(l.a.y, l.b.y);

function scinder(l: Ligne, m: Ligne, tl: number[], tm: number[]): void {
  if (separables(l, m)) return;
  const lx = l.b.x - l.a.x, ly = l.b.y - l.a.y, mx = m.b.x - m.a.x, my = m.b.y - m.a.y;
  const d = croix(lx, ly, mx, my);
  if (Math.abs(d) <= EPS * Math.hypot(lx, ly) * Math.hypot(mx, my)) {
    for (const p of [m.a, m.b]) if (surSegment(l, p)) tl.push(parametre(l, p));
    for (const p of [l.a, l.b]) if (surSegment(m, p)) tm.push(parametre(m, p));
    return;
  }
  const x = m.a.x - l.a.x, y = m.a.y - l.a.y;
  const t = croix(x, y, mx, my) / d, u = croix(x, y, lx, ly) / d;
  if (t >= -EPS && t <= 1 + EPS && u >= -EPS && u <= 1 + EPS) { tl.push(t); tm.push(u); }
}
function propre(ps: Vec3[]): Vec3[] {
  return ps.filter((b, i) => {
    const a = ps[(i + ps.length - 1) % ps.length]!, c = ps[(i + 1) % ps.length]!;
    return !surSegment({ a, b: c }, b);
  });
}
function interieursCommuns(p: readonly Vec3[], q: readonly Vec3[]): boolean {
  if (cleContour(p) === cleContour(q)) return true;
  const bp = bords(p), bq = bords(q);
  const strict = (v: Vec3, pol: readonly Vec3[], lignes: Ligne[]) => dedans(v, pol) && !lignes.some(l => surSegment(l, v));
  if (bp.some(l => strict(l.a, q, bq) || strict(point(l, 0.5), q, bq)) ||
      bq.some(l => strict(l.a, p, bp) || strict(point(l, 0.5), p, bp))) return true;
  return bp.some(l => bq.some(m => {
    const t: number[] = [], u: number[] = [];
    scinder(l, m, t, u);
    return t.length === 1 && u.length === 1 && t[0]! > EPS && t[0]! < 1 - EPS && u[0]! > EPS && u[0]! < 1 - EPS;
  }));
}

export function trouverPieces(m: Modele, niveau: Id): DetectionPieces {
  const n = m.annotations?.niveaux?.[niveau];
  if (!n) return vide();
  const murs = mursDuModele(m).filter(w => Math.abs((w.axe[0]?.z ?? Infinity) - n.altitude) <= EPS);
  if (!murs.length) return vide();
  if (murs.reduce((s, w) => s + w.axe.length * 2, 0) > MAX_SEGMENTS) return vide(true);
  const solides: Array<readonly Empreinte[]> = [];
  const ouverts = new Map<string, Vec3>();
  const ecarts = new Map<string, Vec3>();
  const axesNonFiables: Ligne[] = [];
  const axes = new Map(murs.map(w => [w.id, (w.ferme ? bords(w.axe) : bords(w.axe).slice(0, -1))]));
  for (const w of murs) {
    const e = empreinteMur(w, murs);
    if (e.erreur || !geometrieMurIntacte(m, w)) {
      const origine = w.axe[0]!;
      ecarts.set(cle(origine), origine);
      axesNonFiables.push(...(axes.get(w.id) ?? []));
      continue;
    }
    const loops = e.boucles.map(vs => emprise(vs.map(p => v3(p.x, p.y, n.altitude))));
    if (e.anneau) solides.push(loops); else for (const boucle of loops) solides.push([boucle]);
    if (!w.ferme) for (const fin of [w.axe[0]!, w.axe.at(-1)!]) {
      if (!murs.some(v => v !== w && axes.get(v.id)?.some(l => surSegment(l, fin)))) {
        const pos = v3(fin.x, fin.y, n.altitude);
        ouverts.set(cle(pos), pos);
      }
    }
  }
  const segments = solides.flatMap(e => e.flatMap(vs => bords(vs.contour)));
  if (segments.length > MAX_SEGMENTS) return vide(true);
  const coupes = segments.map(() => [0, 1]);
  for (let i = 0; i < segments.length; i++) for (let j = i + 1; j < segments.length; j++) scinder(segments[i]!, segments[j]!, coupes[i]!, coupes[j]!);
  const occupe = (p: Vec3) => solides.some(empreintes => empreintes.reduce((parite, e) => parite !== dansEmpreinte(p, e), false));
  const arcs = new Map<string, Ligne>();
  let evaluations = 0;
  for (const [i, l] of segments.entries()) {
    const ts = coupes[i]!.map(t => Math.max(0, Math.min(1, t))).sort((a, b) => a - b);
    for (let k = 1; k < ts.length; k++) {
      const a = point(l, ts[k - 1]!), b = point(l, ts[k]!);
      const longueur = Math.sqrt(distance2(a, b));
      if (longueur <= EPS * 4) continue;
      if (++evaluations > MAX_ARCS) return vide(true);
      const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
      const d = Math.min(EPS * 4, longueur * 0.1) / longueur;
      const dx = -(b.y - a.y) * d, dy = (b.x - a.x) * d;
      const g = occupe(v3(x + dx, y + dy, a.z)), dte = occupe(v3(x - dx, y - dy, a.z));
      if (g === dte) continue;
      const arc = g ? { a, b } : { a: b, b: a };
      const ka = cle(arc.a), kb = cle(arc.b);
      if (ka !== kb) arcs.set(`${ka}>${kb}`, arc);
    }
  }
  // Un contour simple a exactement une entrée et une sortie par sommet ; on refuse les nœuds ambigus.
  const parDepart = new Map<string, Ligne[]>(), entrees = new Map<string, number>();
  for (const arc of arcs.values()) {
    const k = cle(arc.a), fin = cle(arc.b);
    const ls = parDepart.get(k) ?? []; ls.push(arc); parDepart.set(k, ls);
    entrees.set(fin, (entrees.get(fin) ?? 0) + 1);
  }
  const vu = new Set<Ligne>(), anneaux: Vec3[][] = [];
  for (const premier of arcs.values()) {
    if (vu.has(premier)) continue;
    const pts: Vec3[] = [];
    let arc: Ligne | undefined = premier;
    while (arc && !vu.has(arc)) {
      vu.add(arc); pts.push(arc.a);
      const k = cle(arc.b), choix: Ligne[] = parDepart.get(k) ?? [];
      if (choix.length !== 1 || entrees.get(k) !== 1) { ecarts.set(k, arc.b); break; }
      arc = choix[0];
    }
    if (arc === premier && pts.length >= 3) anneaux.push(propre(pts));
  }
  const existants = Object.values(m.annotations?.locaux ?? {}).flatMap(l => {
    const face = m.racine.faces[l.face];
    if (!face) return [];
    const vs = positionsFace(m.racine, face).exterieur;
    return vs.length >= 3 && vs.every(v => Math.abs(v.z - n.altitude) <= EPS) ? [vs] : [];
  });
  const ilots = anneaux.filter(p => aire(p) > EPS ** 2);
  const pieces = anneaux.filter(p => aire(p) < -(EPS ** 2)).flatMap(vs => {
    // Une face simple ne représente pas les murs îlots ; refus documenté plutôt qu'une aire fausse.
    const contour = bords(vs);
    const nonFiable = axesNonFiables.some(l => dedans(l.a, vs) || dedans(l.b, vs) || contour.some(c => {
      const coupes: number[] = [];
      scinder(c, l, coupes, []);
      return coupes.length > 0;
    }));
    if (nonFiable || ilots.some(p => dedans(p[0]!, vs)) || [...ecarts.values()].some(p => dedans(p, vs) || contour.some(l => surSegment(l, p)))) {
      ecarts.set(cle(vs[0]!), vs[0]!);
      return [];
    }
    if (existants.some(p => interieursCommuns(p, vs))) return [];
    return [{ id: cleContour(vs), contour: [...vs].reverse(), surface: Math.abs(aire(vs)) }];
  });
  pieces.sort((a, b) => a.id.localeCompare(b.id));
  return { pieces, ouvertures: [...ouverts.values()], ecarts: [...ecarts.values()], limite: false };
}

export type CreationPieces = { readonly ok: true; readonly modele: Modele; readonly ids: readonly Id[] } |
  { readonly ok: false; readonly erreur: "selection" | "nom" | "geometrie" };
export function creerLocauxDetectes(m: Modele, niveau: Id, choix: readonly { readonly id: string; readonly nom: string; readonly usage?: string }[]): CreationPieces {
  if (!choix.length || new Set(choix.map(p => p.id)).size !== choix.length) return { ok: false, erreur: "selection" };
  if (choix.some(p => !p.nom.trim())) return { ok: false, erreur: "nom" };
  const disponibles = new Map(trouverPieces(m, niveau).pieces.map(p => [p.id, p]));
  let travail = m;
  const ids: Id[] = [];
  for (const c of choix) {
    const p = disponibles.get(c.id);
    if (!p) return { ok: false, erreur: "selection" };
    const avant = travail.racine.faces;
    try {
      const r = ajouterFaceContour(travail, p.contour, v3(0, 0, 1));
      const nouvelles = Object.values(r.modele.racine.faces).filter(f => !avant[f.id]);
      if (nouvelles.length !== 1 || Object.keys(avant).some(id => r.modele.racine.faces[id] !== avant[id])) return { ok: false, erreur: "geometrie" };
      const f = nouvelles[0]!;
      const vs = positionsFace(r.modele.racine, f).exterieur;
      if (f.trous.length || Math.abs(aire(vs) - p.surface) > EPS || localDeLaFace(r.modele, f.id)) return { ok: false, erreur: "geometrie" };
      const cree = creerLocal(r.modele, f.id, { numero: numeroSuivant(r.modele), nom: c.nom, ...(c.usage?.trim() ? { usage: c.usage } : {}) });
      if (!cree.ok) return { ok: false, erreur: cree.erreur === "nom" ? "nom" : "geometrie" };
      travail = cree.modele; ids.push(cree.id);
    } catch {
      return { ok: false, erreur: "geometrie" };
    }
  }
  return { ok: true, modele: travail, ids };
}
