import { describe, expect, it } from "vitest";
import { apercuConge3D, appliquerConge3D, type ParametresConge3D } from "./conges-3d.js";
import { ajouterSegments, ajouterRectangle, baliserEntites, contexte, estSolide, grouper, modeleVide, peindreFaces, pousserTirer, rattacherOccurrencesNiveau, volume, type Id, type Modele } from "./geometrie-libre.js";
import { ajouterNiveau } from "./niveaux.js";
import { v3 as v } from "./vecteur.js";

const conge = (rayon: number, segments = 6): ParametresConge3D => ({ genre: "conge", rayon, segments, d1: 0, d2: 0 });
const chanfrein = (d1: number, d2: number): ParametresConge3D => ({ genre: "chanfrein", rayon: 0, segments: 1, d1, d2 });

/** Boîte 3 × 2 × 1 groupée ; matière « bois » sur toutes les faces. */
function boite(): { m: Modele; o: Id } {
  let m = ajouterRectangle(modeleVide(), v(0, 0, 0), v(3, 0, 0), v(0, 2, 0)).modele;
  const f = Object.keys(contexte(m).faces)[0]!;
  m = pousserTirer(m, f, 1).modele;
  m = peindreFaces(m, Object.keys(contexte(m).faces), "bois").modele;
  const c = contexte(m);
  const g = grouper(m, [...Object.keys(c.faces), ...Object.keys(c.aretes)]);
  return { m: g.modele, o: g.occurrence };
}
const position = (m: Modele, o: Id, s: Id) => contexte(m, o).sommets[s]!.position;
/** Arêtes dont les deux bouts vérifient `test`. */
function aretes(m: Modele, o: Id, test: (p: { x: number; y: number; z: number }) => boolean): Id[] {
  return Object.values(contexte(m, o).aretes).filter((a) => test(position(m, o, a.a)) && test(position(m, o, a.b))).map((a) => a.id);
}

