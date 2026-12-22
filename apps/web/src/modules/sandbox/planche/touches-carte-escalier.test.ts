import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COMMANDE_CARTE_ESCALIER } from "./commandes-objets";
import { COMMANDES_TROIS_TEMPS, commandeDuTroisiemeTemps } from "./registre-commandes";
import { TOUCHE_COMMANDE_BIM, TOUCHE_RESULTAT_BIM, toucheCarteBim, type ToucheLue } from "./touches-carte-escalier";

const touche = (x: Partial<ToucheLue>): ToucheLue => ({ key: "", code: "", ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, repeat: false, ...x });
const carte = readFileSync(new URL("./carte-escalier-bim-hote.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("./carte-escalier-bim.css", import.meta.url), "utf8");

describe("touches de la carte Objet Escalier BIM", () => {
  it("Maj+B, Maj+6 active la carte, avec son icône propre", () => {
    expect(COMMANDE_CARTE_ESCALIER).toMatchObject({ raccourci: "Ctrl+Maj+Espace, Maj+B, Maj+6", picto: { source: "tabler", nom: "id" } });
    expect(COMMANDES_TROIS_TEMPS.filter((c) => c.picto.nom === "id").map((c) => c.id)).toEqual(["carte-escalier-bim"]);
    const six = { key: "&", code: "Digit6", shiftKey: true, ctrlKey: false, altKey: false };
    expect(commandeDuTroisiemeTemps("batiment", six)?.id).toBe("carte-escalier-bim");
    expect(commandeDuTroisiemeTemps("batiment", { ...six, shiftKey: false })?.id).not.toBe("carte-escalier-bim");
  });

  it("une touche par action, sans doublon", () => {
    expect(Object.values(TOUCHE_COMMANDE_BIM)).toEqual(["1", "2", "3", "4", "5", "6", "7"]);
    const toutes = [...Object.values(TOUCHE_COMMANDE_BIM), ...Object.values(TOUCHE_RESULTAT_BIM)];
    expect(new Set(toutes).size).toBe(toutes.length);
  });

  it("lit le chiffre sur la touche physique et la lettre sur le caractère ; un modificateur ou une répétition ne lance rien", () => {
    expect(toucheCarteBim(touche({ key: "&", code: "Digit1" }))).toBe("1");
    expect(toucheCarteBim(touche({ key: "7", code: "Numpad7" }))).toBe("7");
    expect(toucheCarteBim(touche({ key: "c", code: "KeyC" }))).toBe("C");
    for (const x of [{ key: "8", code: "Digit8" }, { key: "z", code: "KeyZ" }, { key: "Enter", code: "Enter" }, { key: "Tab", code: "Tab" }]) expect(toucheCarteBim(touche(x))).toBeNull();
    for (const m of ["ctrlKey", "altKey", "metaKey", "shiftKey", "repeat"] as const) expect(toucheCarteBim(touche({ key: "1", code: "Digit1", [m]: true }))).toBeNull();
  });

  it("chaque bouton dit sa touche ; l'écran tactile n'en montre aucune", () => {
    expect(carte.match(/<button\b/g)!.length).toBe(carte.match(/<button\b(?:(?!<button)[\s\S])*?aria-keyshortcuts=/g)!.length);
    expect(css).toMatch(/@media \(hover: none\), \(pointer: coarse\) \{\s*\.planche-carte-escalier kbd,\s*\.planche-carte-escalier-aide \{\s*display: none;/);
  });
});
