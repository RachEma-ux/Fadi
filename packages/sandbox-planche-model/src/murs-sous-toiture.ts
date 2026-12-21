/** Géométrie pure d'un mur sous des faces planes de toiture, en coordonnées du dessin. */
import type { Id } from "./geometrie-libre.js";
import { triangulerFace } from "./maillage.js";
import type { Vec3 } from "./vecteur.js";

export interface SousFacePourMurs {
  /** Contours convexes, avec Z absolu de la sous-face (jamais la couverture supérieure). */
  readonly pans: readonly (readonly Vec3[])[];
  readonly niveau: Id | null;
}

export interface ProfilMurSousToiture extends SousFacePourMurs {
  readonly toiture: Id;
}

const TOL = 1e-8;
const croix = (a: Vec3, b: Vec3, p: Vec3): number => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
const cle = (p: Vec3): string => `${Math.round(p.x / TOL)}:${Math.round(p.y / TOL)}`;
const proche = (a: Vec3, b: Vec3): boolean => Math.hypot(a.x - b.x, a.y - b.y) <= TOL;

function aireSignee(b: readonly Vec3[]): number {
  const o = b[0]!;
  let s = 0;
  for (let i = 1; i + 1 < b.length; i++) s += croix(o, b[i]!, b[i + 1]!);
  return s / 2;
}

function orienter(b: readonly Vec3[], direct: boolean): Vec3[] {
  return (aireSignee(b) > 0) === direct ? [...b] : [...b].reverse();
}

function intersection(origine: readonly Vec3[], clip: readonly Vec3[]): Vec3[] {
  let p = [...origine];
  for (let i = 0; i < clip.length && p.length; i++) {
    const a = clip[i]!, b = clip[(i + 1) % clip.length]!;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d <= TOL) continue;
    const sen = (v: Vec3) => croix(a, b, v) / d;
    const suivant: Vec3[] = [];
    for (let j = 0; j < p.length; j++) {
      const u = p[j]!, v = p[(j + 1) % p.length]!;
      const su = sen(u), sv = sen(v);
      if (su >= -TOL) suivant.push(u);
      if ((su > TOL && sv < -TOL) || (su < -TOL && sv > TOL)) {
        const t = su / (su - sv);
        suivant.push({ x: u.x + t * (v.x - u.x), y: u.y + t * (v.y - u.y), z: u.z });
      }
    }
    p = suivant.filter((v, j) => !j || !proche(v, suivant[j - 1]!));
    if (p.length > 1 && proche(p[0]!, p[p.length - 1]!)) p.pop();
  }
  return p;
}

interface PlanSousFace {
  readonly contour: readonly Vec3[];
  readonly z: (p: Vec3) => number;
}

function lirePlans(pans: SousFacePourMurs["pans"]): PlanSousFace[] | null {
  const plans: PlanSousFace[] = [];
  for (const brut of pans) {
    if (brut.length < 3 || !brut.every((p) => [p.x, p.y, p.z].every(Number.isFinite))) return null;
    const contour = orienter(brut, true);
    if (aireSignee(contour) <= TOL * TOL) return null;
    const a = contour[0]!;
    const b = contour[1]!;
    const c = contour.slice(2).find((p) => Math.abs(croix(a, b, p)) > TOL * TOL);
    if (!c) return null;
    const det = croix(a, b, c);
    const zx = ((b.z - a.z) * (c.y - a.y) - (c.z - a.z) * (b.y - a.y)) / det;
    const zy = ((b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z)) / det;
    const z = (p: Vec3) => a.z + (p.x - a.x) * zx + (p.y - a.y) * zy;
    if (!contour.every((p, i) => Math.abs(z(p) - p.z) <= 1e-6 && croix(p, contour[(i + 1) % contour.length]!, contour[(i + 2) % contour.length]!) >= -TOL)) return null;
    plans.push({ contour, z });
  }
  return plans.length ? plans : null;
}

/** Revient à une altitude unique, même sur une arête de faîtage ; une couture incohérente est refusée. */
function pointHaut(p: Vec3, plans: readonly PlanSousFace[]): Vec3 | null {
  let z: number | null = null;
  for (const { contour, z: projeter } of plans) {
    if (!contour.every((a, i) => {
      const b = contour[(i + 1) % contour.length]!;
      return croix(a, b, p) >= -TOL * Math.hypot(b.x - a.x, b.y - a.y);
    })) continue;
    const h = projeter(p);
    if (!Number.isFinite(h) || (z !== null && Math.abs(z - h) > 1e-6)) return null;
    z ??= h;
  }
  return z === null || z <= p.z + 1e-5 ? null : { ...p, z };
}

