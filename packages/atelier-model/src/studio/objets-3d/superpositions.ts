import type { StudioPoint3 } from "../exporteurs/maillage.js";

/**
 * Superpositions entre volumes fermés (IP-4a) : volume **commun** à deux maillages triangulés, pour signaler ce que les
 * quantités compteraient deux fois. Rien n'est corrigé.
 *
 * Calcul exact aux arrondis près, sans échantillonnage : à la verticale d'un point, un corps fermé orienté est la somme
 * signée de ce qui est sous chacune de ses faces (+ pour une face tournée vers le haut, − vers le bas). Le volume commun
 * est donc la somme, sur les couples de faces, de l'intégrale du plus bas des deux plans sur l'intersection des deux
 * triangles vus en plan : un polygone convexe, coupé en deux là où les plans se croisent. Une face verticale ne compte pas.
 *
 * Le nombre de couples de faces est plafonné. Une paire au-delà du plafond est **non évaluée** et comptée comme telle :
 * jamais « aucune superposition ». Pur.
 */

export interface StudioCorpsFerme { id: string; sommets: readonly StudioPoint3[]; faces: readonly (readonly [number, number, number])[]; volume: number }

/** Seuils et plafonds, affichés avec le résultat (réglages du calcul, pas des valeurs métier). */
export const STUDIO_SUPERPOSITION = Object.freeze({
  /** Volume commun signalé à partir de (m³). */
  volumeMin: 0.001,
  /** … et à partir de cette part du plus petit des deux volumes. */
  partMin: 0.01,
  /** Écart relatif sous lequel deux volumes sont dits superposés en entier. */
  toleranceEntier: 0.001,
  /** Couples de faces comparés au plus pour une paire d'objets, puis en tout. */
  couplesPaire: 1_000_000,
  couplesTotal: 5_000_000,
  /** Faces relues au plus, toutes paires confondues, pour préparer ces comparaisons. */
  facesExaminees: 5_000_000,
} as const);

export interface StudioSuperposition {
  a: string;
  b: string;
  /** Volume commun (m³). */
  volume: number;
  /** `entier` : les deux occupent le même volume ; `inclus` : le plus petit est entièrement dans l'autre. */
  etendue: "entier" | "inclus" | "partiel";
}
export interface StudioRechercheSuperpositions {
  superpositions: StudioSuperposition[];
  /** Paires dont les emprises se croisent, mais au-delà du plafond de calcul : non évaluées. */
  nonEvaluees: number;
}

type P = readonly [x: number, y: number];
interface Boite { min: StudioPoint3; max: StudioPoint3 }
/** Face vue en plan (sens direct), son signe, et son plan z = a·x + b·y + c. */
interface Face { t: readonly [P, P, P]; signe: 1 | -1; a: number; b: number; c: number; x0: number; x1: number; y0: number; y1: number }

function boiteDe(c: StudioCorpsFerme): Boite {
  const min = { x: Infinity, y: Infinity, z: Infinity }, max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const p of c.sommets) for (const k of ["x", "y", "z"] as const) { min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]); }
  return { min, max };
}

/** Faces non verticales qui touchent en plan l'emprise commune, rapportées à son centre `o`. */
function facesUtiles(c: StudioCorpsFerme, o: StudioPoint3, dx: number, dy: number): Face[] {
  const out: Face[] = [];
  for (const f of c.faces) {
    const [p, q, r] = f.map((i) => { const s = c.sommets[i]!; return { x: s.x - o.x, y: s.y - o.y, z: s.z - o.z }; }) as [StudioPoint3, StudioPoint3, StudioPoint3];
    const x0 = Math.min(p.x, q.x, r.x), x1 = Math.max(p.x, q.x, r.x), y0 = Math.min(p.y, q.y, r.y), y1 = Math.max(p.y, q.y, r.y);
    if (x0 >= dx || x1 <= -dx || y0 >= dy || y1 <= -dy) continue;
    const ux = q.x - p.x, uy = q.y - p.y, uz = q.z - p.z, vx = r.x - p.x, vy = r.y - p.y, vz = r.z - p.z, d = ux * vy - uy * vx;
    if (Math.abs(d) < 1e-12) continue;
    const a = (uz * vy - uy * vz) / d, b = (ux * vz - uz * vx) / d;
    out.push({ t: d > 0 ? [[p.x, p.y], [q.x, q.y], [r.x, r.y]] : [[p.x, p.y], [r.x, r.y], [q.x, q.y]], signe: d > 0 ? 1 : -1, a, b, c: p.z - a * p.x - b * p.y, x0, x1, y0, y1 });
  }
  return out;
}

