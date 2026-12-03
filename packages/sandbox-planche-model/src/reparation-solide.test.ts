import { describe, expect, it } from "vitest";
import { type Modele, ajouterSegments, contexte, effacerEntites, estSolide, grouper, inverserFaces, modeleVide, peindreFaces, volume } from "./geometrie-libre.js";
import { ReparationRefusee, diagnostiquerSolide, reparerSolide } from "./reparation-solide.js";
import { type Vec3, v3 } from "./vecteur.js";

/** Cube de 1 m groupé : le modèle et l'occurrence. */
function cube(): { m: Modele; occ: string } {
  const P = [v3(0, 0, 0), v3(1, 0, 0), v3(1, 1, 0), v3(0, 1, 0)];
  const Q = P.map((p) => v3(p.x, p.y, 1));
  const segs: [Vec3, Vec3][] = [];
  for (let i = 0; i < 4; i++) segs.push([P[i]!, P[(i + 1) % 4]!], [Q[i]!, Q[(i + 1) % 4]!], [P[i]!, Q[i]!]);
  const m = ajouterSegments(modeleVide(), segs).modele;
  const g = grouper(m, [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]);
  // Les faces automatiques ne sont pas orientées : le cube de départ est remis vers l'extérieur.
  return { m: reparerSolide(g.modele, g.occurrence, ["orienter"]).modele, occ: g.occurrence };
}
const faceOu = (m: Modele, occ: string, test: (ps: Vec3[]) => boolean) => {
  const c = contexte(m, occ);
  return Object.values(c.faces).find((f) => test(f.exterieur.map((s) => c.sommets[s]!.position)))!.id;
};

describe("F06, lot 3 : diagnostic d'un solide ouvert", () => {
  it("un cube fermé : solide, rien à signaler", () => {
    const { m, occ } = cube();
    const d = diagnostiquerSolide(m, occ);
    expect(d.solide).toBe(true);
    expect([d.bords, d.trous, d.multiples, d.isolees, d.retournees, d.interieures].every((x) => x.length === 0)).toBe(true);
  });

  it("une face retirée : un trou plan de 4 arêtes ; une face retournée est relevée ; rien n'est modifié", () => {
    const { m, occ } = cube();
    const haut = faceOu(m, occ, (ps) => ps.every((p) => p.z === 1));
    const ouvert = effacerEntites(m, [haut], { dans: occ }).modele;
    const d = diagnostiquerSolide(ouvert, occ);
    expect(d.solide).toBe(false);
    expect(d.bords).toHaveLength(4);
    expect(d.trous).toHaveLength(1);
    expect(d.trous[0]!.plan).toBe(true);
    expect(d.trous[0]!.sommets).toHaveLength(4);
    const bas = faceOu(m, occ, (ps) => ps.every((p) => p.z === 0));
    const retourne = inverserFaces(m, [bas], { dans: occ }).modele;
    expect(diagnostiquerSolide(retourne, occ).retournees).toEqual([bas]);
    expect(Object.keys(contexte(ouvert, occ).faces)).toHaveLength(5);
  });
});

