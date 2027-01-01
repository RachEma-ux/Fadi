import { describe, expect, it } from "vitest";
import { lireIfcComplet } from "./echanges-ifc-lecture.js";
import { ErreurImport, lireMaillages } from "./echanges-import.js";
import { importerIfc, texteRapport } from "./echanges-l6.js";
import { exporterIfcStructure, importerIfcStructure, lireIfcStructure } from "./ifc-structure.js";
import { ajouterRectangle, grouper, modeleVide, pousserTirer } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";

const METRE = "IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)", MILLI = "IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)";
const avec = (() => {
  const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(12, 0, 0), v3(0, 5, 0)).modele;
  const bloc = pousserTirer(m, Object.keys(m.racine.faces)[0]!, 3).modele;
  const groupe = grouper(bloc, Object.keys(bloc.racine.faces), { genre: "composant", nom: "Bloc" }).modele;
  return exporterIfcStructure(groupe, { schema: "IFC4", georef: false, nom: "Essai", reference: null, maintenant: new Date(0) }).contenu;
})();
/** Entités ajoutées au fichier, puis citées par l'affectation d'unités du projet, avant ou après la sienne. */
const ajouter = (texte: string, ...entites: string[]) => texte.replace("ENDSEC;\nEND-ISO", () => `${entites.join("\n")}\nENDSEC;\nEND-ISO`);
const seconde = (unite: string, avant = false, ...suite: string[]) =>
  ajouter(avec, `#90001=${unite};`, ...suite).replace(/IFCUNITASSIGNMENT\(\(([^)]*)\)\)/, (_, l: string) => `IFCUNITASSIGNMENT((${avant ? `#90001,${l}` : `${l},#90001`}))`);
const PIED = ["#90002=IFCDIMENSIONALEXPONENTS(1,0,0,0,0,0,0);", "#90003=IFCMEASUREWITHUNIT(IFCLENGTHMEASURE(0.3048),#90004);", `#90004=${METRE};`];
const pied = (avant = false) => seconde("IFCCONVERSIONBASEDUNIT(#90002,.LENGTHUNIT.,'FOOT',#90003)", avant, ...PIED);
const code = (f: () => unknown) => {
  try { f(); } catch (e) { return e instanceof ErreurImport ? e.code : String(e); }
  return null;
};

describe("IFC aux unités de longueur contradictoires : aucune n'est choisie", () => {
  it.each([["millimètre après", seconde(MILLI)], ["millimètre avant", seconde(MILLI, true)], ["pied après", pied()], ["pied avant", pied(true)]])("les trois lectures le disent : %s", (_, f) => {
    expect(f).not.toBe(avec);
    expect(lireIfcStructure(f).uniteNonLue).toBe("contradictoire");
    expect(code(() => importerIfcStructure(modeleVide(), lireIfcStructure(f), { niveaux: false, trame: false, georef: false }, "a.ifc"))).toBe("unite-absente");
    expect(code(() => lireIfcComplet(f))).toBe("unite-contradictoire");
    expect(code(() => lireMaillages("ifc", f))).toBe("unite-contradictoire");
  });
  it("l'unité choisie à l'écran sert aux trois lectures, et le rapport dit pourquoi elle l'a été", () => {
    const o = { metresParUnite: 0.001 }, f = seconde(MILLI);
    expect(lireIfcStructure(f, o)).toMatchObject({ echelle: 0.001, uniteChoisie: true });
    expect(lireMaillages("ifc", f, 0.001).echelleFichier).toBe(0.001);
    const lu = lireIfcComplet(f, o);
    expect(lu).toMatchObject({ echelle: 0.001, uniteChoisie: "contradictoire" });
    expect(texteRapport(importerIfc(modeleVide(), lu, "a.ifc", "x").rapport)).toContain("Unité choisie : millimètre, le fichier en déclare plusieurs, différentes");
  });
  it("la même unité répétée n'est pas une contradiction ; une unité illisible à côté d'une autre n'est pas ignorée", () => {
    const meme = seconde(METRE);
    expect([lireIfcStructure(meme).echelle, lireIfcComplet(meme).echelle, lireMaillages("ifc", meme).echelleFichier]).toEqual([1, 1, 1]);
    for (const u of ["IFCSIUNIT(*,.LENGTHUNIT.,.MEGA.,.METRE.)", "IFCCONTEXTDEPENDENTUNIT(#90002,.LENGTHUNIT.,'module')"]) for (const avant of [false, true]) {
      const f = seconde(u, avant, PIED[0]!);
      expect([lireIfcStructure(f).uniteNonLue, code(() => lireIfcComplet(f)), code(() => lireMaillages("ifc", f))]).toEqual(["illisible", "unite", "unite"]);
    }
  });
  it("les unités d'une bibliothèque, d'une propriété ou de la base d'une conversion ne contredisent pas celles du projet", () => {
    const f = ajouter(avec, `#90001=${MILLI};`, "#90002=IFCUNITASSIGNMENT((#90001));", "#90003=IFCPROJECTLIBRARY('0L000000000000000000v1',$,'Biblio',$,$,$,$,$,#90002);", "#90004=IFCPROPERTYSINGLEVALUE('Jeu',$,IFCLENGTHMEASURE(5.),#90001);");
    expect([lireIfcStructure(f).echelle, lireIfcComplet(f).echelle, lireMaillages("ifc", f).echelleFichier]).toEqual([1, 1, 1]);
    // Sans affectation, le pied converti est lu ; le mètre qui lui sert de base n'est pas une seconde unité.
    const seul = ajouter(avec.replace(METRE, "IFCCONVERSIONBASEDUNIT(#90002,.LENGTHUNIT.,'FOOT',#90003)").replace(/IFCUNITASSIGNMENT\([^;]*\);/, "IFCPERSON($,$,$,$,$,$,$,$);"), ...PIED);
    for (const k of [lireIfcStructure(seul).echelle, lireIfcComplet(seul).echelle, lireMaillages("ifc", seul).echelleFichier]) expect(k).toBeCloseTo(0.3048, 12);
  });
});
