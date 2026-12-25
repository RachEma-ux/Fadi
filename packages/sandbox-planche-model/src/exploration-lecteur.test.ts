import { describe, expect, it } from "vitest";
import { approcherExploration, cameraExploration, deplacerExploration, dureeRetour, ouvrirExploration, toucheExploration, tournerExploration, vueDuRetour, type Exploration, type VueLecteur } from "./exploration-lecteur.js";
import { v3, type Vec3 } from "./vecteur.js";

const recit = { position: v3(-12, -16, 14), cible: v3(4, 3, 5) };
const ecart = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const regard = (e: Exploration) => {
  const c = cameraExploration(e), d = ecart(c.position, c.cible);
  return v3((c.cible.x - c.position.x) / d, (c.cible.y - c.position.y) / d, (c.cible.z - c.position.z) / d);
};

describe("Exploration libre depuis une présentation", () => {
  it.each(["arrivee", "ensemble", "niveau", "local", "entree"] as const)("part de la caméra du récit, sans saut : %s", (nature) => {
    const c = cameraExploration(ouvrirExploration(recit, nature, 50));
    expect(ecart(c.position, recit.position)).toBeLessThan(1e-9);
    expect(ecart(c.cible, recit.cible)).toBeLessThan(1e-9);
  });

  it("autour : le point regardé reste au centre, la distance ne change pas en tournant", () => {
    const e = tournerExploration(ouvrirExploration(recit, "ensemble", 50), 1.2, -0.3);
    expect(cameraExploration(e).cible).toEqual(recit.cible);
    expect(ecart(cameraExploration(e).position, recit.cible)).toBeCloseTo(ecart(recit.position, recit.cible), 9);
  });

  it("autour : jamais sous le plus bas des deux points, même en reculant", () => {
    for (const vue of [recit, { position: v3(-12, -16, 1.6), cible: v3(4, 3, 5) }]) {
      const bas = Math.min(vue.position.z, vue.cible.z);
      const e = approcherExploration(tournerExploration(ouvrirExploration(vue, "arrivee", 50), 0, 9), 3);
      expect(cameraExploration(e).position.z).toBeGreaterThanOrEqual(bas - 1e-9);
      expect(cameraExploration(tournerExploration(e, 0, -9)).position.z).toBeGreaterThan(vue.cible.z);
    }
  });

  it("autour : approche et déplacement bornés par la vue de départ", () => {
    const e = ouvrirExploration(recit, "ensemble", 50), d = ecart(recit.position, recit.cible);
    expect(approcherExploration(e, 0.0001).distance).toBeCloseTo(d / 3, 9);
    expect(approcherExploration(e, 10000).distance).toBeCloseTo(d * 3, 9);
    const loin = cameraExploration(deplacerExploration(e, 1e6, 1e6)).cible;
    expect(ecart(loin, recit.cible)).toBeCloseTo(d, 6);
    expect(loin.z).toBe(recit.cible.z);
  });

  it("déplacement à droite du regard", () => {
    const e = ouvrirExploration({ position: v3(0, -10, 0), cible: v3(0, 0, 0) }, "ensemble", 50);
    const c = cameraExploration(deplacerExploration(e, 2, 1)).cible;
    expect([c.x, c.y]).toEqual([expect.closeTo(2, 9), expect.closeTo(1, 9)]);
  });

  it("dans un local : l'œil ne bouge jamais, seuls le regard et l'ouverture changent", () => {
    let e = ouvrirExploration(recit, "local", 50);
    const avant = regard(e);
    e = deplacerExploration(approcherExploration(tournerExploration(e, 2, 0.2), 0.01), 5, 5);
    expect(cameraExploration(e).position).toEqual(recit.position);
    expect(e.champ).toBe(20);
    expect(ecart(regard(e), avant)).toBeGreaterThan(0.5);
    expect(approcherExploration(e, 100).champ).toBe(75);
  });

  /** Retour joué à 60 images par seconde : plus grande rotation d'une image (degrés), distance la plus courte au bâtiment. */
  const jouerRetour = (e: Exploration, recit: VueLecteur) => {
    const depart = { ...cameraExploration(e), champ: e.champ };
    const pas = 1 / 60 / dureeRetour(depart, recit);
    let vue: VueLecteur = depart, rotation = 0, champ = 0, pres = Infinity;
    const vers = (v: VueLecteur) => { const d = ecart(v.position, v.cible); return [(v.cible.x - v.position.x) / d, (v.cible.y - v.position.y) / d, (v.cible.z - v.position.z) / d] as const; };
    for (let k = pas; k < 1 + pas; k += pas) {
      const suite = vueDuRetour(e.mode, depart, recit, k), a = vers(vue), b = vers(suite);
      rotation = Math.max(rotation, (Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180) / Math.PI);
      champ = Math.max(champ, Math.abs(suite.champ - vue.champ));
      pres = Math.min(pres, ecart(suite.position, suite.cible));
      vue = suite;
    }
    expect(vue).toEqual(recit);
    return { rotation, champ, pres };
  };
  const RECIT = { ...recit, champ: 50 };

  it.each([60, 170, 180, -180, 350])("retour au récit après %i° : ni bascule, ni traversée", (degres) => {
    for (const nature of ["local", "ensemble"] as const) {
      const e = tournerExploration(ouvrirExploration(recit, nature, 50), (degres * Math.PI) / 180, 0.2);
      const r = jouerRetour(e, RECIT);
      expect(r.rotation, nature).toBeLessThan(4);
      expect(r.pres, nature).toBeGreaterThan(0.99 * ecart(recit.position, recit.cible));
    }
  });

  it("retour après avoir resserré la vue : l'ouverture revient aussi sans saut", () => {
    expect(jouerRetour(approcherExploration(ouvrirExploration(recit, "local", 50), 0.01), RECIT).champ).toBeLessThan(2);
  });

  it("explorer pendant le retour : repart de la vue montrée", () => {
    const e = approcherExploration(tournerExploration(ouvrirExploration(recit, "local", 50), 2, 0), 0.5);
    const vue = vueDuRetour(e.mode, { ...cameraExploration(e), champ: e.champ }, RECIT, 0.4);
    const x = ouvrirExploration(vue, "local", 50);
    expect(x.champ).toBe(vue.champ);
    expect(ecart(cameraExploration(x).position, vue.position)).toBeLessThan(1e-9);
    expect(ecart(cameraExploration(x).cible, vue.cible)).toBeLessThan(1e-9);
  });

  it("clavier : flèches, plus et moins ; une autre touche n'est pas prise", () => {
    const e = ouvrirExploration(recit, "ensemble", 50);
    for (const cle of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "+", "-"]) expect(cameraExploration(toucheExploration(e, cle)!)).not.toEqual(cameraExploration(e));
    for (const cle of ["PageDown", "Home", " ", "Delete"]) expect(toucheExploration(e, cle)).toBeNull();
  });
});
