import { describe, expect, it } from "vitest";
import { lireIfcComplet } from "./echanges-ifc-lecture.js";
import { ErreurImport, lireMaillages, tailleEnsemble } from "./echanges-import.js";
import { importerIfc, texteRapport } from "./echanges-l6.js";
import { exporterIfcStructure, importerIfcStructure, lireIfcStructure } from "./ifc-structure.js";
import { maillagesReference } from "./formats-3d.js";
import { ajouterRectangle, grouper, modeleVide, pousserTirer, type Modele } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";

const METRE = "IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)";
function boite() {
  const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(12, 0, 0), v3(0, 5, 0)).modele;
  const bloc = pousserTirer(m, Object.keys(m.racine.faces)[0]!, 3).modele;
  return grouper(bloc, Object.keys(bloc.racine.faces), { genre: "composant", nom: "Bloc" }).modele;
}
const avec = exporterIfcStructure(boite(), { schema: "IFC4", georef: false, nom: "Essai", reference: null, maintenant: new Date(0) }).contenu;
/** Le même fichier, son unité de longueur retirée ou réécrite. */
const unite = (texte: string) => avec.replace(METRE, () => texte);
const SANS = unite("IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)");
const PIED = unite("IFCCONVERSIONBASEDUNIT(#90001,.LENGTHUNIT.,'FOOT, INTERNATIONAL',#90002)")
  .replace("ENDSEC;\nEND-ISO", `#90001=IFCDIMENSIONALEXPONENTS(1,0,0,0,0,0,0);\n#90002=IFCMEASUREWITHUNIT(IFCLENGTHMEASURE(0.3048),#90003);\n#90003=${METRE};\nENDSEC;\nEND-ISO`);
const LIENS = { niveaux: false, trame: false, georef: false };
const longueur = (m: Modele) => Math.max(...Object.values(m.definitions).flatMap((d) => Object.values(d.contenu.sommets).map((s) => s.position.x)));
const code = (f: () => unknown) => {
  try { f(); } catch (e) { return e instanceof ErreurImport ? e.code : String(e); }
  return null;
};