describe("congé et chanfrein 3D", () => {
  it("chanfreine une arête : volume exact, solide, matière gardée", () => {
    const { m, o } = boite();
    const e = aretes(m, o, (p) => p.z === 1 && p.y === 0);
    expect(e).toHaveLength(1);
    const r = appliquerConge3D(m, e, chanfrein(0.2, 0.2), o);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(estSolide(r.modele, o)).toBe(true);
    expect(volume(r.modele, o)).toBeCloseTo(6 - 0.02 * 3, 9);
    expect(Object.keys(contexte(r.modele, o).faces)).toHaveLength(7);
    expect(Object.values(contexte(r.modele, o).faces).every((f) => f.materiauRecto === "bois")).toBe(true);
  });

  it("arrondit une arête : six facettes adoucies, aire du profil retirée", () => {
    const { m, o } = boite();
    const e = aretes(m, o, (p) => p.z === 1 && p.y === 0);
    const r = appliquerConge3D(m, e, conge(0.2, 6), o);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(estSolide(r.modele, o)).toBe(true);
    const c = contexte(r.modele, o);
    expect(Object.keys(c.faces)).toHaveLength(6 + 6);
    expect(Object.values(c.aretes).filter((a) => a.adoucie)).toHaveLength(7);
    // Profil polygonal de 6 segments : aire retirée = r² − aire du secteur polygonal.
    const secteur = 6 * 0.5 * 0.2 * 0.2 * Math.sin(Math.PI / 12);
    expect(volume(r.modele, o)).toBeCloseTo(6 - (0.04 - secteur) * 3, 9);
  });

  it("arrondit les quatre arêtes du dessus en onglet", () => {
    const { m, o } = boite();
    const e = aretes(m, o, (p) => p.z === 1);
    expect(e).toHaveLength(4);
    const a = apercuConge3D(m, e, conge(0.12), o);
    expect(a.ok && a.coins).toBe(4);
    const r = appliquerConge3D(m, e, conge(0.12), o);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(estSolide(r.modele, o)).toBe(true);
    const v1 = volume(r.modele, o)!;
    expect(v1).toBeLessThan(6);
    expect(v1).toBeGreaterThan(6 - 0.0144 * 10);
  });

  it("arrondit un coin de trois arêtes en triangle sphérique", () => {
    const { m, o } = boite();
    const e = aretes(m, o, (p) => p.x === 3 && p.y === 2).concat(aretes(m, o, (p) => p.z === 1 && p.x === 3), aretes(m, o, (p) => p.z === 1 && p.y === 2));
    expect(new Set(e).size).toBe(3);
    const r = appliquerConge3D(m, [...new Set(e)], conge(0.2, 4), o);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.apercu.coins).toBe(1);
    expect(estSolide(r.modele, o)).toBe(true);
    // Les points du coin sont sur la sphère de centre (2.8, 1.8, 0.8).
    const c = contexte(r.modele, o);
    const loin = Object.values(c.sommets).filter((s) => s.position.x > 2.8 + 1e-9 && s.position.y > 1.8 + 1e-9 && s.position.z > 0.8 + 1e-9);
    expect(loin.length).toBeGreaterThan(0);
    for (const s of loin) expect(Math.hypot(s.position.x - 2.8, s.position.y - 1.8, s.position.z - 0.8)).toBeCloseTo(0.2, 9);
  });

  it("refuse tout si le rayon ne tient pas, ou une arête libre, ou un réglage nul", () => {
    const { m, o } = boite();
    const e = aretes(m, o, (p) => p.z === 1 && p.y === 0);
    const a = apercuConge3D(m, e, conge(1.2), o);
    expect(a.ok).toBe(false);
    expect(!a.ok && a.erreur).toBe("refuse");
    expect(!a.ok && a.aretes?.[0]?.etat).toBe("ne-tient-pas");
    expect(apercuConge3D(m, e, conge(0), o)).toEqual({ ok: false, erreur: "reglage" });
    const plat = ajouterRectangle(modeleVide(), v(0, 0, 0), v(1, 0, 0), v(0, 1, 0)).modele;
    const b = apercuConge3D(plat, [Object.keys(contexte(plat).aretes)[0]!], conge(0.1));
    expect(!b.ok && b.aretes?.[0]?.etat).toBe("libre");
  });
  it("arrondit une arête rentrante : la matière est ajoutée", () => {
    const pts = [v(0, 0, 0), v(3, 0, 0), v(3, 1, 0), v(1, 1, 0), v(1, 3, 0), v(0, 3, 0)];
    let m = ajouterSegments(modeleVide(), pts.map((q, i) => [q, pts[(i + 1) % pts.length]!] as const)).modele;
    m = pousserTirer(m, Object.keys(contexte(m).faces)[0]!, 2).modele;
    const c = contexte(m);
    const g = grouper(m, [...Object.keys(c.faces), ...Object.keys(c.aretes)]);
    const o = g.occurrence;
    const v0 = volume(g.modele, o)!;
    const e = aretes(g.modele, o, (p) => p.x === 1 && p.y === 1);
    expect(e).toHaveLength(1);
    const a = apercuConge3D(g.modele, e, conge(0.3, 6), o);
    expect(a.ok && a.aretes[0]!.rentrante).toBe(true);
    const r = appliquerConge3D(g.modele, e, conge(0.3, 6), o);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(estSolide(r.modele, o)).toBe(true);
    const secteur = 6 * 0.5 * 0.09 * Math.sin(Math.PI / 12);
    expect(volume(r.modele, o)).toBeCloseTo(v0 + (0.09 - secteur) * 2, 9);
  });

  it("raccorde un coin de trois arêtes en onglets, segments impairs compris", () => {
    for (const n of [4, 5]) {
      const { m, o } = boite();
      const e = [...new Set(aretes(m, o, (p) => p.x === 3 && p.y === 2).concat(aretes(m, o, (p) => p.z === 1 && p.x === 3), aretes(m, o, (p) => p.z === 1 && p.y === 2)))];
      const r = appliquerConge3D(m, e, { ...conge(0.2, n), coins: "onglet" }, o);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(estSolide(r.modele, o)).toBe(true);
      // Pas de triangle sphérique : 6 faces + 3 bandes.
      expect(Object.keys(contexte(r.modele, o).faces)).toHaveLength(6 + 3 * (n % 2 ? n + 1 : n));
    }
  });

});


it("F02.R : la bande reprend la balise et la matière de sa face source, et garde le niveau", () => {
  const { m: cube, o } = boite();
  const n = ajouterNiveau(cube, { nom: "RDC témoin", altitude: 0, hauteur: 3 });
  if (!n.ok) throw new Error(JSON.stringify(n));
  let m = rattacherOccurrencesNiveau(n.modele, [o], n.id).modele;
  const originales = Object.values(contexte(m, o).faces);
  for (const [i, f] of originales.entries()) {
    m = peindreFaces(m, [f.id], `matiere-${i}`, { dans: o }).modele;
    m = baliserEntites(m, [f.id], `balise-${i}`, { dans: o }).modele;
  }
  const e = aretes(m, o, (p) => p.y === 0 && p.z === 1);
  expect(e).toHaveLength(1);
  const avant = JSON.stringify(m);
  expect(appliquerConge3D(m, e, conge(10), o)).toMatchObject({ ok: false, erreur: "refuse", aretes: [{ etat: "ne-tient-pas" }] });
  expect(JSON.stringify(m)).toBe(avant);
  const r = appliquerConge3D(m, e, conge(0.15, 8), o);
  if (!r.ok) throw new Error(r.erreur);
  const faces = Object.values(contexte(r.modele, o).faces);
  expect(estSolide(r.modele, o)).toBe(true);
  expect(r.modele.racine.occurrences[o]?.niveau).toBe(n.id);
  expect(faces).toHaveLength(14);
  expect(faces.every((f) => f.balise?.replace("balise-", "matiere-") === f.materiauRecto)).toBe(true);
  const comptes = originales.map((_, i) => faces.filter((f) => f.balise === `balise-${i}`).length);
  expect(comptes.sort((a, b) => a - b)).toEqual([1, 1, 1, 1, 1, 9]);
});
