/**
 * F16 BIM, lot 4 (point 83 validé le 30.11.2026) : tables de classification lues d'un fichier sourcé (aucune table dans
 * le code), code posé sur le composant (un par table), export IfcClassification / IfcClassificationReference /
 * IfcRelAssociatesClassification relu, pinceau.
 */
import { describe, expect, it } from "vitest";
import { type Id, type Modele, ajouterRectangle, copier, grouper, modeleVide, pousserTirer, renommerOccurrence } from "./geometrie-libre.js";
import { lireStep, texteDe } from "./ifc-step.js";
import { SCHEMAS_IFC, classesAExporter, exporterIfcStructure, relireIfcStructure, rubriqueBim } from "./ifc-structure.js";
import { classerCode, classificationsDe, lireFichierClassification, retirerCode } from "./classification.js";
import { peindreProprietesIfc } from "./pinceau-proprietes.js";
import { lireModelePlanche } from "./delta.js";
import { v3 } from "./vecteur.js";

const DATE = new Date("2026-11-30T21:00:00Z");
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

function bloc(m0: Modele, x: number, nom: string): { m: Modele; occ: Id } {
  const sol = ajouterRectangle(m0, v3(x, 0, 0), v3(x + 0.3, 0, 0), v3(x, 0.3, 0)).modele;
  const avant = new Set(Object.keys(m0.racine.faces));
  const f = Object.keys(sol.racine.faces).find((k) => !avant.has(k)) as Id;
  const p = pousserTirer(sol, f, sol.racine.faces[f]!.normale.z > 0 ? 3 : -3).modele;
  const libres = [...Object.keys(p.racine.faces), ...Object.keys(p.racine.aretes)].filter((k) => !m0.racine.faces[k] && !m0.racine.aretes[k]) as Id[];
  const g = grouper(p, libres, { nom, genre: "composant" });
  return { m: renommerOccurrence(g.modele, g.occurrence, nom).modele, occ: g.occurrence };
}

/** Composant « Poteau » posé deux fois. */
function poteaux(): { m: Modele; a: Id; b: Id } {
  const { m: m1, occ: a } = bloc(modeleVide(), 0, "P1");
  const m = copier(m1, [a], v3(3, 0, 0)).modele;
  const b = Object.keys(m.racine.occurrences).find((x) => x !== a) as Id;
  return { m, a, b };
}

const CODE = { table: "Table d'exemple", edition: "2026", source: "Fichier du maître d'ouvrage", code: "B 2.1", libelle: "Poteau porteur" };

