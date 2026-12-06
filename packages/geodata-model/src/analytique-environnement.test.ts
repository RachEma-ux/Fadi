import {describe,it,expect} from "vitest";
import {verifierPreuveAnalytique,echantillonnerChamp,echantillonnerVecteur,type ResultatAnalytique} from "./analytique-environnement.js";
const g={width:2,height:2,x0:0,y0:0,dx:1,dy:1,values:[0,10,20,30]};
const result: ResultatAnalytique={id:'R',revision:'1',unit:'m',nature:'scenario',value:0,inputs:[{datasetId:'S',versionId:'1',artifactId:'A',rightsDecisionIds:['D']}],methodologyRef:'M',qualityReportId:'Q'};
describe("Primitives analytiques et environnementales",()=>{
 it("preuve complète et zéro légitime",()=>expect(verifierPreuveAnalytique(result)).toBe(true));
 it("preuve sans version refusée",()=>expect(verifierPreuveAnalytique({...result,inputs:[{...result.inputs[0]!,versionId:''}]})).toBe(false));
 it("valeur manquante explicite et NaN refusé",()=>{expect(verifierPreuveAnalytique({...result,value:null})).toBe(true);expect(verifierPreuveAnalytique({...result,value:NaN})).toBe(false)});
 it("interpolation et bords",()=>{expect(echantillonnerChamp(g,.5,.5)).toBe(15);expect(echantillonnerChamp(g,0,0)).toBe(0);expect(echantillonnerChamp(g,1,1)).toBe(30)});
 it("hors emprise, NoData et masque",()=>{expect(echantillonnerChamp(g,2,0)).toBeNull();expect(echantillonnerChamp({...g,values:[null,10,20,30]},.5,.5)).toBeNull();expect(echantillonnerChamp({...g,mask:[false,true,true,true]},.5,.5)).toBeNull()});
 it("vent synthétique et grille incompatible",()=>{const u={...g,values:[3,3,3,3]},v={...g,values:[4,4,4,4]};expect(echantillonnerVecteur({u,v,frame:'east_north',unit:'m/s'},.5,.5)).toEqual({u:3,v:4,speed:5});expect(echantillonnerVecteur({u,v:{...v,x0:1},frame:'east_north',unit:'m/s'},.5,.5)).toBeNull()});
});

describe("Entrées analytiques non typées", () => {
  it("refuse un résultat incomplet ou du mauvais type, sans exception", () => {
    for (const r of [null, 0, [], {}, {...result,id:1}, {...result,revision:null}, {...result,unit:"  "},
      {...result,nature:"inconnue"}, {...result,inputs:[null]}, {...result,inputs:[{...result.inputs[0],rightsDecisionIds:[1]}]},
      {...result,inputs:[{...result.inputs[0],rightsDecisionIds:[]}]}, {...result,inputs:new Array(1)},
      {...result,inputs:[{...result.inputs[0],rightsDecisionIds:new Array(1)}]}, {...result,value:"0"}]) {
      expect(verifierPreuveAnalytique(r)).toBe(false);
    }
  });
  it("conserve séparément le zéro attesté et la valeur absente", () => {
    expect(verifierPreuveAnalytique({...result,value:0})).toBe(true);
    expect(verifierPreuveAnalytique({...result,value:null})).toBe(true);
  });
});
