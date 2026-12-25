import { describe, expect, it } from "vitest";
import { RACCOURCIS_RESERVES, TABLE_CLAVIER } from "../planche2d/raccourcis";
import { lireChoixPanneaux, panneauMontre, raccourciPanneau, rangDuRaccourci, TRACES_PANNEAUX, type PanneauRail } from "./RailPanneaux";

const p = (id: PanneauRail["id"], indisponible = false): PanneauRail => ({ id, titre: id, indisponible });
const touche = (code: string, o: Partial<KeyboardEvent> = {}) => ({ ctrlKey: true, shiftKey: true, altKey: false, metaKey: false, code, ...o });

describe("Rail des panneaux de la Console", () => {
  it("ordinateur : premier panneau utilisable au premier usage, puis le choix gardé, même fermé", () => {
    const rail = [p("proprietes"), p("elements")];
    expect(panneauMontre(rail, undefined, false)).toBe("proprietes");
    expect(panneauMontre(rail, "elements", false)).toBe("elements");
    expect(panneauMontre(rail, null, false)).toBeNull();
    // Panneau disparu (Planche 3D fermée) : retour au premier.
    expect(panneauMontre(rail, "volume-3d", false)).toBe("proprietes");
    expect(panneauMontre([p("exigences", true)], undefined, false)).toBeNull();
  });

  it("téléphone : tout est fermé au départ", () => {
    expect(panneauMontre([p("proprietes")], undefined, true)).toBeNull();
    expect(panneauMontre([p("proprietes")], "proprietes", true)).toBe("proprietes");
  });

  it("raccourcis Ctrl+Maj+1 à 9 : lus sur la touche physique, libres dans la table et chez le navigateur", () => {
    expect([1, 9].map((n) => rangDuRaccourci(touche(`Digit${n}`)))).toEqual([0, 8]);
    expect(rangDuRaccourci(touche("Digit0"))).toBeNull();
    for (const o of [{ ctrlKey: false }, { shiftKey: false }, { altKey: true }, { metaKey: true }]) expect(rangDuRaccourci(touche("Digit1", o))).toBeNull();
    for (let i = 0; i < 9; i++) {
      expect(TABLE_CLAVIER.has(raccourciPanneau(i)!)).toBe(false);
      expect(RACCOURCIS_RESERVES).not.toContain(raccourciPanneau(i));
    }
    expect(raccourciPanneau(9)).toBeNull();
  });

  it("choix gardé : une valeur illisible ou inconnue est ignorée", () => {
    expect(lireChoixPanneaux('{"dessin":"elements","bim":null}')).toEqual({ dessin: "elements", bim: null });
    for (const t of [null, "", "x", "[]", '{"dessin":"inconnu"}', '{"dessin":3}']) expect(lireChoixPanneaux(t)).toEqual({});
  });

  it("chaque panneau a sa propre icône", () => {
    const traces = Object.values(TRACES_PANNEAUX);
    expect(new Set(traces).size).toBe(traces.length);
  });
});
