/**
 * F16 BIM, lot 5 (point 87 validé le 30.11.2026) : exigences BIM lues d'un fichier sourcé (aucune exigence dans le
 * code), ensemble copié dans la Planche, quatre rubriques d'écarts, constat IFC qui signale sans bloquer.
 */
import { describe, expect, it } from "vitest";
import { type Id, type Modele, ajouterRectangle, definirDonneesOccurrence, grouper, modeleVide, pousserTirer, renommerOccurrence } from "./geometrie-libre.js";
import { classerObjetIfc, controlerAvantEmissionIfc } from "./ifc-structure.js";
import { poserProprieteIfc } from "./proprietes-ifc.js";
import { classerCode } from "./classification.js";
import { RUBRIQUES_EXIGENCES, choisirEnsembleExigences, lireEnsembleExigences, lireFichierExigences, verifierExigences, type EnsembleExigences } from "./exigences-bim.js";
import { appliquerDeltaPlanche, differencePlanche, estDeltaPlanche, lireModelePlanche } from "./delta.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

function bloc(m: Modele, x: number, nom: string): { m: Modele; id: Id } {
  const avant = new Set([...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]);
  const sol = ajouterRectangle(m, v3(x, 0, 0), v3(0.3, 0, 0), v3(0, 0.3, 0)).modele;
  const f = Object.keys(sol.racine.faces).find((id) => !avant.has(id)) as Id;
  const p = pousserTirer(sol, f, sol.racine.faces[f]!.normale.z > 0 ? 3 : -3).modele;
  const g = grouper(p, [...Object.keys(p.racine.faces), ...Object.keys(p.racine.aretes)].filter((id) => !avant.has(id)) as Id[]);
  return { m: renommerOccurrence(g.modele, g.occurrence, nom).modele, id: g.occurrence };
}

const FICHIER = "Classe;Jeu;Propriété;Table exigée\nIfcColumn;Pset_ColumnCommon;LoadBearing;\nIfcColumn;;;Table d'exemple\nIfcWall;Pset_WallCommon;FireRating;Table d'exemple\nIfcFoo;;;Table\n";
const CODE = { table: "Table d'exemple", edition: "2026", source: "Fichier du maître d'ouvrage", code: "B 2.1", libelle: "Poteau porteur" };

function ensemble(): EnsembleExigences {
  const l = lireFichierExigences(FICHIER);
  if (!l.ok) throw new Error("lecture");
  return { nom: "Exigences d'exemple", edition: "2026", source: "Cahier des charges BIM", exigences: l.exigences };
}

/** P1 poteau complet, P2 poteau sans rien, P3 poteau à propriété non évaluée, P4 générique. */
function poteaux(): { m: Modele; ids: Record<string, Id> } {
  let m = modeleVide();
  const ids: Record<string, Id> = {};
  for (const [i, nom] of ["P1", "P2", "P3", "P4"].entries()) {
    const b = bloc(m, i * 2, nom);
    m = b.m;
    ids[nom] = b.id;
  }
  for (const nom of ["P1", "P2", "P3"]) m = ok(classerObjetIfc(m, ids[nom]!, "IfcColumn", "")).modele;
  m = ok(poserProprieteIfc(m, ids["P1"]!, { jeu: "Pset_ColumnCommon", nom: "LoadBearing", valeur: "oui", genre: "booleen" })).modele;
  m = ok(classerCode(m, ids["P1"]!, CODE)).modele;
  m = ok(poserProprieteIfc(m, ids["P3"]!, { jeu: "pset_columncommon", nom: "loadbearing", valeur: "", genre: "booleen" })).modele;
  return { m, ids };
}

