import {readFileSync} from "node:fs";
import {describe,expect,it} from "vitest";
import {regionsAplat} from "./pdf-aplats.js";
import {bilanFinitionsPdf,insererPagePdf,lirePdfRecu,type PagePdf} from "./pdf-recu.js";
import {contexte,modeleVide,positionsFace} from "./geometrie-libre.js";
import {lireModelePlanche} from "./delta.js";

const fichier=new URL("../../../apps/web/e2e/fixtures/f156-temoin-reception.b64",import.meta.url);
const source=()=>new Uint8Array(Buffer.from(readFileSync(fichier,"utf8"),"base64"));
const page=()=>{
 const r=lirePdfRecu(source());
 if(!r.ok)throw Error(r.erreur);
 return r.pages[0]!;
};
const o={echelle:100,x:0,y:0,altitude:2,nom:"PDF reçu",description:"Témoin F15.6"};
const brut=modeleVide();
const lire=(p:PagePdf,options:Parameters<typeof insererPagePdf>[2])=>{
 const r=insererPagePdf(brut,p,options);
 if(!r.ok)throw Error(r.erreur);
 const modele=lireModelePlanche(JSON.parse(JSON.stringify(r.modele)));
 if(!modele)throw Error("Lecture native refusée");
 return {...r,modele,c:contexte(modele,r.occurrence)};
};
const rectangle=(a:number,b:number,c:number,d:number)=>[{x:a,y:b},{x:c,y:b},{x:c,y:d},{x:a,y:d}];

