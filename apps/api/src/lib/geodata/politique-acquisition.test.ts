import {describe,expect,it} from "vitest";
import {evaluerAcquisition,type ConditionsAcquisition} from "./politique-acquisition.js";
const ok: ConditionsAcquisition={sourceActive:true,versionId:'SYNTH-V1',connectorVerified:true,coverageVerified:true,qualityVerified:true,rights:{consultation:'autorise',calcul:'autorise',stockage:'autorise',telechargement:'autorise',commercial:'autorise'},usage:'calcul',strategie:'extract',conservation:'cache',scope:'common',divulgationAutorisee:false,usageCommercial:true,maxBytes:1024,maxRequests:2,ttlSeconds:60};
describe("Politique d'acquisition",()=>{
  it("plan synthétique admissible",()=>expect(evaluerAcquisition(ok)).toEqual({autorise:true,motifs:[]}));
  it("bloque une source documentaire",()=>expect(evaluerAcquisition({...ok,sourceActive:false,versionId:null,connectorVerified:false,coverageVerified:false,qualityVerified:false}).autorise).toBe(false));
  it("droits inconnus et commerciaux",()=>expect(evaluerAcquisition({...ok,rights:{consultation:'autorise'}}).motifs).toContain('droit:commercial'));
  it("périmètre privé non transmis",()=>expect(evaluerAcquisition({...ok,scope:'private',conservation:'private'}).motifs).toContain('confidentialite'));
  it("cache privé ne devient pas commun",()=>expect(evaluerAcquisition({...ok,scope:'private',divulgationAutorisee:true}).motifs).toContain('portee'));
  it("TTL et budget invalides",()=>expect(evaluerAcquisition({...ok,ttlSeconds:0,maxBytes:Infinity}).motifs).toEqual(['budget','ttl']));
});
