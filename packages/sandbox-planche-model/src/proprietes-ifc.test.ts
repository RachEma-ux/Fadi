/**
 * F16 BIM, lot 2 (point 75 validé le 30.11.2026) : propriétés IFC en jeux nommés sur la définition du composant, quatre
 * genres, valeur vide « non évaluée » écrite sans valeur et signalée, jeux importés repris tels quels, données
 * d'extension en jeu « Fadi_<extension> », relecture qui compte les jeux.
 */
import { describe, expect, it } from "vitest";
import { type Id, type Modele, ajouterRectangle, copier, grouper, modeleVide, definirDonneesOccurrence, pousserTirer, renommerOccurrence } from "./geometrie-libre.js";
import { lireStep, texteDe } from "./ifc-step.js";
import { SCHEMAS_IFC, classesAExporter, controlerAvantEmissionIfc, exporterIfcStructure, relireIfcStructure, rubriqueBim } from "./ifc-structure.js";
import { jeuxProprietesDe, lireValeurPropriete, poserProprieteIfc, retirerProprieteIfc } from "./proprietes-ifc.js";
import { lireModelePlanche } from "./delta.js";
import { CLE_DONNEES_IFC } from "./echanges-l6.js";
import { v3 } from "./vecteur.js";

const DATE = new Date("2026-11-30T20:00:00Z");
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

/** Un composant « Poteau » posé deux fois. */
function poteaux(): { m: Modele; a: Id; b: Id; def: Id } {
  const m0 = modeleVide();
  const sol = ajouterRectangle(m0, v3(0, 0, 0), v3(0.3, 0, 0), v3(0, 0.3, 0)).modele;
  const f = Object.keys(sol.racine.faces)[0] as Id;
  const p = pousserTirer(sol, f, sol.racine.faces[f]!.normale.z > 0 ? 3 : -3).modele;
  const g = grouper(p, [...Object.keys(p.racine.faces), ...Object.keys(p.racine.aretes)] as Id[], { nom: "Poteau", genre: "composant" });
  let m = renommerOccurrence(g.modele, g.occurrence, "P1").modele;
  m = copier(m, [g.occurrence], v3(3, 0, 0)).modele;
  const b = Object.keys(m.racine.occurrences).find((x) => x !== g.occurrence) as Id;
  m = renommerOccurrence(m, b, "P2").modele;
  return { m, a: g.occurrence, b, def: m.racine.occurrences[g.occurrence]!.definition };
}

