import { expect,it } from "vitest";
import { poserBaie } from "./baies.js";
import { modeleVide, deplacer, modifierAnnotations, peindreFaces } from "./geometrie-libre.js";
import { metresParois, quantitesClasseesParois, secteurParoi, cotesExterieursParois } from "./metres-parois.js";
import { mursDuModele, poserMurs } from "./murs.js";
import { v3 } from "./vecteur.js";

const ok=<T extends {ok:boolean}>(r:T):Extract<T,{ok:true}>=>{if(!r.ok)throw new Error(JSON.stringify(r));return r as Extract<T,{ok:true}>;};
const param={epaisseur:.3,hauteur:3,reference:"axe" as const};

it("mesure les ouvertures individuellement et les deux parements de chaque couche réellement percée",()=>{
  const a=ok(poserMurs(modeleVide(),[[v3(0,0,0),v3(4,0,0)]],{...param,couches:[{nom:"Extérieur",epaisseur:.1},{nom:"Structure",epaisseur:.2}]}));
  const b=ok(poserBaie(a.modele,a.ids[0]!,{genre:"porte",distance:1,largeur:1,hauteur:2,allege:0,vantaux:1,main:"gauche",cote:"gauche"}));
  const r=metresParois(b.modele);
  const p=r.parois[0]!;
  expect(p).toMatchObject({brut:12,net:10,motif:null,baies:[{id:b.id,surface:2}],enveloppe:"non-qualifiee"});
  expect(p.parements).toHaveLength(4);
  expect(p.couches).toMatchObject([{numero:1,nom:"Extérieur",net:expect.closeTo(10,8),volume:expect.closeTo(1,8)},{numero:2,nom:"Structure",net:expect.closeTo(10,8),volume:expect.closeTo(2,8)}]);
  expect(p.parements.every((f)=>Math.abs(f.net-10)<1e-6)).toBe(true);
  expect(r.enveloppe).toEqual([]);
  expect(quantitesClasseesParois(r)).toEqual([{source:p.occurrence,mur:p.id,classifications:[],surfaceNetteM2:10,couches:[
    {numero:1,surfaceNetteM2:expect.closeTo(10,8),volumeM3:expect.closeTo(1,8)},{numero:2,surfaceNetteM2:expect.closeTo(10,8),volumeM3:expect.closeTo(2,8)},
  ]}]);
});

it("agrège seulement les parements extérieurs d'un contour prouvé, sans cloison ni interface doublée",()=>{
  const m0=modifierAnnotations(modeleVide(),(a)=>{
    a.materiaux.brique={id:"brique",nom:"Brique",couleur:"#884433"};
    a.reglages={...a.reglages!,emplacement:{latitude:47,longitude:7,nord:45}};
  }).modele;
  const A=v3(0,0,0),B=v3(6,0,0),C=v3(6,5,0),D=v3(0,5,0);
  const a=ok(poserMurs(m0,[[A,B],[B,C],[C,D],[D,A]],param));
  const b=ok(poserMurs(a.modele,[[v3(0,2.5,0),v3(6,2.5,0)]],param));
  const r=metresParois(b.modele);
  const externe=r.parois.filter((w)=>w.enveloppe==="exterieure");
  expect(externe.map((w)=>w.id)).toEqual(a.ids);
  expect(r.parois.find((p)=>p.id===b.ids[0])?.enveloppe).toBe("non-qualifiee");
  expect(r.enveloppe.map((e)=>e.secteur).sort()).toEqual(["nord-ouest","nord-est","sud-ouest","sud-est"].sort());
  expect(r.enveloppe.flatMap((e)=>e.parements)).toHaveLength(4);
  const p=externe[0]!, f=p.parements.find((v)=>v.exterieur)!;
  const peint=peindreFaces(b.modele,[f.id],"brique",{dans:p.occurrence}).modele;
  const recolore=metresParois(peint);
  expect(recolore.enveloppe.some((e)=>e.materiau==="brique"&&e.parements.some((v)=>v.id===f.id))).toBe(true);
  expect(metresParois(peint,[p.occurrence]).parois.map((v)=>v.id)).toEqual([p.id]);
  expect(secteurParoi(v3(1,0,0),90)).toBe("nord");
});

it("ni nord, ni mur modifié ne produisent un chiffre inventé",()=>{
  const a=ok(poserMurs(modeleVide(),[[v3(0,0,0),v3(4,0,0),v3(4,3,0),v3(0,3,0),v3(0,0,0)]],param));
  const r=metresParois(a.modele);
  expect(r.nordDeclare).toBe(false);
  expect(r.enveloppe).toEqual([]);
  expect(r.mursExterieursNonEvalues).toBe(1);
  const occ=mursDuModele(a.modele)[0]!.occurrence;
  const bouge=deplacer(a.modele,[occ],v3(12,0,0)).modele;
  expect(metresParois(bouge).parois[0]).toMatchObject({brut:null,net:null,motif:"geometrie"});
});


it("une cloison entre deux sommets ne retire pas leur contour extérieur",()=>{
  const A=v3(0,0,0),B=v3(5,0,0),C=v3(5,4,0),D=v3(0,4,0);
  const m=ok(poserMurs(modeleVide(),[[A,B],[B,C],[C,D],[D,A],[A,C]],param));
  const ext=[...cotesExterieursParois(mursDuModele(m.modele)).keys()].map((k)=>JSON.parse(k)[0]);
  expect(ext.sort()).toEqual(m.ids.slice(0,4).sort());
});

it("publie une seule quantité classée par mur, même avec deux codes",async()=>{
  const {classerCode}=await import("./classification.js");
  const m=ok(poserMurs(modeleVide(),[[v3(0,0,0),v3(6,0,0)]],param));
  const w=mursDuModele(m.modele)[0]!;
  const a={table:"A",edition:"01",source:"Test local",code:"PAR.01",libelle:"Paroi"};
  const b={...a,table:"B",code:"W.1"};
  const classe=ok(classerCode(ok(classerCode(m.modele,w.occurrence,a)).modele,w.occurrence,b));
  expect(quantitesClasseesParois(metresParois(classe.modele))).toEqual([{
    source:w.occurrence,mur:w.id,classifications:[a,b],surfaceNetteM2:18,couches:[],
  }]);
});
