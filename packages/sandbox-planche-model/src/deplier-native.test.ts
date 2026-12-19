import { expect, it } from "vitest";
import { modeleVide, creerGroupeDepuisFaces } from "./geometrie-libre.js";
import { dxfGabarit, svgGabarit, contoursEnMillimetres, estGabarit, plisGabarit } from "./fabrication.js";
import { apercuDepliage, cibleDepliage, poserPatronDepliage } from "./deplier-native.js";
const p=(x:number,y:number,z=0)=>({x,y,z});

it("pose un groupe indépendant, soude le pli et garde le bord de coupe à l’échelle",()=>{
  const origine=creerGroupeDepuisFaces(modeleVide(),[
    [[p(0,0),p(1,0),p(1,1),p(0,1)],[p(.25,.25),p(.25,.5),p(.5,.5),p(.5,.25)]],
    [[p(1,0),p(1,0,1),p(1,1,1),p(1,1)]],
  ],{nom:"Équerre"});
  const c=cibleDepliage(origine.modele,[origine.occurrence]);
  if(!c.ok)throw Error(c.raison);
  const a=apercuDepliage(c.cible,c.cible.faces[0]!.id);
  if(!a.ok)throw Error(a.raison);
  expect(a.apercu.ilots).toBe(1);
  expect(a.apercu.plis).toHaveLength(1);
  const r=poserPatronDepliage(origine.modele,a.apercu,"Patron")!;
  expect(r).not.toBeNull();
  expect(r.modele.racine.occurrences[origine.occurrence]).toBe(origine.modele.racine.occurrences[origine.occurrence]);
  expect(r.modele.definitions[origine.definition]).toBe(origine.modele.definitions[origine.definition]);
  expect(estGabarit(r.modele,r.definition)).toBe(true);
  expect(plisGabarit(r.modele,r.definition)).toHaveLength(1);
  const g=contoursEnMillimetres(r.modele,r.definition,[r.occurrence]);
  expect(g.contours.map(c=>c.classe).sort()).toEqual(["exterieure","interieure"]);
  expect(g.plis).toHaveLength(1);
  expect(g.fentes).toEqual([]);
  expect([g.largeur,g.hauteur].sort((a,b)=>a-b)).toEqual([1000,2000]);
  const svg=svgGabarit(r.modele,r.definition,{},[r.occurrence]);
  expect(svg).toContain('id="pli" data-classe="pli"');
  expect(svg.match(/data-classe="pli"[\s\S]*?<\/g>/)?.[0]).not.toContain(" Z");
  expect(svg).toContain('data-classe="interieure"');
  const dxf=dxfGabarit(r.modele,r.definition,[r.occurrence]);
  expect(dxf).toContain("PLI");
  expect(dxf.split("\n0\n").filter(e=>e.startsWith("LINE\n")&&e.includes("\n8\nPLI\n"))).toHaveLength(1);
  expect(()=>svgGabarit(r.modele,r.definition,{defonceuse:true})).toThrow(/pli-defonceuse/);
});

it("pose le vrai témoin de recette à deux îlots et en exporte cinq plis",()=>{
  const c=Math.cos(Math.PI/4), h=Math.sqrt((c-.5)/(c+1)), r=Math.sqrt(1-h*h);
  const rayons=Array.from({length:8},(_,i)=>p(r*Math.cos(i*Math.PI/4),r*Math.sin(i*Math.PI/4),i%2?-h:h));
  const m=creerGroupeDepuisFaces(modeleVide(),rayons.slice(0,-1).map((a,i)=>[[p(0,0),a,rayons[i+1]!]]),{nom:"Éventail"});
  const c0=cibleDepliage(m.modele,[m.occurrence]);
  if(!c0.ok)throw Error(c0.raison);
  const a=apercuDepliage(c0.cible,c0.cible.faces[0]!.id);
  if(!a.ok)throw Error(a.raison);
  expect(a.apercu.ilots).toBe(2);
  const g=poserPatronDepliage(m.modele,a.apercu,"Patron")!;
  expect(g).not.toBeNull();
  const e=contoursEnMillimetres(g.modele,g.definition);
  expect(e.contours.filter(c=>c.classe==="exterieure")).toHaveLength(2);
  expect(e.plis).toHaveLength(5);
  expect(svgGabarit(g.modele,g.definition)).toContain("stroke-dasharray");
});
