import { describe, it, expect } from "vitest";
import type { Configuration } from "@parcours/domain-model";
import { empreinteRapport, htmlRapport, rapportEtude, type SourceRapport } from "./studio05-rapport.js";
const conf={cadre:{nom:"<script>alert(1)</script>",question:"Q",territoire:"T",phase:"F"},references:[{id:"source",empreinte:"abc",titre:"Untrusted title"}],recit:[{titre:"A",mode:"M",vue:"V"}]} as Configuration;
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
