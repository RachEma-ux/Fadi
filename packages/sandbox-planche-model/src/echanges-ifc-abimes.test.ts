/** IFC abîmé ou incomplet (E71) : refusé avec son motif ou compté au rapport, jamais lu en partie en silence. */
import { describe, expect, it } from "vitest";
import { exporterIfc } from "./echanges-ifc.js";
import { ErreurImport } from "./echanges-import.js";
import { lireIfcComplet } from "./echanges-ifc-lecture.js";
import { importerIfc, texteRapport } from "./echanges-l6.js";
import { ajouterRectangle, grouper, modeleVide, pousserTirer, type Modele } from "./geometrie-libre.js";
import { exporterIfcStructure, lireIfcStructure } from "./ifc-structure.js";
import { maillagesPlanche } from "./representation.js";
import { v3 } from "./vecteur.js";

const DATE = new Date("2026-12-25T10:00:00Z");
/** Une boîte aux mesures non rondes, loin de l'origine. */
const boite = (): Modele => {
  const r = ajouterRectangle(modeleVide(), v3(123.4567, -45.6789, 3.21), v3(2.3456, 0, 0), v3(0, 0.2001, 0)).modele;
  const b = pousserTirer(r, Object.keys(r.racine.faces)[0]!, 2.7183).modele;
  return grouper(b, [...Object.keys(b.racine.faces), ...Object.keys(b.racine.aretes)], { nom: "Boîte", genre: "composant" }).modele;
};
const IFC = exporterIfc(boite(), "Essai", DATE).contenu;
const UNITE = "IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)";

const refus = (texte: string): { code: string; message: string } => {
  try {
    lireIfcComplet(texte);
  } catch (e) {
    if (e instanceof ErreurImport) return { code: e.code, message: e.message };
    throw e;
  }
  throw new Error("fichier lu");
};