/** Part d'un polygone convexe où a·x + b·y + c ≥ 0. */
function garder(l: readonly P[], a: number, b: number, c: number): P[] {
  const out: P[] = [], n = l.length;
  for (let i = 0; i < n; i++) {
    const p = l[i]!, q = l[(i + 1) % n]!, u = a * p[0] + b * p[1] + c, v = a * q[0] + b * q[1] + c;
    if (u >= 0) out.push(p);
    if ((u > 0 && v < 0) || (u < 0 && v > 0)) { const r = u / (u - v); out.push([p[0] + r * (q[0] - p[0]), p[1] + r * (q[1] - p[1])]); }
  }
  return out;
}
/** Intégrale du plan z = a·x + b·y + c sur un polygone convexe direct. */
function sous(l: readonly P[], f: Face): number {
  let s = 0;
  for (let i = 1; i + 1 < l.length; i++) {
    const p = l[0]!, q = l[i]!, r = l[i + 1]!, aire = ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) / 2;
    s += aire * ((f.a * (p[0] + q[0] + r[0]) + f.b * (p[1] + q[1] + r[1])) / 3 + f.c);
  }
  return s;
}
function commun(f: Face, g: Face): number {
  let l: P[] = [...f.t];
  for (let i = 0; i < 3 && l.length > 2; i++) { const p = g.t[i]!, q = g.t[(i + 1) % 3]!; l = garder(l, p[1] - q[1], q[0] - p[0], p[0] * q[1] - p[1] * q[0]); }
  if (l.length < 3) return 0;
  // Le plus bas des deux plans : f là où g − f ≥ 0, g ailleurs.
  const a = g.a - f.a, b = g.b - f.b, c = g.c - f.c;
  return sous(garder(l, a, b, c), f) + sous(garder(l, -a, -b, -c), g);
}

interface Preparation { A: Face[]; B: Face[] }
/** Faces utiles d'une paire dont les emprises se croisent : leur nombre fixe le coût, avant tout calcul. */
function preparer(a: StudioCorpsFerme, b: StudioCorpsFerme, p: Boite, q: Boite): Preparation {
  const cotes = (["x", "y", "z"] as const).map((k) => [Math.max(p.min[k], q.min[k]), Math.min(p.max[k], q.max[k])] as const);
  const [x, y, z] = cotes.map(([m, n]) => ({ centre: (m + n) / 2, demi: (n - m) / 2 })) as [{ centre: number; demi: number }, { centre: number; demi: number }, { centre: number; demi: number }];
  const o = { x: x.centre, y: y.centre, z: z.centre };
  return { A: facesUtiles(a, o, x.demi, y.demi), B: facesUtiles(b, o, x.demi, y.demi) };
}
function volumeCommun({ A, B }: Preparation): number {
  let v = 0;
  for (const f of A) for (const g of B) if (f.x0 < g.x1 && g.x0 < f.x1 && f.y0 < g.y1 && g.y0 < f.y1) v += f.signe * g.signe * commun(f, g);
  return Math.max(0, v);
}

/** Emprise commune au moins égale au seuil : écarte sans rien allouer presque toutes les paires d'un grand bâtiment. */
function seCroisent(p: Boite, q: Boite): boolean {
  const x = Math.min(p.max.x, q.max.x) - Math.max(p.min.x, q.min.x);
  if (!(x > 0)) return false;
  const y = Math.min(p.max.y, q.max.y) - Math.max(p.min.y, q.min.y);
  if (!(y > 0)) return false;
  const z = Math.min(p.max.z, q.max.z) - Math.max(p.min.z, q.min.z);
  return z > 0 && x * y * z >= STUDIO_SUPERPOSITION.volumeMin;
}

/** Superpositions de tous les corps, deux à deux, dans l'ordre reçu ; les plus grandes d'abord. */
export function studioSuperpositions(corps: readonly StudioCorpsFerme[], plafonds: { couplesPaire: number; couplesTotal: number } = STUDIO_SUPERPOSITION): StudioRechercheSuperpositions {
  const S = STUDIO_SUPERPOSITION, boites = corps.map(boiteDe), out: StudioSuperposition[] = [];
  let couples = 0, examens = 0, nonEvaluees = 0;
  corps.forEach((a, i) => {
    for (let j = i + 1; j < corps.length; j++) {
      if (!seCroisent(boites[i]!, boites[j]!)) continue;
      // Préparer une paire relit toutes ses faces : ce travail a son propre plafond.
      const b = corps[j]!, faces = a.faces.length + b.faces.length;
      if (examens + faces > S.facesExaminees) { nonEvaluees++; continue; }
      examens += faces;
      const paire = preparer(a, b, boites[i]!, boites[j]!);
      const n = paire.A.length * paire.B.length;
      if (n > plafonds.couplesPaire || couples + n > plafonds.couplesTotal) { nonEvaluees++; continue; }
      couples += n;
      const volume = volumeCommun(paire), petit = Math.min(a.volume, b.volume), grand = Math.max(a.volume, b.volume);
      if (volume < S.volumeMin || volume < S.partMin * petit) continue;
      const plein = (v: number) => volume >= v * (1 - S.toleranceEntier);
      out.push({ a: a.id, b: b.id, volume, etendue: plein(grand) ? "entier" : plein(petit) ? "inclus" : "partiel" });
    }
  });
  return { superpositions: out.sort((x, y) => y.volume - x.volume || (x.a + x.b < y.a + y.b ? -1 : 1)), nonEvaluees };
}
