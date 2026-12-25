import { describe, expect, it } from "vitest";
import { CADRAGE_NEUTRE, amortirCadrage, cadrerLeve, cadrerVolume, facteurEnsemble, pointsExtremes, zoneLibre } from "./cadrage-lecteur.js";
import type { Vec3 } from "./vecteur.js";
import { placeRedressee } from "./verticales-droites.js";

/** Maison de 20 × 12 × 15 m. */
const COINS: Vec3[] = [0, 20].flatMap((x) => [0, 12].flatMap((y) => [0, 15].map((z) => ({ x, y, z }))));
const VUE = { position: { x: 60, y: -50, z: 30 }, cible: { x: 10, y: 6, z: 7 }, champ: 50 };
/** Titre en bas à gauche, colonne des plans à droite. */
const BUREAU = { largeur: 1280, hauteur: 800, obstacles: [{ x0: 38, y0: 548, x1: 555, y1: 682 }, { x0: 910, y0: 184, x1: 1250, y1: 616 }] };
const TELEPHONE = { largeur: 390, hauteur: 844, obstacles: [{ x0: 14, y0: 630, x1: 376, y1: 758 }, { x0: 329, y0: 230, x1: 384, y1: 613 }] };

/** Emprise à l'écran, calculée à part : caméra au facteur, image glissée. */
const emprise = (l: number, h: number, c: typeof CADRAGE_NEUTRE) => pointsALEcran(COINS, l, h, c, VUE.position, VUE.cible);
function pointsALEcran(points: readonly Vec3[], l: number, h: number, c: typeof CADRAGE_NEUTRE, p: Vec3, q: Vec3) {
  const o = { x: q.x + (p.x - q.x) * c.facteur, y: q.y + (p.y - q.y) * c.facteur, z: q.z + (p.z - q.z) * c.facteur };
  const n = Math.hypot(q.x - o.x, q.y - o.y, q.z - o.z), a = [(q.x - o.x) / n, (q.y - o.y) / n, (q.z - o.z) / n], m = Math.hypot(a[0]!, a[1]!);
  const d = [a[1]! / m, -a[0]! / m, 0], u = [d[1]! * a[2]!, -d[0]! * a[2]!, d[0]! * a[1]! - d[1]! * a[0]!], k = h / 2 / Math.tan((VUE.champ * Math.PI) / 360);
  const s = (v: Vec3, e: number[]) => (v.x - o.x) * e[0]! + (v.y - o.y) * e[1]! + (v.z - o.z) * e[2]!;
  const xs = points.map((v) => l / 2 + (k * s(v, d)) / s(v, a) + c.dx), ys = points.map((v) => h / 2 - (k * s(v, u)) / s(v, a) + c.dy);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}
const touche = (a: ReturnType<typeof emprise>, b: ReturnType<typeof emprise>) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

