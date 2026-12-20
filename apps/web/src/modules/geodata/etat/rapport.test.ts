import { describe, expect, it } from "vitest";
import type { FicheRecue } from "../client";
import { controlerRelecture, refusRapport, valeurRapport } from "./rapport";

function fiche() {
  return { code: "zone", couche: { id: "c", version: {
    id: "v", empreinte: "abc", libelle: "version", licence: "licence", attribution: "a",
    droits: { consultation: "autorise", export: "autorise" }, qualification: { etat: "qualifiee" },
    source: { id: "s", titre: "source" },
  } }, indicateurs: [{ id: "i", titre: "indicateur", valeur: 0, motifAbsence: null }] } as FicheRecue;
}

describe("G22, rapport territorial privé", () => {
  it("conserve un zéro mesuré et exclut une absence, une valeur incohérente ou non finie", () => {
    expect(valeurRapport(fiche().indicateurs[0]!)).toBe(0);
    expect(valeurRapport({ valeur: null, motifAbsence: "non-publiee" })).toBeNull();
    expect(valeurRapport({ valeur: 0, motifAbsence: "secret-statistique" })).toBeNull();
    expect(valeurRapport({ valeur: NaN, motifAbsence: null })).toBeNull();
  });
  it("refuse un droit manquant, inconnu ou refusé à la relecture", () => {
    for (const etat of ["inconnu", "refuse", undefined]) {
      const f = fiche();
      Object.assign(f.couche.version.droits, { export: etat });
      expect(controlerRelecture(fiche(), f)).toBe("droits");
    }
  });
  it("refuse une qualification absente ou provisoire, une source incomplète et une fiche vide", () => {
    const f = fiche();
    delete f.couche.version.qualification;
    expect(refusRapport(f, true)).toBe("qualification");
    f.couche.version.qualification = { etat: "provisoire", motif: null, decision: null };
    expect(controlerRelecture(fiche(), f)).toBe("qualification");
    const g = fiche();
    g.couche.version.empreinte = "";
    expect(refusRapport(g, true)).toBe("source");
    expect(refusRapport({ ...fiche(), indicateurs: [] }, true)).toBe("vide");
  });
  it("bloque une ancienne sélection, un changement de version ou de contenu", () => {
    expect(refusRapport(fiche(), false)).toBe("perime");
    expect(controlerRelecture(fiche(), fiche())).toBeNull();
    const f = fiche();
    f.couche.version.id = "autre";
    expect(controlerRelecture(fiche(), f)).toBe("perime");
    expect(controlerRelecture(fiche(), { ...fiche(), code: "autre" })).toBe("perime");
    const g = fiche();
    g.indicateurs[0]!.valeur = 1;
    expect(controlerRelecture(fiche(), g)).toBe("perime");
  });
});