describe("F16 lot 5 : exigences BIM", () => {
  it("lit un fichier classe ; jeu ; propriété ; table exigée : classe inconnue, ligne vide, jeu sans propriété, doublon refusés", () => {
    const l = lireFichierExigences(FICHIER);
    expect(l.ok).toBe(true);
    if (!l.ok) return;
    expect(l.exigences).toEqual([
      { classe: "IfcColumn", jeu: "Pset_ColumnCommon", propriete: "LoadBearing", table: null },
      { classe: "IfcColumn", jeu: null, propriete: null, table: "Table d'exemple" },
      { classe: "IfcWall", jeu: "Pset_WallCommon", propriete: "FireRating", table: "Table d'exemple" },
    ]);
    expect(l.refus).toEqual([{ ligne: 5, classe: "IfcFoo", motif: "classe" }]);
    expect(l.classes).toBe(2);
    const r = lireFichierExigences("classe,jeu,propriete,table exigee\nifccolumn,,,\nIfcColumn,Pset,,\nIfcColumn,,Nom,\nIfcColumn,,,T\nIfcColumn,,,t\nIfcColumn,,,T,x\n");
    expect(r.ok && r.refus.map((x) => [x.ligne, x.motif])).toEqual([[2, "vide"], [3, "propriete"], [4, "jeu"], [6, "doublon"], [7, "colonnes"]]);
    expect(r.ok && r.exigences[0]!.classe).toBe("IfcColumn");
    expect(lireFichierExigences("")).toMatchObject({ ok: false, erreur: "vide" });
    expect(lireFichierExigences("jeu;propriete\nA;B")).toMatchObject({ ok: false, erreur: "en-tete" });
    expect(lireFichierExigences("classe;nom\nIfcWall;x")).toMatchObject({ ok: false, erreur: "en-tete" });
  });

  it("sans ensemble : aucune exigence, seuls les objets génériques sont comptés ; aucun constat d'exigences", () => {
    const { m } = poteaux();
    const v = verifierExigences(m);
    expect(v.ensemble).toBeNull();
    expect(v.compte).toEqual({ generiques: 1, code: 0, propriete: 0, "non-evaluee": 0 });
    expect(v.ecarts.map((e) => e.nom)).toEqual(["P4"]);
    expect(controlerAvantEmissionIfc(m, { schema: "IFC4", georef: false, reference: null }).some((c) => c.cle === "exigences")).toBe(false);
  });

  it("ensemble copié dans la Planche : quatre rubriques, objets nommés, rien n'est corrigé ; relu et transmis par delta", () => {
    const { m, ids } = poteaux();
    expect(choisirEnsembleExigences(m, { nom: "", edition: "2026", source: "x", exigences: [] }).ok).toBe(false);
    const x = ok(choisirEnsembleExigences(m, ensemble())).modele;
    const v = verifierExigences(x);
    expect(v.ensemble?.nom).toBe("Exigences d'exemple");
    expect(v.compte).toEqual({ generiques: 1, code: 2, propriete: 1, "non-evaluee": 1 });
    expect(v.ecarts.map((e) => [e.rubrique, e.nom, e.classe, e.detail])).toEqual([
      ["generiques", "P4", "IfcBuildingElementProxy", ""],
      ["code", "P2", "IfcColumn", "Table d'exemple"],
      ["code", "P3", "IfcColumn", "Table d'exemple"],
      ["propriete", "P2", "IfcColumn", "Pset_ColumnCommon.LoadBearing"],
      ["non-evaluee", "P3", "IfcColumn", "Pset_ColumnCommon.LoadBearing"],
    ]);
    expect(v.ecarts.find((e) => e.nom === "P2")!.occurrence).toBe(ids["P2"]);
    expect(v.objets).toBe(3);
    expect(RUBRIQUES_EXIGENCES).toEqual(["generiques", "code", "propriete", "non-evaluee"]);
    // Rien n'est modifié par la vérification.
    expect(x.definitions).toEqual(ok(choisirEnsembleExigences(m, ensemble())).modele.definitions);
    // Relu d'un document, transmis par delta, retiré en un pas.
    expect(lireModelePlanche(JSON.parse(JSON.stringify(x)))?.annotations?.exigencesBim).toEqual(x.annotations?.exigencesBim);
    const d = differencePlanche(m, x)!;
    expect(estDeltaPlanche(JSON.parse(JSON.stringify(d)))).toBe(true);
    expect(appliquerDeltaPlanche(m, d).annotations?.exigencesBim).toEqual(x.annotations?.exigencesBim);
    const sans = ok(choisirEnsembleExigences(x, null)).modele;
    expect(sans.annotations?.exigencesBim).toBeUndefined();
    expect(appliquerDeltaPlanche(x, differencePlanche(x, sans)!).annotations?.exigencesBim).toBeUndefined();
    expect(lireEnsembleExigences({ ...ensemble(), exigences: [{ classe: "IfcFoo", jeu: null, propriete: null, table: "T" }] })).toBeNull();
  });

  it("constat IFC : signale les écarts sans bloquer ; aucun écart = constat « ok »", () => {
    const { m, ids } = poteaux();
    const x = ok(choisirEnsembleExigences(m, ensemble())).modele;
    const c = controlerAvantEmissionIfc(x, { schema: "IFC4", georef: false, reference: null }).find((y) => y.cle === "exigences");
    expect(c).toEqual({ cle: "exigences", niveau: "attention", nombre: 5, objets: 3, noms: "Exigences d'exemple 2026" });
    // Le seul poteau complet, sans générique : aucun écart.
    let y = ok(choisirEnsembleExigences(bloc(modeleVide(), 0, "P1").m, ensemble())).modele;
    const p1 = Object.keys(y.racine.occurrences)[0]! as Id;
    y = ok(classerObjetIfc(y, p1, "IfcColumn", "")).modele;
    y = ok(poserProprieteIfc(y, p1, { jeu: "Pset_ColumnCommon", nom: "LoadBearing", valeur: "non", genre: "booleen" })).modele;
    y = ok(classerCode(y, p1, CODE)).modele;
    expect(controlerAvantEmissionIfc(y, { schema: "IFC2X3", georef: false, reference: null }).find((z) => z.cle === "exigences")).toEqual({ cle: "exigences", niveau: "ok", nombre: 0, objets: 0, noms: "Exigences d'exemple 2026" });
    expect(ids["P1"]).toBeDefined();
  });

  it("données d'extension écrites en jeu Fadi_<extension> : une exigence qui les vise est tenue (vide = non évaluée)", () => {
    const l = lireFichierExigences("Classe;Jeu;Propriété;Table exigée\nIfcColumn;Fadi_thermique;U;\nIfcColumn;Fadi_thermique;Source;\n");
    if (!l.ok) throw new Error("lecture");
    let m = bloc(modeleVide(), 0, "P1").m;
    const p1 = Object.keys(m.racine.occurrences)[0]! as Id;
    m = ok(classerObjetIfc(m, p1, "IfcColumn", "")).modele;
    m = definirDonneesOccurrence(m, p1, { thermique: { U: 0.25, Source: "" } }).modele;
    const v = verifierExigences(ok(choisirEnsembleExigences(m, { nom: "Ext", edition: "1", source: "Essai", exigences: l.exigences })).modele);
    expect(v.ecarts.map((e) => [e.rubrique, e.detail])).toEqual([["non-evaluee", "Fadi_thermique.Source"]]);
  });

  it("géométrie libre écrite en IfcBuildingElementProxy : vérifiée elle aussi, jamais tue", () => {
    const l = lireFichierExigences("Classe;Jeu;Propriété;Table exigée\nIfcBuildingElementProxy;Pset_Essai;Ref;Table d'exemple\n");
    if (!l.ok) throw new Error("lecture");
    const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    const x = ok(choisirEnsembleExigences(m, { nom: "Libre", edition: "1", source: "Essai", exigences: l.exigences })).modele;
    const v = verifierExigences(x);
    expect(v.ecarts.map((e) => [e.rubrique, e.occurrence, e.detail])).toEqual([["generiques", "racine", ""], ["code", "racine", "Table d'exemple"], ["propriete", "racine", "Pset_Essai.Ref"]]);
    expect(controlerAvantEmissionIfc(x, { schema: "IFC4", georef: false, reference: null }).find((c) => c.cle === "exigences")).toMatchObject({ niveau: "attention", nombre: 3, objets: 1 });
  });

  it("aucune exigence dans le code : pas de jeu ni de propriété normalisée écrite dans le module", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("./exigences-bim.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/Pset_|LoadBearing|FireRating/);
  });
});