describe("cadrage de l'arrivée du lecteur", () => {
  it("ordinateur : le bâtiment quitte le titre et la colonne, sans s'éloigner s'il tient déjà", () => {
    const { largeur, hauteur, obstacles } = BUREAU;
    const c = cadrerVolume({ ...VUE, largeur, hauteur }, COINS, obstacles, false);
    expect(c.facteur).toBe(1);
    const e = emprise(largeur, hauteur, c);
    expect(obstacles.some((o) => touche(e, o))).toBe(false);
    expect(Math.min(e.x0, e.y0, largeur - e.x1, hauteur - e.y1)).toBeGreaterThanOrEqual(0);
  });

  it("téléphone : il occupe la largeur utile, sans toucher aux textes", () => {
    const { largeur, hauteur, obstacles } = TELEPHONE;
    const c = cadrerVolume({ ...VUE, largeur, hauteur }, COINS, obstacles, true);
    const e = emprise(largeur, hauteur, c);
    expect(obstacles.some((o) => touche(e, o))).toBe(false);
    expect((e.x1 - e.x0) / (zoneLibre(largeur, hauteur, obstacles, 1.4).x1 - 0)).toBeGreaterThan(0.9);
  });

  it("vue d'ensemble : les deux tiers de la largeur d'un téléphone, rien de changé sur un écran large", () => {
    const { largeur, hauteur } = TELEPHONE;
    const e = emprise(largeur, hauteur, { ...CADRAGE_NEUTRE, facteur: facteurEnsemble({ ...VUE, largeur, hauteur }, COINS)! });
    expect((e.x1 - e.x0) / largeur).toBeCloseTo(2 / 3, 3);
    expect(facteurEnsemble({ ...VUE, ...BUREAU }, COINS)).toBeNull();
    expect(facteurEnsemble({ ...VUE, largeur, hauteur }, [])).toBeNull();
    // Une tour : la hauteur commande.
    const tour = COINS.map((p) => ({ ...p, z: p.z * 12 }));
    const t = facteurEnsemble({ ...VUE, cible: { ...VUE.cible, z: 90 }, largeur, hauteur }, tour)!;
    expect(t).toBeGreaterThan(facteurEnsemble({ ...VUE, largeur, hauteur }, COINS)!);
  });

  it("trop près, elle recule ; rien à montrer ou écran sans taille, elle ne change rien", () => {
    const pres = { ...VUE, position: { x: 30, y: -14, z: 14 }, largeur: 1280, hauteur: 800 };
    expect(cadrerVolume(pres, COINS, BUREAU.obstacles, false).facteur).toBeGreaterThan(1);
    expect(cadrerVolume({ ...VUE, largeur: 1280, hauteur: 800 }, [], [], true)).toEqual(CADRAGE_NEUTRE);
    expect(cadrerVolume({ ...VUE, largeur: 0, hauteur: 0 }, COINS, [], true)).toEqual(CADRAGE_NEUTRE);
  });

  it("zone libre : la plus grande place pour ce format, jamais sous un texte", () => {
    expect(zoneLibre(100, 100, [], 1)).toEqual({ x0: 0, y0: 0, x1: 100, y1: 100 });
    expect(zoneLibre(100, 100, [{ x0: 60, y0: 0, x1: 100, y1: 100 }], 1)).toMatchObject({ x0: 0, x1: 60 });
  });

  it("points extrêmes : les coins d'une boîte suffisent, même entourés de points intérieurs", () => {
    const p = pointsExtremes((voir) => {
      for (let i = 0; i < 500; i++) voir(1 + (i % 18), 1 + (i % 10), 1 + (i % 13));
      COINS.forEach((c) => voir(c.x, c.y, c.z));
    });
    expect(new Set(p.map((c) => `${c.x},${c.y},${c.z}`))).toEqual(new Set(COINS.map((c) => `${c.x},${c.y},${c.z}`)));
    expect(pointsExtremes(() => undefined)).toEqual([]);
  });

  it("le glissement s'arrête franchement sur sa visée", () => {
    const but = { facteur: 2, dx: 40, dy: -12 };
    let c = CADRAGE_NEUTRE;
    for (let i = 0; i < 200 && c !== but; i++) c = amortirCadrage(c, but, 1 / 60);
    expect(c).toBe(but);
  });

  it("étages levés : tout reste dans l'image, entre les bandes de boutons, au bureau comme au téléphone", () => {
    const leve = [...COINS, ...COINS.map((p) => ({ ...p, z: p.z + 25 }))];
    for (const [largeur, hauteur] of [[1280, 800], [390, 844]] as const) {
      const c = cadrerLeve({ ...VUE, largeur, hauteur }, leve);
      expect(c).not.toEqual(CADRAGE_NEUTRE);
      const { position: p, cible: q } = VUE;
      const e = pointsALEcran(leve, largeur, hauteur, c, p, q);
      expect(Math.min(e.x0, largeur - e.x1)).toBeGreaterThan(0);
      expect(Math.min(e.y0, hauteur - e.y1)).toBeGreaterThanOrEqual(91);
    }
  });

  it("étages levés : une vue où tout tient déjà n'est pas touchée", () => {
    const loin = { ...VUE, position: { x: 260, y: -274, z: 122 } };
    expect(cadrerLeve({ ...loin, largeur: 1280, hauteur: 800 }, COINS)).toEqual(CADRAGE_NEUTRE);
    expect(cadrerLeve({ ...VUE, largeur: 1280, hauteur: 800 }, [])).toEqual(CADRAGE_NEUTRE);
  });

  it("étages levés, verticales droites : le bâtiment tient aussi dans l'image redressée, vue plongeante comprise", () => {
    const cible = { x: 0, y: 0, z: 4 }, largeur = 1280, hauteur = 900, hors: string[] = [];
    for (const pente of [0, 10, 20, 35, 50])
      for (const azimut of [20, 45, 70])
        for (const leve of [3, 6, 12]) {
          const p = (pente * Math.PI) / 180, a = (azimut * Math.PI) / 180;
          const vers = [Math.cos(p) * Math.cos(a), Math.cos(p) * Math.sin(a), Math.sin(p)] as const;
          const de = (d: number): Vec3 => ({ x: d * vers[0], y: d * vers[1], z: cible.z + d * vers[2] });
          const points = [-5, 5].flatMap((x) => [-4, 4].flatMap((y) => [0, 7, 7 + leve].map((z) => ({ x, y, z }))));
          const c = cadrerLeve({ position: de(30), cible, champ: 45, largeur, hauteur, verticales: true }, points);
          const dedans = points.every((q) => {
            const v = placeRedressee({ position: de(30 * c.facteur), cible, champDeVision: 45 }, q)!;
            const x = largeur / 2 + (v.x * hauteur) / 2 + c.dx, y = hauteur / 2 - (v.y * hauteur) / 2 + c.dy;
            return x >= 0 && x <= largeur && y >= 91 && y <= hauteur - 91;
          });
          if (!dedans) hors.push(`${pente}° ${azimut}° ${leve} m`);
        }
    expect(hors).toEqual([]);
  });
});
