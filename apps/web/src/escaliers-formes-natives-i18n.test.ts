import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import en from "./lib/i18n/en.json";
import { Traducteur } from "./lib/i18n/traduire";
import { poserOuModifierFormeNative } from "./modules/sandbox/planche/escaliers-formes-natives";

/** F07.4 P6 (D-163) : la pose des formes natives écrit ses textes en français ; l'anglais vient d'en.json. */
const source = readFileSync(new URL("./modules/sandbox/planche/escaliers-formes-natives.ts", import.meta.url), "utf8");
const traducteur = new Traducteur(en as Record<string, string>);

const TEXTES: [string, string][] = [
  ["La sélection ou la Planche a changé. Relisez l’objet ou le tracé.", "The selection or drawing has changed. Reselect the object or path."],
  ["Choisissez une forme native.", "Choose a native stair shape."],
  ["Le paquet Escaliers officiel ne peut pas être vérifié.", "The official Stairs package could not be verified."],
  ["Largeur", "Width"],
  ["Contremarches", "Risers"],
  ["Épaisseur de marche", "Tread thickness"],
  ["Giron", "Going"],
  ["Distance de foulée", "Walking-line offset"],
  ["Rayon intérieur", "Inner radius"],
  ["Dégagement entre tours", "Clearance between turns"],
  ["Rang du tournant ou palier", "Turn or landing rank"],
  ["Profondeur du palier", "Landing depth"],
  ["Vide central", "Free well"],
  ["Modifier l’escalier natif", "Edit native stair"],
  ["Choisissez les deux niveaux finis, dans l’ordre.", "Choose two finished levels in order."],
  ["Sélectionnez une courbe libre ouverte du niveau de départ.", "Select an open free curve on the starting level."],
  ["Le tracé doit être plan et à l’altitude du niveau fini de départ.", "The path must be horizontal and lie on the finished starting level."],
  ["Tracé ou ligne de foulée non qualifiés. Rien n’a été posé.", "The path or walking line is not valid. Nothing was placed."],
  ["Paramètres d’escalier incompatibles. Rien n’a changé.", "Incompatible stair parameters. Nothing changed."],
  ["Implantation ou réédition refusée. Vérifiez les niveaux, la pose et les références.", "Placement or edit declined. Check levels, placement and references."],
  ["Confirmer la réédition native", "Confirm native edit"],
  ["Confirmer l’escalier natif", "Confirm native stair"],
  ["Appliquer à cet objet", "Apply to this object"],
  ["Poser dans la Planche", "Place in Planche"],
  ["Cochez la confirmation explicite.", "Confirm explicitly."],
  ["Famille de matière non évaluée : choisissez-la avant la pose.", "Material family not evaluated: choose it before placing."],
  ["Exposition non évaluée : choisissez-la avant la pose.", "Exposure not evaluated: choose it before placing."],
  ["Orientation de pose non évaluée : saisissez-la (0° compris) avant la pose.", "Placement angle not evaluated: enter it (0° included) before placing."],
];

describe("F07.4 P6 : formes natives d'escalier en français, traduites par en.json", () => {
  it("n'a plus de paire français-anglais dans le code", () => {
    expect(source).not.toMatch(/=>\s*o\.langue\s*===\s*"en"\s*\?\s*en\s*:\s*fr/);
    expect(source).not.toMatch(/\bt\("/);
  });

  it("chaque texte est dans le code et a sa traduction", () => {
    for (const [fr, anglais] of TEXTES) {
      expect(source).toContain(`"${fr}"`);
      expect(traducteur.traduire(fr)).toBe(anglais);
    }
  });

  it("traduit les lignes du récapitulatif, nombre compris", () => {
    expect(source).toContain(`"Hauteur à franchir : "`);
    expect(source).toContain(`"Giron sur foulée : "`);
    expect(traducteur.traduire("Hauteur à franchir : 3,2 m")).toMatch(/^Height to climb: 3\.2 m$/);
    expect(traducteur.traduire("Giron sur foulée : 0,26 m")).toMatch(/^Going on walking line: 0\.26 m$/);
  });

  it("renvoie au panneau isolé un refus traduit en anglais, et en français sinon", async () => {
    const o = (langue: string) => ({
      paquet: {} as never, canalOfficiel: {}, donnees: null, langue, lirePreuve: async () => "", dialoguer: async () => null,
      appliquerSiCourant: () => false, selection: () => [],
      lire: () => ({ planche: {}, revision: 1, canalActif: null, modele: {} as never, lectureSeule: false, racine: false }),
    });
    await expect(poserOuModifierFormeNative(o("en"), false)).resolves.toMatchObject({ ok: false, detail: "The selection or drawing has changed. Reselect the object or path." });
    await expect(poserOuModifierFormeNative(o("fr"), false)).resolves.toMatchObject({ ok: false, detail: "La sélection ou la Planche a changé. Relisez l’objet ou le tracé." });
  });
});
