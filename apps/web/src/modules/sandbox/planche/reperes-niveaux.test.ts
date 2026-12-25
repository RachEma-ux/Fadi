import { describe, expect, it } from "vitest";
import { type PileReperes, type RepereNiveau, choisirPile, empiler, placerReperes } from "./reperes-niveaux";

const zone = { largeur: 1000, hauteur: 600, gauche: 60, droite: 60 };
const BOUTON = { l: 60, h: 20 };
/** `n` niveaux espacés de `pas` px, plan de `x0` à `x1` à l'écran ; le premier coin est à gauche. */
const niveaux = (n: number, pas: number, x0 = 400, x1 = 600, y0 = 200): RepereNiveau[] =>
  Array.from({ length: n }, (_, i) => ({ coins: [{ x: x0, y: y0 + i * pas }, { x: (x0 + x1) / 2, y: y0 + 40 + i * pas }, { x: x1, y: y0 + i * pas }, { x: (x0 + x1) / 2, y: y0 - 40 + i * pas }], l: 100, h: 20 }));
const placer = (r: RepereNiveau[], pile: PileReperes, ouvert = false) => placerReperes(r, pile, zone, BOUTON, ouvert);
/** Aucune étiquette n'en touche une autre, de haut en bas. */
const separes = (r: RepereNiveau[], p: ReturnType<typeof placer>["places"]) => p.every((x, i) => i === 0 || x.y >= p[i - 1]!.y + (p[i - 1]!.rang === null ? BOUTON.h : r[p[i - 1]!.rang!]!.h) + 2.9);

describe("empiler", () => {
  it("laisse en place ce qui ne se gêne pas", () => expect(empiler([0, 50, 100], [20, 20, 20])).toEqual([0, 50, 100]));
  it("écarte au plus près, sans changer l'ordre", () => {
    expect(empiler([10, 10], [20, 20])).toEqual([-1.5, 21.5]);
    const y = empiler([0, 5, 7, 200], [20, 20, 20, 20]);
    expect(y[1]! - y[0]!).toBeCloseTo(23);
    expect(y[2]! - y[1]!).toBeCloseTo(23);
    expect(y[3]).toBe(200);
  });
});

describe("repères de niveau", () => {
  it("sans gêne : chacun sur le coin de son niveau, sans trait", () => {
    const r = niveaux(6, 30);
    const { places, force } = placer(r, choisirPile(r, zone, null));
    expect(force).toBe(0);
    expect(places.map((p) => [p.rang, p.x, p.y, p.trait])).toEqual(r.map((x, i) => [i, 400, x.coins[0]!.y - 20, null]));
  });

  it("coin sous la palette de gauche : le repère glisse sur son niveau, puis part avec lui", () => {
    const x = (x0: number, x1: number) => { const r = niveaux(3, 40, x0, x1); return placer(r, choisirPile(r, zone, null)).places.map((p) => p.x); };
    expect(x(20, 600)).toEqual([60, 60, 60]);
    expect(x(-300, 130)).toEqual([30, 30, 30]);
    expect(x(-300, -50)).toEqual([-150, -150, -150]);
  });

  it("gêne : écartés dans l'ordre, à gauche du dessin, le trait finit au coin du niveau", () => {
    const r = niveaux(6, 10);
    const pile = choisirPile(r, zone, null);
    expect(pile).toEqual({ cote: "gauche", coin: 0, inverse: false, replie: false });
    const { places } = placer(r, pile);
    expect(places.map((p) => p.rang)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(separes(r, places)).toBe(true);
    expect(places.every((p) => p.x + 100 < 400)).toBe(true);
    expect(places.map((p) => p.trait!.at(-1))).toEqual(r.map((x) => x.coins[0]));
  });

  it("à droite du dessin si la gauche manque, sur la façade seulement en dernier", () => {
    const aDroite = niveaux(6, 10, 100, 700);
    expect(choisirPile(aDroite, zone, null)).toMatchObject({ cote: "droite", coin: 2 });
    expect(placer(aDroite, choisirPile(aDroite, zone, null)).places.every((p) => p.x >= 720)).toBe(true);
    expect(choisirPile(niveaux(6, 10, 100, 900), zone, null).cote).toBe("dessus");
  });

  it("tourner ne fait pas sauter la pile : elle bouge peu quand la vue bouge peu", () => {
    const pile = choisirPile(niveaux(6, 10), zone, null);
    let avant = placer(niveaux(6, 30), pile).places;
    for (let pas = 29.9; pas >= 0; pas -= 0.1) {
      const places = placer(niveaux(6, pas), pile).places;
      places.forEach((p, i) => {
        expect(Math.abs(p.x - avant[i]!.x)).toBeLessThan(9);
        expect(Math.abs(p.y - avant[i]!.y)).toBeLessThan(3);
      });
      avant = places;
    }
  });

  it("très loin : le premier, « N niveaux », le dernier ; ouverte, la pile les montre tous", () => {
    const r = niveaux(6, 1.5);
    const pile = choisirPile(r, zone, null);
    expect(pile.replie).toBe(true);
    expect(placer(r, pile).places.map((p) => p.rang)).toEqual([0, null, 5]);
    expect(separes(r, placer(r, pile).places)).toBe(true);
    expect(placer(r, pile, true).places.map((p) => p.rang)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("un seul niveau entre les deux est montré, jamais « 1 niveau »", () => {
    const r = niveaux(3, 0.5);
    const pile = choisirPile(r, zone, null);
    expect(pile.replie).toBe(false);
    expect(placer(r, pile).places.map((p) => p.rang)).toEqual([0, 1, 2]);
    // Un niveau vient d'être masqué : la pile encore repliée ne cache pas le seul qui reste entre les deux.
    expect(placer(r, { ...pile, replie: true }).places.map((p) => p.rang)).toEqual([0, 1, 2]);
  });

  it("repli et côté tiennent près du seuil", () => {
    const limite = niveaux(6, 138 * 0.24 / 5);
    expect(choisirPile(limite, zone, null).replie).toBe(false);
    expect(choisirPile(limite, zone, { cote: "gauche", coin: 0, inverse: false, replie: true }).replie).toBe(true);
    const juste = niveaux(6, 10, 172, 372);
    expect(choisirPile(juste, zone, null).cote).toBe("droite");
    expect(choisirPile(juste, zone, { cote: "gauche", coin: 0, inverse: false, replie: false }).cote).toBe("gauche");
  });

  it("vue par dessous : le plus bas est en haut de l'écran, chaque repère garde son niveau", () => {
    const r = niveaux(4, -10);
    const pile = choisirPile(r, zone, null);
    expect(pile.inverse).toBe(true);
    expect(placer(r, pile).places.map((p) => p.rang)).toEqual([3, 2, 1, 0]);
  });

  it("aucun niveau visible, coin derrière la caméra", () => {
    expect(placer([], choisirPile([], zone, null)).places).toEqual([]);
    const r: RepereNiveau[] = [{ coins: [null, { x: 300, y: 300 }, null, null], l: 100, h: 20 }];
    expect(placer(r, choisirPile(r, zone, null)).places).toHaveLength(1);
  });
});
