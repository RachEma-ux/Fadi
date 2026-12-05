import { ajouterRectangle, facesAnalyse, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import { describe, expect, it } from "vitest";
import { disponibiliteSoleil } from "./commandes-objets";
import { ancrePas, bornerPas, designationFaces, facesDesignees, pasDepuisRayon } from "./heures-ensoleillement-ui";

describe("heures d'ensoleillement : sélection, poignée du pas, commandes (F17, socle 0 et lot 3)", () => {
  const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
  const face = Object.keys(m.racine.faces)[0]!;

  it("une face sélectionnée désigne sa face analysée ; une arête est ignorée", () => {
    const d = designationFaces(m, [], undefined, [face, Object.keys(m.racine.aretes)[0]!]);
    expect(d).toEqual({ cles: [face], prefixes: [] });
    expect(facesDesignees(facesAnalyse(m), d).map((f) => f.cle)).toEqual([face]);
  });

  it("poignée : pas = distance de l'ancre au point visé sur le plan de la face, borné", () => {
    const faces = facesAnalyse(m);
    const a = ancrePas(faces, [[{ position: v3(0.5, 0.5, 0), aire: 1 }]])!;
    expect(a).not.toBeNull();
    expect(pasDepuisRayon({ origine: v3(2.5, 0.5, 10), direction: v3(0, 0, -1) }, a)).toBe(2);
    expect(pasDepuisRayon({ origine: v3(0, 0, 10), direction: v3(1, 0, 0) }, a)).toBeNull();
    expect(bornerPas(0.01)).toBe(0.1);
    expect(bornerPas(99)).toBe(20);
  });

  it("commandes : calcul refusé sans Emplacement, sans face ou pendant un calcul ; CSV après un résultat", () => {
    expect(disponibiliteSoleil("heures-ensoleillement", { facesAnalyse: 1 }).motif).toBe("planche.f17.heures.refus.emplacement");
    expect(disponibiliteSoleil("heures-ensoleillement", { emplacement: true }).motif).toBe("planche.f17.motif.sans-faces");
    expect(disponibiliteSoleil("heures-ensoleillement", { emplacement: true, facesAnalyse: 1, calculEnCours: true }).disponible).toBe(false);
    expect(disponibiliteSoleil("heures-ensoleillement", { emplacement: true, facesAnalyse: 1, lecture: true }).disponible).toBe(true);
    expect(disponibiliteSoleil("exporter-ensoleillement-csv", {}).disponible).toBe(false);
    expect(disponibiliteSoleil("exporter-ensoleillement-csv", { resultatEnsoleillement: true }).disponible).toBe(true);
  });

  it("lot 4 : capturer et la série refusées en lecture seule, sans Emplacement ou sans face ; ombres cumulées comme les heures", () => {
    for (const id of ["capturer-ombre", "capturer-serie-ombres"] as const) {
      expect(disponibiliteSoleil(id, { facesAnalyse: 1 }).motif).toBe("planche.f17.ombre.refus.emplacement");
      expect(disponibiliteSoleil(id, { emplacement: true }).motif).toBe("planche.f17.ombre.refus.face");
      expect(disponibiliteSoleil(id, { emplacement: true, facesAnalyse: 1, lecture: true }).motif).toBe("planche.debit.motif.lecture");
      expect(disponibiliteSoleil(id, { emplacement: true, facesAnalyse: 1 }).disponible).toBe(true);
    }
    // Une série à la fois (calculée hors du fil principal) ; la capture d'un instant reste permise pendant ce temps.
    expect(disponibiliteSoleil("capturer-serie-ombres", { emplacement: true, facesAnalyse: 1, serieEnCours: true }).motif).toBe("planche.f17.motif.calcul-en-cours");
    expect(disponibiliteSoleil("capturer-ombre", { emplacement: true, facesAnalyse: 1, serieEnCours: true }).disponible).toBe(true);
    expect(disponibiliteSoleil("ombres-cumulees", { emplacement: true, facesAnalyse: 1, lecture: true }).disponible).toBe(true);
    expect(disponibiliteSoleil("ombres-cumulees", { emplacement: true, facesAnalyse: 1, calculEnCours: true }).disponible).toBe(false);
    expect(disponibiliteSoleil("ombres-cumulees", { facesAnalyse: 1 }).disponible).toBe(false);
  });

  it("F17, lot R : course solaire refusée sans Emplacement (aucune latitude devinée), permise avec, même en consultation", () => {
    expect(disponibiliteSoleil("course-solaire", {})).toEqual({ disponible: false, motif: "planche.f17.course.refus.emplacement" });
    expect(disponibiliteSoleil("course-solaire", { emplacement: true }).disponible).toBe(true);
    expect(disponibiliteSoleil("course-solaire", { emplacement: true, lecture: true }).disponible).toBe(true);
  });
});