describe("IFC coupé ou abîmé", () => {
  it("coupé à n'importe quelle instruction : refusé, jamais lu en partie", () => {
    const fin = IFC.indexOf("ENDSEC;", IFC.indexOf("DATA;"));
    let essais = 0;
    for (let i = IFC.indexOf(";", IFC.indexOf("DATA;") + 5); i >= 0 && i < fin; i = IFC.indexOf(";", i + 1)) {
      expect(refus(IFC.slice(0, i + 1))).toMatchObject({ code: "illisible", message: expect.stringContaining("sa fin manque") });
      essais++;
    }
    expect(essais).toBeGreaterThan(10);
    expect(refus(IFC.slice(0, fin - 20)).code).toBe("illisible");
  });

  it("données entières, dernière ligne du fichier absente : lu, rien ne manque", () => {
    expect(lireIfcComplet(IFC.slice(0, IFC.indexOf("END-ISO"))).objets).toHaveLength(1);
  });

  it("ligne abîmée dans les données : refusé", () => {
    expect(refus(IFC.replace(/#(\d+)=IFCCARTESIANPOINTLIST3D/, "$1=IFCCARTESIANPOINTLIST3D"))).toMatchObject({ code: "illisible", message: expect.stringContaining("abîmé") });
  });

  it("chaque ligne qui perd son « # » ou son « ; » : refusé ; fin des données en minuscules : lu", () => {
    const debut = IFC.indexOf("DATA;");
    for (const m of IFC.slice(debut).matchAll(/^#\d+=.*;$/gm)) {
      const i = debut + m.index;
      expect(refus(IFC.slice(0, i) + IFC.slice(i + 1)).code, m[0]).toBe("illisible");
      const fin = i + m[0].length - 1;
      expect(refus(IFC.slice(0, fin) + IFC.slice(fin + 1)).code, m[0]).toBe("illisible");
    }
    expect(lireIfcComplet(IFC.replace("ENDSEC;\nEND-ISO", "endsec;\nEND-ISO")).objets).toHaveLength(1);
  });

  it("commentaire avec apostrophe ou point-virgule : sans effet", () => {
    const lu = lireIfcComplet(IFC.replace("DATA;", "DATA;\n/* relevé d'août ; #1=RIEN(); */"));
    expect(lu.objets).toEqual(lireIfcComplet(IFC).objets);
  });
});

describe("objets sans forme", () => {
  const importer = (texte: string) => importerIfc(modeleVide(), lireIfcComplet(texte), "essai.ifc", "25.12.2026 23:00");

  it("représentation d'un type inconnu, ou absente : l'objet est compté et nommé au rapport", () => {
    const deux = IFC.replace("ENDSEC;\nEND-ISO", "#90001=IFCCARTESIANPOINT((0.,0.,0.));\n#90002=IFCAXIS2PLACEMENT3D(#90001,$,$);\n#90003=IFCLOCALPLACEMENT($,#90002);\n#90004=IFCWALL('0V00000000000000000001',$,'Mur sans corps',$,$,#90003,$,$,$);\nENDSEC;\nEND-ISO");
    expect(deux).not.toBe(IFC);
    const r = importer(deux).rapport;
    expect(r.lignes[0]).toMatchObject({ cle: "objets", ecrits: 1, omis: 1 });
    expect(r.ecartes).toEqual([{ globalId: "0V00000000000000000001", classe: "IfcWall", nom: "Mur sans corps", motif: "sans-forme" }]);
    expect(texteRapport(r)).toContain("- Mur sans corps (IfcWall) : sans forme dans le fichier");
  });

  it("site, bâtiment, étages et ouvertures n'ont pas à avoir de forme : rien de signalé", () => {
    expect(lireIfcComplet(IFC).ecartes).toBeUndefined();
    expect(importer(IFC).rapport.nonLues).toEqual([]);
  });

  it("géométrie d'un type inconnu : dite au rapport", () => {
    const r = lireIfcComplet(IFC.replace("=IFCTRIANGULATEDFACESET(", "=IFCENTITEINCONNUE("));
    expect(r.objets.flatMap((o) => o.nonLues).length + (r.ecartes?.length ?? 0)).toBe(1);
  });
});

describe("aller et retour IFC de la Planche", () => {
  const sommets = (m: Modele): number[][] => {
    const cles = new Map<string, number[]>();
    for (const x of maillagesPlanche(m)) for (let i = 0; i < x.positions.length; i += 3) {
      const p = [x.positions[i]!, x.positions[i + 1]!, x.positions[i + 2]!];
      cles.set(p.map((v) => v.toFixed(4)).join(), p);
    }
    return [...cles.values()];
  };
  it.each([["mètres", UNITE, 1], ["millimètres", "IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)", 1000]] as const)("écrit puis relu en %s : chaque sommet revient à moins d'un micromètre", (_nom, unite, facteur) => {
    // En millimètres : mêmes points × 1 000, comme l'écrirait un autre logiciel.
    const texte = facteur === 1 ? IFC : IFC.replace(UNITE, unite).replace(/(IFCCARTESIANPOINT(?:LIST3D)?\()([^;]*)(\);)/g, (_t, a: string, b: string, c: string) => a + b.replace(/-?\d+\.\d*(?:E-?\d+)?/g, (n) => { const v = String(Number((Number(n) * facteur).toFixed(6))); return v.includes(".") ? v : `${v}.`; }) + c);
    const avant = sommets(boite());
    const apres = sommets(importerIfc(modeleVide(), lireIfcComplet(texte), "essai.ifc", "25.12.2026").modele);
    expect(avant).toHaveLength(8);
    expect(apres).toHaveLength(8);
    const ecart = Math.max(...avant.map((p) => Math.min(...apres.map((q) => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!)))));
    expect(ecart).toBeLessThan(1e-6);
  });
});

describe("import IFC structuré : mêmes pannes", () => {
  const base = exporterIfcStructure(boite(), { schema: "IFC4", maintenant: DATE, georef: false, reference: null, nom: "Essai" }).contenu as string;
  const avant = (ligne: string) => { const i = base.lastIndexOf("ENDSEC;"); return `${base.slice(0, i)}${ligne}\n${base.slice(i)}`; };

  it("coupé : refusé avec son motif", () => {
    const fin = base.lastIndexOf("ENDSEC;");
    for (const part of [0.5, 0.9, 1]) expect(() => lireIfcStructure(base.slice(0, base.lastIndexOf(";", fin * part - 1) + 1))).toThrow("sa fin manque");
  });

  it("chaque ligne qui perd son « # » : refusé, aucun objet déplacé en silence", () => {
    const lignes = [...base.matchAll(/^#\d+=/gm)];
    expect(lignes.length).toBeGreaterThan(20);
    for (const m of lignes) expect(() => lireIfcStructure(base.slice(0, m.index) + base.slice(m.index + 1)), m[0]).toThrow("ligne abîmée");
    expect(lireIfcStructure(base.replace("DATA;", "DATA;\n;/* relevé d'août ; #1=RIEN(); */;")).objets).toEqual(lireIfcStructure(base).objets);
  });

  it("porte sans corps, comme dans nos exports : comptée à part, pas annoncée perdue", () => {
    const lu = lireIfcStructure(avant("#990001=IFCDOOR('0V00000000000000000001',$,'P1',$,$,$,$,$,$,$,$,$,$);"));
    expect([lu.ecartes, lu.sansForme]).toEqual([undefined, [{ globalId: "0V00000000000000000001", classe: "IfcDoor" }]]);
  });

  it("classe non prise en charge ou objet sans forme : nommé avec son motif ; un contenant ne l'est pas", () => {
    expect(lireIfcStructure(base).ecartes).toBeUndefined();
    const placement = /=IFCLOCALPLACEMENT\(/.exec(base)!;
    const ref = /#(\d+)$/.exec(base.slice(0, placement.index))![0];
    const gaine = `#990001=IFCDUCTSEGMENT('0V00000000000000000001',$,'Gaine',$,$,${ref},$,$,$);`, mur = `#990002=IFCWALL('0V00000000000000000002',$,'Mur',$,$,${ref},$,$,$);`;
    expect(lireIfcStructure(avant(`${gaine}\n${mur}`)).ecartes).toEqual([{ globalId: "0V00000000000000000001", classe: "IfcDuctSegment", nom: "Gaine", motif: "classe-non-lue" }, { globalId: "0V00000000000000000002", classe: "IfcWall", nom: "Mur", motif: "sans-forme" }]);
    expect(lireIfcStructure(avant(`${gaine}\n${mur}\n#990003=IFCRELAGGREGATES('0V00000000000000000003',$,$,$,#990002,(#990001));`)).ecartes?.map((x) => x.nom)).toEqual(["Gaine"]);
  });
});
