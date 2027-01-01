/** X-401 : les Planches posées gardent la couleur de leurs matières dans l'export IFC de l'Atelier. */
import { describe, expect, it } from "vitest";
import { ajouterRectangle, grouper, maillagesPlanche, modeleVide as plancheVide, modifierAnnotations, peindreFaces, peindreFacesCote, peindreOccurrences, pousserTirer, type Modele } from "@parcours/planche-model";
import { appliquerLot, CONTRAT_COMMANDES, modeleVide, type Commande } from "../index.js";
import { exporterIfc } from "./ifc.js";

const ENDUIT = { id: "m1", nom: "Enduit", couleur: "#ff3300" }, VERRE = { id: "m2", nom: "Verre", couleur: "#99ccff", opacite: 0.25 };
/** Un cube de 1 m groupé (`objet`), avec les matières déclarées. */
function cube(materiaux: readonly { readonly id: string }[] = [ENDUIT, VERRE]): { modele: Modele; objet: string } {
  const plan = ajouterRectangle(plancheVide(), { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }).modele;
  const boite = pousserTirer(plan, Object.keys(plan.racine.faces)[0]!, 1).modele;
  const modele = grouper(boite, Object.keys(boite.racine.faces)).modele;
  const pose = modifierAnnotations(modele, (a) => { for (const x of materiaux) a.materiaux[x.id] = x as never; }).modele;
  return { modele: pose, objet: Object.keys(pose.racine.occurrences)[0]! };
}
const peindreObjet = (m: Modele, objet: string, materiau: string): Modele => peindreOccurrences(m, [objet], materiau).modele;
const facesDe = (m: Modele, objet: string) => Object.keys(m.definitions[m.racine.occurrences[objet]!.definition]!.contenu.faces);
const exporter = (...modeles: Modele[]) => exporterIfc(appliquerLot(modeleVide(), { requestId: "t", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "test",
  commands: modeles.map((modele, i): Commande => ({ type: "planche.creer", params: { id: `pl${i}`, nom: `Planche ${i}`, modele: JSON.parse(JSON.stringify(modele)) } })) }).etat,
{ projet: { id: "p1", nom: "Essai", code: "E" }, revision: 1, horodatage: "2026-12-25T18:00:00" });
const lignes = (contenu: string, type: string) => contenu.split("\n").filter((l) => l.includes(`=${type}(`)).map((l) => l.replace(/^#\d+=/, ""));

describe("X-401 — matières des Planches posées", () => {
  it("un objet d'une matière garde un corps fermé, avec un style nommé, sa couleur et sa transparence", () => {
    const { modele, objet } = cube();
    const { contenu, rapport } = exporter(peindreObjet(modele, objet, "m2"));
    expect(lignes(contenu, "IFCCOLOURRGB")).toEqual(["IFCCOLOURRGB($,0.6,0.8,1.);"]);
    expect(lignes(contenu, "IFCSURFACESTYLERENDERING")[0]).toMatch(/^IFCSURFACESTYLERENDERING\(#\d+,0\.75,/);
    expect(lignes(contenu, "IFCSURFACESTYLE")[0]).toContain("'Verre',.BOTH.");
    expect(lignes(contenu, "IFCSTYLEDITEM")).toHaveLength(1);
    expect(lignes(contenu, "IFCTRIANGULATEDFACESET")).toHaveLength(1);
    expect(lignes(contenu, "IFCTRIANGULATEDFACESET")[0]).toContain(",$,.T.,");
    expect(rapport.remarques.filter((r) => r.includes("matière"))).toEqual([]);
  });

  it("une face peinte d'une autre matière part dans son propre corps ; aucun triangle ne se perd", () => {
    const { modele, objet } = cube();
    const base = peindreObjet(modele, objet, "m1");
    const peint = peindreFaces(base, [facesDe(base, objet)[0]!], "m2", { dans: objet }).modele;
    const { contenu } = exporter(peint);
    const corps = lignes(contenu, "IFCTRIANGULATEDFACESET");
    expect(corps.map((l) => [(l.match(/\(\d+,\d+,\d+\)/g) ?? []).length, l.includes(",$,.F.,")]).sort()).toEqual([[10, true], [2, true]]);
    expect(lignes(contenu, "IFCSTYLEDITEM")).toHaveLength(2);
    expect(lignes(contenu, "IFCBUILDINGELEMENTPROXY")).toHaveLength(1);
    expect(contenu).toContain("'Volume',$,IFCVOLUMEMEASURE(1.)");
  });

  it("sans matière posée, aucun style : la couleur n'est pas inventée", () => {
    const { contenu } = exporter(cube().modele);
    expect(contenu).not.toMatch(/IFCSTYLEDITEM|IFCSURFACESTYLE|IFCCOLOURRGB/);
  });

  it("deux Planches de même matière partagent un style ; même nom et autre couleur, deux styles", () => {
    const un = cube(), deux = cube([{ ...ENDUIT, couleur: "#FF3300" } as never]), trois = cube([{ ...ENDUIT, couleur: "#00ff00" } as never]);
    const { contenu } = exporter(...[un, deux, trois].map((c) => peindreObjet(c.modele, c.objet, "m1")));
    expect(lignes(contenu, "IFCSURFACESTYLE")).toHaveLength(2);
    expect(lignes(contenu, "IFCSTYLEDITEM")).toHaveLength(3);
  });

  it("la géométrie libre peinte et un verso d'une autre matière : le recto part, le verso est annoncé", () => {
    const plan = ajouterRectangle(cube().modele, { x: 5, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }).modele;
    const face = Object.keys(plan.racine.faces)[0]!;
    const peint = peindreFacesCote(peindreFacesCote(plan, [face], "recto", "m1").modele, [face], "verso", "m2").modele;
    const { contenu, rapport } = exporter(peint);
    expect(lignes(contenu, "IFCSURFACESTYLE").map((l) => l.split(",")[0])).toEqual(["IFCSURFACESTYLE('Enduit'"]);
    expect(rapport.remarques).toContain("Planche « Planche 0 » : 1 face peinte d’une autre matière au verso, matière du verso non écrite.");
  });

  it("une matière absente ou de couleur illisible n'écrit rien et le dit", () => {
    const { modele, objet } = cube([{ ...ENDUIT, couleur: "rouge" } as never]);
    const { contenu, rapport } = exporter(peindreObjet(modele, objet, "m1"), peindreObjet(modele, objet, "inconnue"));
    expect(lignes(contenu, "IFCSTYLEDITEM")).toEqual([]);
    expect(rapport.remarques.filter((r) => r.includes("non écrite"))).toEqual([0, 1].map((i) => `Planche « Planche ${i} » : 1 matière sans nom ou de couleur illisible, non écrite.`));
  });

  it("le maillage sans matières demandées ne change pas", () => {
    const { modele, objet } = cube();
    const peint = peindreObjet(modele, objet, "m1");
    const [sans] = maillagesPlanche(peint), [avec] = maillagesPlanche(peint, { matieres: true });
    expect(sans).not.toHaveProperty("matieres");
    const { matieres, ...reste } = avec!;
    expect(reste).toEqual(sans);
    expect(matieres).toEqual(Array(12).fill("m1"));
  });
});
