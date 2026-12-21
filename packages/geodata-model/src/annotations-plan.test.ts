import { expect, it } from "vitest";
import { schemaAnnotationPlan, deplacerRepere } from "./annotations-plan.js";
import { diagrammeZone } from "./diagramme-zone.js";

const position=[1.25,1.5];
const preuve={statut:"mesure",indicateurId:"i",code:"T08",titre:"Décalage",valeur:0,unite:"m",
  methode:"Levé synthétique",versionMethode:"v1",source:"Témoin synthétique",position};
const repere={format:"repere/1",crs:"OGC:CRS84",versionId:"v",couleur:"#a15421",
  trait:"continu",epaisseur:2,taille:20,angle:0,preuve};
const a={id:"a",coucheId:"c",texte:preuve.titre,position,repere};
it("conserve un zéro prouvé et invalide la preuve au déplacement",()=>{
  const lu=schemaAnnotationPlan.parse(a);
  expect(lu.repere.preuve).toMatchObject({valeur:0});
  expect(deplacerRepere(lu,[1.26,1.5]).repere.preuve).toBeNull();
  expect(schemaAnnotationPlan.safeParse({...a,position:[1.26,1.5]}).success).toBe(false);
});
it.each([{code:" T08-200 "},{code:"T08-200\t"},{unite:""},{valeur:null},{methode:""},{versionMethode:""},{statut:"illustratif"}])("refuse %o",defaut=>{
  expect(schemaAnnotationPlan.safeParse({...a,repere:{...repere,preuve:{...preuve,...defaut}}}).success).toBe(false);
});
it("inverse le repère Mercator de la feuille",()=>{
  const plan=diagrammeZone({id:"z",revision:1,geometrie:{type:"Polygon",coordinates:[[[1,1],[1,2],[2,2],[1,1]]]}})!;
  const [x,y]=plan.projeter([1.25,1.5]);
  const [lon,lat]=plan.inverser(x,y);
  expect(lon).toBeCloseTo(1.25,9);
  expect(lat).toBeCloseTo(1.5,9);
});
