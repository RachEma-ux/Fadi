/** (FAA-477) Scinder un mur hors de ses baies ne change ni ses surfaces brute et nette, ni son volume. */
import { describe, expect, it } from "vitest";
import { poserBaie } from "./baies.js";
import { type Modele, modeleVide } from "./geometrie-libre.js";
import { metre } from "./metres.js";
import { metresParois } from "./metres-parois.js";
import { scinderMur } from "./murs-scinder.js";
import { poserMurs } from "./murs.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

/** Mur de 6 × 2,5 × 0,2 m avec une fenêtre de 1,2 × 1,35 m (1 à 2,2 m) et une porte de 0,9 × 2,1 m (3,5 à 4,4 m). */
function murPerce(couches: boolean): { m: Modele; id: string } {
  const p = { epaisseur: 0.2, hauteur: 2.5, reference: "axe" as const, ...(couches ? { couches: [{ nom: "Isolant", epaisseur: 0.08 }, { nom: "Structure", epaisseur: 0.12 }] } : {}) };
  const mur = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(6, 0, 0)]], p));
  const id = mur.ids[0]!;
  const f = ok(poserBaie(mur.modele, id, { genre: "fenetre", distance: 1, largeur: 1.2, hauteur: 1.35, allege: 0.95, vantaux: 2, main: "gauche", cote: "gauche" }));
  return { m: ok(poserBaie(f.modele, id, { genre: "porte", distance: 3.5, largeur: 0.9, hauteur: 2.1, allege: 0, vantaux: 1, main: "gauche", cote: "droite" })).modele, id };
}

/** Sommes sur toutes les parois ; une paroi non évaluée fait échouer l'essai au lieu de compter pour zéro. */
function sommes(m: Modele, murs: readonly string[]) {
  const { parois } = metresParois(m);
  expect(parois.map((p) => p.id).sort()).toEqual([...murs].sort());
  expect(parois.map((p) => p.motif)).toEqual(parois.map(() => null));
  const portee = metre(m, { portee: "selection", ids: parois.map((p) => p.occurrence) }).total;
  expect(portee.nonEvalues).toEqual([]);
  return { brut: parois.reduce((s, p) => s + p.brut!, 0), net: parois.reduce((s, p) => s + p.net!, 0), volume: portee.volume!, tout: metre(m, { portee: "tout" }).total.volume! };
}

describe("métrés d'un mur scindé (FAA-477)", () => {
  // Entre les deux baies, avant la première et après la dernière.
  for (const couches of [false, true])
    it.each([2.8, 0.5, 5.3])(`${couches ? "mur à deux couches" : "mur simple"} coupé à %s m : brut, net et volume inchangés`, (distance) => {
      const { m, id } = murPerce(couches);
      const avant = sommes(m, [id]);
      const r = ok(scinderMur(m, id, distance));
      const apres = sommes(r.modele, r.murs);
      // Valeurs comptées à la main : 6 × 2,5 = 15 m² ; moins 1,62 et 1,89 m² ; × 0,2 m d'épaisseur.
      expect(Math.abs(avant.brut - 15)).toBeLessThanOrEqual(1e-9);
      expect(Math.abs(avant.net - 11.49)).toBeLessThanOrEqual(1e-9);
      for (const k of ["brut", "net", "volume", "tout"] as const) expect(Math.abs(apres[k] - avant[k]), k).toBeLessThanOrEqual(1e-9);
    });
});
