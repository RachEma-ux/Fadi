import { describe, expect, it } from "vitest";
import { construireMaillageImporte, contexte, estSolide, IDENTITE, modeleVide, peindreFaces, peindreFacesCote, poserObjetsImportes, type Modele } from "./geometrie-libre.js";
import { apercuReductionMaillage, reduireMaillage, trianglesDuContenu } from "./maillage-reduction.js";
import { type Vec3, v3 } from "./vecteur.js";

type T3 = [Vec3, Vec3, Vec3];

function sphere(r: number, nu: number, nv: number, c: Vec3 = v3(0, 0, 0)): T3[] {
  const P = (i: number, j: number): Vec3 => {
    const th = (2 * Math.PI * i) / nu;
    const ph = (Math.PI * j) / nv;
    return v3(c.x + r * Math.sin(ph) * Math.cos(th), c.y + r * Math.sin(ph) * Math.sin(th), c.z + r * Math.cos(ph));
  };
  const t: T3[] = [];
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const a = P(i, j);
      const b = P(i + 1, j);
      const d = P(i, j + 1);
      const e = P(i + 1, j + 1);
      if (j > 0) t.push([a, d, b]);
      if (j < nv - 1) t.push([b, d, e]);
    }
  return t;
}

function boite(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): T3[] {
  const p = (x: number, y: number, z: number) => v3(x, y, z);
  const q = (a: Vec3, b: Vec3, c: Vec3, d: Vec3): T3[] => [[a, b, c], [a, c, d]];
  return [
    ...q(p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), p(x1, y0, z0)),
    ...q(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1)),
    ...q(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1)),
    ...q(p(x0, y1, z0), p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0)),
    ...q(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0)),
    ...q(p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), p(x1, y0, z1)),
  ];
}

