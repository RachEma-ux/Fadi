import { describe, expect, it } from "vitest";
import type { ResultatAnalyse, RubriqueAnalyse } from "@parcours/geodata-model";
import { datePublication, libelleRubrique, nomMethode, resumeAnalyse, valeurAffichee } from "./analyses-ops";

const ne = (id: string): RubriqueAnalyse => ({ id, etat: "non évalué", valeur: null, unite: null, motif: "m", manques: [], sources: [] });
const ev = (id: string, valeur: number | string, unite: string | null): RubriqueAnalyse => ({ id, etat: "évalué", valeur, unite, motif: null, manques: [], sources: [] });
const r = (rubriques: RubriqueAnalyse[]): ResultatAnalyse => ({ forme: "geodata.analyse/1", analyse: "climat", mention: null, methode: null, portee: null, rubriques });

describe("X-228 : lecture de la forme commune à l'écran", () => {
  it("résume avec de vrais pluriels", () => {
    expect(resumeAnalyse(r([ev("a", 1, null)]))).toBe("1 évaluée sur 1");
    expect(resumeAnalyse(r([ev("a", 1, null), ev("b", 2, null), ne("c")]))).toBe("2 évaluées sur 3");
    expect(resumeAnalyse(r([ne("a")]))).toBe("1 rubrique non évaluée");
    expect(resumeAnalyse(r([ne("a"), ne("b"), ne("c")]))).toBe("3 rubriques non évaluées");
    expect(resumeAnalyse(r([]))).toBe("Aucune rubrique");
  });
  it("passe une grande surface en km² et garde la valeur exacte en m² ; « non évalué » n'a aucune valeur", () => {
    expect(valeurAffichee(ev("surface-m2", 12_345_678, "m²"))).toEqual({ principale: "12,35 km²", exacte: "12\u202f345\u202f678 m²" });
    expect(valeurAffichee(ev("surface-m2", 950, "m²"))).toEqual({ principale: "950 m²", exacte: null });
    expect(valeurAffichee(ev("occupation-sol", "Classe lue", null))).toEqual({ principale: "Classe lue", exacte: null });
    expect(valeurAffichee(ne("bruit"))).toBeNull();
  });
  it("nomme les rubriques par leur identifiant, la clé d'une source économique reste à part", () => {
    expect(libelleRubrique("utci")).toEqual({ libelle: "Confort thermique (UTCI)", cle: null });
    expect(libelleRubrique("source:dgi")).toEqual({ libelle: "Source économique", cle: "dgi" });
  });
  it("méthode en clair depuis la liste commune, date de publication en jour suisse ou absente", () => {
    expect(nomMethode({ ...r([]), methode: { id: "g16.classe-au-point", version: "1" } })).toBe("Classe d'occupation du sol de la cellule au point (version 1)");
    expect(nomMethode(r([]))).toBeNull();
    expect(datePublication("2026-12-31T23:30:00.000Z")).toBe("2027-01-01");
    expect(datePublication("")).toBeNull();
  });
});
