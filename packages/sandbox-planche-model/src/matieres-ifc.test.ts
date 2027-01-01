/** PL1-231 : matières peintes à l'export IFC, dans les trois schémas, dans l'export du menu et dans un escalier décomposé. */
import { describe, expect, it } from "vitest";
import { exporterIfc } from "./echanges-ifc.js";
import type { DeclarationEscalier } from "./escaliers-supports.js";
import { ajouterRectangle, estSolide, grouper, modeleVide, modifierAnnotations, peindreFaces, peindreFacesCote, peindreOccurrences, pousserTirer, type Id, type Modele } from "./geometrie-libre.js";
import { lireStep, nombreDe, refDe, refsDe, texteDe } from "./ifc-step.js";
import { SCHEMAS_IFC, exporterEscalierIfcDecompose, exporterIfcStructure, importerIfcStructure, lireIfcStructure, relireIfcStructure, type SchemaIfc } from "./ifc-structure.js";
import { volumeDuMaillage } from "./maillage.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { poserObjetEscalierV2 } from "./objet-escalier-v2.js";
import { maillagesPlanche } from "./representation.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const OPTIONS = { georef: false, nom: "Essai", maintenant: new Date("2026-12-25T18:00:00Z"), reference: null };

/** Une boîte de 4 × 3 × 2 m, et trois matières enregistrées : rouge, verre à demi transparent, bleu. */
function boite() {
  const sol = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
  const f = Object.values(sol.racine.faces)[0]!;
  const p = pousserTirer(sol, f.id, f.normale.z > 0 ? 2 : -2).modele;
  const g = grouper(p, [...Object.keys(p.racine.faces), ...Object.keys(p.racine.aretes)] as Id[]);
  const m = modifierAnnotations(g.modele, (a) => {
    a.materiaux["mat-r" as Id] = { id: "mat-r" as Id, nom: "Brique d'angle", couleur: "#ff3300" };
    a.materiaux["mat-v" as Id] = { id: "mat-v" as Id, nom: "Verre", couleur: "#99ccff", opacite: 0.25 };
    a.materiaux["mat-b" as Id] = { id: "mat-b" as Id, nom: "Bleu", couleur: "#0000ff" };
  }).modele;
  expect(estSolide(m, g.occurrence)).toBe(true);
  const faces = Object.keys(m.definitions[m.racine.occurrences[g.occurrence]!.definition]!.contenu.faces) as Id[];
  return { m, occ: g.occurrence, faces };
}

/** Styles lus dans le fichier : corps peint → nom, couleur et transparence. */
function styles(contenu: string) {
  const E = lireStep(contenu).entites;
  const de = (r: number | null) => E.get(r!)!;
  const tous = [...E.values()];
  return {
    type: (t: string) => tous.filter((e) => e.type === t),
    peints: tous.filter((e) => e.type === "IFCSTYLEDITEM").map((e) => {
      let s = de(refsDe(e.args[1])[0]!);
      const affectation = s.type === "IFCPRESENTATIONSTYLEASSIGNMENT";
      if (affectation) s = de(refsDe(s.args[0])[0]!);
      const rendu = de(refsDe(s.args[2])[0]!);
      return { corps: de(refDe(e.args[0])).type, affectation, nom: texteDe(s.args[0]), rgb: de(refDe(rendu.args[0])).args.slice(1).map((x) => nombreDe(x)), transparence: nombreDe(rendu.args[1]) };
    }),
  };
}
const ecrire = (m: Modele, schema: SchemaIfc) => {
  const x = exporterIfcStructure(m, { ...OPTIONS, schema });
  expect(relireIfcStructure(x, schema, x.contenu).ecarts).toEqual([]);
  return { x, ...styles(x.contenu) };
};
const resume = (p: ReturnType<typeof styles>["peints"]) => p.map(({ nom, rgb, transparence }) => ({ nom, rgb, transparence })).sort((a, b) => a.nom!.localeCompare(b.nom!));
const ROUGE = { nom: "Brique d'angle", rgb: [1, 0.2, 0], transparence: 0 };
const VERRE = { nom: "Verre", rgb: [0.6, 0.8, 1], transparence: 0.75 };