describe("F16 lot 4 : tables de classification", () => {
  it("lit un fichier code ; libellé ; parent : parent inconnu et doublon refusés avec leur ligne, niveaux comptés", () => {
    const l = lireFichierClassification("Code;Libellé;Parent\nB;Gros œuvre;\nB 2;Poteaux;B\nB 2.1;Poteau porteur;B 2\nX 9.1;Orphelin;X 9\nB 2;Encore;B\nC;;\n");
    expect(l.ok).toBe(true);
    if (!l.ok) return;
    expect(l.codes).toEqual([
      { code: "B", libelle: "Gros œuvre", parent: null },
      { code: "B 2", libelle: "Poteaux", parent: "B" },
      { code: "B 2.1", libelle: "Poteau porteur", parent: "B 2" },
    ]);
    expect(l.refus).toEqual([
      { ligne: 5, code: "X 9.1", motif: "parent-inconnu" },
      { ligne: 6, code: "B 2", motif: "doublon" },
      { ligne: 7, code: "C", motif: "libelle" },
    ]);
    expect(l.niveaux).toBe(3);
    expect(lireFichierClassification("").ok).toBe(false);
    expect(lireFichierClassification("code;nom\nA;B")).toMatchObject({ ok: false, erreur: "en-tete" });
    // Parent manquant de proche en proche : les descendants tombent aussi.
    const c = lireFichierClassification("code,libelle,parent\nA,a,Z\nA1,a1,A\n");
    expect(c.ok && c.refus.map((r) => [r.ligne, r.motif])).toEqual([[2, "parent-inconnu"], [3, "parent-inconnu"]]);
  });

  it("guillemet non refermé : ligne refusée (en-tête : fichier refusé), jamais lue de travers", () => {
    const l = lireFichierClassification('code;libelle;parent\nA;"Poteau;Z\nB;Mur;');
    expect(l).toEqual({ ok: true, codes: [{ code: "B", libelle: "Mur", parent: null }], refus: [{ ligne: 2, code: "A", motif: "guillemets" }], niveaux: 1 });
    expect(lireFichierClassification('"code;libelle\nA;B')).toMatchObject({ ok: false, erreur: "en-tete" });
    // Guillemets refermés : lus normalement.
    expect(lireFichierClassification('code;libelle\nA;"Poteau; béton"')).toMatchObject({ ok: true, codes: [{ code: "A", libelle: "Poteau; béton" }] });
  });

  it("hiérarchie profonde listée enfant d'abord : profondeur sans récursion, boucle comptée sans fin", () => {
    const n = 9000;
    const lignes = ["code;libelle;parent"];
    for (let i = n; i >= 1; i--) lignes.push(`C${i};Niveau ${i};${i > 1 ? `C${i - 1}` : ""}`);
    const l = lireFichierClassification(lignes.join("\n"));
    expect(l.ok && l.niveaux).toBe(n);
    expect(l.ok && l.refus).toEqual([]);
    const boucle = lireFichierClassification("code;libelle;parent\nA;a;B\nB;b;A");
    expect(boucle.ok && boucle.niveaux).toBe(2);
  });

  it("code sur la définition (toutes les occurrences), un par table ; retrait ; relu dans le fichier Planche", () => {
    const { m, a, b } = poteaux();
    expect(classerCode(m, a, { ...CODE, code: "" })).toEqual({ ok: false, erreur: "code" });
    let x = ok(classerCode(m, a, CODE)).modele;
    expect(rubriqueBim(x, b)!.classifications).toEqual([CODE]);
    x = ok(classerCode(x, b, { ...CODE, code: "B 2.2", libelle: "Poteau non porteur" })).modele;
    expect(classificationsDe(x, x.racine.occurrences[a]!.definition).map((c) => c.code)).toEqual(["B 2.2"]);
    x = ok(classerCode(x, a, { ...CODE, table: "Autre table", code: "21" })).modele;
    expect(rubriqueBim(x, a)!.classifications.map((c) => c.code)).toEqual(["B 2.2", "21"]);
    const def = x.racine.occurrences[a]!.definition;
    expect(lireModelePlanche(JSON.parse(JSON.stringify(x)))?.definitions[def]?.classifications).toEqual(x.definitions[def]!.classifications);
    x = ok(retirerCode(x, a, "autre TABLE")).modele;
    expect(rubriqueBim(x, a)!.classifications.map((c) => c.code)).toEqual(["B 2.2"]);
    expect(retirerCode(x, a, "Autre table")).toEqual({ ok: false, erreur: "code" });
  });

  it.each(SCHEMAS_IFC)("%s : IfcClassification, IfcClassificationReference, IfcRelAssociatesClassification ; relus", (schema) => {
    const { m, a } = poteaux();
    const x = ok(classerCode(m, a, CODE)).modele;
    const e = exporterIfcStructure(x, { schema, georef: false, nom: "Poteaux", maintenant: DATE, reference: null });
    expect(e.classifications).toBe(2);
    const ents = [...lireStep(e.contenu).entites.values()];
    const cl = ents.filter((y) => y.type === "IFCCLASSIFICATION");
    expect(cl.map((y) => [texteDe(y.args[0]), texteDe(y.args[1]), texteDe(y.args[3])])).toEqual([["Fichier du maître d'ouvrage", "2026", "Table d'exemple"]]);
    expect(cl[0]!.args.length).toBe(schema === "IFC2X3" ? 4 : 7);
    const ref = ents.filter((y) => y.type === "IFCCLASSIFICATIONREFERENCE");
    expect(ref.map((y) => [texteDe(y.args[1]), texteDe(y.args[2])])).toEqual([["B 2.1", "Poteau porteur"]]);
    expect(ref[0]!.args.length).toBe(schema === "IFC2X3" ? 4 : 6);
    const rel = ents.filter((y) => y.type === "IFCRELASSOCIATESCLASSIFICATION");
    expect(rel.map((r) => (r.args[4] as unknown[]).length)).toEqual([2]);
    expect(relireIfcStructure(e, schema, e.contenu).ecarts).toEqual([]);
    expect(relireIfcStructure(e, schema, e.contenu).classifications).toBe(2);
    const tronque = e.contenu.replace(/#\d+=IFCRELASSOCIATESCLASSIFICATION\([^;]*;\n/, "");
    expect(relireIfcStructure(e, schema, tronque).ecarts).toContainEqual({ cle: "classifications", attendu: "2", lu: "0" });
    expect(classesAExporter(x).classifications).toEqual({ tables: 1, objets: 2 });
  });

  it("pinceau : recopie les codes (même table remplacée), case décochée = rien", () => {
    const { m: m1, occ: a } = bloc(modeleVide(), 0, "P1");
    const { m: m2, occ: c } = bloc(m1, 3, "P3");
    let x = ok(classerCode(m2, a, CODE)).modele;
    x = ok(classerCode(x, c, { ...CODE, code: "B 2.2", libelle: "Poteau non porteur" })).modele;
    x = ok(classerCode(x, c, { ...CODE, table: "Autre table", code: "21" })).modele;
    const sans = peindreProprietesIfc(x, a, c, { classe: false, jeux: false, classification: false, balise: false });
    expect(sans).toEqual({ ok: false, erreur: "rien" });
    const r = ok(peindreProprietesIfc(x, a, c, { classe: false, jeux: false, classification: true, balise: false }));
    expect(r.codes).toEqual(["B 2.1"]);
    expect(rubriqueBim(r.modele, c)!.classifications.map((y) => y.code)).toEqual(["B 2.1", "21"]);
  });
});
