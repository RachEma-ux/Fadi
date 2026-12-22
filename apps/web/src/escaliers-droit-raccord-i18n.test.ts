import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import en from "./lib/i18n/en.json";
import { Traducteur } from "./lib/i18n/traduire";
import { lireEtudeEscalierDepuisCarte, poserEscalierDroitDepuisCarte, poserEtudeEscalierDepuisCarte } from "./modules/sandbox/planche/escaliers-droit-raccord-hote";

/** D-163 : le raccord du droit natif et des études écrit ses textes en français ; l'anglais vient d'en.json. */
const source = readFileSync(new URL("./modules/sandbox/planche/escaliers-droit-raccord-hote.ts", import.meta.url), "utf8");
const traducteur = new Traducteur(en as Record<string, string>);

const TEXTES: [string, string][] = [
  ["Le paquet Escaliers officiel actif ne peut pas être vérifié.", "The active official stairs package could not be verified."],
  ["Ouvrez Escaliers sur cette Planche en édition.", "Open Stairs on this editable drawing."],
  ["Les paramètres de la carte sont invalides.", "The card parameters are invalid."],
  ["Préparer la pose d’un droit natif", "Prepare native straight stair placement"],
  ["Niveau fini de départ", "Start finished level"],
  ["Matière déclarée du projet (sans peinture)", "Declared project material (no paint)"],
  ["Usage déclaré du bâtiment", "Declared building use"],
  ["Extérieur exposé", "Exposed exterior"],
  ["Pose refusée : vérifiez les niveaux, la volée et la paillasse.", "Placement declined: check the levels, flight and waist slab."],
  ["Confirmer la pose d’un droit natif", "Confirm native straight stair placement"],
  ["Créer un nouvel objet natif (sans percer de trémie)", "Create a new native object (without cutting an opening)"],
  ["Typologie d’étude inconnue.", "Unknown study type."],
  ["Confirmer l’étude : escalier courbe", "Confirm study: curved stair"],
  ["Confirmer l’étude : escalier hélicoïdal", "Confirm study: helical stair"],
  ["Confirmer l’étude : escalier à double volée divergente", "Confirm study: bifurcating stair"],
  ["Giron sur l’axe médian", "Going at centreline"],
  ["Dégagement demandé entre tours", "Requested clearance between turns"],
  ["Étude non posée : corrigez la rotation dans le Calculateur-Designer, puis recalculez. Rien n’a été créé.", "Study not placed: adjust the rotation in Calculator-Designer, then recalculate. Nothing was created."],
  ["Étude refusée : vérifiez les niveaux, le giron, le rayon ou le palier.", "Study declined: check the levels, going, radius or landing."],
  ["Confirmer l’aperçu de l’escalier", "Confirm stair preview"],
  ["Sélectionnez un escalier natif à la racine.", "Select one native stair at the root."],
  ["La sélection n’est pas un escalier natif.", "The selection is not a native stair."],
];

describe("D-163 : raccord du droit natif et des études en français, traduit par en.json", () => {
  it("n'a plus de paire français-anglais dans le code", () => {
    expect(source).not.toMatch(/=>\s*o\.langue\s*===\s*"en"\s*\?\s*en\s*:\s*fr/);
    expect(source).not.toMatch(/\bt\(/);
  });

  it("chaque texte est dans le code et a sa traduction", () => {
    for (const [fr, anglais] of TEXTES) {
      expect(source).toContain(`"${fr}"`);
      expect(traducteur.traduire(fr)).toBe(anglais);
    }
  });

  it("traduit les lignes des récapitulatifs, valeur comprise", () => {
    expect(traducteur.traduire("Départ : n-12")).toBe("Start: n-12");
    expect(traducteur.traduire("Hauteur à franchir (niveaux finis) : 3.04 m")).toBe("Rise (finished levels): 3.04 m");
    expect(traducteur.traduire("Hauteur de contremarche : 0.19 m")).toBe("Riser height: 0.19 m");
    expect(traducteur.traduire("2h + g : 0.65 m")).toBe("2h + g: 0.65 m");
    expect(traducteur.traduire("Rotation réelle : 214.9°")).toBe("Actual rotation: 214.9°");
    expect(traducteur.traduire("Hauteur réelle : 3.2 m")).toBe("Actual rise: 3.2 m");
  });

  it("renvoie au panneau isolé un refus traduit en anglais, et en français sinon", async () => {
    const etat = { planche: {}, revision: 1, canalActif: null, modele: {} as never, lectureSeule: false, racine: false };
    const pose = (langue: string) => ({ paquet: {} as never, canalOfficiel: {}, donnees: null, langue, lirePreuve: async () => "",
      dialoguer: async () => null, appliquerSiCourant: () => false, lire: () => etat });
    const lecture = (langue: string) => ({ paquet: {} as never, langue, lirePreuve: async () => "", lire: () => etat, selection: () => [], panneauActif: () => false });
    for (const poser of [poserEscalierDroitDepuisCarte, poserEtudeEscalierDepuisCarte]) {
      await expect(poser(pose("en"))).resolves.toMatchObject({ ok: false, detail: "Open Stairs on this editable drawing." });
      await expect(poser(pose("fr"))).resolves.toMatchObject({ ok: false, detail: "Ouvrez Escaliers sur cette Planche en édition." });
    }
    await expect(lireEtudeEscalierDepuisCarte(lecture("en"))).resolves.toMatchObject({ ok: false, detail: "Select one native stair at the root." });
    await expect(lireEtudeEscalierDepuisCarte(lecture("fr"))).resolves.toMatchObject({ ok: false, detail: "Sélectionnez un escalier natif à la racine." });
  });
});
