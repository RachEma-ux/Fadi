import { describe, expect, it } from "vitest";
import { lireMesuresCalepinage, lireSaisieCalepinage, saisieCalepinageVide, saisieDeReglages } from "./barre-calepinage";

describe("F12 lot 4 — barre Calepiner : saisie lue en réglages", () => {
  it("sans saisie de l'élément, rien n'est proposé ni calculé", () => {
    const s = saisieCalepinageVide(7);
    expect(s.longueur).toBe("");
    expect(s.largeur).toBe("");
    expect(s.joint).toBe("");
    expect(lireSaisieCalepinage(s)).toEqual({ ok: false, manque: "vide" });
  });
  it("lit les millimètres en mètres, le décalage en fraction, les proportions au hasard", () => {
    const s = { ...saisieCalepinageVide(7), motif: "decale" as const, longueur: "600", largeur: "300", joint: "3", decalage: "1/3", angle: "30" };
    const r = lireSaisieCalepinage(s);
    if (!r.ok) throw new Error(r.manque);
    expect(r.reglages.longueur).toBeCloseTo(0.6);
    expect(r.reglages.largeur).toBeCloseTo(0.3);
    expect(r.reglages.joint).toBeCloseTo(0.003);
    expect(r.reglages.decalage).toBeCloseTo(1 / 3);
    expect(r.reglages.angle).toBe(30);
    expect(r.reglages.epaisseur).toBeUndefined();
    const h = lireSaisieCalepinage({ ...s, repartition: "hasard", matieres: ["a", "b"], proportions: "60/40", epaisseur: "10" });
    if (!h.ok) throw new Error(h.manque);
    expect(h.reglages.proportions).toEqual([60, 40]);
    expect(h.reglages.epaisseur).toBeCloseTo(0.01);
    expect(lireSaisieCalepinage({ ...s, decalage: "" })).toEqual({ ok: false, manque: "decalage" });
    expect(lireSaisieCalepinage({ ...s, joint: "x" })).toEqual({ ok: false, manque: "joint" });
  });
  it("Mesures « longueur;largeur;joint » (hexagone : « côté;joint ») et relecture des réglages gardés", () => {
    const s = saisieCalepinageVide(7);
    expect(lireMesuresCalepinage(s, "600;300;3")).toMatchObject({ longueur: "600", largeur: "300", joint: "3" });
    expect(lireMesuresCalepinage(s, "600;300")).toBeNull();
    expect(lireMesuresCalepinage({ ...s, motif: "hexagone" }, "200;2")).toMatchObject({ longueur: "200", joint: "2" });
    const r = lireSaisieCalepinage({ ...s, longueur: "600", largeur: "300", joint: "3" });
    if (!r.ok) throw new Error(r.manque);
    expect(lireSaisieCalepinage(saisieDeReglages(r.reglages))).toEqual(r);
  });
});
