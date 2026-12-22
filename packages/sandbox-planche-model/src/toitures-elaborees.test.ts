import { describe,expect,it } from "vitest";
import { appliquerDeltaPlanche,differencePlanche } from "./delta.js";
import { baliserOccurrences,contexte,estSolide,masquerEntites,modeleVide,modifierAnnotations,verrouillerOccurrences,volume } from "./geometrie-libre.js";
import { altitudeEgout,altitudeFaitage,apercuLucarne,apercuToiture,estToiture,modifierToiture,oublierToiture,panToitureAuPoint,poserLucarne,poserToiture, surfaceRampante, TYPES_LUCARNE } from "./toitures.js";
import type { SaisieLucarne,TypeToiture } from "./toitures.js";
import { modifierBalise } from "./balises-l4.js";
import { poserMurs, mursLiesToiture } from "./murs.js";
import { apercuPanneaux,panAuPoint } from "./panneaux-solaires.js";
import { v3 } from "./vecteur.js";

const rect=[v3(0,0,5),v3(10,0,5),v3(10,8,5),v3(0,8,5)];
const options={type:"deux-pans" as TypeToiture,pente:Math.atan(.5)*180/Math.PI,epaisseur:.3,decalage:0};
const exiger=<T extends {ok:boolean}>(r:T):Extract<T,{ok:true}>=>{
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T,{ok:true}>;
};
const l={type:"jacobine",pan:0,centre:{x:4,y:2},largeur:2,profondeur:2,hauteur:2} satisfies SaisieLucarne;
const original=()=>exiger(poserToiture(modeleVide(),rect,options,null));

