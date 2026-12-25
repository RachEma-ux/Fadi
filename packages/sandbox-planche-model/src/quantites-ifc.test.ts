/** FAA-512 : quantités du métré dans l'export IFC. Seule une valeur évaluée s'écrit ; un jeu reçu n'est ni doublé ni remplacé. */
import { describe, expect, it } from "vitest";
import { poserBaie } from "./baies.js";
import { poserDalle } from "./dalles.js";
import { lireIfcComplet } from "./echanges-ifc-lecture.js";
import { CLE_DONNEES_IFC } from "./echanges-l6.js";
import { ajouterRectangle, copier, echelle, grouper, modeleVide, pousserTirer, transformer, type Id, type Modele } from "./geometrie-libre.js";
import { lireStep, texteDe, type ArgStep } from "./ifc-step.js";
import { classerObjetIfc, exporterIfcStructure, importerIfcStructure, lireIfcStructure, relireIfcStructure, SCHEMAS_IFC, type SchemaIfc } from "./ifc-structure.js";
import { inventorierOccurrencesMetrees } from "./metres.js";
import { poserMurs } from "./murs.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const exporter = (m: Modele, schema: SchemaIfc = "IFC4") => exporterIfcStructure(m, { schema, georef: false, nom: "Essai", maintenant: new Date("2026-12-25T16:00:00Z"), reference: null });

/** Quantités lues dans le fichier, par nom d'objet : { jeu: { quantité: valeur } }. */
function quantitesDe(contenu: string): Record<string, Record<string, Record<string, number>>> {
  const f = lireStep(contenu).entites;
  const lire = (a: ArgStep | undefined) => f.get((a as { ref: number }).ref)!;
  const r: Record<string, Record<string, Record<string, number>>> = {};
  for (const x of f.values()) {
    if (x.type !== "IFCRELDEFINESBYPROPERTIES") continue;
    const jeu = lire(x.args[5]);
    if (jeu.type !== "IFCELEMENTQUANTITY") continue;
    for (const o of x.args[4] as ArgStep[]) {
      const objet = (r[texteDe(lire(o).args[2])!] ??= {});
      expect(objet[texteDe(jeu.args[2])!]).toBeUndefined();
      objet[texteDe(jeu.args[2])!] = Object.fromEntries((jeu.args[5] as ArgStep[]).map((q) => [texteDe(lire(q).args[0]), lire(q).args[3] as number]));
    }
  }
  return r;
}
function bloc(m0: Modele, nom: string, x: number): { m: Modele; id: Id } {
  const avant = new Set(Object.keys(m0.racine.faces)), avantA = new Set(Object.keys(m0.racine.aretes));
  const sol = ajouterRectangle(m0, v3(x, 0, 0), v3(0.5, 0, 0), v3(0, 0.4, 0)).modele;
  const f = Object.keys(sol.racine.faces).find((k) => !avant.has(k)) as Id;
  const p = pousserTirer(sol, f, sol.racine.faces[f]!.normale.z > 0 ? 3 : -3).modele;
  const g = grouper(p, [...Object.keys(p.racine.faces).filter((k) => !avant.has(k)), ...Object.keys(p.racine.aretes).filter((k) => !avantA.has(k))] as Id[], { nom, genre: "composant" });
  return { m: g.modele, id: g.occurrence };
}
const nommer = (m: Modele, id: Id, nom: string): Modele => ({ ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [id]: { ...m.racine.occurrences[id]!, nom } } } });