describe("F16 lot 2 : propriétés IFC", () => {
  it("valeurs lues selon le genre ; vide = non évaluée ; rien d'inventé", () => {
    expect(lireValeurPropriete("  ", "nombre")).toEqual({ ok: true, valeur: null });
    expect(lireValeurPropriete("0,030", "longueur")).toEqual({ ok: true, valeur: 0.03 });
    expect(lireValeurPropriete("Oui", "booleen")).toEqual({ ok: true, valeur: true });
    expect(lireValeurPropriete("non", "booleen")).toEqual({ ok: true, valeur: false });
    expect(lireValeurPropriete("peut-être", "booleen")).toEqual({ ok: false });
    expect(lireValeurPropriete("3 m", "longueur")).toEqual({ ok: false });
    expect(lireValeurPropriete("P-30", "texte")).toEqual({ ok: true, valeur: "P-30" });
    expect(jeuxProprietesDe(modeleVide(), "inconnue")).toEqual([]);
  });

  it("les jeux vont sur la définition : les deux occurrences les partagent ; ajout, remplacement et retrait en un pas", () => {
    const { m, a, b, def } = poteaux();
    expect(rubriqueBim(m, a)!.occurrences).toBe(2);
    expect(poserProprieteIfc(m, a, { jeu: " ", nom: "x", valeur: "", genre: "texte" })).toEqual({ ok: false, erreur: "jeu" });
    expect(poserProprieteIfc(m, a, { jeu: "J", nom: "", valeur: "", genre: "texte" })).toEqual({ ok: false, erreur: "nom" });
    expect(poserProprieteIfc(m, a, { jeu: "J", nom: "N", valeur: "abc", genre: "nombre" })).toEqual({ ok: false, erreur: "valeur" });
    expect(poserProprieteIfc(m, "inconnue", { jeu: "J", nom: "N", valeur: "", genre: "texte" })).toEqual({ ok: false, erreur: "objet" });
    let x = ok(poserProprieteIfc(m, a, { jeu: "Pset_ColumnCommon", nom: "Reference", valeur: "P-30", genre: "texte" })).modele;
    x = ok(poserProprieteIfc(x, a, { jeu: "Pset_ColumnCommon", nom: "LoadBearing", valeur: "Oui", genre: "booleen" })).modele;
    x = ok(poserProprieteIfc(x, b, { jeu: "pset_columncommon", nom: "FireRating", valeur: "", genre: "texte" })).modele;
    expect(jeuxProprietesDe(x, def)).toEqual([
      { nom: "Pset_ColumnCommon", proprietes: [{ nom: "Reference", genre: "texte", valeur: "P-30" }, { nom: "LoadBearing", genre: "booleen", valeur: true }, { nom: "FireRating", genre: "texte", valeur: null }] },
    ]);
    expect(rubriqueBim(x, b)!.proprietes).toEqual(rubriqueBim(x, a)!.proprietes);
    // Même nom : remplacé.
    x = ok(poserProprieteIfc(x, a, { jeu: "Pset_ColumnCommon", nom: "reference", valeur: "P-31", genre: "texte" })).modele;
    expect(jeuxProprietesDe(x, def)[0]!.proprietes.map((p) => [p.nom, p.valeur])).toEqual([["reference", "P-31"], ["LoadBearing", true], ["FireRating", null]]);
    // Relu tel quel d'un document.
    expect(lireModelePlanche(JSON.parse(JSON.stringify(x)))?.definitions[def]?.proprietesIfc).toEqual(x.definitions[def]!.proprietesIfc);
    // Retrait ; un jeu vidé disparaît.
    for (const n of ["reference", "LoadBearing", "FireRating"]) x = ok(retirerProprieteIfc(x, a, "Pset_ColumnCommon", n)).modele;
    expect(jeuxProprietesDe(x, def)).toEqual([]);
    expect(retirerProprieteIfc(x, a, "Pset_ColumnCommon", "Reference")).toEqual({ ok: false, erreur: "nom" });
  });

  it.each(SCHEMAS_IFC)("%s : un jeu par définition, partagé ; non évaluée écrite sans valeur et signalée ; relue", (schema) => {
    const { m, a } = poteaux();
    let x = ok(poserProprieteIfc(m, a, { jeu: "Pset_ColumnCommon", nom: "Reference", valeur: "P-30", genre: "texte" })).modele;
    x = ok(poserProprieteIfc(x, a, { jeu: "Pset_ColumnCommon", nom: "LoadBearing", valeur: "Oui", genre: "booleen" })).modele;
    x = ok(poserProprieteIfc(x, a, { jeu: "Pset_ColumnCommon", nom: "FireRating", valeur: "", genre: "texte" })).modele;
    x = ok(poserProprieteIfc(x, a, { jeu: "Dimensions", nom: "Hauteur", valeur: "3", genre: "longueur" })).modele;
    x = ok(poserProprieteIfc(x, a, { jeu: "Dimensions", nom: "Nombre", valeur: "2,5", genre: "nombre" })).modele;
    const e = exporterIfcStructure(x, { schema, georef: false, nom: "Poteaux", maintenant: DATE, reference: null });
    // Deux jeux de la définition, et les quantités du métré, propres à chaque poteau.
    expect(e.jeuxProprietes).toBe(4);
    const f = lireStep(e.contenu);
    const ents = [...f.entites.values()];
    const valeur = (nom: string) => ents.find((y) => y.type === "IFCPROPERTYSINGLEVALUE" && texteDe(y.args[0]) === nom)!;
    expect(valeur("FireRating").args[2]).toBeNull();
    expect(e.contenu).toMatch(/IFCPROPERTYSINGLEVALUE\('Reference',\$,IFCLABEL\('P-30'\),\$\)/);
    expect(e.contenu).toMatch(/IFCPROPERTYSINGLEVALUE\('LoadBearing',\$,IFCBOOLEAN\(\.T\.\),\$\)/);
    expect(e.contenu).toMatch(/IFCPROPERTYSINGLEVALUE\('Hauteur',\$,IFCLENGTHMEASURE\(3\.\),\$\)/);
    expect(e.contenu).toMatch(/IFCPROPERTYSINGLEVALUE\('Nombre',\$,IFCREAL\(2\.5\),\$\)/);
    // Un jeu partagé par les deux occurrences.
    const rels = ents.filter((y) => y.type === "IFCRELDEFINESBYPROPERTIES");
    expect(rels.map((r) => (r.args[4] as unknown[]).length)).toEqual([2, 2, 1, 1]);
    expect(relireIfcStructure(e, schema, e.contenu).ecarts).toEqual([]);
    const tronque = e.contenu.replace(/#\d+=IFCRELDEFINESBYPROPERTIES\([^;]*;\n/, "");
    expect(relireIfcStructure(e, schema, tronque).ecarts).toContainEqual({ cle: "proprietes", attendu: "4", lu: "3" });
    expect(controlerAvantEmissionIfc(x, { schema, georef: false, reference: null }).find((c) => c.cle === "non-evaluees")).toEqual({ cle: "non-evaluees", niveau: "attention", nombre: 1, noms: "P1 : FireRating" });
    expect(classesAExporter(x).proprietes).toEqual({ jeux: 2, objets: 2, proprietes: 5, nonEvaluees: 1 });
  });

  it("jeux importés repris tels quels (types IFC, quantités) et modifiables ; données d'extension en jeu Fadi_<extension>", () => {
    const { m, a, def } = poteaux();
    const donnees = { globalId: null, classe: "IfcColumn", etage: null, proprietes: { Pset_ConcreteElementGeneral: { StrengthClass: "C30/37", ConcreteCover: "0.03" }, Qto_ColumnBaseQuantities: { Length: "3" } }, types: { Pset_ConcreteElementGeneral: { StrengthClass: "IFCLABEL", ConcreteCover: "IFCPOSITIVELENGTHMEASURE" }, Qto_ColumnBaseQuantities: { Length: "IFCQUANTITYLENGTH" } } };
    let x: Modele = { ...m, definitions: { ...m.definitions, [def]: { ...m.definitions[def]!, donnees: { [CLE_DONNEES_IFC]: donnees } } } };
    x = definirDonneesOccurrence(x, a, { thermique: { U: 0.25, Source: "fiche fabricant" } }).modele;
    const jeux = jeuxProprietesDe(x, def);
    expect(jeux.map((j) => [j.nom, j.importe])).toEqual([["Pset_ConcreteElementGeneral", true], ["Qto_ColumnBaseQuantities", true]]);
    expect(jeux[0]!.proprietes[1]).toEqual({ nom: "ConcreteCover", genre: "longueur", valeur: 0.03, typeIfc: "IFCPOSITIVELENGTHMEASURE" });
    const e = exporterIfcStructure(x, { schema: "IFC4", georef: false, nom: "Poteaux", maintenant: DATE, reference: null });
    expect(e.contenu).toMatch(/IFCPROPERTYSINGLEVALUE\('ConcreteCover',\$,IFCPOSITIVELENGTHMEASURE\(0\.03\),\$\)/);
    expect(e.contenu).toMatch(/IFCELEMENTQUANTITY\('[^']+',\$,'Qto_ColumnBaseQuantities',\$,\$,\(#\d+\)\)/);
    expect(e.contenu).toMatch(/IFCQUANTITYLENGTH\('Length',\$,\$,3\.,\$\)/);
    expect(e.contenu).toMatch(/IFCPROPERTYSET\('[^']+',\$,'Fadi_thermique',\$,/);
    expect(e.contenu).toMatch(/IFCPROPERTYSINGLEVALUE\('U',\$,IFCREAL\(0\.25\),\$\)/);
    expect(e.jeuxProprietes).toBe(3);
    expect(relireIfcStructure(e, "IFC4", e.contenu).ecarts).toEqual([]);
    expect(rubriqueBim(x, a)!.donnees).toEqual([{ extension: "thermique", valeurs: [["U", 0.25], ["Source", "fiche fabricant"]] }]);
    // Modifiable : le jeu importé reste marqué, la valeur saisie remplace l'ancienne ; un texte n'entre pas dans les quantités.
    const y = ok(poserProprieteIfc(x, a, { jeu: "Pset_ConcreteElementGeneral", nom: "StrengthClass", valeur: "C35/45", genre: "texte" })).modele;
    expect(jeuxProprietesDe(y, def)[0]).toMatchObject({ nom: "Pset_ConcreteElementGeneral", importe: true });
    expect(jeuxProprietesDe(y, def)[0]!.proprietes[0]).toEqual({ nom: "StrengthClass", genre: "texte", valeur: "C35/45", typeIfc: "IFCLABEL" });
    expect(poserProprieteIfc(y, a, { jeu: "Qto_ColumnBaseQuantities", nom: "Mark", valeur: "x", genre: "texte" })).toEqual({ ok: false, erreur: "genre" });
  });

  it("quantités non évaluées : omises de l'export, relevées même quand tout leur jeu est omis", () => {
    const { m, def } = poteaux();
    const donnees = { globalId: null, classe: "IfcColumn", etage: null, proprietes: { Qto_Vide: { Length: "" }, Qto_ColumnBaseQuantities: { Length: "3", Width: "" } }, types: { Qto_Vide: { Length: "IFCQUANTITYLENGTH" }, Qto_ColumnBaseQuantities: { Length: "IFCQUANTITYLENGTH", Width: "IFCQUANTITYLENGTH" } } };
    const x: Modele = { ...m, definitions: { ...m.definitions, [def]: { ...m.definitions[def]!, donnees: { [CLE_DONNEES_IFC]: donnees } } } };
    const e = exporterIfcStructure(x, { schema: "IFC4", georef: false, nom: "Poteaux", maintenant: DATE, reference: null });
    expect(e.contenu).not.toMatch(/'Qto_Vide'/);
    expect(e.contenu).not.toMatch(/IFCQUANTITYLENGTH\('Width'/);
    expect(e.jeuxProprietes).toBe(1);
    const c = controlerAvantEmissionIfc(x, { schema: "IFC4", georef: false, reference: null });
    expect(c.find((k) => k.cle === "non-evaluees")).toBeUndefined();
    expect(c.find((k) => k.cle === "quantites-omises")).toEqual({ cle: "quantites-omises", niveau: "attention", nombre: 2, noms: "P1 : Length, P1 : Width" });
    expect(classesAExporter(x).proprietes).toEqual({ jeux: 1, objets: 2, proprietes: 1, nonEvaluees: 0 });
  });
});
