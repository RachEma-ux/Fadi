import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ParcoursFormField } from "../../lib/api";
import { ResumeQuestionnaire } from "./StepForm";

const champs: ParcoursFormField[] = [
  { key: "a", label: "Objectifs", type: "textarea" },
  { key: "b", label: "Fonctions", type: "textarea" },
  { key: "c", label: "Contraintes", type: "textarea" },
  { key: "d", label: "Budget", type: "number" },
] as ParcoursFormField[];
const texte = (html: string) => html.replace(/<[^>]+>/g, "");

describe("résumé du questionnaire", () => {
  it("compte ce qui est enregistré et nomme les deux premières rubriques à remplir", () => {
    const html = renderToStaticMarkup(<ResumeQuestionnaire champs={champs} valeurs={{ a: "x" }} erreurs={[]} />);
    expect(texte(html)).toBe("1 rubrique sur 4 renseignée · À remplir : Fonctions, Contraintes et 1 autre");
  });
  it("un zéro est une valeur, un champ vide ne l'est pas", () => {
    const html = renderToStaticMarkup(<ResumeQuestionnaire champs={champs} valeurs={{ a: "x", b: "y", c: " ", d: 0 }} erreurs={[]} />);
    expect(texte(html)).toBe("3 rubriques sur 4 renseignées · À remplir : Contraintes");
  });
  it("aucune rubrique, puis l'erreur passe devant", () => {
    expect(texte(renderToStaticMarkup(<ResumeQuestionnaire champs={champs.slice(0, 2)} valeurs={{}} erreurs={[]} />)))
      .toBe("Aucune rubrique renseignée sur 2 · À remplir : Objectifs, Fonctions");
    expect(texte(renderToStaticMarkup(<ResumeQuestionnaire champs={champs.slice(0, 1)} valeurs={{ a: "x" }} erreurs={[champs[0]!]} />)))
      .toBe("Erreur · Objectifs · 1 rubrique sur 1 renseignée");
  });
});
