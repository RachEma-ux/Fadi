/** Axes d’ossature bois communs. Le noyau ne connaît ni les unités métier ni le modèle d’un consommateur. */
export interface PointCharpente { readonly x: number; readonly y: number }
export interface SectionCharpente { readonly largeur: { readonly value: number }; readonly hauteur: { readonly value: number } }
export type RoleCharpente = "sabliere" | "faitiere" | "chevron";
export interface GeometrieCharpente {
  readonly pans: readonly (readonly PointCharpente[])[];
  readonly hauteur: (p: PointCharpente) => number;
  readonly faitage: readonly [PointCharpente, PointCharpente] | null;
}
export interface AxeCharpente<S extends SectionCharpente> {
  readonly role: RoleCharpente; readonly a: PointCharpente; readonly b: PointCharpente;
  readonly za: number; readonly zb: number; readonly section: S; readonly rotation: number; readonly repere: string;
}
const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
const P = (x: number, y: number): PointCharpente => ({ x: r6(x), y: r6(y) });

/** Intersection d'une droite s = const (repère u, n du pan) avec un polygone : étendue [dmin, dmax] en d, ou null. */
function etendueD(poly: readonly { x: number; y: number }[], s: (p: { x: number; y: number }) => number, d: (p: { x: number; y: number }) => number, sv: number): [number, number] | null {
  const ds: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
    const sa = s(a) - sv, sb = s(b) - sv;
    if ((sa <= 0 && sb > 0) || (sa > 0 && sb <= 0)) { const t = sa / (sa - sb); ds.push(d(a) + (d(b) - d(a)) * t); }
  }
  if (ds.length < 2) return null;
  return [Math.min(...ds), Math.max(...ds)];
}

export function axesCharpente<S extends SectionCharpente>(
  toit: { readonly contour: readonly PointCharpente[]; readonly z0: number },
  geo: GeometrieCharpente, entraxe: number, chevron: S, panne: S,
): AxeCharpente<S>[] {
  const c = toit.contour;
  if (c.length < 3 || entraxe <= 0) return [];
  const e0 = c[0]!, e1 = c[1]!;
  const L = Math.hypot(e1.x - e0.x, e1.y - e0.y);
  if (L < 1e-9) return [];
  const u = { x: (e1.x - e0.x) / L, y: (e1.y - e0.y) / L };
  const aireS = c.reduce((acc, p, i) => { const q = c[(i + 1) % c.length]!; return acc + p.x * q.y - q.x * p.y; }, 0);
  let nv = { x: -u.y, y: u.x };
  if (aireS < 0) nv = { x: -nv.x, y: -nv.y };
  const s = (p: { x: number; y: number }) => (p.x - e0.x) * u.x + (p.y - e0.y) * u.y;
  const d = (p: { x: number; y: number }) => (p.x - e0.x) * nv.x + (p.y - e0.y) * nv.y;
  const at = (sv: number, dv: number) => P(e0.x + u.x * sv + nv.x * dv, e0.y + u.y * sv + nv.y * dv);
  const out: AxeCharpente<S>[] = [];
  // Repères de débit numérotés par rôle (LI01, SA01, MO01, MO02…).
  const compteurs = new Map<RoleCharpente, number>();
  const rep = (role: RoleCharpente) => { const k = (compteurs.get(role) ?? 0) + 1; compteurs.set(role, k); return `${role.slice(0, 2).toUpperCase()}${String(k).padStart(2, "0")}`; };
  const hc = chevron.hauteur.value, hp = panne.hauteur.value;
  // Pannes sablières : arêtes du contour dont les deux extrémités sont à l'égout (hauteur nulle).
  for (let i = 0; i < c.length; i++) {
    const a = c[i]!, b = c[(i + 1) % c.length]!;
    const milieu = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (geo.hauteur(a) < 1e-9 && geo.hauteur(b) < 1e-9 && geo.hauteur(milieu) < 1e-9 && Math.hypot(b.x - a.x, b.y - a.y) > 1e-9) out.push({ role: "sabliere", a: P(a.x, a.y), b: P(b.x, b.y), za: r6(toit.z0 - hp / 2), zb: r6(toit.z0 - hp / 2), section: panne, rotation: 0, repere: rep("sabliere") });
  }
  // Panne faîtière.
  if (geo.faitage) {
    const [fa, fb] = geo.faitage;
    const zf = toit.z0 + geo.hauteur(fa) - hp / 2;
    out.push({ role: "faitiere", a: P(fa.x, fa.y), b: P(fb.x, fb.y), za: r6(zf), zb: r6(zf), section: panne, rotation: 0, repere: rep("faitiere") });
  }
  // Chevrons : sur chaque pan, lignes s = const à l'entraxe, de la rive basse à la rive haute du pan.
  for (const pan of geo.pans) {
    const ss = pan.map(s);
    const smin = Math.min(...ss), smax = Math.max(...ss);
    const lc = chevron.largeur.value;
    const pos: number[] = [];
    for (let sv = smin + lc / 2; sv < smax - lc / 2 - 1e-9; sv += entraxe) pos.push(sv);
    pos.push(smax - lc / 2);
    for (const sv of pos) {
      const ext = etendueD(pan, s, d, sv);
      if (!ext || ext[1] - ext[0] < 1e-6) continue;
      const pa = at(sv, ext[0]), pb = at(sv, ext[1]);
      const za = toit.z0 + geo.hauteur(pa) - hc / 2, zb = toit.z0 + geo.hauteur(pb) - hc / 2;
      // Du bas vers le haut.
      const bas = za <= zb;
      out.push({ role: "chevron", a: bas ? pa : pb, b: bas ? pb : pa, za: r6(Math.min(za, zb)), zb: r6(Math.max(za, zb)), section: chevron, rotation: 0, repere: rep("chevron") });
    }
  }
  return out;
}