function poser(tris: T3[], poses = 1, genre: "groupe" | "composant" = "groupe", matiere?: string): { m: Modele; occs: readonly string[] } {
  const contenu = construireMaillageImporte("Statue", tris);
  const pos = Array.from({ length: poses }, (_, k) => [1, 0, 0, 5 * k, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const r = poserObjetsImportes(modeleVide(), [{ contenu, genre, poses: pos, ...(matiere ? { matiere } : {}) }], matiere ? { [matiere]: { nom: "Pierre", couleur: "#c8b8a0" } } : {});
  return { m: r.modele, occs: r.occurrences };
}

const def = (m: Modele, occ: string) => m.definitions[m.racine.occurrences[occ]!.definition]!;

describe("réduire le maillage (cas 4, lot C1, suite point 4)", () => {
  it("ramène une sphère à environ 20 % de ses triangles, écart mesuré sous l'écart admis, un seul pas", () => {
    const { m, occs } = poser(sphere(1, 48, 24));
    const avant = trianglesDuContenu(def(m, occs[0]!).contenu).triangles.length;
    const r = reduireMaillage(m, occs[0]!, { part: 0.2, ecartMax: 0.05, angleVif: 30 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.apercu.trianglesAvant).toBe(avant);
    expect(r.apercu.trianglesApres).toBeLessThanOrEqual(Math.ceil(avant * 0.2) + 2);
    expect(r.apercu.ecart).toBeGreaterThan(0);
    expect(r.apercu.ecart).toBeLessThanOrEqual(0.05);
    const apres = trianglesDuContenu(def(r.modele, occs[0]!).contenu).triangles.length;
    expect(apres).toBe(r.apercu.trianglesApres);
    expect(Object.keys(def(r.modele, occs[0]!).contenu.faces).length).toBe(r.apercu.facesApres);
    expect(def(r.modele, occs[0]!).nom).toBe("Statue");
  });

  it("préserve les arêtes vives d'un socle (angle au-delà du réglage)", () => {
    const { m, occs } = poser([...boite(-1.5, -1.5, -0.5, 1.5, 1.5, 0), ...sphere(1, 32, 16, v3(0, 0, 3))]);
    const r = apercuReductionMaillage(m, occs[0]!, { part: 0.25, ecartMax: 0.1, angleVif: 30 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.aretesVives).toBe(12);
    expect(r.aretesVivesGardees).toBe(12);
  });

  it("un composant posé trois fois change partout (une seule définition, 18a)", () => {
    const { m, occs } = poser(sphere(1, 32, 16), 3, "composant", "pierre");
    expect(occs).toHaveLength(3);
    const r = reduireMaillage(m, occs[1]!, { part: 0.3, ecartMax: 0.1, angleVif: 30 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.apercu.occurrences).toBe(3);
    const d = occs.map((o) => r.modele.racine.occurrences[o]!.definition);
    expect(new Set(d).size).toBe(1);
    expect(Object.keys(r.modele.definitions)).toHaveLength(1);
    expect(r.modele.racine.occurrences[occs[0]!]!.materiau).toBe(m.racine.occurrences[occs[0]!]!.materiau);
    expect(r.modele.racine.occurrences[occs[2]!]!.transformation).toEqual(m.racine.occurrences[occs[2]!]!.transformation);
  });

  it("refuse quand l'écart réel dépasse l'écart admis (18c), aperçu rendu", () => {
    const { m, occs } = poser(sphere(1, 32, 16));
    const r = apercuReductionMaillage(m, occs[0]!, { part: 0.05, ecartMax: 0.001, angleVif: 30 });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erreur).toBe("ecart");
    expect(r.apercu?.ecart).toBeGreaterThan(0.001);
    expect(reduireMaillage(m, occs[0]!, { part: 0.05, ecartMax: 0.001, angleVif: 30 }).ok).toBe(false);
  });

  it("refuse un objet absent, verrouillé, un réglage hors bornes, un objet sans gain", () => {
    const { m, occs } = poser(sphere(1, 16, 8));
    const o = occs[0]!;
    expect(apercuReductionMaillage(m, "o999", { part: 0.5, ecartMax: 0.1, angleVif: 30 })).toMatchObject({ ok: false, erreur: "absent" });
    const verrou: Modele = { ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [o]: { ...m.racine.occurrences[o]!, verrouille: true } } } };
    expect(apercuReductionMaillage(verrou, o, { part: 0.5, ecartMax: 0.1, angleVif: 30 })).toMatchObject({ ok: false, erreur: "verrouille" });
    expect(apercuReductionMaillage(m, o, { part: 0, ecartMax: 0.1, angleVif: 30 })).toMatchObject({ ok: false, erreur: "reglage" });
    expect(apercuReductionMaillage(m, o, { part: 0.5, ecartMax: -1, angleVif: 30 })).toMatchObject({ ok: false, erreur: "reglage" });
    const cube = poser(boite(0, 0, 0, 1, 1, 1));
    expect(apercuReductionMaillage(cube.m, cube.occs[0]!, { part: 0.5, ecartMax: 0.1, angleVif: 30 })).toMatchObject({ ok: false, erreur: "inchange" });
  });

  it("refuse un objet qui contient d'autres objets", () => {
    const { m, occs } = poser(sphere(1, 16, 8));
    const d = def(m, occs[0]!);
    const imbrique: Modele = { ...m, definitions: { ...m.definitions, [d.id]: { ...d, contenu: { ...d.contenu, occurrences: { o77: { id: "o77", definition: d.id, transformation: IDENTITE } } } } } };
    expect(apercuReductionMaillage(imbrique, occs[0]!, { part: 0.5, ecartMax: 0.1, angleVif: 30 })).toMatchObject({ ok: false, erreur: "imbrique" });
  });
  it("refuse un objet qui garde une arête ou un point hors de toute face (rien n'est perdu en silence)", () => {
    const { m, occs } = poser(sphere(1, 16, 8));
    const d = def(m, occs[0]!);
    const c = d.contenu;
    const libre: Modele = { ...m, definitions: { ...m.definitions, [d.id]: { ...d, contenu: { ...c, sommets: { ...c.sommets, s901: { id: "s901", position: v3(3, 0, 0) }, s902: { id: "s902", position: v3(4, 0, 0) } }, aretes: { ...c.aretes, e901: { id: "e901", a: "s901", b: "s902" } } } } } };
    expect(apercuReductionMaillage(libre, occs[0]!, { part: 0.5, ecartMax: 0.1, angleVif: 30 })).toMatchObject({ ok: false, erreur: "libres" });
    const point: Modele = { ...m, definitions: { ...m.definitions, [d.id]: { ...d, contenu: { ...c, sommets: { ...c.sommets, s903: { id: "s903", position: v3(3, 0, 0) } } } } } };
    expect(apercuReductionMaillage(point, occs[0]!, { part: 0.5, ecartMax: 0.1, angleVif: 30 })).toMatchObject({ ok: false, erreur: "libres" });
    expect(apercuReductionMaillage(m, occs[0]!, { part: 0.5, ecartMax: 0.1, angleVif: 30 }).ok).toBe(true);
  });

  it("compare l'écart dans le dessin : un objet agrandi 100 fois voit son écart multiplié par 100", () => {
    const { m, occs } = poser(sphere(1, 32, 16));
    const o = occs[0]!;
    const base = apercuReductionMaillage(m, o, { part: 0.2, ecartMax: 1, angleVif: 30 });
    expect(base.ok).toBe(true);
    if (!base.ok) return;
    const t = m.racine.occurrences[o]!.transformation;
    const agrandi: Modele = { ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [o]: { ...m.racine.occurrences[o]!, transformation: [100 * t[0]!, 0, 0, t[3]!, 0, 100 * t[5]!, 0, t[7]!, 0, 0, 100 * t[10]!, t[11]!, 0, 0, 0, 1] } } } };
    const r = apercuReductionMaillage(agrandi, o, { part: 0.2, ecartMax: base.ecart * 10, angleVif: 30 });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erreur).toBe("ecart");
    expect(r.apercu!.ecart).toBeCloseTo(base.ecart * 100, 9);
  });

  it("(F06, lot 5) réduit un objet à deux matières : chaque frontière gardée, chaque face garde sa matière, solide fermé", () => {
    const { m, occs } = poser(sphere(1, 48, 24));
    const occ = occs[0]!;
    const c = contexte(m, occ);
    const haut = Object.values(c.faces).filter((f) => f.exterieur.every((s) => c.sommets[s]!.position.z >= -1e-9)).map((f) => f.id);
    const bas = Object.values(c.faces).filter((f) => !haut.includes(f.id)).map((f) => f.id);
    let m2 = peindreFaces(m, haut, "cuir", { dans: occ }).modele;
    m2 = peindreFaces(m2, bas, "bois", { dans: occ }).modele;
    const r = reduireMaillage(m2, occ, { part: 0.2, ecartMax: 0.08, angleVif: 30 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect([...r.apercu.matieres].sort()).toEqual(["bois", "cuir"]);
    expect(r.apercu.frontieres).toBe(48);
    expect(r.apercu.materiau).toBeUndefined();
    expect(r.apercu.trianglesApres).toBeLessThan(r.apercu.trianglesAvant / 2);
    const apres = contexte(r.modele, occ);
    const faces = Object.values(apres.faces);
    expect(faces.every((f) => f.materiauRecto === "cuir" || f.materiauRecto === "bois")).toBe(true);
    // Chaque face reste du côté de sa matière : le cuir en haut, le bois en bas.
    for (const f of faces) {
      const zs = f.exterieur.map((s) => apres.sommets[s]!.position.z);
      if (f.materiauRecto === "cuir") expect(Math.min(...zs)).toBeGreaterThanOrEqual(-1e-9);
      else expect(Math.max(...zs)).toBeLessThanOrEqual(1e-9);
    }
    expect(estSolide(r.modele, occ)).toBe(true);
  });

  it("(F06, lot 5) une matière au verso différente est une frontière, pas un refus ; une seule matière garde le comportement d'avant", () => {
    const { m: m0, occs } = poser(sphere(1, 32, 16));
    const occ = occs[0]!;
    const m = peindreFaces(m0, Object.keys(contexte(m0, occ).faces), "pierre", { dans: occ }).modele;
    const seule = reduireMaillage(m, occ, { part: 0.3, ecartMax: 0.1, angleVif: 30 });
    expect(seule.ok && seule.apercu.materiau).toBe("pierre");
    expect(seule.ok && seule.apercu.frontieres).toBe(0);
    const c = contexte(m, occ);
    const haut = Object.values(c.faces).filter((f) => f.exterieur.every((s) => c.sommets[s]!.position.z >= -1e-9)).map((f) => f.id);
    const m2 = peindreFacesCote(m, haut, "verso", "enduit", { dans: occ }).modele;
    const r = reduireMaillage(m2, occ, { part: 0.3, ecartMax: 0.1, angleVif: 30 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect([...r.apercu.matieres].sort()).toEqual(["enduit", "pierre"]);
    expect(r.apercu.frontieres).toBe(32);
    expect(Object.values(contexte(r.modele, occ).faces).filter((f) => f.materiauVerso === "enduit").length).toBeGreaterThan(0);
    expect(estSolide(r.modele, occ)).toBe(true);
  });

  it("(F06, lot 5) une seule paire recto / verso sur toutes les faces : chaque face réduite la garde", () => {
    const { m: m0, occs } = poser(sphere(1, 32, 16));
    const occ = occs[0]!;
    const toutes = Object.keys(contexte(m0, occ).faces);
    let m = peindreFaces(m0, toutes, "pierre", { dans: occ }).modele;
    m = peindreFacesCote(m, toutes, "verso", "enduit", { dans: occ }).modele;
    const r = reduireMaillage(m, occ, { part: 0.3, ecartMax: 0.1, angleVif: 30 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.apercu.frontieres).toBe(0);
    expect([...r.apercu.matieres].sort()).toEqual(["enduit", "pierre"]);
    const faces = Object.values(contexte(r.modele, occ).faces);
    expect(faces.length).toBeGreaterThan(0);
    expect(faces.every((f) => f.materiauRecto === "pierre" && f.materiauVerso === "enduit")).toBe(true);
  });
});
