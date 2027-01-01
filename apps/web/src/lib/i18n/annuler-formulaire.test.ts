import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import en from "./en.json";
import { Traducteur } from "./traduire";

const STUDIO = join(__dirname, "../../modules/studio");
/** Formulaires et boîtes de Studio 05 et 06 dont le bouton « Annuler » ferme la saisie : jamais « Undo ». */
const FORMULAIRES = ["analyse-sites/AnalyseSites.tsx", "analyse-sites/PersistanceEtude.tsx", "analyse-sites/RecitEtude.tsx", "etudes/economie/EstimationEtude.tsx"];

describe("« Annuler » d'un formulaire", () => {
  it("se lit « Cancel », et celui de l'historique reste « Undo »", () => {
    const t = new Traducteur(en as Record<string, string>);
    expect(t.enContexte("Annuler", "formulaire")).toBe("Cancel");
    expect(t.traduire("Annuler")).toBe("Undo");
  });

  it.each(FORMULAIRES)("%s : chaque bouton « Annuler » porte son contexte", (f) => {
    const boutons = readFileSync(join(STUDIO, f), "utf8").match(/<button[^\n]*>(?:Annuler|\{M\.annuler\})<\/button>/g) ?? [];
    expect(boutons.length).toBeGreaterThan(0);
    for (const b of boutons) expect(b).toContain('data-contexte="formulaire"');
  });
});