describe("Quantités du métré dans l'export IFC", () => {
  it.each(SCHEMAS_IFC)("%s : mur percé, dalle à trémie et poteau portent leurs quantités, relues telles quelles", (schema) => {
    const mur = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], { epaisseur: 0.3, hauteur: 3, reference: "axe" }));
    const perce = ok(poserBaie(mur.modele, mur.ids[0]!, { genre: "porte", distance: 1, largeur: 1, hauteur: 2, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" })).modele;
    const rect = (x: number, y: number, l: number, p: number) => [v3(x, y, 0), v3(x + l, y, 0), v3(x + l, y + p, 0), v3(x, y + p, 0)];
    const dalle = ok(poserDalle(perce, rect(10, 0, 8, 6), [rect(12, 2, 2, 1)], { epaisseur: 0.2, usage: "isolee", decalage: 0 }, null));
    const b = bloc(dalle.modele, "P1", 30);
    let m = ok(classerObjetIfc(b.m, b.id, "IfcColumn", "")).modele;
    m = nommer(m, m.annotations!.murs![mur.ids[0]!]!.occurrence, "M1");
    m = nommer(m, m.annotations!.dalles![dalle.id]!.occurrence, "D1");
    const x = exporter(m, schema);
    const jeu = (nom: string) => (schema === "IFC2X3" ? "BaseQuantities" : nom);
    const q = quantitesDe(x.contenu);
    expect(q["M1"]).toEqual({ [jeu("Qto_WallBaseQuantities")]: { Length: 4, Width: 0.3, Height: 3, GrossSideArea: 12, NetSideArea: 10, NetVolume: expect.closeTo(3, 6) } });
    expect(q["D1"]).toEqual({ [jeu("Qto_SlabBaseQuantities")]: { Width: 0.2, GrossArea: 48, NetArea: 46, NetVolume: expect.closeTo(9.2, 6) } });
    expect(q["P1"]).toEqual({ [jeu("Qto_ColumnBaseQuantities")]: { NetVolume: expect.closeTo(0.6, 6) } });
    expect(x.quantites).toEqual({ objets: 3, nonEvalues: 0, recus: 0 });
    expect(relireIfcStructure(x, schema, x.contenu).ecarts).toEqual([]);
  });

  it("deux exemplaires d'un composant, l'un agrandi : chacun a son volume", () => {
    const a = bloc(modeleVide(), "Socle", 0);
    let m = copier(a.m, [a.id], v3(5, 0, 0)).modele;
    const copie = Object.keys(m.racine.occurrences).find((k) => k !== a.id) as Id;
    m = nommer(nommer(m, a.id, "S1"), copie, "S2");
    m = transformer(m, [copie], echelle(v3(5, 0, 0), v3(2, 1, 1))).modele;
    const q = quantitesDe(exporter(m).contenu);
    expect(q["S1"]!["Qto_BuildingElementProxyQuantities"]!["NetVolume"]).toBeCloseTo(0.6, 6);
    expect(q["S2"]!["Qto_BuildingElementProxyQuantities"]!["NetVolume"]).toBeCloseTo(1.2, 6);
  });

  it("un volume que le métré n'évalue pas n'est pas écrit, il est compté", () => {
    const a = bloc(modeleVide(), "Ouvert", 0);
    const def = a.m.racine.occurrences[a.id]!.definition;
    const contenu = a.m.definitions[def]!.contenu;
    const m: Modele = { ...a.m, definitions: { ...a.m.definitions, [def]: { ...a.m.definitions[def]!, contenu: { ...contenu, faces: Object.fromEntries(Object.entries(contenu.faces).slice(1)) } } } };
    expect(inventorierOccurrencesMetrees(m, { portee: "tout" })).toMatchObject({ ok: true, objets: [{ volume: null }] });
    const x = exporter(m);
    expect(quantitesDe(x.contenu)).toEqual({});
    expect(x.quantites).toEqual({ objets: 0, nonEvalues: 1, recus: 0 });
  });

  it("un jeu de quantités reçu reste seul, à sa valeur ; un jeu reçu sans valeur ne prend pas la place du nôtre", () => {
    const a = bloc(modeleVide(), "Reçu", 0);
    const def = a.m.racine.occurrences[a.id]!.definition;
    const recevoir = (volume: string): Modele => ({ ...a.m, definitions: { ...a.m.definitions, [def]: { ...a.m.definitions[def]!, donnees: { [CLE_DONNEES_IFC]: { globalId: null, classe: "IfcBeam", etage: null, proprietes: { Qto_BeamBaseQuantities: { NetVolume: volume } }, types: { Qto_BeamBaseQuantities: { NetVolume: "IFCQUANTITYVOLUME" } } } } } } });
    const x = exporter(recevoir("7.5"));
    expect(quantitesDe(x.contenu)).toEqual({ "Reçu": { Qto_BeamBaseQuantities: { NetVolume: 7.5 } } });
    expect(x.quantites).toEqual({ objets: 0, nonEvalues: 0, recus: 1 });
    expect(Object.values(quantitesDe(exporter(recevoir("")).contenu)["Reçu"]!)).toEqual([{ NetVolume: expect.closeTo(0.6, 6) }]);
  });

  it("réimporté puis agrandi, l'objet repart avec son nouveau volume, jamais avec l'ancien", () => {
    const x = exporter(bloc(modeleVide(), "Socle", 0).m);
    expect(lireIfcComplet(x.contenu).objets.flatMap((o) => Object.keys(o.proprietes ?? {}))).toEqual([]);
    const r = importerIfcStructure(modeleVide(), lireIfcStructure(x.contenu), { niveaux: true, trame: true, georef: true }, "essai.ifc");
    const id = Object.keys(r.modele.racine.occurrences)[0] as Id;
    const volume = (m: Modele) => Object.values(Object.values(quantitesDe(exporter(m).contenu))[0]!)[0]!["NetVolume"];
    expect(volume(r.modele)).toBeCloseTo(0.6, 6);
    expect(volume(transformer(r.modele, [id], echelle(v3(0, 0, 0), v3(1, 1, 2))).modele)).toBeCloseTo(1.2, 6);
  });
});
