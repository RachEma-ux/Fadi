import { describe, expect, it } from "vitest";
import { dxfFeuille, dxfVue, relireDxf } from "./dxf-feuilles.js";
import { regrouperLignesDxf, type RapportBlocsDxf } from "./blocs-dxf.js";
import { ajouterFenetre, composerFeuille, creerFeuille, type LibellesFeuille } from "./feuilles.js";
import { ajouterRectangle, composer, grouper, modeleVide, modifierAnnotations, pousserTirer, translation } from "./geometrie-libre.js";
import { exporterPerspectiveVectorielle } from "./perspective-vectorielle.js";
import { projeterPlan, VUE_TRANSFORMEE } from "./plan-vectoriel.js";
import { transformationPerspective } from "./vues-derivees.js";
import { v3 } from "./vecteur.js";
import type { Modele } from "./geometrie-libre.js";

const lexique: LibellesFeuille={projet:"Projet",phase:"Phase",titre:"Titre",date:"Date",numero:"Numéro",indice:"Indice",echelles:"Échelles",vueDessus:"Dessus"};
function fixture() {
  const r=ajouterRectangle(modeleVide(),v3(0,0,0),v3(2,0,0),v3(0,1,0)).modele;
  const f=Object.values(r.racine.faces)[0]!;
  const z=pousserTirer(r,f.id,f.normale.z>0?1:-1).modele;
  const g=grouper(z,Object.keys(z.racine.faces),{genre:"composant",nom:"Composant"});
  if (!g.occurrence) throw Error("fixture");
  const a=g.modele.racine.occurrences[g.occurrence]!;
  const m:Modele={...g.modele,racine:{ ...g.modele.racine,occurrences:{...g.modele.racine.occurrences,opi:{...a,id:"opi",transformation:composer(translation(v3(4,0,0)),a.transformation)}}}};
  const pa=modifierAnnotations(m,t=>{ t.plansDeCoupe.pl={id:"pl",origine:v3(0,0,.5),normale:v3(0,0,1),u:v3(1,0,0),w:v3(0,1,0),demiU:12,demiW:12,actif:false,inverse:false,nom:"A–A"}; }).modele;
  const nf=creerFeuille(pa,{numero:"1",nom:"P1"});if(!nf.ok)throw Error(nf.erreur);
  const v1=ajouterFenetre(nf.modele,nf.id,{scene:null,coupe:"aucune",echelle:50,x:40,y:40});if(!v1.ok)throw Error(v1.erreur);
  const v2=ajouterFenetre(v1.modele,nf.id,{scene:null,coupe:"pl",echelle:50,x:40,y:140});if(!v2.ok)throw Error(v2.erreur);
  return { m:v2.modele,f:v2.modele.annotations!.feuilles![nf.id]! };
}
function formesDxf(s:string) {
  const lines=s.trim().split("\n");
  const segs=new Map<string,number[]>();
  const blocs=new Map<string,{layer:string; xy: number[]}[]>();
  const world:{layer:string;xy:number[]}[]=[];
  let sec="",nomBloc="",courant:{type:string;ch:Record<string,string>}|undefined;
  const traiter=()=>{
    if (!courant) return;
    const {type,ch}=courant;
    if (type==="SECTION") sec=ch[2]??"";
    if (type==="ENDSEC") sec="";
    if (sec==="BLOCKS" && type==="BLOCK") { nomBloc=ch[2]??""; blocs.set(nomBloc,[]); }
    if (sec==="BLOCKS" && type==="LINE") blocs.get(nomBloc)?.push({layer:ch[8]!,xy:[10,20,11,21].map(k=>Number(ch[k]))});
    if (sec==="ENTITIES" && type==="LINE") world.push({layer:ch[8]!,xy:[10,20,11,21].map(k=>Number(ch[k]))});
    if (sec==="ENTITIES" && type==="INSERT") for(const l of blocs.get(ch[2]!)??[]) world.push({
      layer:l.layer, xy:l.xy.map((v,i)=>v+Number(ch[i%2===0?10:20])),
    });
  };
  for(let i=0;i<lines.length;i+=2){
    const code=lines[i]!,v=lines[i+1]!;
    if(code==="0"){traiter();courant={type:v,ch:{}};}
    else if(courant)courant.ch[code]=v;
  }
  traiter();
  for(const l of world){
    const cle=JSON.stringify([l.layer,...l.xy.map(n=>Math.round(n*1e6))]);
    segs.set(cle,[(segs.get(cle)?.[0]??0)+1]);
  }
  return [...segs].sort(([a],[b])=>a.localeCompare(b));
}