describe("IFC sans unité de longueur : rien n'est supposé", () => {
  it("le dit dans les trois lectures", () => {
    expect(SANS).not.toBe(avec);
    expect(lireIfcStructure(SANS).uniteNonLue).toBe("absente");
    expect(lireIfcComplet(SANS).uniteNonLue).toBe("absente");
    expect(lireMaillages("ifc", SANS).echelleFichier).toBeNull();
    expect(lireIfcStructure(avec).uniteNonLue).toBeUndefined();
    expect(lireIfcComplet(avec).uniteNonLue).toBeUndefined();
    expect(lireMaillages("ifc", avec).echelleFichier).toBe(1);
  });
  it("ne pose rien tant que l'unité n'est pas choisie", () => {
    expect(code(() => importerIfcStructure(modeleVide(), lireIfcStructure(SANS), LIENS, "a.ifc"))).toBe("unite-absente");
    expect(code(() => importerIfc(modeleVide(), lireIfcComplet(SANS), "a.ifc", "x"))).toBe("unite-absente");
  });
  it.each([["mètre", 1], ["millimètre", 0.001], ["pouce", 0.0254], ["pied", 0.3048]])("pose à l'unité choisie : %s", (nom, metres) => {
    const o = { metresParUnite: metres };
    expect(longueur(importerIfcStructure(modeleVide(), lireIfcStructure(SANS, o), LIENS, "a.ifc").modele)).toBeCloseTo(12 * metres, 6);
    const r = importerIfc(modeleVide(), lireIfcComplet(SANS, o), "a.ifc", "x");
    expect(longueur(r.modele)).toBeCloseTo(12 * metres, 6);
    expect(texteRapport(r.rapport)).toContain(`Unité choisie : ${nom}, absente du fichier`);
    expect(lireMaillages("ifc", SANS, metres).echelleFichier).toBe(metres);
  });
  it("lit le pied déclaré, dans les trois lectures", () => {
    expect(lireIfcStructure(PIED)).toMatchObject({ echelle: 0.3048 });
    expect(lireIfcComplet(PIED).echelle).toBeCloseTo(0.3048, 12);
    expect(lireMaillages("ifc", PIED).echelleFichier).toBeCloseTo(0.3048, 12);
  });
  it.each(["IFCSIUNIT(*,.LENGTHUNIT.,.MEGA.,.METRE.)", "IFCSIUNIT(*,.LENGTHUNIT.,$,.GRAM.)", "IFCCONVERSIONBASEDUNIT($,.LENGTHUNIT.,'FOOT',#99999)"])("ne prend pas une unité illisible pour un mètre : %s", (u) => {
    expect(lireIfcStructure(unite(u)).uniteNonLue).toBe("illisible");
    expect(code(() => lireIfcComplet(unite(u)))).toBe("unite");
    expect(code(() => lireMaillages("ifc", unite(u)))).toBe("unite");
    expect(lireIfcComplet(unite(u), { metresParUnite: 0.01 }).echelle).toBe(0.01);
    expect(lireIfcComplet(unite(u), { metresParUnite: 0.01 }).uniteChoisie).toBe("illisible");
  });
  it("mesure l'ensemble dans l'unité du fichier, pour reconnaître une mauvaise unité avant l'import", () => {
    expect(tailleEnsemble(lireIfcStructure(SANS).objets.map((o) => o.positions))!.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([12, 5, 3]);
    expect(tailleEnsemble([])).toBeNull();
  });
  it("ne prend pas l'unité du repère cartographique pour celle du dessin", () => {
    const f = avec.replace(METRE, "IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)").replace(/IFCUNITASSIGNMENT\([^;]*\);/, "IFCPERSON($,$,$,$,$,$,$,$);")
      .replace("ENDSEC;\nEND-ISO", `#90001=IFCPROJECTEDCRS('EPSG:2056',$,$,$,$,$,#90002);\n#90002=${METRE};\nENDSEC;\nEND-ISO`);
    expect(lireIfcStructure(f).uniteNonLue).toBe("absente");
    expect(lireIfcComplet(f).uniteNonLue).toBe("absente");
    expect(lireMaillages("ifc", f).echelleFichier).toBeNull();
  });
  it.each(["MICRO", "NANO"])("une référence dont l'unité (%s) a été choisie à l'écran se relit à l'ouverture, positions inchangées", (prefixe) => {
    const u = unite(`IFCSIUNIT(*,.LENGTHUNIT.,.${prefixe}.,.METRE.)`);
    const pose = lireMaillages("ifc", u, 0.3048);
    expect(maillagesReference("ifc", new TextEncoder().encode(u)).maillages).toEqual(pose.maillages);
  });
  it.each(["0.", "-0.3048"])("une unité convertie de %s n'est pas une unité lue, dans aucune lecture", (v) => {
    const u = unite("IFCCONVERSIONBASEDUNIT(#900001,.LENGTHUNIT.,'FOOT',#900002)").replace("ENDSEC;\nEND-ISO", `#900001=IFCDIMENSIONALEXPONENTS(1,0,0,0,0,0,0);\n#900002=IFCMEASUREWITHUNIT(IFCLENGTHMEASURE(${v}),#900003);\n#900003=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);\nENDSEC;\nEND-ISO`);
    expect(u).toContain("#900003=");
    expect(() => lireIfcComplet(u)).toThrow(ErreurImport);
    expect(() => lireMaillages("ifc", u)).toThrow(ErreurImport);
    expect(lireIfcStructure(u).uniteNonLue).toBe("illisible");
  });
  it("une unité convertie qui se cite elle-même est illisible, sans erreur technique", () => {
    const u = unite("IFCCONVERSIONBASEDUNIT(#900001,.LENGTHUNIT.,'FOOT',#900002)");
    const id = /#(\d+)=IFCCONVERSIONBASEDUNIT/.exec(u)![1];
    const boucle = u.replace("ENDSEC;\nEND-ISO", `#900001=IFCDIMENSIONALEXPONENTS(1,0,0,0,0,0,0);\n#900002=IFCMEASUREWITHUNIT(IFCLENGTHMEASURE(0.3048),#${id});\nENDSEC;\nEND-ISO`);
    expect(lireIfcStructure(boucle).uniteNonLue).toBe("illisible");
    expect(code(() => lireIfcComplet(boucle))).toBe("unite");
    expect(code(() => lireMaillages("ifc", boucle))).toBe("unite");
  });
});
