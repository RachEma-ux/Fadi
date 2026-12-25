/**
 * Reconstruction d'un plan sans double boucle : mêmes modèles qu'avant, à l'octet (identifiants et ordre compris), et un
 * coût qui ne croît plus avec le carré du nombre de faces. L'ancienne méthode est celle qui propose tous les candidats.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as nouvelle from "./geometrie-libre.js";
import { indexBoucles, indexPolygones, type Point2 } from "./recherche-faces.js";
import { TOL, type Vec3 } from "./vecteur.js";

type Geometrie = typeof nouvelle;
type Modele = nouvelle.Modele;

/** Tirage reproductible (mulberry32). */
function tirage(graine: number): () => number {
  let a = graine;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Carrés de 1 m espacés de 1,5 m dans un même plan : le cas qui bloquait la page. */
function ilots(nombre: number): Modele {
  const cote = Math.ceil(Math.sqrt(nombre));
  const [sommets, aretes, faces]: [Record<string, unknown>, Record<string, unknown>, Record<string, unknown>] = [{}, {}, {}];
  let k = 1;
  for (let i = 0; i < nombre; i++) {
    const [x, y] = [(i % cote) * 1.5, Math.floor(i / cote) * 1.5];
    const s = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => {
      const id = `s${k++}`;
      sommets[id] = { id, position: { x: x + a!, y: y + b!, z: 0 } };
      return id;
    });
    for (let j = 0; j < 4; j++) {
      const id = `a${k++}`;
      aretes[id] = { id, a: s[j], b: s[(j + 1) % 4] };
    }
    const id = `f${k++}`;
    faces[id] = { id, exterieur: s, trous: [], normale: { x: 0, y: 0, z: 1 } };
  }
  return { racine: { sommets, aretes, faces, courbes: {}, occurrences: {} }, definitions: {}, prochainId: k } as unknown as Modele;
}

let ancienne: Geometrie;
beforeAll(async () => {
  vi.resetModules();
  vi.doMock("./recherche-faces.js", () => ({
    indexPolygones: (l: readonly unknown[]) => { const tous = l.map((_, i) => i); return () => tous; },
    indexBoucles: (l: readonly unknown[]) => () => l,
  }));
  ancienne = await import("./geometrie-libre.js");
});
afterAll(() => {
  vi.doUnmock("./recherche-faces.js");
  vi.resetModules();
});

/** Résultat d'une commande : le modèle écrit, ou le refus. */
function essayer(g: Geometrie, m: Modele, commande: (g: Geometrie, m: Modele) => { readonly modele: Modele }): { readonly modele: Modele; readonly texte: string } {
  try {
    const { modele } = commande(g, m);
    return { modele, texte: JSON.stringify(modele) };
  } catch (e) {
    return { modele: m, texte: `refus : ${e instanceof Error ? e.message : String(e)}` };
  }
}

interface Decor { readonly nom: string; readonly origine: Vec3; readonly u: Vec3; readonly w: Vec3 }
const DECORS: readonly Decor[] = [
  { nom: "au sol", origine: { x: 0, y: 0, z: 0 }, u: { x: 1, y: 0, z: 0 }, w: { x: 0, y: 1, z: 0 } },
  { nom: "plan incliné", origine: { x: 3, y: -2, z: 1 }, u: { x: 0.8, y: 0, z: 0.6 }, w: { x: 0, y: 1, z: 0 } },
  { nom: "très loin de l'origine", origine: { x: 512_345.678, y: 3_712_345.678, z: 42.5 }, u: { x: 1, y: 0, z: 0 }, w: { x: 0, y: 1, z: 0 } },
  { nom: "tourné, loin", origine: { x: -98_765.4321, y: 45_678.9, z: 0 }, u: { x: Math.cos(0.3), y: Math.sin(0.3), z: 0 }, w: { x: -Math.sin(0.3), y: Math.cos(0.3), z: 0 } },
];

