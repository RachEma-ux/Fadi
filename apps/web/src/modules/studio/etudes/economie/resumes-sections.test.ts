import { describe, expect, it } from "vitest";
import { nouvelleSaisieCadre } from "./cadre-etude";
import { TEXTES_SECTIONS_STUDIO06 } from "./messages";
import { conventionInvalide, enumerer, resumeConventions, resumeEtude, resumeEtudes, resumeRevisions } from "./resumes-sections";

const saisie = { ...nouvelleSaisieCadre(), question: "Comparer deux variantes", perimetre: "Hors foncier" };
const conventions = { ...saisie, devise: "XTS", dateReference: "20.12.2026", taxes: "hors-taxes" as const, montants: "courants" as const };

describe("Studio 06 · sections pliables : résumés de Cadrer", () => {
  it("Étude : « À remplir » tant que la personne n'a pas essayé d'enregistrer, « Bloquant » après un refus", () => {
    const vide = nouvelleSaisieCadre();
    expect(resumeEtude(vide, false, "fr")).toEqual({ texte: "À remplir : question et périmètre", bloquant: false });
    expect(resumeEtude(vide, true, "fr")).toEqual({ texte: "Bloquant : question et périmètre", bloquant: true });
    expect(resumeEtude({ ...vide, question: "Q" }, true, "en")).toEqual({ texte: "Blocking: scope", bloquant: true });
    expect(resumeEtude({ ...saisie, question: "Comparer\n deux  variantes" }, true, "fr")).toEqual({ texte: "Comparer deux variantes", bloquant: false });
  });

  it("Conventions : valeur fausse bloquante dès la saisie, puis non déclarées, puis les valeurs", () => {
    expect(resumeConventions({ ...conventions, devise: "xt" }, "fr")).toEqual({ texte: "Bloquant : devise « xt »", bloquant: true });
    expect(resumeConventions({ ...conventions, dateReference: "32.12.2026" }, "fr")).toEqual({ texte: "Bloquant : date de référence « 32.12.2026 »", bloquant: true });
    expect(resumeConventions({ ...conventions, dateReference: "20/12/2026", horizon: "0" }, "en")).toEqual({ texte: "Blocking: horizon “0”", bloquant: true });
    expect(conventionInvalide(conventions, "fr")).toBeNull();
    expect(resumeConventions(nouvelleSaisieCadre(), "fr")).toEqual({ texte: "Non déclarées : 4 conventions", bloquant: false });
    expect(resumeConventions({ ...conventions, montants: "" }, "fr").texte).toBe("Non déclarée : montants · XTS · 20.12.2026 · hors taxes");
    expect(resumeConventions(conventions, "fr").texte).toBe("XTS · 20.12.2026 · hors taxes");
    expect(resumeConventions({ ...conventions, dateReference: "20/12/2026", taxes: "toutes-taxes-comprises" }, "en").texte).toBe("XTS · 20/12/2026 · incl. taxes");
  });

  it("Mes études et Révisions", () => {
    expect(resumeEtudes({ etat: "prete", etudes: [{}] }, 2, "fr").texte).toBe("1 étude · révision 2 ouverte");
    expect(resumeEtudes({ etat: "prete", etudes: [{}, {}] }, null, "en").texte).toBe("2 studies · none open");
    expect(resumeEtudes({ etat: "prete", etudes: [] }, null, "fr").texte).toBe("Aucune étude");
    expect(resumeEtudes({ etat: "chargement" }, null, "fr").texte).toBe("Lecture…");
    expect(resumeRevisions(2, "21.12.2026", "fr").texte).toBe("2 révisions · dernière le 21.12.2026");
    expect(resumeRevisions(1, "21.12.2026", "en").texte).toBe("1 revision · on 21.12.2026");
    expect(enumerer(["a", "b", "c"], "fr")).toBe("a, b et c");
  });

  it("textes français et anglais aux mêmes clés", () => {
    const cles = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? cles(v).map((x) => `${k}.${x}`) : [k])).sort();
    expect(cles(TEXTES_SECTIONS_STUDIO06.en)).toEqual(cles(TEXTES_SECTIONS_STUDIO06.fr));
  });
});
