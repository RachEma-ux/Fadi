import { describe, expect, it } from "vitest";
import { apercuConge2D, appliquerConge2D, type ParametresConge2D } from "./conges-2d.js";
import { ajouterSegment, ajouterSegments, ajouterRectangle, contexte, modeleVide, peindreFaces, pousserTirer, type Modele } from "./geometrie-libre.js";
import { v3 as v } from "./vecteur.js";

const conge = (rayon: number, segments = 8): ParametresConge2D => ({ genre: "conge", rayon, segments, d1: 0, d2: 0 });
const chanfrein = (d1: number, d2: number): ParametresConge2D => ({ genre: "chanfrein", rayon: 0, segments: 1, d1, d2 });
const uneFace = (m: Modele) => Object.keys(contexte(m).faces)[0]!;
const aireFace = (m: Modele) => {
  const c = contexte(m);
  const f = Object.values(c.faces)[0]!;
  // Aire par la formule du lacet sur le contour (plan z = 0).
  const ss = f.exterieur.map((id) => c.sommets[id]!.position);
  let s = 0;
  for (let i = 0; i < ss.length; i++) s += ss[i]!.x * ss[(i + 1) % ss.length]!.y - ss[(i + 1) % ss.length]!.x * ss[i]!.y;
  return Math.abs(s) / 2;
};

describe("congé et chanfrein 2D", () => {
  it("arrondit les quatre angles d'un rectangle et garde la matière", () => {
    let m = ajouterRectangle(modeleVide(), v(0, 0, 0), v(4, 0, 0), v(0, 3, 0)).modele;
    m = peindreFaces(m, [uneFace(m)], "brique").modele;
    const a = apercuConge2D(m, [uneFace(m)], conge(0.5));
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(a.angles.map((x) => x.etat)).toEqual(["ok", "ok", "ok", "ok"]);
    expect(a.angles[0]!.recul[0]).toBeCloseTo(0.5, 9);
    const r = appliquerConge2D(m, [uneFace(m)], conge(0.5));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.faits).toBe(4);
    const c = contexte(r.modele);
    expect(Object.keys(c.faces)).toHaveLength(1);
    const f = Object.values(c.faces)[0]!;
    expect(f.materiauRecto ?? f.materiauVerso).toBe("brique");
    // 4 côtés raccourcis + 4 arcs de 8 segments.
    expect(Object.keys(c.aretes)).toHaveLength(4 + 32);
    expect(Object.values(c.courbes).filter((k) => k.genre === "arc")).toHaveLength(4);
    // Aire : 12 − 4 × (r² − π r² / 4), au polygone d'arc près.
    expect(aireFace(r.modele)).toBeCloseTo(12 - (1 - Math.PI / 4), 1);
    // Aucun sommet ne reste aux coins.
    expect(Object.values(c.sommets).some((s) => s.position.x === 0 && s.position.y === 0)).toBe(false);
  });

  it("refuse l'angle dont le recul ne tient pas et traite les autres", () => {
    // L : 3 × 3 moins 2 × 2 ; le bras fait 1 m de large.
    const pts = [v(0, 0, 0), v(3, 0, 0), v(3, 1, 0), v(1, 1, 0), v(1, 3, 0), v(0, 3, 0)];
    const m = ajouterSegments(modeleVide(), pts.map((p, i) => [p, pts[(i + 1) % pts.length]!] as const)).modele;
    const a = apercuConge2D(m, [uneFace(m)], conge(0.6));
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    const angle = (x: number, y: number) => a.angles.find((g) => g.sommet.x === x && g.sommet.y === y)!;
    expect(angle(1, 1).ouverture).toBeCloseTo(270, 6);
    expect(angle(1, 1).etat).toBe("ok");
    // Le second angle du bout de bras (côté de 1 m, deux reculs de 0,60) ne tient pas.
    const bouts = [angle(3, 0), angle(3, 1)].map((g) => g.etat).sort();
    expect(bouts).toEqual(["ne-tient-pas", "ok"]);
    const r = appliquerConge2D(m, [uneFace(m)], conge(0.6));
    expect(r.ok && r.faits).toBe(a.angles.filter((g) => g.etat === "ok").length);
    expect(r.ok && Object.keys(contexte(r.modele).faces)).toHaveLength(1);
  });

  it("chanfreine deux arêtes concourantes", () => {
    let m = ajouterSegment(modeleVide(), v(0, 0, 0), v(2, 0, 0)).modele;
    m = ajouterSegment(m, v(0, 0, 0), v(0, 2, 0)).modele;
    const ids = Object.keys(contexte(m).aretes);
    const a = apercuConge2D(m, ids, chanfrein(0.5, 1));
    expect(a.ok && a.angles[0]!.ouverture).toBeCloseTo(90, 6);
    const r = appliquerConge2D(m, ids, chanfrein(0.5, 1));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const c = contexte(r.modele);
    const aretes = Object.values(c.aretes).map((e) => [c.sommets[e.a]!.position, c.sommets[e.b]!.position].map((p) => `${p.x},${p.y}`).sort().join("-")).sort();
    expect(aretes).toEqual(["0,1-0,2", "0,1-0.5,0", "0.5,0-2,0"]);
  });

  it("refuse les angles d'une face de solide (arêtes de volume)", () => {
    let m = ajouterRectangle(modeleVide(), v(0, 0, 0), v(2, 0, 0), v(0, 2, 0)).modele;
    m = pousserTirer(m, uneFace(m), 1).modele;
    const c = contexte(m);
    const haut = Object.values(c.faces).find((f) => Math.abs(f.normale.z) > 0.9 && c.sommets[f.exterieur[0]!]!.position.z > 0.5)!;
    const a = apercuConge2D(m, [haut.id], conge(0.2));
    expect(a).toEqual({ ok: false, erreur: "aucun" });
  });

  it("refuse un réglage nul et une sélection sans angle", () => {
    const m = ajouterRectangle(modeleVide(), v(0, 0, 0), v(2, 0, 0), v(0, 2, 0)).modele;
    expect(apercuConge2D(m, [uneFace(m)], conge(0))).toEqual({ ok: false, erreur: "reglage" });
    expect(apercuConge2D(m, [uneFace(m)], conge(0.2, 0))).toEqual({ ok: false, erreur: "reglage" });
    expect(apercuConge2D(m, Object.keys(contexte(m).aretes).slice(0, 1), conge(0.2))).toEqual({ ok: false, erreur: "selection" });
  });
});
