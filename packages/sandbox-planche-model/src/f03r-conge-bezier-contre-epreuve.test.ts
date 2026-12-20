import { describe, expect, it } from "vitest";
import { apercuConge2D, appliquerConge2D } from "./conges-2d.js";
import { ajouterCourbeControlee, ajouterRectangle, contexte, effacerArete, modeleVide, peindreFaces } from "./geometrie-libre.js";
import { estPlane } from "./courbes-libres.js";
import { v3 as v } from "./vecteur.js";

const ancres = [v(0, 0, 0), v(4, 0, 0), v(4, 3, 0), v(0, 3, 0)].map((point) => ({ point }));
const contour = (segments = 4) => ajouterCourbeControlee(modeleVide(), { type: "bezier", fermee: true, ancres }, segments).modele;
const parametres = (rayon: number, segments: number) => ({ genre: "conge" as const, rayon, segments, d1: 0, d2: 0 });

describe("F03.R : congé d'un contour fermé", () => {
  it.each([0.02, 0.15].flatMap((rayon) => [4, 8, 48].map((segments) => ({ rayon, segments }))))(
    "conserve la face comme le rectangle natif : $rayon m, $segments segments",
    ({ rayon, segments }) => {
      for (let m of [contour(), ajouterRectangle(modeleVide(), v(0, 0, 0), v(4, 0, 0), v(0, 3, 0)).modele]) {
        const ids = Object.keys(contexte(m).faces);
        expect(ids).toHaveLength(1);
        m = peindreFaces(m, ids, "bois").modele;
        const avant = JSON.stringify(m);
        const p = parametres(rayon, segments);
        const a = apercuConge2D(m, ids, p);
        expect(a.ok && a.angles.filter((angle) => angle.etat === "ok")).toHaveLength(4);
        const r = appliquerConge2D(m, ids, p);
        if (!r.ok) throw new Error(r.erreur);
        expect(JSON.stringify(m)).toBe(avant);
        expect(r.faits).toBe(4);
        const c = contexte(r.modele);
        const faces = Object.values(c.faces);
        expect(faces).toHaveLength(1);
        const f = faces[0]!;
        expect(estPlane(f.exterieur.map((id) => c.sommets[id]!.position))).toBe(true);
        expect(f.materiauRecto ?? f.materiauVerso).toBe("bois");
        expect(Object.keys(c.aretes)).toHaveLength(4 + 4 * segments);
        expect(f.exterieur).toHaveLength(4 + 4 * segments);
        expect(Object.values(c.courbes).map((k) => [k.genre, k.aretes.length])).toEqual(Array(4).fill(["arc", segments]));
      }
    },
  );

  it.each([0.02, 0.15].flatMap((rayon) => [8, 48].map((segments) => ({ rayon, segments }))))(
    "conserve aussi le contour Bézier échantillonné : $rayon m, $segments tronçons d'origine",
    ({ rayon, segments }) => {
      const m = contour(segments);
      const r = appliquerConge2D(m, Object.keys(contexte(m).faces), parametres(rayon, 8));
      if (!r.ok) throw new Error(r.erreur);
      const c = contexte(r.modele);
      expect(r.faits).toBe(4);
      expect(Object.values(c.courbes).map((k) => k.genre)).toEqual(Array(4).fill("arc"));
      const faces = Object.values(c.faces);
      expect(faces).toHaveLength(1);
      expect(faces[0]!.exterieur).toHaveLength(Object.keys(c.aretes).length);
    },
  );

  it("refuse un rayon impossible sans toucher au modèle", () => {
    const m = contour();
    const avant = JSON.stringify(m);
    const selection = Object.keys(contexte(m).faces);
    expect(appliquerConge2D(m, selection, parametres(10, 8))).toEqual({ ok: false, erreur: "aucun" });
    expect(JSON.stringify(m)).toBe(avant);
  });

  it("la Gomme ordinaire continue d'effacer la courbe entière", () => {
    const m = contour();
    const [k] = Object.values(contexte(m).courbes);
    expect(k?.controle).toBeDefined();
    const c = contexte(effacerArete(m, k!.aretes[0]!).modele);
    expect(Object.keys(c.aretes)).toHaveLength(0);
    expect(Object.keys(c.courbes)).toHaveLength(0);
  });
});