describe("F06, lot 3 : réparer un solide ouvert", () => {
  it("bouche un trou plan dans le bon sens, en un pas : le cube redevient un solide de 1 m³", () => {
    const { m, occ } = cube();
    const haut = faceOu(m, occ, (ps) => ps.every((p) => p.z === 1));
    const ouvert = effacerEntites(m, [haut], { dans: occ }).modele;
    const r = reparerSolide(ouvert, occ);
    expect(r.bilan.trous).toBe(1);
    expect(estSolide(r.modele, occ)).toBe(true);
    expect(volume(r.modele, occ)).toBeCloseTo(1, 9);
  });

  it("retourne une face inversée et oriente tout vers l'extérieur", () => {
    const { m, occ } = cube();
    const bas = faceOu(m, occ, (ps) => ps.every((p) => p.z === 0));
    const r = reparerSolide(inverserFaces(m, [bas], { dans: occ }).modele, occ);
    expect(diagnostiquerSolide(r.modele, occ).retournees).toHaveLength(0);
    expect(volume(r.modele, occ)).toBeCloseTo(1, 9);
    // Tout retourné : l'extérieur est rétabli.
    const tout = inverserFaces(m, Object.keys(contexte(m, occ).faces), { dans: occ }).modele;
    expect(volume(reparerSolide(tout, occ).modele, occ)).toBeCloseTo(1, 9);
  });

  it("retire une arête isolée, garde la matière des faces", () => {
    const { m, occ } = cube();
    const pein = peindreFaces(m, [faceOu(m, occ, (ps) => ps.every((p) => p.x === 0))], "brique", { dans: occ }).modele;
    const avec = ajouterSegments(pein, [[v3(2, 0, 0), v3(3, 0, 0)]], { dans: occ }).modele;
    expect(diagnostiquerSolide(avec, occ).isolees).toHaveLength(1);
    const r = reparerSolide(avec, occ);
    expect(r.bilan.isolees).toBe(1);
    expect(estSolide(r.modele, occ)).toBe(true);
    expect(Object.values(contexte(r.modele, occ).faces).some((f) => f.materiauRecto === "brique")).toBe(true);
  });

  it("si l'objet resterait ouvert, refus avec le diagnostic restant, rien ne change", () => {
    const { m, occ } = cube();
    const haut = faceOu(m, occ, (ps) => ps.every((p) => p.z === 1));
    const ouvert = effacerEntites(m, [haut], { dans: occ }).modele;
    let refus: unknown = null;
    try {
      reparerSolide(ouvert, occ, ["isolees", "orienter"]);
    } catch (e) {
      refus = e;
    }
    expect(refus).toBeInstanceOf(ReparationRefusee);
    expect((refus as ReparationRefusee).reste.trous).toHaveLength(1);
    expect(Object.keys(contexte(ouvert, occ).faces)).toHaveLength(5);
  });

  it("soude un bord à 0,6 mm sous la tolérance du Contrôle (1 mm)", () => {
    // Cube dont un coin du haut est décalé de 0,6 mm sur une face : deux sommets proches au lieu d'un.
    const P = [v3(0, 0, 0), v3(1, 0, 0), v3(1, 1, 0), v3(0, 1, 0)];
    const Q = P.map((p) => v3(p.x, p.y, 1));
    const segs: [Vec3, Vec3][] = [];
    for (let i = 0; i < 4; i++) segs.push([P[i]!, P[(i + 1) % 4]!], [P[i]!, Q[i]!]);
    for (let i = 0; i < 4; i++) segs.push([Q[i]!, Q[(i + 1) % 4]!]);
    let m = ajouterSegments(modeleVide(), segs).modele;
    const g = grouper(m, [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]);
    m = g.modele;
    const occ = g.occurrence;
    const haut = faceOu(m, occ, (ps) => ps.every((p) => p.z === 1));
    m = effacerEntites(m, [haut], { dans: occ }).modele;
    // Le couvercle est reposé avec un coin décalé de 0,6 mm.
    const Qd = [Q[0]!, Q[1]!, Q[2]!, v3(0, 1.0006, 1)];
    m = ajouterSegments(m, Qd.map((q, i) => [q, Qd[(i + 1) % 4]!] as [Vec3, Vec3]), { dans: occ }).modele;
    const d = diagnostiquerSolide(m, occ);
    expect(d.bordsProches.length).toBeGreaterThan(0);
    const r = reparerSolide(m, occ);
    expect(r.bilan.soudures).toBeGreaterThan(0);
    expect(estSolide(r.modele, occ)).toBe(true);
  });

  it("oriente chaque coque à part : une face retournée sur le second de deux cubes d'un même groupe est réparée", () => {
    const segs: [Vec3, Vec3][] = [];
    for (const dx of [0, 3]) {
      const P = [v3(dx, 0, 0), v3(dx + 1, 0, 0), v3(dx + 1, 1, 0), v3(dx, 1, 0)];
      const Q = P.map((p) => v3(p.x, p.y, 1));
      for (let i = 0; i < 4; i++) segs.push([P[i]!, P[(i + 1) % 4]!], [Q[i]!, Q[(i + 1) % 4]!], [P[i]!, Q[i]!]);
    }
    const m0 = ajouterSegments(modeleVide(), segs).modele;
    const g = grouper(m0, [...Object.keys(m0.racine.faces), ...Object.keys(m0.racine.aretes)]);
    const occ = g.occurrence;
    const m = reparerSolide(g.modele, occ, ["orienter"]).modele;
    expect(diagnostiquerSolide(m, occ).retournees).toEqual([]);
    expect(volume(m, occ)).toBeCloseTo(2, 9);
    const bas2 = faceOu(m, occ, (ps) => ps.every((p) => p.z === 0 && p.x >= 3));
    const retourne = inverserFaces(m, [bas2], { dans: occ }).modele;
    expect(diagnostiquerSolide(retourne, occ).retournees).toEqual([bas2]);
    const r = reparerSolide(retourne, occ, ["orienter"]);
    expect(r.bilan.retournees).toBe(1);
    expect(diagnostiquerSolide(r.modele, occ).retournees).toEqual([]);
    expect(volume(r.modele, occ)).toBeCloseTo(2, 9);
  });
});
