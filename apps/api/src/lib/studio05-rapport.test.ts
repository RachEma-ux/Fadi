import { lireConfiguration, globeInitial } from "@parcours/domain-model";
import { describe, it, expect } from "vitest";
import { empreinteRapport, htmlRapport, rapportEtude, type SourceRapport } from "./studio05-rapport.js";
const conf=lireConfiguration({
  schema:"studio05-brouillon/1", revision:2, cadre:{nom:"<script>alert(1)</script>",question:"Q",territoire:"T",phase:"Conception",scenario:"A"},
  globe:{...globeInitial,camera:{lon:12.5,lat:-24.25,zoom:1.4}}, references:[{id:"source",empreinte:"abc",titre:"Untrusted title"}],
  poids:[35,30,20,15],contraintes:true,mode:"Environnemental",vue:"Perspective",
  couleurs:{Bâti:"#102030",Végétation:"#405060",Eau:"#708090",Voirie:"#A0B0C0"},
  recit:[{titre:"Trajectoires solaires",mode:"Environnemental",vue:"Perspective"}],
});
const src: SourceRapport={id:"source",empreinte:"abc",titre:"Autorité",licence:"Licence",attribution:"Auteur"};
const opts={contexte:true,sources:true,recit:true};
describe("Rapport de révision",()=>{
  it("utilise exclusivement la provenance du serveur avec empreinte épinglée",()=>{
    const r=rapportEtude("1",2,"u",conf,opts,[src]);
    expect(r.sources).toEqual([src]);expect(htmlRapport(r)).not.toContain("Untrusted title");
    expect(rapportEtude("1",2,"u",conf,opts,[{...src,empreinte:"nouvelle"}]).sources).toEqual([]);
  });
  it("préserve les limites obligatoires lorsque les trois sections optionnelles sont masquées",()=>{
    const r=rapportEtude("1",2,"u",conf,{contexte:false,recit:false,sources:false},[src]);
    expect([r.contexte,r.recit,r.sources]).toEqual([[],[],[]]);expect(r.limites.length).toBeGreaterThan(0);
  });
  it("échappe le contenu actif et lie la revue aux octets HTML exportés",()=>{
    const r=rapportEtude("1",2,"u",conf,opts,[src]);
    expect(htmlRapport(r)).not.toContain("<script>");expect(htmlRapport(r)).toContain("&lt;script&gt;");
    expect(empreinteRapport(r)).toBe(empreinteRapport(JSON.parse(JSON.stringify(r))));
    expect(empreinteRapport({...r,revision:3})).not.toBe(empreinteRapport(r));
  });
});
it("emploie la même valeur vérifiée dans le texte, la cellule et la légende",()=>{
  const mesure={scenario:"A",critere:1,valeur:68.75,surfaceM2:96,zone:"z",revisionZone:2,couche:"c",source:src};
  const r=rapportEtude("1",2,"u",conf,opts,[src],[mesure]);
  const h=htmlRapport(r);
  for(const fragment of ["Couverture mesurée : 68.75 %","<td>68.75 %</td>","<figcaption>68.75 %</figcaption>","EPSG:6933","emprise-couche-sur-perimetre/1"]) expect(h).toContain(fragment);
});
