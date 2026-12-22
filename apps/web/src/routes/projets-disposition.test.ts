import { describe, expect, it } from "vitest";
import { dispositionProjets, voletDeLAncre } from "./projets-disposition";

const propre = { code: "P.1", name: "Villa", role: "proprietaire" as const };
const ancien = { code: "P.2", name: "Atelier" };
const partage = { code: "P.3", name: "Immeuble", role: "lecteur" as const };

describe("disposition de la page Projets", () => {
  it("sans projet, garde la création et les exemples en tête", () => {
    const d = dispositionProjets([], "");
    expect(d.projetsEnTete).toBe(false);
    expect(d.montrerPropres).toBe(true);
  });

  it("met en tête les projets du compte et sépare les projets partagés", () => {
    const d = dispositionProjets([propre, ancien, partage], "");
    expect(d.projetsEnTete).toBe(true);
    expect(d.propres).toEqual([propre, ancien]);
    expect(d.partages).toEqual([partage]);
  });

  it("membre sans projet à soi : aucune rubrique « Vos projets » vide", () => {
    const d = dispositionProjets([partage], "");
    expect(d.projetsEnTete).toBe(true);
    expect(d.montrerPropres).toBe(false);
  });

  it("recherche : le titre du résultat reste affiché et les projets restent en tête, même sans résultat", () => {
    expect(dispositionProjets([partage], " IMM ")).toMatchObject({ montrerPropres: false, partages: [partage] });
    expect(dispositionProjets([propre, partage], "i")).toMatchObject({ montrerPropres: true, propres: [propre], partages: [partage] });
    expect(dispositionProjets([propre], "absent")).toMatchObject({ projetsEnTete: true, montrerPropres: true, trouves: [] });
  });

  it("liste pas encore lue : elle ne passe pas pour un compte sans projet", () => {
    expect(dispositionProjets(undefined, "")).toMatchObject({ projetsEnTete: true, montrerPropres: true, trouves: [] });
  });

  it("une ancre de l'application ouvre son volet", () => {
    expect(voletDeLAncre("#new-project-heading")).toBe("nouveau");
    expect(voletDeLAncre("#examples-heading")).toBe("exemples");
    expect(voletDeLAncre("#exemples")).toBe("exemples");
    expect(voletDeLAncre("#invitations-recues")).toBeNull();
  });
});
