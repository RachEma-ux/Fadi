import { describe, expect, it } from "vitest";
import { calculerSeuils, couleursPalette, PALETTES_CLASSES, type IdPalette } from "./classification.js";
import { COMPOSITION_INITIALE, validerComposition } from "./composition.js";
import { lireValeur } from "./valeurs.js";
import { changerCouleur, changerNombre, changerSeuil, choisirMethode, choisirPalette, classesDuReglage, lireReglageClasses, passerEnManuel, reglagePour, REGLAGE_ORIGINE } from "./reglage-classes.js";

const V = (xs: (number | null)[]) => xs.map((x) => (x === null ? lireValeur(null, "secret-statistique") : lireValeur(x, null)));
const vs = V([1, 2, 3, 4, 50, 51, 52, 53, 200, 201, 202, null]);

describe("réglage des classes d'un indicateur (D-GD-61)", () => {
  it("sans réglage : 5 quantiles, jaune à rouge, comme avant", () => {
    const seuils = calculerSeuils(vs, "quantiles", 5);
    expect(classesDuReglage(vs, "i", undefined)).toMatchObject({ methode: "quantiles", seuils, palette: "jaune-rouge", couleurs: couleursPalette("jaune-rouge", 5), personnalisees: false });
    expect(classesDuReglage(V([7, null]), "i", undefined)).toBeNull();
  });
  it("Jenks, nombre, palette inversée", () => {
    const r = choisirPalette({ ...choisirMethode(REGLAGE_ORIGINE, "seuils-naturels"), classes: 3 }, "verts", true);
    expect(classesDuReglage(vs, "i", r)).toMatchObject({ seuils: [50, 200], couleurs: couleursPalette("verts", 3, true), inverser: true });
  });
  it("un seuil saisi passe en manuel ; hors de ses voisins il est refusé avec ses bornes, rien ne change", () => {
    const r = { ...choisirMethode(REGLAGE_ORIGINE, "seuils-naturels"), classes: 3 };
    const ok = changerSeuil(vs, "i", r, [50, 200], 0, 52);
    expect(ok).toEqual({ ok: true, reglage: { ...r, methode: "manuel", classes: 3, seuils: [52, 200], indicateurId: "i" } });
    expect(changerSeuil(vs, "i", r, [50, 200], 0, 200)).toEqual({ ok: false, entre: [1, 200] });
    expect(changerSeuil(vs, "i", r, [50, 200], 1, 50)).toEqual({ ok: false, entre: [50, 202] });
    expect(changerSeuil(vs, "i", r, [50, 200], 1, Number.NaN)).toMatchObject({ ok: false });
    expect(changerSeuil(vs, "i", r, [50, 202], 1, 202)).toMatchObject({ ok: true });
  });
  it("des seuils saisis ne valent que pour leur indicateur ; l'autre garde le nombre et la palette", () => {
    const r = passerEnManuel(choisirPalette(REGLAGE_ORIGINE, "bleus", false), "i", [10, 60]);
    expect(reglagePour(r, "i")).toBe(r);
    expect(reglagePour(r, "j")).toEqual({ methode: "quantiles", classes: 3, palette: "bleus" });
  });
  it("une classe vide reste une classe", () => {
    const c = classesDuReglage(vs, "i", passerEnManuel(REGLAGE_ORIGINE, "i", [60, 100, 201]))!;
    expect(c.couleurs).toHaveLength(4);
  });
  it("palette, méthode ou nombre remplacent les couleurs choisies à la main ; un seuil déplacé les garde", () => {
    const r = changerCouleur(REGLAGE_ORIGINE, couleursPalette("jaune-rouge", 5), 1, "#123456");
    expect(classesDuReglage(vs, "i", r)).toMatchObject({ personnalisees: true });
    expect(classesDuReglage(vs, "i", r)!.couleurs[1]).toBe("#123456");
    expect(choisirPalette(r, "verts", false).couleurs).toBeUndefined();
    expect(choisirMethode(r, "intervalles-egaux").couleurs).toBeUndefined();
    expect(changerNombre(vs, "i", r, 1)!.couleurs).toBeUndefined();
    const s = calculerSeuils(vs, "quantiles", 5);
    const d = changerSeuil(vs, "i", r, s, 0, 2.5);
    expect(d?.ok && classesDuReglage(vs, "i", d.reglage)!.couleurs[1]).toBe("#123456");
  });
  it("nombre de classes : chaque pas change vraiment les classes, bornes 2 et 10, valeurs répétées comprises", () => {
    for (const methode of ["quantiles", "intervalles-egaux", "seuils-naturels"] as const) {
      const repetees = V([1, 1, 1, 1, 1, 1, 2, 2, 3, 9]);
      for (const xs of [vs, repetees]) {
        let r = choisirMethode(REGLAGE_ORIGINE, methode), n = classesDuReglage(xs, "i", r)!.seuils.length + 1;
        for (const sens of [1, -1] as const) for (let k = 0; k < 20; k++) {
          const s = changerNombre(xs, "i", r, sens);
          if (!s) break;
          const m = classesDuReglage(xs, "i", s)!.seuils.length + 1;
          expect(sens * (m - n)).toBeGreaterThan(0);
          expect(m).toBeLessThanOrEqual(10); expect(m).toBeGreaterThanOrEqual(2);
          r = s; n = m;
        }
      }
    }
    let m = passerEnManuel(REGLAGE_ORIGINE, "i", [50]);
    expect(changerNombre(vs, "i", m, -1)).toBeNull();
    for (let k = 3; k <= 10; k++) { m = changerNombre(vs, "i", m, 1)!; expect(m.seuils).toHaveLength(k - 1); expect(lireReglageClasses(m)).toEqual(m); }
    expect(changerNombre(vs, "i", m, 1)).toBeNull();
  });
  it("deux classes n'ont jamais la même couleur, de 2 à 10, dans chaque palette", () => {
    for (const id of Object.keys(PALETTES_CLASSES) as IdPalette[]) for (let n = 2; n <= 10; n++) {
      const cs = couleursPalette(id, n);
      expect(new Set(cs).size, `${id} ${n}`).toBe(n);
      expect(cs.every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
    }
  });
  it("lecture stricte : tout écart est refusé, jamais complété", () => {
    const ok = { methode: "manuel", classes: 3, palette: "verts", inverser: true, seuils: [1, 2], indicateurId: "i", couleurs: ["#000000", "#111111", "#222222"] };
    expect(lireReglageClasses(ok)).toEqual(ok);
    for (const x of [null, [], "x", {}, { ...ok, classes: 11 }, { ...ok, classes: 2 }, { ...ok, classes: 2.5 }, { ...ok, seuils: [2, 1] }, { ...ok, seuils: [1, "2"] }, { ...ok, indicateurId: undefined },
      { ...ok, palette: "arc-en-ciel" }, { ...ok, couleurs: ["rouge", "x", "y"] }, { ...ok, autre: 1 }, { ...ok, methode: "quantiles" }, { ...ok, inverser: "oui" }]) expect(lireReglageClasses(x)).toBeNull();
  });
  it("composition : réglage gardé, absent = clé absente, faux = refus", () => {
    const c = (k: object) => validerComposition({ ...COMPOSITION_INITIALE, couches: [{ coucheId: "c", versionId: "v", visible: true, opacite: 1, style: { mode: "simple", couleur: "#000000" }, filtre: null, ...k }] });
    const r = { methode: "seuils-naturels", classes: 4, palette: "verts" };
    const avec = c({ classement: r }), sans = c({});
    expect(avec.ok && avec.composition.couches[0]!.classement).toEqual(r);
    expect(sans.ok && "classement" in sans.composition.couches[0]!).toBe(false);
    expect(c({ classement: null }).ok).toBe(false);
    expect(c({ classement: { ...r, classes: 1 } }).ok).toBe(false);
  });
});
