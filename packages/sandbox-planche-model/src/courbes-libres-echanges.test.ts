/** F03, lot 3 (point 86) : conversions exactes par points → Bézier, Bézier ↔ SPLINE (DXF). */
import { describe, expect, it } from "vitest";
import { type ControleCourbe, MSG_SPLINE_DEGRE, MSG_SPLINE_NOEUDS, bezierDeSpline, nombreTravees, plusProcheSurCourbe, pointSurTravee, splineDeCourbe, versBezier } from "./courbes-libres.js";
import { type Vec3, dist, v3 } from "./vecteur.js";

const BEZ: ControleCourbe = { type: "bezier", fermee: false, ancres: [{ point: v3(0, 0, 0) }, { point: v3(3, 2, 0), entree: v3(2, 2, 0), sortie: v3(4, 2, 0) }, { point: v3(6, 0, 0) }] };
const PTS: ControleCourbe = { type: "points", fermee: true, points: [v3(0, 0, 0), v3(4, 1, 0), v3(5, 4, 0), v3(1, 3, 0)] };
/** Point d'une B-spline au paramètre u (algorithme de de Boor). */
function deBoor(p: number, U: readonly number[], P: readonly Vec3[], u: number): Vec3 {
  let k = p;
  while (k < P.length - 1 && u >= U[k + 1]!) k++;
  const d = P.slice(k - p, k + 1).map((q) => ({ ...q }));
  for (let r = 1; r <= p; r++) for (let j = p; j >= r; j--) {
    const i = j + k - p;
    const a = (u - U[i]!) / (U[i + p - r + 1]! - U[i]!);
    d[j] = { x: (1 - a) * d[j - 1]!.x + a * d[j]!.x, y: (1 - a) * d[j - 1]!.y + a * d[j]!.y, z: (1 - a) * d[j - 1]!.z + a * d[j]!.z };
  }
  return d[p]!;
}

/** Même courbe, travée par travée et au même paramètre (les points d'`echantillonner` sont sur des cordes fines). */
const memeForme = (a: ControleCourbe, b: ControleCourbe) => {
  expect(nombreTravees(b)).toBe(nombreTravees(a));
  for (let i = 0; i < nombreTravees(a); i++) for (let k = 0; k <= 16; k++) expect(dist(pointSurTravee(a, i, k / 16), pointSurTravee(b, i, k / 16))).toBeLessThan(1e-9);
};

describe("conversions exactes (échanges)", () => {
  it("une courbe par points devient une Bézier exacte (même forme, mêmes points)", () => {
    const b = versBezier(PTS);
    expect(b.ancres).toHaveLength(4);
    expect(b.fermee).toBe(true);
    memeForme(PTS, b);
    expect(versBezier(BEZ)).toBe(BEZ);
  });

  it("SPLINE de degré 3 d'une courbe : 3n + 1 points, vecteur nodal serré ; relue, la même courbe", () => {
    const s = splineDeCourbe(BEZ);
    expect(s.degre).toBe(3);
    expect(s.points).toHaveLength(7);
    expect(s.noeuds).toEqual([0, 0, 0, 0, 1, 1, 1, 2, 2, 2, 2]);
    const r = bezierDeSpline(s.degre, s.noeuds, s.points);
    expect(r.ancres).toHaveLength(3);
    memeForme(BEZ, r);
    const f = splineDeCourbe(PTS);
    const rf = bezierDeSpline(f.degre, f.noeuds, f.points, f.fermee);
    expect(rf.fermee).toBe(true);
    memeForme(PTS, rf);
  });

  it("B-spline uniforme serrée de degré 3 et 2 : insertion de nœuds, même forme ; degré 1 : points d'angle", () => {
    const P = [v3(0, 0, 0), v3(1, 2, 0), v3(3, 2, 0), v3(4, 0, 0), v3(6, 1, 0)];
    const b3 = bezierDeSpline(3, [0, 0, 0, 0, 1, 2, 2, 2, 2], P);
    expect(b3.ancres).toHaveLength(3);
    expect(b3.ancres[0]!.point).toEqual(P[0]);
    expect(b3.ancres[2]!.point).toEqual(P[4]);
    // Chaque point de la B-spline (de Boor) est sur la Bézier obtenue.
    const U = [0, 0, 0, 0, 1, 2, 2, 2, 2];
    for (let k = 0; k <= 20; k++) expect(plusProcheSurCourbe(b3, deBoor(3, U, P, (2 * k) / 20))!.distance).toBeLessThan(1e-7);
    const b2 = bezierDeSpline(2, [0, 0, 0, 1, 2, 3, 3, 3], P);
    expect(b2.ancres).toHaveLength(4);
    const b1 = bezierDeSpline(1, [0, 0, 1, 2, 3, 4, 4], P);
    expect(b1.ancres.every((a) => !a.entree && !a.sortie)).toBe(true);
  });

  it("refus motivés : degré 4, vecteur nodal non serré", () => {
    const P = [v3(0, 0, 0), v3(1, 1, 0), v3(2, 0, 0), v3(3, 1, 0), v3(4, 0, 0)];
    expect(() => bezierDeSpline(4, [0, 0, 0, 0, 0, 1, 1, 1, 1, 1], P)).toThrow(MSG_SPLINE_DEGRE);
    expect(() => bezierDeSpline(3, [0, 1, 2, 3, 4, 5, 6, 7, 8], P)).toThrow(MSG_SPLINE_NOEUDS);
    // Nœud intérieur de multiplicité 4 (> degré) : deux morceaux disjoints, refusés plutôt que recousus.
    const P8 = [v3(0, 0, 0), v3(1, 1, 0), v3(2, 1, 0), v3(3, 0, 0), v3(10, 0, 0), v3(11, 1, 0), v3(12, 1, 0), v3(13, 0, 0)];
    expect(() => bezierDeSpline(3, [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2], P8)).toThrow(MSG_SPLINE_NOEUDS);
  });

  it("spline fermée de deux morceaux : les deux gardés, le premier coupé en deux", () => {
    // Lentille : aller par le haut, retour par le bas.
    const P = [v3(0, 0, 0), v3(1, 2, 0), v3(3, 2, 0), v3(4, 0, 0), v3(3, -2, 0), v3(1, -2, 0), v3(0, 0, 0)];
    const b = bezierDeSpline(3, [0, 0, 0, 0, 1, 1, 1, 2, 2, 2, 2], P);
    expect(b.fermee).toBe(true);
    expect(b.ancres).toHaveLength(3);
    expect(b.ancres.map((a) => [a.point.x, a.point.y])).toEqual([[0, 0], [2, 1.5], [4, 0]]);
    // Le retour par le bas est conservé : poignées de la dernière travée.
    expect(b.ancres[2]!.sortie).toEqual(v3(3, -2, 0));
    expect(b.ancres[0]!.entree).toEqual(v3(1, -2, 0));
  });
});
