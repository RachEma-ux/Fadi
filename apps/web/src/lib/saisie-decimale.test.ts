/** G1-001 : « 1,5 » tapé dans un champ décimal donne 1,5, jamais 15. */
import { describe, expect, it } from "vitest";
import { lireSaisieDecimale, nombreIllisible, texteSaisieDecimale } from "./saisie-decimale";

/** Rejoue une frappe caractère par caractère comme le ferait le champ contrôlé : chaque caractère s'ajoute au texte affiché. */
function taper(texte: string, valeurDepuis: (brouillon: string | null, valeur: number | null) => string): number | null {
  let affiche = "";
  let valeur: number | null = null;
  let brouillon: string | null = null;
  for (const c of texte) {
    brouillon = affiche + c;
    valeur = lireSaisieDecimale(brouillon);
    affiche = valeurDepuis(brouillon, valeur);
  }
  return valeur;
}

describe("saisie décimale commune", () => {
  it("lit la virgule et le point ; vide = null ; illisible = NaN", () => {
    expect(lireSaisieDecimale("1,5")).toBe(1.5);
    expect(lireSaisieDecimale("1.5")).toBe(1.5);
    expect(lireSaisieDecimale(" ")).toBeNull();
    expect(lireSaisieDecimale("1,5,2")).toBeNaN();
  });
  it("« 1,5 » tapé caractère par caractère donne 1,5 et le texte reste « 1,5 »", () => {
    expect(taper("1,5", texteSaisieDecimale)).toBe(1.5);
    expect(taper("0,25", texteSaisieDecimale)).toBe(0.25);
    expect(taper("-2,5", texteSaisieDecimale)).toBe(-2.5);
    expect(texteSaisieDecimale("1,", 1)).toBe("1,");
  });
  it("une valeur changée ailleurs (curseur, annuler) remplace le brouillon", () => {
    expect(texteSaisieDecimale("1,5", 3)).toBe("3");
    expect(texteSaisieDecimale(null, 2.5)).toBe("2.5");
    expect(texteSaisieDecimale(null, Number.NaN)).toBe("");
    expect(texteSaisieDecimale("abc", Number.NaN)).toBe("abc");
  });
  it("un texte illisible est signalé, jamais confondu avec une absence", () => {
    for (const t of ["1'000", "12,5 m", "1.234,5", "1e3"]) expect(nombreIllisible(lireSaisieDecimale(t))).toBe(true);
    expect(nombreIllisible(lireSaisieDecimale(""))).toBe(false);
    expect(nombreIllisible(lireSaisieDecimale("1,5"))).toBe(false);
    expect(texteSaisieDecimale("1'000", Number.NaN)).toBe("1'000");
  });
});
