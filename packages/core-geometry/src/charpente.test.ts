import { describe, expect, it } from "vitest";
import { axesCharpente, type GeometrieCharpente, type PointCharpente, type SectionCharpente } from "./charpente";

const chevron: SectionCharpente = { largeur: { value: 0.06 }, hauteur: { value: 0.16 } };
const panne: SectionCharpente = { largeur: { value: 0.08 }, hauteur: { value: 0.2 } };
const pente = 0.5;
const z0 = 2.5;
const pt = (x: number, y: number): PointCharpente => ({ x, y });

/** Monopente 4 × 3 m, égout sur y = 0, pente constante vers y = 3. */
const monopente = {
  contour: [pt(0, 0), pt(4, 0), pt(4, 3), pt(0, 3)],
  geo: {
    pans: [[pt(0, 0), pt(4, 0), pt(4, 3), pt(0, 3)]],
    hauteur: (p: PointCharpente) => pente * p.y,
    faitage: null,
  } satisfies GeometrieCharpente,
};

/** Deux pans 4 × 6 m, égouts sur y = 0 et y = 6, faîtage sur y = 3. */
const deuxPans = {
  contour: [pt(0, 0), pt(4, 0), pt(4, 6), pt(0, 6)],
  geo: {
    pans: [
      [pt(0, 0), pt(4, 0), pt(4, 3), pt(0, 3)],
      [pt(0, 3), pt(4, 3), pt(4, 6), pt(0, 6)],
    ],
    hauteur: (p: PointCharpente) => pente * Math.min(p.y, 6 - p.y),
    faitage: [pt(0, 3), pt(4, 3)] as const,
  } satisfies GeometrieCharpente,
};

/**
 * Référence figée : `planCharpente` de l'Atelier tel qu'il était avant son extraction dans le noyau
 * (packages/atelier-model/src/ontologies/timber/ossature.ts, parent de 7990696c), réduit aux champs du noyau.
 * Le noyau doit rendre exactement les mêmes axes, dans le même ordre.
 */
function referenceHistorique(toit: { contour: readonly PointCharpente[]; z0: number }, geo: GeometrieCharpente, entraxe: number, ch: SectionCharpente, pa: SectionCharpente) {
  const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
  const P = (x: number, y: number) => ({ x: r6(x), y: r6(y) });
  const etendueD = (poly: readonly PointCharpente[], s: (p: PointCharpente) => number, d: (p: PointCharpente) => number, sv: number): [number, number] | null => {
    const ds: number[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
      const sa = s(a) - sv, sb = s(b) - sv;
      if ((sa <= 0 && sb > 0) || (sa > 0 && sb <= 0)) { const t = sa / (sa - sb); ds.push(d(a) + (d(b) - d(a)) * t); }
    }
    return ds.length < 2 ? null : [Math.min(...ds), Math.max(...ds)];
  };
  const c = toit.contour;
  if (c.length < 3 || entraxe <= 0) return [];
  const e0 = c[0]!, e1 = c[1]!;
  const L = Math.hypot(e1.x - e0.x, e1.y - e0.y);
  if (L < 1e-9) return [];
  const u = { x: (e1.x - e0.x) / L, y: (e1.y - e0.y) / L };
  const aireS = c.reduce((acc, p, i) => { const q = c[(i + 1) % c.length]!; return acc + p.x * q.y - q.x * p.y; }, 0);
  let nv = { x: -u.y, y: u.x };
  if (aireS < 0) nv = { x: -nv.x, y: -nv.y };
  const s = (p: PointCharpente) => (p.x - e0.x) * u.x + (p.y - e0.y) * u.y;
  const d = (p: PointCharpente) => (p.x - e0.x) * nv.x + (p.y - e0.y) * nv.y;
  const at = (sv: number, dv: number) => P(e0.x + u.x * sv + nv.x * dv, e0.y + u.y * sv + nv.y * dv);
  const out: { role: string; a: PointCharpente; b: PointCharpente; za: number; zb: number; section: SectionCharpente; rotation: number; repere: string }[] = [];
  const compteurs = new Map<string, number>();
  const rep = (role: string) => { const k = (compteurs.get(role) ?? 0) + 1; compteurs.set(role, k); return `${role.slice(0, 2).toUpperCase()}${String(k).padStart(2, "0")}`; };
  const hc = ch.hauteur.value, hp = pa.hauteur.value;
  for (let i = 0; i < c.length; i++) {
    const a = c[i]!, b = c[(i + 1) % c.length]!;
    const milieu = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (geo.hauteur(a) < 1e-9 && geo.hauteur(b) < 1e-9 && geo.hauteur(milieu) < 1e-9 && Math.hypot(b.x - a.x, b.y - a.y) > 1e-9) out.push({ role: "sabliere", a: P(a.x, a.y), b: P(b.x, b.y), za: r6(toit.z0 - hp / 2), zb: r6(toit.z0 - hp / 2), section: pa, rotation: 0, repere: rep("sabliere") });
  }
  if (geo.faitage) {
    const [fa, fb] = geo.faitage;
    const zf = toit.z0 + geo.hauteur(fa) - hp / 2;
    out.push({ role: "faitiere", a: P(fa.x, fa.y), b: P(fb.x, fb.y), za: r6(zf), zb: r6(zf), section: pa, rotation: 0, repere: rep("faitiere") });
  }
  for (const pan of geo.pans) {
    const ss = pan.map(s);
    const smin = Math.min(...ss), smax = Math.max(...ss);
    const lc = ch.largeur.value;
    const pos: number[] = [];
    for (let sv = smin + lc / 2; sv < smax - lc / 2 - 1e-9; sv += entraxe) pos.push(sv);
    pos.push(smax - lc / 2);
    for (const sv of pos) {
      const ext = etendueD(pan, s, d, sv);
      if (!ext || ext[1] - ext[0] < 1e-6) continue;
      const qa = at(sv, ext[0]), qb = at(sv, ext[1]);
      const za = toit.z0 + geo.hauteur(qa) - hc / 2, zb = toit.z0 + geo.hauteur(qb) - hc / 2;
      const bas = za <= zb;
      out.push({ role: "chevron", a: bas ? qa : qb, b: bas ? qb : qa, za: r6(Math.min(za, zb)), zb: r6(Math.max(za, zb)), section: ch, rotation: 0, repere: rep("chevron") });
    }
  }
  return out;
}

