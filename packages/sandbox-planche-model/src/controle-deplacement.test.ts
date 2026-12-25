import { describe, expect, it } from "vitest";
import { AVIS_CONTROLE_PARTIEL, TRIANGLES_MAX_CONTACTS, jugerDeplacement, MOTIF_FACE_PERCEE, MOTIF_SOLIDE, motifPliage, motifRefusDeplacement } from "./controle-deplacement.js";
import { type Id, type Modele, ajouterSegments, contexte, deplacer, estSolide, grouper, modeleVide, positionsFace, pousserTirer } from "./geometrie-libre.js";
import { triangulerFace } from "./maillage.js";
import { type Vec3, cross, dist, dot, len, sub, v3 } from "./vecteur.js";

const contour = (m: Modele, ps: readonly Vec3[], o: { dans?: Id } = {}) => ajouterSegments(m, ps.map((p, i) => [p, ps[(i + 1) % ps.length]!] as const), o).modele;
/** Prisme en groupe : contour au sol, hauteur h. */
function prisme(ps: readonly Vec3[], h: number): { m: Modele; dans: Id } {
  let m = contour(modeleVide(), ps);
  m = pousserTirer(m, Object.keys(m.racine.faces)[0]!, h).modele;
  const g = grouper(m, [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]);
  return { m: g.modele, dans: g.occurrence };
}
const BOITE = [v3(0, 0, 0), v3(4, 0, 0), v3(4, 3, 0), v3(0, 3, 0)];
const EQUERRE = [v3(0, 0, 0), v3(5, 0, 0), v3(5, 2, 0), v3(2, 2, 0), v3(2, 4, 0), v3(0, 4, 0)];
const sommet = (m: Modele, dans: Id, p: Vec3): Id => Object.values(contexte(m, dans).sommets).find((s) => dist(s.position, p) < 1e-9)!.id;
const arete = (m: Modele, dans: Id, p: Vec3, q: Vec3): Id => { const [a, b] = [sommet(m, dans, p), sommet(m, dans, q)]; return Object.values(contexte(m, dans).aretes).find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a))!.id; };
const face = (m: Modele, dans: Id, n: Vec3, d: number): Id => Object.values(contexte(m, dans).faces).find((f) => dot(f.normale, n) > 0.999 && Math.abs(dot(positionsFace(contexte(m, dans), f).exterieur[0]!, n) - d) < 1e-9)!.id;
const juger = (m: Modele, dans: Id, ids: Id[], v: Vec3, pliage = true) => motifRefusDeplacement(m, deplacer(m, ids, v, { dans }).modele, ids, v, pliage, dans);