/** Dessin au hasard : points sur une trame (faces qui se touchent), décalés parfois de l'ordre de la tolérance. */
function comparerDessin(decor: Decor, graine: number, pas: number): { faces: number; trous: number; refus: number } {
  const r = tirage(graine);
  const bruit = (): number => (r() < 0.25 ? (r() - 0.5) * 4 * TOL : 0);
  const point = (a: number, b: number): Vec3 => {
    const [x, y] = [a + bruit(), b + bruit()];
    const { origine: o, u, w } = decor;
    return { x: o.x + u.x * x + w.x * y, y: o.y + u.y * x + w.y * y, z: o.z + u.z * x + w.z * y };
  };
  const trame = (n: number): number => Math.floor(r() * (n + 1));
  const vecteur = (d: Vec3, k: number): Vec3 => ({ x: d.x * k, y: d.y * k, z: d.z * k });
  let [m1, m2] = [nouvelle.modeleVide(), ancienne.modeleVide()];
  let [trous, refus] = [0, 0];
  for (let i = 0; i < pas; i++) {
    const tir = r();
    let commande: (g: Geometrie, m: Modele) => { readonly modele: Modele };
    if (tir < 0.4) {
      // Rectangle : il touche, chevauche, contient (trou) ou répète un voisin.
      const [p, l, h] = [point(trame(12), trame(12)), 1 + trame(5), 1 + trame(5)];
      commande = (g, m) => g.ajouterRectangle(m, p, vecteur(decor.u, l), vecteur(decor.w, h));
    } else if (tir < 0.55) {
      // Petit rectangle au milieu d'une maille : contour isolé, trou d'une face plus grande.
      const p = point(trame(16) + 0.25, trame(16) + 0.25);
      commande = (g, m) => g.ajouterRectangle(m, p, vecteur(decor.u, 0.5), vecteur(decor.w, 0.5));
    } else if (tir < 0.85) {
      const [p, q] = [point(trame(18), trame(18)), point(trame(18), trame(18))];
      commande = (g, m) => g.ajouterSegment(m, p, q);
    } else if (tir < 0.95) {
      const ids = Object.keys(m1.racine.aretes);
      const id = ids[Math.floor(r() * ids.length)] ?? "a0";
      commande = (g, m) => g.effacerArete(m, id);
    } else {
      const ids = Object.keys(m1.racine.faces);
      const [id, d] = [ids[Math.floor(r() * ids.length)] ?? "f0", 1 + trame(2)];
      commande = (g, m) => g.pousserTirer(m, id, d);
    }
    const [apres, avant] = [essayer(nouvelle, m1, commande), essayer(ancienne, m2, commande)];
    if (apres.texte !== avant.texte) throw new Error(`${decor.nom}, graine ${graine}, pas ${i} : modèles différents`);
    if (apres.texte.startsWith("refus")) refus++;
    [m1, m2] = [apres.modele, avant.modele];
    trous = Math.max(trous, Object.values(m1.racine.faces).filter((f) => f.trous.length > 0).length);
  }
  return { faces: Object.keys(m1.racine.faces).length, trous, refus };
}

describe("reconstruction d'un plan : mêmes faces que l'ancienne méthode", () => {
  for (const decor of DECORS) {
    it(`dessins au hasard ${decor.nom} : modèle identique à l'octet après chaque commande`, { timeout: 120_000 }, () => {
      const bilans = Array.from({ length: 12 }, (_, i) => comparerDessin(decor, 1000 + i, 45));
      // Le tirage doit rester parlant : beaucoup de faces, des trous, et des commandes acceptées.
      expect(bilans.reduce((s, b) => s + b.faces, 0)).toBeGreaterThan(400);
      expect(bilans.some((b) => b.trous > 0)).toBe(true);
      expect(bilans.reduce((s, b) => s + b.refus, 0)).toBeLessThan(12 * 45 * 0.2);
    });
  }

  it("ligne dehors, qui coupe une face, qui en traverse beaucoup, dans un grand plan : identique à l'octet", { timeout: 120_000 }, () => {
    const m = ilots(1000);
    for (const [p, q] of [[{ x: -5, y: -5, z: 0 }, { x: -5, y: -8, z: 0 }], [{ x: 0.5, y: 0, z: 0 }, { x: 0.5, y: 1, z: 0 }], [{ x: -1, y: 0.5, z: 0 }, { x: 40, y: 0.5, z: 0 }]] as const) {
      expect(JSON.stringify(nouvelle.ajouterSegment(m, p, q).modele)).toBe(JSON.stringify(ancienne.ajouterSegment(m, p, q).modele));
    }
  });
});

