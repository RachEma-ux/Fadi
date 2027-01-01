/** IFC reçu par l'Atelier (E71) : coupé ou de type inconnu, refusé ou compté ; aller et retour mesuré. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { exporterIfc, guidIfc, importerModeleNatif, maillageObjet, type JeuNatif } from "@parcours/atelier-model";
import { lireIfc } from "./atelier-ifc.js";

const ETAT = importerModeleNatif(JSON.parse(readFileSync(new URL("../data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif).modele;
const IFC = exporterIfc(ETAT, { projet: { id: "essai", nom: "Essai", code: "E" }, revision: 1, horodatage: "2026-12-25T10:00:00" }).contenu;
const lire = (t: string) => lireIfc(new TextEncoder().encode(t));
type Bornes = readonly [number[], number[]];
const bornes = (p: readonly number[]): Bornes => {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  p.forEach((v, i) => { min[i % 3] = Math.min(min[i % 3]!, v); max[i % 3] = Math.max(max[i % 3]!, v); });
  return [min, max];
};
const ecartBornes = (a: Bornes, b: Bornes) => Math.max(...[0, 1].flatMap((k) => [0, 1, 2].map((i) => Math.abs(a[k as 0 | 1][i]! - b[k as 0 | 1][i]!))));

describe("IFC reçu par l'Atelier", () => {
  it("coupé à la fin d'une instruction : refusé, jamais lu en partie", async () => {
    const debut = IFC.indexOf("DATA;"), fin = IFC.lastIndexOf("ENDSEC;");
    for (const part of [0.25, 0.5, 0.9, 1]) {
      const coupe = IFC.lastIndexOf(";", debut + (fin - debut) * part - 1) + 1;
      await expect(lire(IFC.slice(0, coupe))).rejects.toThrow("sa fin manque. Exportez-le ou téléchargez-le de nouveau.");
    }
  });

  it("données entières sans la dernière ligne, ou fin commentée : lu", async () => {
    const produits = (await lire(IFC)).produits.length;
    expect((await lire(IFC.slice(0, IFC.lastIndexOf("END-ISO")))).produits).toHaveLength(produits);
    expect((await lire(IFC.replace("END-ISO-10303-21;", "/* fin */ END-ISO-10303-21 ;\n"))).produits).toHaveLength(produits);
  });

  it("ligne abîmée, quel que soit son type : refusé, aucun objet déplacé en silence", async () => {
    for (const type of ["IFCCARTESIANPOINT", "IFCDIRECTION", "IFCAXIS2PLACEMENT3D", "IFCLOCALPLACEMENT", "IFCEXTRUDEDAREASOLID", "IFCWALL"]) {
      const ligne = new RegExp(`\\n#\\d+=${type}\\(.*;`).exec(IFC)![0];
      for (const abimee of [ligne.replace("#", ""), ligne.replace("=", ""), ligne.slice(0, -1), ligne.replace(/\);$/, ";"), ligne.replace(/;$/, "x;")])
        await expect(lire(IFC.replace(ligne, () => abimee)), abimee).rejects.toThrow("une de ses lignes est abîmée");
    }
  });

  it("commentaires, blancs et zéros après la fin, minuscules : lu", async () => {
    const produits = (await lire(IFC)).produits.length, sansFin = IFC.slice(0, IFC.lastIndexOf("END-ISO"));
    for (const t of [IFC + " ".repeat(10000), `${IFC}${"\0".repeat(10000)}\n`, `${IFC}/*${"x".repeat(10000)}*/`, `${sansFin}\0\0\n`, sansFin.replace(/ENDSEC;\s*$/, "endsec ;"), IFC.replace("DATA;", "DATA;\n/* d'août ; #1=RIEN( */;")])
      expect((await lire(t)).produits).toHaveLength(produits);
  });

  it("élément virtuel et ouverture IFC4 : sans forme par nature, jamais comptés manquants", async () => {
    const fin = IFC.lastIndexOf("ENDSEC;");
    const lu = await lire(`${IFC.slice(0, fin)}#990001=IFCVIRTUALELEMENT('0V00000000000000000001',$,'V',$,$,$,$,$);\n#990002=IFCOPENINGSTANDARDCASE('0V00000000000000000002',$,'O',$,$,$,$,$,$);\n${IFC.slice(fin)}`.replace("IFC4X3_ADD2", "IFC4"));
    expect(lu.ignores.map((i) => i.classe).filter((c) => /Virtual|StandardCase/i.test(c))).toEqual([]);
  });

  it("entité d'un type inconnu : comptée au rapport", async () => {
    const lu = await lire(IFC.replace("=IFCWALL(", "=IFCOBJETINCONNU("));
    expect(lu.ignores).toContainEqual({ classe: "Type inconnu", nombre: 1, raison: expect.stringContaining("ne connaît pas") });
    expect((await lire(IFC)).ignores.some((i) => i.classe === "Type inconnu")).toBe(false);
  });

  it("objet sans forme et hors de tout étage : compté lui aussi", async () => {
    const fin = IFC.lastIndexOf("ENDSEC;");
    const compte = async (t: string) => (await lire(t)).ignores.find((i) => i.classe === "IfcColumn")?.nombre ?? 0;
    const avant = await compte(IFC);
    expect(await compte(`${IFC.slice(0, fin)}#990001=IFCCOLUMN('0V00000000000000000001',$,'Poteau perdu',$,$,$,$,$,$);\n${IFC.slice(fin)}`)).toBe(avant + 1);
  });

  it("aller et retour du modèle d'exemple : murs et dalles reviennent à leur place", async () => {
    const lus = new Map((await lire(IFC)).produits.map((p) => [p.globalId, p]));
    let ecart = 0, compares = 0;
    for (const o of Object.values(ETAT.objets)) {
      if (o.classe !== "mur" && o.classe !== "dalle") continue;
      const m = maillageObjet(ETAT, o), lu = lus.get(guidIfc(`essai|${o.id}`));
      if (!m) continue;
      expect(lu, o.id).toBeDefined();
      ecart = Math.max(ecart, ecartBornes(bornes([...m.positions]), bornes(lu!.maillage.positions)));
      compares++;
    }
    expect(compares).toBeGreaterThan(20);
    expect(ecart).toBeLessThan(1e-4);
  });
});