describe("F15.6 PDF reçu",()=>{
 it("lit couleur et tirets par tracé, distingue les deux OCG et restaure q/Q",()=>{
  const p=page();
  expect(p.traits).toHaveLength(9);
  expect(p.arcs).toHaveLength(1);
  expect(p.traits.slice(0,5).map(t=>[t.style?.couleur,t.style?.trait,t.style?.calque?.nom])).toEqual([
    ["#ff0000","tirets","Structure"],["#0000ff","continu","Structure"],
    ["#ff0000","continu","Reseaux"],["#0000ff","tirets","Reseaux"],["#000000","continu",undefined],
  ]);
  expect(p.aplats).toBe(3);
  expect(p.refusAplats).toEqual({transparence:1});
  expect(p.facesAplats?.[0]?.regions[0]).toHaveLength(2);
  expect(p.arcs[0]?.style?.trait).toBe("continu");
 });
 it("préserve l'import historique : une page, formes natives, sans balise ni face d'aplat imposée",()=>{
  const r=lire(page(),o);
  expect(r.facesAplats).toBe(0);
  expect(r.balises).toBe(0);
  expect(Object.keys(r.modele.racine.occurrences)).toHaveLength(1);
  expect(Object.keys(r.c.aretes)).toHaveLength(33);
  expect(Object.values(r.c.faces).map(f=>f.trous.length)).toEqual([0,0]);
 });
 it("relit les styles des balises en Couleur et en Calque sans fusionner les tracés",()=>{
  const p=page();
  const couleur=lire(p,{...o,regrouper:"couleur"});
  const calque=lire(p,{...o,regrouper:"calque"});
  expect(Object.values(couleur.modele.annotations!.balises).map(x=>x.nom)).toContain("#ff0000 · Tirets");
  expect(Object.values(calque.modele.annotations!.balises).map(x=>x.nom)).toContain("Structure · Tirets");
  expect(Object.values(calque.modele.annotations!.balises).map(x=>x.nom)).toContain("Sans calque PDF");
  for(const a of [couleur,calque]){
   const balises=Object.values(a.modele.annotations!.balises);
   expect(balises.filter(x=>x.trait==="tirets")).toHaveLength(2);
   expect(Object.keys(a.modele.racine.occurrences)).toHaveLength(1);
   const childs=Object.values(a.c.occurrences);
   const arcs=childs.flatMap(x=>Object.values(a.modele.definitions[x.definition]!.contenu.courbes));
   expect(arcs).toHaveLength(1);
   for(const x of childs){
    const d=a.modele.definitions[x.definition]!.contenu;
    expect(Object.values(d.aretes).every(edge=>edge.balise===x.balise)).toBe(true);
   }
  }
 });
 it("sur option, pose de vrais aplats avec trou et altitude; l'aplat transparent reste signalé",()=>{
  const p=page(),r=lire(p,{...o,regrouper:"calque",reprendreAplats:true});
  expect(r.facesAplats).toBe(2);
  expect(bilanFinitionsPdf(p,{reprendreAplats:true})).toMatchObject({faces:2,aplatsReprenables:2,aplatsNonRepris:1});
  const f=Object.values(r.modele.definitions).flatMap(d=>Object.values(d.contenu.faces).map(f=>({d,f}))).find(x=>x.f.trous.length===1);
  expect(f).toBeDefined();
  expect(positionsFace(f!.d.contenu,f!.f).trous[0]!.every(x=>x.z===2)).toBe(true);
  expect(r.modele.annotations?.materiaux[f!.f.materiauRecto!]?.couleur).toBe("#1a9933");
 });
 it("une page uniquement remplie est refusée sans option, reprise avec l'option; garde l'échelle",()=>{
  const p={...page(),traits:[],arcs:[],courbes:[]};
  expect(insererPagePdf(brut,p,o)).toEqual({ok:false,erreur:"vide"});
  expect(insererPagePdf(brut,p,{...o,echelle:0,reprendreAplats:true})).toEqual({ok:false,erreur:"echelle"});
  expect(lire(p,{...o,reprendreAplats:true}).facesAplats).toBe(2);
 });
 it("distingue pair-impair, orientation non nulle, îlot, contacts et croisements",()=>{
  const grand=rectangle(0,0,10,10), petit=rectangle(2,2,8,8), ilot=rectangle(3,3,7,7);
  expect(regionsAplat([grand,petit],true)?.map(f=>f.length)).toEqual([2]);
  expect(regionsAplat([grand,petit],false)?.map(f=>f.length)).toEqual([1]);
  expect(regionsAplat([grand,[...petit].reverse(),ilot],false)?.map(f=>f.length)).toEqual([2,1]);
  expect(regionsAplat([grand,rectangle(9,2,12,7)],true)).toBeNull();
  expect(regionsAplat([grand,rectangle(0,2,3,7)],true)).toBeNull();
 });
 it("masque un OCG désactivé sans le classer 'Sans calque'",()=>{
  const ancien=Buffer.from(source()).toString("latin1");
  const pdf=ancien.replace("/ON [5 0 R 6 0 R]","/OFF [6 0 R] /ON [5 0 R]");
  const r=lirePdfRecu(new Uint8Array(Buffer.from(pdf,"latin1")));
  if(!r.ok)throw Error(r.erreur);
  expect(r.pages[0]!.calquesMasques).toBe(2);
  expect(r.pages[0]!.traits.some(t=>t.style?.calque?.nom==="Reseaux")).toBe(false);
  expect(r.pages[0]!.traits.some(t=>t.style?.calque?.nom==="Structure")).toBe(true);
  expect(r.pages[0]!.traits.some(t=>t.style?.calque===undefined)).toBe(true);
 });
 it("un formulaire hérite du style graphique; Q restaure les traits de la page",()=>{
  const flux="q 1 0 0 RG [3 2] 0 d /F Do Q 15 30 m 18 30 l S";
  const form="1 5 m 6 5 l S";
  const p="%PDF-1.5\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n"+
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n"+
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 60 60] /Resources << /XObject << /F 5 0 R >> >> /Contents 4 0 R >> endobj\n"+
    "4 0 obj << /Length "+flux.length+" >>\nstream\n"+flux+"\nendstream\nendobj\n"+
    "5 0 obj << /Type /XObject /Subtype /Form /BBox [0 0 20 20] /Length "+form.length+" >>\nstream\n"+form+"\nendstream\nendobj\n";
  const r=lirePdfRecu(new TextEncoder().encode(p));
  if(!r.ok)throw Error(r.erreur);
  expect(r.pages[0]!.traits.map(t=>t.style)).toEqual([{couleur:"#ff0000",trait:"tirets"},{couleur:"#000000",trait:"continu"}]);
 });

});
