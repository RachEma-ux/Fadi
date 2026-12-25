import { describe, expect, it } from "vitest";
import { ajouterCouche, colorationIndicateur } from "./composition-ops";
import { changerCouleur, choisirMethode, choisirPalette, COMPOSITION_INITIALE, couleursPalette, formatNombre, lireValeur, passerEnManuel, REGLAGE_ORIGINE, type ReglageClasses } from "@parcours/geodata-model";
import { decimalesRefus, decimalesSeuils, definirClassement, pasDesPresentes, reglageDuStyle, retenirPas, styleDuReglage } from "./classement-ops";
import { styleIndicateurDiagramme } from "./etat/diagramme";

const nombres = [1, 1, 1, 1, 1, 2, 2, 9, 14, 20.5, 33, 60];
const vs = nombres.map((x) => lireValeur(x, null));

describe("classes et couleurs d'une couche et d'un calque (D-GD-62)", () => {
  it("réglage d'origine : clé retirée, la carte redevient identique", () => {
    const c = ajouterCouche(COMPOSITION_INITIALE, "a", "v", { mode: "simple", couleur: "#000000" });
    const r = choisirPalette(REGLAGE_ORIGINE, "verts", false);
    expect(definirClassement(c, "a", r).couches[0]!.classement).toEqual(r);
    expect(definirClassement(definirClassement(c, "a", r), "a", undefined)).toEqual(c);
    expect(definirClassement(c, "a", { ...REGLAGE_ORIGINE })).toEqual(c);
  });
  it("couleur choisie à la main puis palette : un seul pas en arrière ramène la couleur", () => {
    const main = changerCouleur(REGLAGE_ORIGINE, couleursPalette("jaune-rouge", 5), 0, "#123456");
    let h = retenirPas([], undefined, "couleur:0");
    h = retenirPas(h, main, "couleur:0");
    expect(h).toHaveLength(1);
    h = retenirPas(h, main, undefined);
    expect(h.at(-1)!.avant).toBe(main);
    expect(h[0]!.avant).toBeUndefined();
  });
  it("style d'étude et réglage : aller et retour sans perte, valeurs répétées comprises", () => {
    const base: ReglageClasses[] = (["quantiles", "intervalles-egaux", "seuils-naturels"] as const).flatMap((m) => [2, 4, 5, 9].map((classes) => ({ ...choisirMethode(REGLAGE_ORIGINE, m), classes })));
    for (const r0 of [...base, passerEnManuel(REGLAGE_ORIGINE, "i", [2, 30])]) for (const r of [r0, choisirPalette(r0, "rouge-bleu", true)]) {
      const s = styleDuReglage("i", vs, r)!;
      expect(styleDuReglage("i", vs, reglageDuStyle(s, vs) ?? REGLAGE_ORIGINE)).toEqual(s);
    }
    const s = styleDuReglage("i", vs, undefined)!;
    expect(s).toEqual(styleIndicateurDiagramme("i", nombres.map((valeur, k) => ({ code: String(k), nom: null, valeur, motifAbsence: null }) as never)));
    expect(reglageDuStyle(s, vs)).toBeUndefined();
    const recolore = { ...s, couleurs: s.couleurs.map((c, i) => (i ? c : "#123456")) };
    expect(styleDuReglage("i", vs, reglageDuStyle(recolore, vs))!.couleurs[0]).toBe("#123456");
  });
  it("carte et légende lisent les mêmes classes ; une classe sans unité reste, à (0)", () => {
    const m = new Map(vs.map((v, i) => [`q${i}`, v]));
    const c = colorationIndicateur(m, "%", "i", passerEnManuel(choisirPalette(REGLAGE_ORIGINE, "verts", false), "i", [3, 8, 30]))!;
    expect(c.classification).toMatchObject({ methode: "manuel", classes: 4, palette: "verts", decision: "D-GD-62" });
    expect(c.entrees.map((e) => e.effectif)).toEqual([7, 0, 3, 2]);
    for (const [code, k] of c.classeDe) expect(c.couleurs.get(code)).toBe(c.entrees.find((e) => e.classe === k)!.couleur);
  });
  it("décimales : deux seuils ne se lisent jamais pareil", () => {
    expect(formatNombre(15.2, decimalesSeuils([15.2, 31.2], [12, 51]))).toBe("15,20");
    expect(decimalesSeuils([1200, 3400], [100, 9000])).toBe(0);
    expect(decimalesSeuils([0.0012, 0.0014], [0.001, 0.002])).toBe(4);
  });
  it("bornes d'un refus : assez de décimales pour que le nombre refusé se lise hors d'elles", () => {
    expect(decimalesRefus([1.2049, 10], 1.203, 2)).toBe(3);
    expect(decimalesRefus([3.2, 10], 99999, 2)).toBe(2);
    expect(decimalesRefus([1.2049, 10], 1.2049, 2)).toBe(3);
  });
  it("une couche retirée perd son historique, les autres gardent le leur", () => {
    const m = new Map([["a", retenirPas([], undefined, undefined)], ["b", retenirPas([], undefined, undefined)]]);
    expect(pasDesPresentes(m, new Set(["a", "b", "c"]))).toBe(m);
    expect([...pasDesPresentes(m, new Set(["b"])).keys()]).toEqual(["b"]);
  });
});