describe("ce qu'un déplacement fait aux faces voisines (PL1-178)", () => {
  it("un coin de boîte levé plie une face : permis ou refusé selon l'état", () => {
    const { m, dans } = prisme(BOITE, 2), s = [sommet(m, dans, v3(4, 3, 2))];
    expect(juger(m, dans, s, v3(0, 0, 0.8))).toBeNull();
    expect(juger(m, dans, s, v3(0, 0, 0.8), false)).toBe(motifPliage(1));
    expect(juger(m, dans, s, v3(0.4, 0.4, 0.8), false)).toBe(motifPliage(3));
  });
  it("ce qui ne plie rien passe dans les deux états : dessus levé, arête déplacée dans le plan de ses faces", () => {
    const { m, dans } = prisme(BOITE, 2);
    for (const pliage of [true, false]) {
      expect(juger(m, dans, [face(m, dans, v3(0, 0, 1), 2)], v3(0.3, 0.2, 1), pliage)).toBeNull();
      expect(juger(m, dans, [arete(m, dans, v3(4, 0, 2), v3(4, 3, 2))], v3(-1, 0, 0), pliage)).toBeNull();
      // Un coin de boîte devient un coin : l'arête du haut rejoint celle du bas, le solide reste juste.
      const coin = deplacer(m, [arete(m, dans, v3(4, 0, 2), v3(4, 3, 2))], v3(0, 0, -2), { dans }).modele;
      expect(estSolide(coin, dans)).toBe(true);
      expect(juger(m, dans, [arete(m, dans, v3(4, 0, 2), v3(4, 3, 2))], v3(0, 0, -2), pliage)).toBeNull();
    }
  });
  it("un solide aplati, retourné ou recoupé est refusé dans les deux états", () => {
    const { m, dans } = prisme(BOITE, 2), dessus = [face(m, dans, v3(0, 0, 1), 2)];
    for (const pliage of [true, false]) {
      expect(juger(m, dans, dessus, v3(0, 0, -2), pliage)).toBe(MOTIF_SOLIDE.aplati);
      expect(juger(m, dans, dessus, v3(0, 0, -3), pliage)).toBe(MOTIF_SOLIDE.retourne);
      expect(juger(m, dans, [arete(m, dans, v3(4, 0, 2), v3(4, 3, 2))], v3(-5, 0, 0), pliage)).toBe(MOTIF_SOLIDE.recoupe);
    }
  });
  it("une face percée ne se plie pas", () => {
    const p = prisme(BOITE, 2), dessus = face(p.m, p.dans, v3(0, 0, 1), 2);
    const m = contour(p.m, [v3(1, 1, 2), v3(2, 1, 2), v3(2, 2, 2), v3(1, 2, 2)], { dans: p.dans });
    expect(contexte(m, p.dans).faces[dessus]!.trous).toHaveLength(1);
    const s = [sommet(m, p.dans, v3(4, 3, 2))];
    for (const pliage of [true, false]) expect(juger(m, p.dans, s, v3(0, 0, 0.8), pliage)).toBe(MOTIF_FACE_PERCEE);
    expect(juger(m, p.dans, [dessus], v3(0, 0, 1))).not.toBe(MOTIF_FACE_PERCEE);
  });
  it("une face en L se plie sans sortir de son contour : le solide reste juste", () => {
    const { m, dans } = prisme(EQUERRE, 1), f = [face(m, dans, v3(1, 0, 0), 5)], v = v3(0, 0, -0.05), apres = deplacer(m, f, v, { dans }).modele;
    expect(solideJuste(apres, dans, pres(apres, dans, tirage(1)))).toBe(true);
    expect(juger(m, dans, f, v)).toBeNull();
    expect(juger(m, dans, f, v, false)).toBe(motifPliage(2));
  });
  it("X-403 : des arêtes posées exactement les unes sur les autres ne cachent plus un solide qui se recoupe", () => {
    for (const h of [1, 2, 3]) {
      const { m, dans } = prisme(BOITE, h), a = [arete(m, dans, v3(0, 3, 0), v3(0, 0, 0))], v = v3(2, 2, 3), apres = deplacer(m, a, v, { dans }).modele;
      expect(solideJuste(apres, dans, pres(apres, dans, tirage(1)))).toBe(false);
      expect(juger(m, dans, a, v), `hauteur ${h}`).toMatch(/^Le solide/);
    }
  });
  it("X-403 : un sommet ou une arête aimanté exactement sur un autre sommet n'est pas refusé quand le solide reste juste", () => {
    const { m, dans } = prisme(BOITE, 2), points = Object.values(contexte(m, dans).sommets), aretes = Object.values(contexte(m, dans).aretes);
    expect(juger(m, dans, [sommet(m, dans, v3(4, 0, 0))], v3(-4, 3, 0))).toBeNull();
    for (const a of points) for (const b of points) if (a !== b) expect(juger(m, dans, [a.id], sub(b.position, a.position))).not.toBe(MOTIF_SOLIDE.recoupe);
    for (const x of aretes) for (const b of points) {
      const a = contexte(m, dans).sommets[x.a]!;
      if (a.id === b.id || !estSolide(deplacer(m, [x.id], sub(b.position, a.position), { dans }).modele, dans)) continue;
      expect([null, MOTIF_SOLIDE.retourne]).toContain(juger(m, dans, [x.id], sub(b.position, a.position)));
    }
    const u = prisme([v3(0, 0, 0), v3(5, 0, 0), v3(5, 4, 0), v3(3, 4, 0), v3(3, 1, 0), v3(2, 1, 0), v3(2, 4, 0), v3(0, 4, 0)], 2);
    expect(juger(u.m, u.dans, [sommet(u.m, u.dans, v3(0, 0, 0))], v3(0, 0, 2))).toBeNull();
    // Profil en T : le contour se pince sur un de ses sommets, sans se recouvrir.
    const t = prisme([v3(0, 0, 0), v3(6, 0, 0), v3(6, 1, 0), v3(4, 1, 0), v3(4, 4, 0), v3(2, 4, 0), v3(2, 1, 0), v3(0, 1, 0)], 2);
    expect(juger(t.m, t.dans, [sommet(t.m, t.dans, v3(0, 0, 0))], v3(4, 1, 0))).not.toBe(MOTIF_SOLIDE.recoupe);
  });
  it("un solide trop dense est déplacé, et le contrôle partiel est dit", () => {
    for (const [cotes, partiel] of [[100, false], [120, true]] as const) {
      const rond = Array.from({ length: cotes }, (_, i) => v3(3 * Math.cos((2 * Math.PI * i) / cotes), 3 * Math.sin((2 * Math.PI * i) / cotes), 0));
      const { m, dans } = prisme(rond, 2), f = [face(m, dans, v3(0, 0, 1), 2)], v = v3(0.3, 0.2, 0.5);
      expect(jugerDeplacement(m, deplacer(m, f, v, { dans }).modele, f, v, true, dans)).toEqual({ motif: null, partiel });
      expect(juger(m, dans, f, v3(0, 0, -3))).toBe(MOTIF_SOLIDE.retourne);
    }
    expect(AVIS_CONTROLE_PARTIEL).toContain(String(TRIANGLES_MAX_CONTACTS));
  });
  it("une surface ouverte n'est jamais jugée comme un solide", () => {
    const m = contour(modeleVide(), BOITE), a = [Object.keys(m.racine.aretes)[0]!];
    const v = v3(0, 0, 1);
    expect(motifRefusDeplacement(m, deplacer(m, a, v).modele, a, v, false)).toBeNull();
  });
});