/** Maillage exact, par découpe planaire des empreintes existantes, jamais un rehaussement d'après l'axe seul. */
export function facesMurSousToiture(boucles: readonly (readonly Vec3[])[], anneau: boolean, pans: SousFacePourMurs["pans"]): Vec3[][][] | null {
  const plans = lirePlans(pans);
  if (!plans || !boucles.length || boucles.some((b) => b.length < 3)) return null;
  const faces: Vec3[][][] = [];
  const emprises = anneau ? [[...boucles].sort((a, b) => Math.abs(aireSignee(b)) - Math.abs(aireSignee(a)))] : boucles.map((b) => [b]);
  for (const emprise of emprises) {
    const ext = orienter(emprise[0]!, true);
    const trous = emprise.slice(1).map((b) => orienter(b, false));
    const points = [ext, ...trous].flat();
    const triangles = triangulerFace(ext, trous, { x: 0, y: 0, z: 1 }, { strict: true });
    if (!triangles.length) return null;
    const compartiments: Vec3[][] = [];
    const pointsParCle = new Map<string, Vec3>();
    let aire = 0;
    for (let i = 0; i < triangles.length; i += 3) {
      const tri = orienter(triangles.slice(i, i + 3).map((j) => points[j]!), true);
      for (const plan of plans) {
        const q = intersection(tri, plan.contour);
        if (q.length < 3) continue;
        const aq = aireSignee(q);
        if (aq <= TOL * TOL) continue;
        aire += aq;
        compartiments.push(q);
        for (const p of q) pointsParCle.set(cle(p), p);
      }
    }
    const attendue = aireSignee(ext) + trous.reduce((s, b) => s + aireSignee(b), 0);
    if (attendue <= TOL || Math.abs(attendue - aire) > 1e-7 * Math.max(1, attendue)) return null;
    const sommetHaut = new Map<string, Vec3>();
    for (const [id, p] of pointsParCle) {
      const h = pointHaut(p, plans);
      if (!h) return null;
      sommetHaut.set(id, h);
    }
    for (const q of compartiments) faces.push([q.map((p) => sommetHaut.get(cle(p))!)]);
    // Chaque segment d'origine possède une face latérale unique. Les points aux coutures du toit restent sur ses
    // arêtes, sans créer un montant intérieur artificiel qui empêcherait une baie de traverser un faîtage.
    const bas: Vec3[][] = [];
    for (const boucle of [ext, ...trous]) {
      const basBoucle: Vec3[] = [];
      for (let i = 0; i < boucle.length; i++) {
        const a = boucle[i]!, b = boucle[(i + 1) % boucle.length]!;
        const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy);
        if (l <= TOL) return null;
        const bord = [...pointsParCle.values()].flatMap((p) => {
          const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l;
          return t >= -TOL && t <= l + TOL && Math.abs(croix(a, b, p)) <= TOL * l ? [{ p, t }] : [];
        }).sort((u, v) => u.t - v.t).map(({ p }) => p);
        if (bord.length < 2 || !proche(bord[0]!, a) || !proche(bord[bord.length - 1]!, b)) return null;
        basBoucle.push(...bord.slice(0, -1));
        faces.push([[...bord, ...bord.map((p) => sommetHaut.get(cle(p))!).reverse()]]);
      }
      bas.push(basBoucle.reverse());
    }
    faces.push(bas);
  }
  return faces;
}

export function estProfilMurSousToiture(v: unknown): v is ProfilMurSousToiture {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const p = v as Record<string, unknown>;
  return typeof p["toiture"] === "string" && /^t[0-9]+$/.test(p["toiture"]) &&
    (p["niveau"] === null || typeof p["niveau"] === "string") &&
    Array.isArray(p["pans"]) && p["pans"].length > 0 && p["pans"].length <= 32 &&
    p["pans"].every((b: unknown) => Array.isArray(b) && b.length >= 3 && b.length <= 512 && b.every((s: unknown) =>
      typeof s === "object" && s !== null && ["x", "y", "z"].every((k) => Number.isFinite((s as Record<string, unknown>)[k]))));
}
