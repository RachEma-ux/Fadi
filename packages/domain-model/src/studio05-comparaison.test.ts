import { expect, it } from "vitest";
import { classer, comparaisonInitiale, ComparaisonEtudeSchema } from "./studio05-comparaison";
import { lireConfiguration } from "./studio05-configuration";
import { modes, vues } from "./studio05-choix";
const poids = [100,0,0,0];
const cadre = {nom:"Étude",question:"",territoire:"",phase:"Faisabilité",scenario:"A"};
const brouillon={schema:"studio05-brouillon/1",cadre,revision:1,references:[],poids,contraintes:true,
  mode:modes[0],vue:vues[0],couleurs:{"Bâti":"#ffffff","Végétation":"#ffffff","Eau":"#ffffff","Voirie":"#ffffff"},recit:[]};
const couche={id:"couverture",version:"v2"};
function comparaison() {
  const c=comparaisonInitiale();
  const zones=[{id:"zone1",revision:2},{id:"zone2",revision:3}];
  c.scenarios=[...zones,null];
  c.criteres[0]={couche,sens:"croissant",minimum:50};
  const mesures=zones.map((zone,i)=>({scenario:i,critere:0,zone,couche,sourceId:"source",empreinte:"v2",periode:null,
    repere:"EPSG:6933",valeur:i?25:75,surfaceM2:100}));
  return {...c,lecture:{format:"studio05.lecture-comparaison/1",methode:"emprise-couche-sur-perimetre/1",poids,mesures,
    scores:classer(mesures.map((m,i)=>({id:"AB"[i]!,valeurs:[m.valeur,null,null,null]})),c.criteres.map((r,i)=>({...r,poids:poids[i]!}))) }};
}
it("conserve la lecture et continue de lire les anciens brouillons",()=>{
  expect(lireConfiguration(brouillon).comparaison).toBeUndefined();
  const c=comparaison();
  expect(lireConfiguration(JSON.parse(JSON.stringify({...brouillon,comparaison:c}))).comparaison).toEqual(c);
});
it("refuse une preuve décalée, un score altéré, un doublon et des poids ultérieurs",()=>{
  for(const modifier of [
    (c: ReturnType<typeof comparaison>)=>{c.lecture.mesures[0]!.zone={id:"zone1",revision:3};},
    (c: ReturnType<typeof comparaison>)=>{c.lecture.scores[0]!.score=100;},
    (c: ReturnType<typeof comparaison>)=>{c.lecture.mesures.push(c.lecture.mesures[0]!);},
    (c: ReturnType<typeof comparaison>)=>{c.scenarios[1]=c.scenarios[0]!;},
  ]) {
    const c=comparaison(); modifier(c); expect(ComparaisonEtudeSchema.safeParse(c).success).toBe(false);
  }
  expect(()=>lireConfiguration({...brouillon,poids:[40,30,20,10],comparaison:comparaison()})).toThrow();
});