describe("F07.8a · plans, débords et mesures",()=>{
  it.each([["monopente",1,9.55],["deux-pans",2,7.3],["quatre-pans",4,7.3]] as const)("prisme incliné %s, base et pente intactes hors de l'assise",(type,n,haut)=>{
    const p={...options,type,debord:.5};
    const a=exiger(apercuToiture(rect,p,null,0));
    expect(a.faces).toHaveLength(n);
    const r=exiger(poserToiture(modeleVide(),rect,p,null,0));
    const t=r.modele.annotations!.toitures![r.id]!;
    expect(altitudeEgout(t)).toBeCloseTo(4.75,10);
    expect(altitudeFaitage(t)).toBeCloseTo(haut,10);
    expect(a.altitudeFaitage).toBeCloseTo(haut,10);
    expect(t.contour).toEqual(rect);
    expect(estSolide(r.modele,t.occurrence)).toBe(true);
    expect(volume(r.modele,t.occurrence)).toBeCloseTo(11*9*.3,8);
  });
  it("rectangle tourné avec côté court imposé, ordre renversé et pyramide carrée",()=>{
    const angle=.37, M=(x:number,y:number)=>v3(300+x*Math.cos(angle)-y*Math.sin(angle),100+y*Math.cos(angle)+x*Math.sin(angle),5);
    for (const c of [[M(0,0),M(10,0),M(10,8),M(0,8)],[M(0,0),M(0,8),M(8,8),M(8,0)]]) {
      const t=exiger(poserToiture(modeleVide(),c,{...options,type:"quatre-pans",debord:.2},null,1));
      const a=t.modele.annotations!.toitures![t.id]!;
      expect(estSolide(t.modele,a.occurrence)).toBe(true);
      expect(altitudeEgout(a)).toBeCloseTo(4.9,9);
    }
  });
  it("refuse forme non rectangulaire et débord invalide sans modification",()=>{
    const init=modeleVide();
    expect(poserToiture(init,rect.slice(0,3),{...options,type:"quatre-pans"},null)).toEqual({ok:false,erreur:"rectangle"});
    expect(poserToiture(init,rect,{...options,debord:-1},null)).toEqual({ok:false,erreur:"debord"});
  });
  it("pose et recalculent le pignon à l’identique d’identité et refusent tout le lot si une source manque",()=>{
    const w=exiger(poserMurs(modeleVide(),[[v3(.3,1,0),v3(.3,7,0)]],{reference:"axe",epaisseur:.2,hauteur:4}));
    const id=w.ids[0]!, o=w.modele.annotations!.murs![id]!.occurrence;
    const r=exiger(poserToiture(w.modele,rect,{...options,murs:[id]},null,0));
    expect(mursLiesToiture(r.modele,r.id)).toEqual([id]);
    const sommet=(m:typeof r.modele)=>Math.max(...Object.values(contexte(m,o).sommets).map(s=>s.position.z));
    expect(sommet(w.modele)).toBeCloseTo(4,8);
    expect(sommet(r.modele)).toBeCloseTo(7,8);
    const v=exiger(modifierToiture(r.modele,r.id,{pente:45}));
    expect(v.id).toBe(r.id);
    expect(v.modele.annotations!.murs![id]!.occurrence).toBe(o);
    expect(sommet(v.modele)).toBeCloseTo(9,8);
    expect(poserLucarne(v.modele,v.id,{...l,centre:{x:.35,y:2},largeur:.3})).toEqual({ok:false,erreur:"mur-sous-toiture"});
    const oublie=oublierToiture(v.modele,v.id);
    expect(oublie.annotations?.toitures?.[v.id]).toBeUndefined();
    expect(mursLiesToiture(oublie,v.id)).toEqual([]);
    expect(sommet(oublie)).toBeCloseTo(4,8);
    expect(poserToiture(w.modele,rect,{...options,murs:[id,"w404"]},null,0)).toEqual({ok:false,erreur:"mur-absent"});
    expect(sommet(w.modele)).toBeCloseTo(4,8);
  });

  it("refuse la pente avant de toucher un pignon dont seule la balise est verrouillée",()=>{
    const w=exiger(poserMurs(modeleVide(),[[v3(.3,1,0),v3(.3,7,0)]],{reference:"axe",epaisseur:.2,hauteur:4}));
    const id=w.ids[0]!, o=w.modele.annotations!.murs![id]!.occurrence;
    const r=exiger(poserToiture(w.modele,rect,{...options,murs:[id]},null,0));
    const balise=modifierAnnotations(r.modele,(a,nouvelId)=>{
      const id=nouvelId("b");
      a.balises[id]={id,nom:"Pignon protégé",couleur:"#ddaa00",visible:true};
      return id;
    });
    const attribue=baliserOccurrences(balise.modele,[o],balise.extra).modele;
    const verrou=modifierBalise(attribue,balise.extra,{verrouillee:true}).modele;
    expect(verrou.racine.occurrences[o]?.verrouille).not.toBe(true);
    const sommet=(m:typeof r.modele)=>Math.max(...Object.values(contexte(m,o).sommets).map(s=>s.position.z));
    expect(sommet(verrou)).toBeCloseTo(7,8);
    const empreinte=JSON.stringify(verrou);
    const resultat=modifierToiture(verrou,r.id,{pente:45});
    expect(resultat).toEqual({ok:false,erreur:"mur-verrouille"});
    expect(modifierToiture(verrou,r.id,{pente:0})).toEqual({ok:false,erreur:"mur-verrouille"});
    const engage=resultat.ok?resultat.modele:verrou;
    expect(engage).toBe(verrou);
    expect(differencePlanche(verrou,engage)).toBeNull();
    expect(JSON.stringify(engage)).toBe(empreinte);
    expect(sommet(engage)).toBeCloseTo(7,8);
    const deverrou=modifierBalise(verrou,balise.extra,{verrouillee:false}).modele;
    expect(sommet(exiger(modifierToiture(deverrou,r.id,{pente:45})).modele)).toBeCloseTo(9,8);
  });

});

