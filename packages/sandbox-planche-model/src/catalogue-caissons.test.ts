import { describe, expect, it } from "vitest";
import { lireCsvCatalogueBois, lireCsvVariantesBois, lotBoisAtomique } from "./catalogue-caissons.js";

const entete = "identifiant;version;nom;source;genre;reference;longueur;largeur;épaisseur;profondeur";
const format = 'p1;2;"Grand; panneau";Fabricant A;format-panneau;RP-2;2,8;1,2;0,019;';
const matiere = "m1;3;Bois A;Fabricant A;matiere-panneau;RM-3;;;0,019;";
const variants = "identifiant;version;nom;source;format-panneau;matiere-panneau";
describe("catalogue bois versionné", () => {
  it("sépare six genres et lit les cotes explicites avec virgule décimale", () => {
    const r = lotBoisAtomique(lireCsvCatalogueBois([entete, format, matiere].join("\n")))!;
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ nom: "Grand; panneau", version: 2, dimensions: { longueur:2.8, largeur:1.2, epaisseur:0.019 } });
  });
  it("signale la ligne qui manque ou le doublon et interdit toute écriture partielle", () => {
    const invalid = format.replace("0,019","0");
    const r = lireCsvCatalogueBois([entete, matiere, invalid, matiere].join("\n"));
    expect(r).toMatchObject({ ok:true, lignes:[{ligne:2},{ligne:3,motif:"dimension"},{ligne:4,motif:"doublon"}] });
    expect(lotBoisAtomique(r)).toBeNull();
    expect(lireCsvCatalogueBois(entete+";prix\n"+format)).toEqual({ok:false,motif:"en-tete"});
  });
  it("aperçoit les versions exactes et refuse référence absente ou du mauvais genre", () => {
    const catalogue = lotBoisAtomique(lireCsvCatalogueBois([entete, format, matiere].join("\n")))!;
    expect(lotBoisAtomique(lireCsvVariantesBois(variants+"\nv1;1;Compose;Fiche A;p1@2;m1@3", catalogue))?.[0]?.options)
      .toEqual({"format-panneau":{id:"p1",version:2},"matiere-panneau":{id:"m1",version:3}});
    expect(lotBoisAtomique(lireCsvVariantesBois(variants+"\nv1;1;Compose;Fiche A;p1@1;m1@3", catalogue))).toBeNull();
    expect(lotBoisAtomique(lireCsvVariantesBois(variants+"\nv1;1;Compose;Fiche A;m1@3;p1@2", catalogue))).toBeNull();
  });
});
