import { describe, expect, it } from "vitest";
import { lireModelePlanche } from "./delta.js";
import { creerFeuilleDepuisGabarit, lierRoleDocumentaire } from "./edition-gabarits-documentaires.js";
import { ajouterFenetre, composerFeuille, creerFeuille, modifierFenetre, pdfFeuilles, relirePdf, svgFeuille } from "./feuilles.js";
import { ajouterRectangle, modeleVide, modifierAnnotations, pousserTirer } from "./geometrie-libre.js";
import { preparerFacadesC24 } from "./poser-facades-c24.js";
import { v3 } from "./vecteur.js";

const l={projet:"Projet",phase:"Phase",titre:"Titre",date:"Date",numero:"N°",indice:"Indice",echelles:"Échelles",vueDessus:"Dessus"};
function boite(taille=4){
  const m=ajouterRectangle(modeleVide(),v3(0,0,0),v3(taille,0,0),v3(0,3,0)).modele;
  const f=Object.values(m.racine.faces)[0]!;
  return pousserTirer(m,f.id,f.normale.z>0?2:-2).modele;
}
const ok=<T extends {ok:boolean}>(x:T):Extract<T,{ok:true}>=>{if(!x.ok)throw new Error(JSON.stringify(x).slice(0,120));return x as Extract<T,{ok:true}>;};

describe("F10.C2.4 : quatre façades natives, une pose",()=>{
  it("pose 2×2 à la même échelle, conserve les scènes, survit à la sérialisation et imprime les quatre vues",()=>{
    const f=ok(creerFeuille(boite(),{nom:"Quatre façades",numero:"A101"}));
    const original=JSON.stringify(f.modele);
    const r=ok(preparerFacadesC24(f.modele,f.id,100,l));
    expect(r.repere).toBe("axes-du-dessin");
    expect(r.apercu.map(x=>x.titre)).toEqual(["+Y","+X","−Y","−X"]);
    expect(JSON.stringify(f.modele)).toBe(original);
    expect(r.modele.racine).toStrictEqual(f.modele.racine);
    expect(Object.keys(r.modele.annotations?.scenes??{})).toHaveLength(0);
    const m=lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!;
    const feuille=m.annotations!.feuilles![f.id]!;
    expect(feuille.fenetres.map(w=>[w.nature,w.echelle,w.facade?.cadre.centreY])).toEqual(Array(4).fill(["facade",100,1]));
    const c=composerFeuille(m,feuille,l);
    expect(c.fenetres.map(w=>[w.largeur,w.hauteur,w.vide,w.depasse])).toEqual(Array(4).fill([60,40,false,false]));
    expect(c.fenetres[0]?.x).toBe(c.fenetres[2]?.x);
    expect(c.fenetres[0]?.y).toBe(c.fenetres[1]?.y);
    expect(c.fenetres[2]?.y).toBeGreaterThan(c.fenetres[0]!.y+40);
    expect(svgFeuille(c)).toContain("+Y");
    expect(relirePdf(pdfFeuilles([c],"Quatre façades"))?.pages).toHaveLength(1);
    expect(modifierFenetre(m,f.id,feuille.fenetres[0]!.id,{echelle:50})).toEqual({ok:false,erreur:"echelle"});
  });
  it("refuse une feuille déjà habillée au lieu de poser les façades par-dessus (revue de Dot, suivi #749)",()=>{
    const f=ok(creerFeuille(boite(),{nom:"Feuille annotée",numero:"A102"}));
    const note={id:"hb1",genre:"texte",position:{x:60,y:60},texte:"Note"};
    const m=modifierAnnotations(f.modele,a=>{const fe=a.feuilles![f.id]!;a.feuilles={...a.feuilles,[f.id]:{...fe,habillages:[note as never]}};}).modele;
    expect(preparerFacadesC24(m,f.id,100,l)).toEqual({ok:false,erreur:"occupee",modele:m});
    const s=modifierAnnotations(f.modele,a=>{const fe=a.feuilles![f.id]!;a.feuilles={...a.feuilles,[f.id]:{...fe,symboles:[{} as never]}};}).modele;
    expect(preparerFacadesC24(s,f.id,100,l)).toMatchObject({ok:false,erreur:"occupee"});
  });
  it("tourne les axes selon le nord déclaré et ne valide pas une façade en implantation PC2",()=>{
    const m=modifierAnnotations(boite(),a=>{a.reglages={...a.reglages!,emplacement:{latitude:33.5,longitude:-7.6,nord:90}};}).modele;
    const f=ok(creerFeuilleDepuisGabarit(m,"pc2","Implantation témoin",100));
    const r=ok(preparerFacadesC24(f.modele,f.id,100,l));
    expect(r.repere).toBe("nord-declare");
    const w=r.modele.annotations!.feuilles![f.id]!.fenetres[0]!;
    expect(w.facade?.axeVue.x).toBeCloseTo(-1);
    expect(w.facade?.axeVue.y).toBeCloseTo(0);
    expect(lierRoleDocumentaire(r.modele,f.id,"implantation",w.id)).toEqual({ok:false,erreur:"nature"});
  });
  it("refuse l'échelle trop grande, les feuilles occupées et une source vide sans modification",()=>{
    const f=ok(creerFeuille(boite(50),{nom:"Témoin",numero:"A101"}));
    expect(preparerFacadesC24(f.modele,f.id,50,l)).toEqual({ok:false,erreur:"format",modele:f.modele});
    const v=ok(ajouterFenetre(f.modele,f.id,{scene:null,echelle:100,coupe:"aucune",x:20,y:20}));
    expect(preparerFacadesC24(v.modele,f.id,100,l)).toEqual({ok:false,erreur:"occupee",modele:v.modele});
    const vide=ok(creerFeuille(modeleVide(),{nom:"Vide",numero:"A102"}));
    expect(preparerFacadesC24(vide.modele,vide.id,100,l)).toEqual({ok:false,erreur:"vide",modele:vide.modele});
  });
});