describe("F07.8b · percement et ouvrage natifs",()=>{
  it.each(TYPES_LUCARNE)("%s : traverse vraiment, sans face de bouchon dans la lucarne",(type)=>{
    const a=original(), pose={...l,type};
    const avant=a.modele.annotations!.toitures![a.id]!;
    const apercu=exiger(apercuLucarne(a.modele,a.id,pose));
    expect(apercu.ouverture).toHaveLength(4);
    expect(apercu.faces).toHaveLength(type==="jacobine"?6:5);
    const r=exiger(poserLucarne(a.modele,a.id,pose));
    expect(r.id).toBe(a.id);
    expect(a.modele.annotations!.toitures![a.id]).toBe(avant);
    const t=r.modele.annotations!.toitures![r.id]!;
    const toit=contexte(r.modele,t.occurrence);
    expect(estSolide(r.modele,t.occurrence)).toBe(true);
    expect(volume(r.modele,t.occurrence)).toBeCloseTo(22.8,8);
    expect(Object.values(toit.faces).filter(f=>f.trous.length===1)).toHaveLength(2);
    const c=t.lucarnes![0]!;
    expect(Object.keys(contexte(r.modele,c.occurrence).faces)).toHaveLength(type==="jacobine"?6:5);
    expect(panToitureAuPoint(r.modele,v3(4,2,6.3))).toBeNull();
    expect(panToitureAuPoint(r.modele,v3(2,2,6.3))).toEqual({toiture:t.id,pan:0});
    const surface=surfaceRampante(t)!;
    expect(surface).toBeCloseTo(76*Math.sqrt(1.25),8);
    const delta=differencePlanche(a.modele,r.modele);
    if (!delta) throw new Error("Le percement ne produit aucun delta de document.");
    const relu=appliquerDeltaPlanche(a.modele,delta);
    expect(relu.annotations!.toitures![r.id]).toEqual(t);
    expect(contexte(relu,t.occurrence)).toEqual(toit);
  });
  it("reconstruit sans perdre l'ouverture si la pente change, ou refuse sans effacer",()=>{
    const p=original(), r=exiger(poserLucarne(p.modele,p.id,l));
    const t=r.modele.annotations!.toitures![r.id]!;
    const v=exiger(modifierToiture(r.modele,r.id,{pente:32})).modele;
    const tv=v.annotations!.toitures![r.id]!;
    expect(tv.lucarnes?.[0]?.centre).toEqual(l.centre);
    expect(volume(v,tv.occurrence)).toBeCloseTo(22.8,8);
    expect(v.racine.occurrences[t.lucarnes![0]!.occurrence]).toBeUndefined();
    expect(modifierToiture(r.modele,r.id,{type:"plate"})).toEqual({ok:false,erreur:"pan"});
    const verrouille=verrouillerOccurrences(r.modele,[t.lucarnes![0]!.occurrence],true).modele;
    expect(modifierToiture(verrouille,r.id,{pente:35})).toEqual({ok:false,erreur:"construction"});
  });
  it("refuse le chevauchement, l'arêtier, le pan absent et la saisie forgée",()=>{
    const p=original(),r=exiger(poserLucarne(p.modele,p.id,l));
    const t=r.modele.annotations!.toitures![r.id]!;
    expect(poserLucarne(r.modele,r.id,l)).toEqual({ok:false,erreur:"lucarne"});
    expect(poserLucarne(r.modele,r.id,{...l,centre:{x:8,y:4}})).toEqual({ok:false,erreur:"pan"});
    expect(poserLucarne(r.modele,r.id,{...l,pan:3})).toEqual({ok:false,erreur:"pan"});
    expect(poserLucarne(r.modele,r.id,{...l,largeur:NaN})).toEqual({ok:false,erreur:"lucarne"});
    expect(estToiture(t.id,{...t,lucarnes:[...t.lucarnes!,t.lucarnes![0]!]})).toBe(false);
    expect(estToiture(t.id,{...t,debord:Infinity})).toBe(false);
    expect(estToiture(t.id,{...t,lucarnes:[{...t.lucarnes![0],pan:3}]})).toBe(false);
  });
  it("F21 : même une lucarne masquée ne rend pas son trou disponible aux panneaux",()=>{
    const p=original(), r=exiger(poserLucarne(p.modele,p.id,l));
    const t=r.modele.annotations!.toitures![r.id]!;
    const m=masquerEntites(r.modele,[t.lucarnes![0]!.occurrence]).modele;
    expect(panAuPoint(m,v3(4,2,6.3))).toBeNull();
    const a=apercuPanneaux(m,{toiture:r.id,pan:0,largeur:1,longueur:1,orientation:"portrait",marge:.1,joint:0,recul:0,fixations:2,inclinaison:null});
    if (typeof a==="string") throw new Error(a);
    expect(a.panneaux.length).toBeGreaterThan(0);
    expect(a.retires.length).toBeGreaterThan(0);
    expect(a.obstacles).toHaveLength(0); // ce sont bien les jouées, pas une boîte de lucarne visible
    for (const coins of a.panneaux) {
      const [x,y]=[Math.min(...coins.map(p=>p.x)),Math.min(...coins.map(p=>p.y))];
      const [X,Y]=[Math.max(...coins.map(p=>p.x)),Math.max(...coins.map(p=>p.y))];
      expect(x>=5-1e-8||X<=3+1e-8||y>=3-1e-8||Y<=1+1e-8).toBe(true);
    }
  });

  it("clic sur deux toitures rapprochées : retient le pan dont la distance en Z est la plus faible",()=>{
    const a=original(), b=exiger(poserToiture(a.modele,rect,{...options,decalage:.025},null,0));
    expect(panToitureAuPoint(b.modele,v3(3,2,6.325))).toEqual({toiture:b.id,pan:0});
  });

});