describe("F10.C2.3 — perspective vectorielle, sans échelle",()=>{
  it("reprend une vraie caméra, ignore la coupe active, encode la légende et ne contient aucune image",()=>{
    const {m}=fixture();
    const force=modifierAnnotations(m,a=>{a.plansDeCoupe.pl={...a.plansDeCoupe.pl!,actif:true};}).modele;
    const camera={ position:v3(7,-9,8),cible:v3(3,.5,.4),champDeVision:42,projection:"perspective" as const };
    const o={traits:{coupe:.5,vu:.18,cache:.13},cachees:"masquees" as const,label:"Sans échelle <test>",aspect:1.5};
    const av=JSON.stringify(force),svg=exporterPerspectiveVectorielle(force,camera,o)?.svg;
    expect(svg).toContain('data-fadi-echelle="aucune"');
    expect(svg).toContain("Sans échelle &lt;test&gt;");
    expect(svg).toContain("<line ");
    expect(svg).not.toMatch(/<image|id="coupe"|id="cache"/);
    expect(svg).toBe(exporterPerspectiveVectorielle(m,camera,o)?.svg);
    expect(exporterPerspectiveVectorielle(m,{...camera,projection:"parallele"},o)).toBeNull();
    expect(exporterPerspectiveVectorielle(m,{...camera,position:camera.cible},o)).toBeNull();
    expect(JSON.stringify(force)).toBe(av);
  });
});
describe("F10.C2.3 — perspective vectorielle, occultation hors du champ (constat Codex #749)",()=>{
  it("un grand mur qui déborde du champ cache toujours le cube placé derrière lui",()=>{
    const r=ajouterRectangle(modeleVide(),v3(0,0,0),v3(1,0,0),v3(0,1,0)).modele;
    const f=Object.values(r.racine.faces)[0]!;
    const cube=pousserTirer(r,f.id,f.normale.z>0?1:-1).modele;
    const mur=(base:Modele)=>ajouterRectangle(base,v3(-50,-3,-50),v3(100,0,0),v3(0,0,100)).modele;
    const camera={ position:v3(.5,-10,.5),cible:v3(.5,0,.5),champDeVision:30,projection:"perspective" as const };
    const vus=(m:Modele)=>projeterPlan(m,VUE_TRANSFORMEE,{plan:null,transformation:transformationPerspective(camera,1.5),terrains:[]})
      .traits.filter(t=>t.classe!=="cache");
    const sansMur=vus(cube);
    expect(sansMur.length).toBeGreaterThan(0);
    // Derrière le mur, le cube n'ajoute aucun trait vu : seuls restent ceux du mur seul.
    expect(vus(mur(cube))).toEqual(vus(mur(modeleVide())));
  });
  it("une face à 0,2 m de l'œil, cible à 10 m : exportée avec le plan avant de la vue (constat Codex #749)",()=>{
    const face=ajouterRectangle(modeleVide(),v3(-.05,.2,-.05),v3(.1,0,0),v3(0,0,.1)).modele;
    const camera={ position:v3(0,0,0),cible:v3(0,10,0),champDeVision:60,projection:"perspective" as const };
    const o={traits:{coupe:.5,vu:.18,cache:.13},cachees:"masquees" as const,label:"Sans échelle",aspect:1.5};
    expect(exporterPerspectiveVectorielle(face,camera,o)).toBeNull();
    expect(exporterPerspectiveVectorielle(face,{...camera,proche:.02},o)?.svg).toContain("<line ");
    expect(exporterPerspectiveVectorielle(face,{...camera,cible:v3(0,1,0)},o)?.svg).toContain("<line ");
  });
  it("le haut de la caméra de la vue est gardé (Dessus puis orbite : +Y en haut, constat Codex #749)",()=>{
    const camera={ position:v3(.5,0,10),cible:v3(0,0,0),champDeVision:40 };
    const nord=v3(0,1,0);
    const avecY=transformationPerspective(camera,1.5,{haut:v3(0,1,0)}).vers(nord);
    const avecZ=transformationPerspective(camera,1.5).vers(nord);
    expect(avecY.z).toBeGreaterThan(.05);
    expect(Math.abs(avecY.x)).toBeLessThan(1e-9);
    expect(avecZ.x).toBeGreaterThan(.05);
    expect(transformationPerspective(camera,1.5,{haut:v3(0,0,0)}).vers(nord)).toEqual(avecZ);
  });
  it("un champ de 1° reste de 1° : une face hors du cadre de la vue n'est pas exportée (constat Codex #749)",()=>{
    const camera={ position:v3(0,0,0),cible:v3(0,10,0),champDeVision:1,projection:"perspective" as const };
    const o={traits:{coupe:.5,vu:.18,cache:.13},cachees:"masquees" as const,label:"Sans échelle",aspect:1.5};
    const hors=ajouterRectangle(modeleVide(),v3(.2,10,-.05),v3(.1,0,0),v3(0,0,.1)).modele;
    const dedans=ajouterRectangle(modeleVide(),v3(-.05,10,-.05),v3(.1,0,0),v3(0,0,.1)).modele;
    expect(exporterPerspectiveVectorielle(hors,camera,o)).toBeNull();
    expect(exporterPerspectiveVectorielle(dedans,camera,o)?.svg).toContain("<line ");
  });
});
describe("F10.C2.3 — blocs DXF réversibles",()=>{
  it("deux occurrences compatibles donnent un bloc et deux insertions ; coupe et unités papier conservées",()=>{
    const {m,f}=fixture();
    const natif=dxfFeuille(composerFeuille(m,f,lexique));
    const opt=composerFeuille(m,f,lexique,false,true);
    let rapport:RapportBlocsDxf|undefined;
    const contenu=dxfFeuille(opt,{composantsEnBlocs:true,rapportBlocs:x=>{rapport=x;}});
    expect(rapport).toMatchObject({definitions:1,insertions:2,aplaties:2});
    expect(relireDxf(contenu)?.entites.INSERT).toBe(2);
    expect(formesDxf(contenu)).toEqual(formesDxf(natif));
    expect(contenu).toContain("$INSUNITS\n70\n4");
    expect(dxfFeuille(opt,{composantsEnBlocs:false})).toBe(natif);
  });
  it("en vue seule, conserve les mètres, les traits après expansion et la coupe aplatie",()=>{
    const {m,f}=fixture();
    const v=dxfVue(m,f,"v1",{composantsEnBlocs:true})!;
    expect(v).toContain("$INSUNITS\n70\n6");
    expect(relireDxf(v)?.entites.INSERT).toBe(2);
    expect(formesDxf(v)).toEqual(formesDxf(dxfVue(m,f,"v1")!));
    let rapport:RapportBlocsDxf|undefined;
    const coupe=dxfVue(m,f,"v2",{composantsEnBlocs:true,rapportBlocs:r=>{rapport=r;}})!;
    expect(rapport).toEqual({definitions:0,insertions:0,aplaties:2});
    expect(relireDxf(coupe)?.entites.HATCH).toBeGreaterThan(0);
    expect(coupe).toBe(dxfVue(m,f,"v2"));
  });
  it("refuse le regroupement des arêtes classées incompatibles et sépare les styles différents",()=>{
    const s={vue:"v",definition:"d",occurrence:"a",compatible:true};
    const a={index:0,calque:"FADI_VU",a:{x:0,y:0},b:{x:1,y:1},style:[],source:s};
    const b={...a,index:1,style:["6","FADI_TIRETS"],source:{...s,occurrence:"b"}};
    const c={...a,index:2,source:{...s,occurrence:"c",compatible:false}};
    const r=regrouperLignesDxf([a,b,c]);
    expect(r.rapport).toEqual({definitions:2,insertions:2,aplaties:1});
    expect(r.remplacees.has(2)).toBe(false);
  });
});