describe.each(SCHEMAS_IFC)("PL1-231 : matières peintes à l'export IFC %s", (schema) => {
  const corps = schema === "IFC2X3" ? "IFCSHELLBASEDSURFACEMODEL" : "IFCTRIANGULATEDFACESET";
  it("n'écrit aucun style quand rien n'est peint", () => {
    const { x, peints, type } = ecrire(boite().m, schema);
    expect(peints).toEqual([]);
    expect(type("IFCSURFACESTYLE")).toEqual([]);
    expect(x.matieres).toBeUndefined();
  });

  it("écrit la matière d'un objet entier sur son seul corps, avec son nom, sa couleur et sa transparence", () => {
    const { m, occ } = boite();
    const { x, peints, type } = ecrire(peindreOccurrences(m, [occ], "mat-v" as Id).modele, schema);
    expect(type(corps)).toHaveLength(1);
    expect(resume(peints)).toEqual([VERRE]);
    expect(peints[0]!.affectation).toBe(schema === "IFC2X3");
    expect(x.matieres).toEqual({ matieres: 1, versoOmis: 0 });
  });

  it("sépare les faces peintes en un corps par matière et laisse sans style les faces non peintes", () => {
    const { m, occ, faces } = boite();
    const peint = peindreFaces(peindreFaces(m, faces.slice(0, 1), "mat-r" as Id, { dans: occ }).modele, faces.slice(1, 3), "mat-v" as Id, { dans: occ }).modele;
    const { x, peints, type } = ecrire(peint, schema);
    expect(x.triangles).toBe(12);
    expect(type(corps)).toHaveLength(3);
    expect(resume(peints)).toEqual([ROUGE, VERRE]);
    // Relue, la boîte garde son volume et reste un seul objet fermé.
    const r = importerIfcStructure(modeleVide(), lireIfcStructure(x.contenu), { niveaux: false, trame: false, georef: false }, "essai.ifc");
    const [lu] = maillagesPlanche(r.modele);
    expect(lu!.solide).toBe(true);
    expect(volumeDuMaillage(lu!)).toBeCloseTo(24, 6);
  });

  it("donne la matière de la face avant celle de l'objet, et partage un style entre deux corps", () => {
    const { m, occ, faces } = boite();
    const { peints, type } = ecrire(peindreOccurrences(peindreFaces(m, faces.slice(0, 1), "mat-r" as Id, { dans: occ }).modele, [occ], "mat-v" as Id).modele, schema);
    expect(resume(peints)).toEqual([ROUGE, VERRE]);
    expect(type("IFCSURFACESTYLE")).toHaveLength(2);
  });

  it("compte les faces dont le verso a une autre matière, sans l'écrire", () => {
    const { m, occ, faces } = boite();
    const recto = peindreFaces(m, faces, "mat-r" as Id, { dans: occ }).modele;
    const { x, peints } = ecrire(peindreFacesCote(recto, faces.slice(0, 2), "verso", "mat-b" as Id, { dans: occ }).modele, schema);
    expect(resume(peints)).toEqual([ROUGE]);
    expect(x.matieres).toEqual({ matieres: 1, versoOmis: 2 });
  });

  it("n'écrit rien pour une matière absente du dessin", () => {
    const { m, occ } = boite();
    const { x, peints } = ecrire(peindreOccurrences(m, [occ], "perdue" as Id).modele, schema);
    expect(peints).toEqual([]);
    expect(x.matieres).toBeUndefined();
  });
});

describe("PL1-231 : autres exports", () => {
  it("export du menu : mêmes couleurs, triangles inchangés", () => {
    const { m, occ, faces } = boite();
    const nu = exporterIfc(m, "Essai", OPTIONS.maintenant);
    expect(styles(nu.contenu).peints).toEqual([]);
    const x = exporterIfc(peindreFaces(m, faces.slice(0, 1), "mat-r" as Id, { dans: occ }).modele, "Essai", OPTIONS.maintenant);
    expect(resume(styles(x.contenu).peints)).toEqual([ROUGE]);
    expect(x.triangles).toBe(nu.triangles);
  });

  it.each(["IFC2X3", "IFC4"] as const)("escalier décomposé %s : volées et palier prennent la matière de l'escalier", (schema) => {
    const a = ok(ajouterNiveau(modeleVide(), { nom: "Bas", altitude: 1, hauteur: 3 }));
    const b = ok(ajouterNiveau(a.modele, { nom: "Haut", altitude: 4, hauteur: 3 }));
    const site = ok(modifierSolFini(ok(modifierSolFini(b.modele, a.id, 0.1)).modele, b.id, 0.1)).modele;
    const declaration: DeclarationEscalier = {
      repere: "local-escalier-m",
      source: { document: "essai", version: "v1", groupe: "A", depart: "B", arrivee: "H", volees: [{ id: "X", revision: "r1", contremarches: 5 }, { id: "Y", revision: "r1", contremarches: 5 }] },
      volees: [{ id: "haut", source: "Y", rangs: [6, 7, 8, 9] }, { id: "bas", source: "X", rangs: [1, 2, 3, 4, 5] }],
      supports: [{ id: "appui", role: "appui", cible: { palier: 5 }, profilM: [v3(1.2, 0, 0), v3(1.4, 0, 0), v3(1.4, 0.2, 0), v3(1.2, 0.2, 0)], extrusionM: v3(0, 0, 1.4) }],
    };
    const e = ok(poserObjetEscalierV2(site, { type: "l", sens: "gauche", hauteurM: 3, contremarches: 10, contremarchesAvantPalier: 5, largeurM: 1, gironM: 0.3, epaisseurM: 0.1, materiau: "bois", contexte: "interieur" },
      { depart: a.id, arrivee: b.id, xM: 7, yM: -4, angleRad: 0 }, 2, undefined, declaration));
    const avecMatiere = modifierAnnotations(e.modele, (x) => { x.materiaux["mat-r" as Id] = { id: "mat-r" as Id, nom: "Brique d'angle", couleur: "#ff3300" }; }).modele;
    const peint = peindreOccurrences(avecMatiere, [e.occurrence], "mat-r" as Id).modele;
    const seul = ok(exporterEscalierIfcDecompose(peint, e.occurrence, { nom: "Escalier", maintenant: OPTIONS.maintenant, schema }));
    // Un corps par marche et par palier, tous du même style.
    expect(new Set(resume(styles(seul.export.contenu).peints).map((x) => x.nom))).toEqual(new Set(["Brique d'angle"]));
    expect(styles(seul.export.contenu).peints).toHaveLength(seul.parties.reduce((n, p) => n + p.occurrences.length, 0));
    expect(ecrire(peint, schema).x.matieres).toEqual({ matieres: 1, versoOmis: 0 });
  });
});
