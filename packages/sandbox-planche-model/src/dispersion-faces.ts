import { echantillonnerPoints } from "./points-dispersion.js";
import { creerTirage, type Graine } from "./variation.js";
import { add, cross, dist, len, normalize, scale, sub, type Vec3 } from "./vecteur.js";

export interface TriangleDispersion {
  readonly a: Vec3;
  readonly b: Vec3;
  readonly c: Vec3;
  readonly normale?: Vec3;
}
export interface ReglagesDispersionFaces {
  readonly graine: Graine;
  readonly quantite: { readonly genre: "nombre" | "densite"; readonly valeur: number };
  readonly ecart: number;
  readonly angle: readonly [number, number];
  readonly echelle: readonly [number, number];
  readonly normale: boolean;
}

const MAX_POSES = 2000;
const MAX_TRIANGLES = 100000;
const MAX_ESSAIS = 200000;
const finie = (p: Vec3) => [p.x, p.y, p.z].every(Number.isFinite);

export function proposerDispersionFaces(triangles: readonly TriangleDispersion[], r: ReglagesDispersionFaces) {
  if (triangles.length > MAX_TRIANGLES) return { ok: false, raison: "triangles", limite: MAX_TRIANGLES } as const;
  const valideIntervalle = ([a, b]: readonly [number, number]) => Number.isFinite(a) && Number.isFinite(b) && a <= b;
  if (!Number.isFinite(r.quantite.valeur) || r.quantite.valeur <= 0 || !Number.isFinite(r.ecart) || r.ecart < 0
      || !valideIntervalle(r.angle) || !valideIntervalle(r.echelle) || r.echelle[0] <= 0 || Math.max(Math.abs(r.angle[0]), Math.abs(r.angle[1])) > 360
      || (typeof r.graine === "number" ? !Number.isFinite(r.graine) : !r.graine.trim())) return { ok: false, raison: "reglages" } as const;
  const valides: Array<TriangleDispersion & { cumul: number; direction: Vec3 }> = [];
  let aire = 0;
  for (const t of triangles) {
    if (![t.a, t.b, t.c].every(finie) || (t.normale && !finie(t.normale))) return { ok: false, raison: "coordonnees" } as const;
    const n = cross(sub(t.b, t.a), sub(t.c, t.a));
    const mesure = len(n) / 2;
    if (!Number.isFinite(mesure)) return { ok: false, raison: "coordonnees" } as const;
    if (mesure <= 1e-14) continue;
    aire += mesure;
    if (!Number.isFinite(aire)) return { ok: false, raison: "coordonnees" } as const;
    const direction = t.normale && len(t.normale) > 1e-9 ? normalize(t.normale) : normalize(n);
    valides.push({ ...t, cumul: aire, direction });
  }
  if (!valides.length) return { ok: false, raison: "faces" } as const;
  const attendu = r.quantite.genre === "nombre" ? r.quantite.valeur : Math.round(aire * r.quantite.valeur);
  if (!Number.isInteger(attendu) || attendu < 1) return { ok: false, raison: "quantite", attendu } as const;
  if (attendu > MAX_POSES) return { ok: false, raison: "plafond", attendu, limite: MAX_POSES } as const;
  const tirage = creerTirage(r.graine);
  const pose = echantillonnerPoints({
    candidats: Math.min(MAX_ESSAIS, Math.max(1000, attendu * 60)),
    objectif: attendu, maximum: attendu, distanceMin: r.ecart, budgetComparaisons: 1_000_000,
    dessiner: () => {
      const d = tirage.suivant() * aire;
      let l = 0, h = valides.length - 1;
      while (l < h) {
        const i = (l + h) >>> 1;
        if (d < valides[i]!.cumul) h = i; else l = i + 1;
      }
      const t = valides[l]!, u = Math.sqrt(tirage.suivant()), v = tirage.suivant();
      return { position: add(t.a, add(scale(sub(t.b, t.a), u * (1 - v)), scale(sub(t.c, t.a), u * v))), normale: t.direction };
    },
    accepter: () => true,
    distance: (a, b) => dist(a.position, b.position),
  });
  if ("limite" in pose) return { ok: false, raison: "budget", attendu, disponible: pose.limite } as const;
  if (!("points" in pose) || pose.points.length !== attendu) return { ok: false, raison: "ecart", attendu, disponible: "points" in pose ? pose.points.length : 0 } as const;
  const poses = pose.points.map((p) => ({
    position: p.position,
    angle: tirage.entre(...r.angle),
    echelle: tirage.entre(...r.echelle),
    ...(r.normale ? { normale: p.normale } : {}),
  }));
  return { ok: true, aire, attendu, poses } as const;
}