/** Positions attendues des chevrons sur 4 m, chevron de 6 cm, entraxe 60 cm : 7 à l'entraxe puis le dernier affleurant. */
const positionsChevrons = [0.03, 0.63, 1.23, 1.83, 2.43, 3.03, 3.63, 3.97];

describe("axesCharpente", () => {
  it("monopente : une sablière à l'égout, pas de faîtière, chevrons de l'égout vers le haut", () => {
    const axes = axesCharpente({ contour: monopente.contour, z0 }, monopente.geo, 0.6, chevron, panne);
    expect(axes.map((e) => e.repere)).toEqual(["SA01", ...positionsChevrons.map((_, i) => `CH${String(i + 1).padStart(2, "0")}`)]);
    const [sabliere, ...chevrons] = axes;
    expect(sabliere).toMatchObject({ role: "sabliere", a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, za: 2.4, zb: 2.4, rotation: 0 });
    expect(sabliere!.section).toBe(panne);
    expect(chevrons.map((e) => e.a.x)).toEqual(positionsChevrons);
    for (const e of chevrons) {
      expect(e).toMatchObject({ role: "chevron", a: { y: 0 }, b: { y: 3 }, za: 2.42, zb: 3.92, rotation: 0 });
      expect(e.b.x).toBe(e.a.x);
      expect(e.section).toBe(chevron);
    }
  });

  it("deux pans : deux sablières, la faîtière, puis les chevrons pan par pan, toujours du bas vers le haut", () => {
    const axes = axesCharpente({ contour: deuxPans.contour, z0 }, deuxPans.geo, 0.6, chevron, panne);
    expect(axes.map((e) => e.role)).toEqual(["sabliere", "sabliere", "faitiere", ...Array(16).fill("chevron")]);
    expect(axes.map((e) => e.repere).slice(0, 4)).toEqual(["SA01", "SA02", "FA01", "CH01"]);
    expect(axes.at(-1)!.repere).toBe("CH16");
    expect(axes[0]).toMatchObject({ a: { x: 0, y: 0 }, b: { x: 4, y: 0 }, za: 2.4 });
    expect(axes[1]).toMatchObject({ a: { x: 4, y: 6 }, b: { x: 0, y: 6 }, za: 2.4 });
    expect(axes[2]).toMatchObject({ a: { x: 0, y: 3 }, b: { x: 4, y: 3 }, za: 3.9, zb: 3.9 });
    for (const e of axes.slice(0, 3)) expect(e.section).toBe(panne);
    const chevrons = axes.slice(3);
    for (const e of chevrons) { expect(e.section).toBe(chevron); expect(e).toMatchObject({ za: 2.42, zb: 3.92 }); }
    // Premier pan : de y = 0 vers le faîtage ; second pan : de y = 6 vers le faîtage.
    expect(chevrons.slice(0, 8).map((e) => [e.a.y, e.b.y])).toEqual(Array(8).fill([0, 3]));
    expect(chevrons.slice(8).map((e) => [e.a.y, e.b.y])).toEqual(Array(8).fill([6, 3]));
    expect(chevrons.slice(8).map((e) => e.a.x)).toEqual(positionsChevrons);
  });

  it.each([
    ["monopente", monopente.contour, monopente.geo],
    ["deux pans", deuxPans.contour, deuxPans.geo],
    ["monopente parcourue en sens horaire", [...monopente.contour].reverse(), monopente.geo],
  ] as const)("parité avec le calcul historique de l'Atelier : %s", (_, contour, geo) => {
    for (const entraxe of [0.4, 0.6, 0.9]) {
      const toit = { contour, z0 };
      expect(axesCharpente(toit, geo, entraxe, chevron, panne)).toEqual(referenceHistorique(toit, geo, entraxe, chevron, panne));
    }
  });

  it.each([0, -0.6])("entraxe %s : aucun axe", (entraxe) => {
    expect(axesCharpente({ contour: monopente.contour, z0 }, monopente.geo, entraxe, chevron, panne)).toEqual([]);
    expect(axesCharpente({ contour: deuxPans.contour, z0 }, deuxPans.geo, entraxe, chevron, panne)).toEqual([]);
  });
});