describe("recherches : aucun candidat perdu, ordre d'origine", () => {
  /** Même test que la reconstruction (`dansPolygone2`). */
  const dedans = (pt: Point2, poly: readonly Point2[]): boolean => {
    let oui = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [a, b] = [poly[i]!, poly[j]!];
      if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) oui = !oui;
    }
    return oui;
  };

  it("indexPolygones propose tout polygone qui contient le point, bords et très grandes coordonnées compris", () => {
    for (const [graine, decalage] of [[1, 0], [2, 1e6], [3, -4e9]] as const) {
      const r = tirage(graine);
      const polygones = Array.from({ length: 300 }, () => {
        const [cx, cy, l] = [decalage + r() * 100, decalage + r() * 100, r() < 0.1 ? 60 : 1 + r() * 4];
        return Array.from({ length: 3 + Math.floor(r() * 6) }, (_, i) => ({ x: cx + l * Math.cos(i * 1.1), y: cy + l * Math.sin(i * 1.1) }));
      });
      const autour = indexPolygones(polygones);
      const points = [...polygones.flat(), ...Array.from({ length: 2000 }, () => ({ x: decalage + r() * 140 - 20, y: decalage + r() * 140 - 20 }))];
      for (const p of points) {
        const proposes = autour(p);
        expect(proposes.every((x, i) => i === 0 || proposes[i - 1]! < x)).toBe(true);
        const attendus = polygones.flatMap((poly, i) => (dedans(p, poly) ? [i] : []));
        const connus = new Set(proposes);
        expect(attendus.filter((i) => !connus.has(i))).toEqual([]);
      }
    }
    expect(indexPolygones([])({ x: 0, y: 0 })).toEqual([]);
  });

  it("indexBoucles rend les boucles de mêmes sommets, tournées ou inversées, dans l'ordre", () => {
    const boucles = [["s1", "s2", "s3"], ["s4", "s5", "s6"], ["s3", "s2", "s1"], ["s1", "s2", "s3", "s4"], ["s2", "s3", "s1"]];
    const chercher = indexBoucles(boucles, (b) => b);
    expect(chercher(["s2", "s1", "s3"])).toEqual([boucles[0], boucles[2], boucles[4]]);
    expect(chercher(["s7", "s8", "s9"])).toEqual([]);
  });
});

describe("coût d'une ligne dans un grand plan", () => {
  // Des comparaisons comptées, jamais un temps : le résultat ne dépend pas de la charge de la machine.
  const compte = { recherches: 0, regions: 0, anciennes: 0 };
  let comptee: Geometrie;
  beforeAll(async () => {
    vi.resetModules();
    vi.doMock("./recherche-faces.js", () => ({
      indexPolygones: (l: readonly (readonly Point2[])[]) => {
        const autour = indexPolygones(l);
        return (p: Point2) => {
          const proposes = autour(p);
          compte.recherches++;
          compte.regions += proposes.length;
          return proposes;
        };
      },
      indexBoucles,
    }));
    comptee = await import("./geometrie-libre.js");
  });

  /** Régions proposées par contour, et lectures des faces déjà là (au moins une par face examinée). */
  const compter = (nombre: number): typeof compte => {
    const m = ilots(nombre);
    for (const f of Object.values(m.racine.faces)) {
      const id = f.id;
      Object.defineProperty(f, "id", { enumerable: true, get: () => { compte.anciennes++; return id; } });
    }
    Object.assign(compte, { recherches: 0, regions: 0, anciennes: 0 });
    comptee.ajouterSegment(m, { x: -5, y: -5, z: 0 }, { x: -5, y: -8, z: 0 });
    return { ...compte };
  };

  it("quatre fois plus de faces : quatre fois plus de comparaisons, pas seize", { timeout: 60_000 }, () => {
    const [petit, grand] = [compter(500), compter(2000)];
    // Chaque contour passe par la recherche : une boucle écrite à côté ferait tomber ce compte.
    expect(petit.recherches).toBeGreaterThanOrEqual(500);
    expect(grand.recherches).toBeGreaterThanOrEqual(2000);
    expect(grand.regions / petit.regions).toBeLessThan(6);
    expect(grand.anciennes / petit.anciennes).toBeLessThan(6);
  });
});