/** Tirage reproductible (mulberry32). */
const tirage = (graine: number) => () => {
  graine = (graine + 0x6d2b79f5) | 0;
  let t = Math.imul(graine ^ (graine >>> 15), 1 | graine);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
/** Points au hasard dans la boîte de l'objet, à peine agrandie. */
function tirer(m: Modele, dans: Id, hasard: () => number): Vec3[] {
  const l = Object.values(contexte(m, dans).sommets).map((s) => s.position), entre = (k: "x" | "y" | "z") => { const v = l.map((p) => p[k]), a = Math.min(...v), b = Math.max(...v); return a - 0.05 + hasard() * (b - a + 0.1); };
  return Array.from({ length: 150 }, () => v3(entre("x"), entre("y"), entre("z")));
}
/** Points à peine à côté des arêtes : une écaille de matière à l'envers commence toujours là. */
function pres(m: Modele, dans: Id, hasard: () => number): Vec3[] {
  const c = contexte(m, dans), l = Object.values(c.aretes).map((a) => [c.sommets[a.a]!.position, c.sommets[a.b]!.position] as const);
  return Array.from({ length: 20_000 }, (_, i) => {
    const [a, b] = l[i % l.length]!, t = hasard(), e = 10 ** (-5 + 4 * hasard()), d = () => (hasard() - 0.5) * e;
    return v3(a.x + (b.x - a.x) * t + d(), a.y + (b.y - a.y) * t + d(), a.z + (b.z - a.z) * t + d());
  });
}
/** Juge indépendant : l'objet est fermé et tout point de l'espace est ou dehors (0) ou dedans une fois (±1, même signe). */
function solideJuste(m: Modele, dans: Id, points: readonly Vec3[]): boolean {
  if (!estSolide(m, dans)) return false;
  const c = contexte(m, dans);
  const tri = Object.values(c.faces).flatMap((f) => {
    const p = positionsFace(c, f), tous = [p.exterieur, ...p.trous].flat(), t = triangulerFace(p.exterieur, p.trous, f.normale), r: [Vec3, Vec3, Vec3][] = [];
    for (let k = 0; k + 2 < t.length; k += 3) {
      const q: [Vec3, Vec3, Vec3] = [tous[t[k]!]!, tous[t[k + 1]!]!, tous[t[k + 2]!]!];
      r.push(dot(cross(sub(q[1], q[0]), sub(q[2], q[0])), f.normale) < 0 ? [q[0], q[2], q[1]] : q);
    }
    return r;
  });
  let dedans = 0;
  for (const p of points) {
    let s = 0;
    for (const t of tri) {
      const [a, b, d] = t.map((q) => sub(q, p)) as [Vec3, Vec3, Vec3], [la, lb, ld] = [len(a), len(b), len(d)];
      s += 2 * Math.atan2(dot(a, cross(b, d)), la * lb * ld + dot(a, b) * ld + dot(a, d) * lb + dot(b, d) * la);
    }
    const n = Math.round(s / (4 * Math.PI));
    if (n !== 0 && n !== 1) return false;
    dedans += n;
  }
  return dedans > 0;
}

it("au hasard : tout déplacement dont le solide reste juste est accepté, tout refus est fondé", () => {
  const hasard = tirage(20261225);
  const bilan = { justes: 0, faux: 0, manques: 0 }, infondes: string[] = [];
  for (let n = 0; n < 600; n++) {
    const { m, dans } = prisme(n % 2 ? BOITE : EQUERRE, 1 + Math.floor(hasard() * 3)), c = contexte(m, dans);
    const genre = Math.floor(hasard() * 3), l = Object.keys([c.sommets, c.aretes, c.faces][genre]!), ids = [l[Math.floor(hasard() * l.length)]!];
    // La moitié des vecteurs suit la grille : arêtes et sommets retombent alors les uns sur les autres.
    const pas = n % 4 < 2 ? () => Math.round((hasard() - 0.5) * 6) : () => (hasard() - 0.5) * 6;
    const v = n % 3 ? v3(pas(), pas(), pas()) : v3(0, 0, pas());
    if (len(v) < 1e-9) continue;
    const apres = deplacer(m, ids, v, { dans }).modele, points = tirer(apres, dans, hasard);
    const motif = motifRefusDeplacement(m, apres, ids, v, true, dans);
    // Un refus se vérifie de près : le défaut peut être une écaille que 150 points manquent.
    const juste = solideJuste(apres, dans, points) && (motif === null || solideJuste(apres, dans, pres(apres, dans, hasard)));
    if (juste) { bilan.justes++; if (motif) infondes.push(JSON.stringify({ n, ids, v, motif })); }
    else { bilan.faux++; if (!motif) bilan.manques++; }
  }
  expect(infondes).toEqual([]);
  expect(bilan.justes).toBeGreaterThan(300);
  // Contacts exacts compris (X-403) : une arête posée sur une autre sans la traverser.
  expect(bilan.manques).toBe(0);
}, 60_000);
