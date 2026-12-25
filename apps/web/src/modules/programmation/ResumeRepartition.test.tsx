import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ResumeRepartition } from "./ProgrammeRepartition";

const texte = (html: string) => html.replace(/<[^>]+>/g, "");

describe("résumé de la répartition", () => {
  it("sans surface de référence, il le dit et ne montre ni surface ni solde", () => {
    expect(texte(renderToStaticMarkup(<ResumeRepartition erreur={null} type="Logements" surface={null} />)))
      .toBe("Logements · Surface de référence non renseignée");
  });
  it("avec surface, la valeur enregistrée ; une erreur passe devant", () => {
    expect(texte(renderToStaticMarkup(<ResumeRepartition erreur={null} type="Logements" surface="1 200,0 m²" />)))
      .toBe("Logements · Surface de référence : 1 200,0 m²");
    expect(texte(renderToStaticMarkup(<ResumeRepartition erreur="Surface de référence (m²)" type={undefined} surface={null} />)))
      .toBe("Erreur · Surface de référence (m²) · Surface de référence non renseignée");
  });
});
