import {describe,expect,it} from "vitest";
import type {PlanDeCoupe} from "./annotations.js";
import {diagnostiquerContoursC24} from "./diagnostic-contours-c24.js";
import {ajouterRectangle,modeleVide,modifierAnnotations,pousserTirer} from "./geometrie-libre.js";
import {materialiserFacesCoupe} from "./faces-coupe-liees.js";
import {v3} from "./vecteur.js";

const plan:PlanDeCoupe={id:"p1",origine:v3(0,0,1),normale:v3(0,0,1),u:v3(1,0,0),w:v3(0,1,0),
  demiU:3,demiW:3,actif:true,inverse:false,nom:"Coupe"};
const initial=ajouterRectangle(modeleVide(),v3(0,0,0),v3(3,0,0),v3(0,0,3)).modele;
const m=modifierAnnotations(initial,a=>{a.plansDeCoupe[plan.id]=plan;}).modele;
describe("F10.C2.4 : repérer une section ouverte sans écriture",()=>{
  it("retrouve les deux extrémités réelles de la chaîne refusée par F10.3",()=>{
    const original=JSON.stringify(m);
    const r=diagnostiquerContoursC24(m,plan.id);
    expect(r?.total).toBe(1);
    const e=r!.extremites[0]!;
    expect([e.debut,e.fin].sort((a,b)=>a.x-b.x)).toEqual([v3(0,0,1),v3(3,0,1)]);
    expect(materialiserFacesCoupe(m,plan.id,"creer")).toEqual({ok:false,erreur:"section-ouverte",modele:m});
    expect(JSON.stringify(m)).toBe(original);
  });
  it("préserve la dernière génération et son identité si l'actualisation rencontre une chaîne ouverte",()=>{
    const stock=ajouterRectangle(modeleVide(),v3(0,0,0),v3(4,0,0),v3(0,3,0)).modele;
    const face=Object.values(stock.racine.faces)[0]!;
    const bloc=pousserTirer(stock,face.id,face.normale.z>0?2:-2).modele;
    const panneau=ajouterRectangle(bloc,v3(8,0,2.5),v3(11,0,2.5),v3(8,0,5)).modele;
    const source=modifierAnnotations(panneau,a=>{a.plansDeCoupe[plan.id]=plan;}).modele;
    const g=materialiserFacesCoupe(source,plan.id,"creer");
    if(!g.ok)throw new Error(g.erreur);
    const ouverte=modifierAnnotations(g.modele,a=>{a.plansDeCoupe[plan.id]={...plan,origine:v3(0,0,3)};}).modele;
    const refus=materialiserFacesCoupe(ouverte,plan.id,"actualiser");
    expect(refus).toEqual({ok:false,erreur:"section-ouverte",modele:ouverte});
    expect(diagnostiquerContoursC24(ouverte,plan.id)?.total).toBe(1);
    expect(refus.modele.racine.occurrences[g.occurrence]).toStrictEqual(g.modele.racine.occurrences[g.occurrence]);
    const fermee=modifierAnnotations(refus.modele,a=>{a.plansDeCoupe[plan.id]=plan;}).modele;
    const miseAJour=materialiserFacesCoupe(fermee,plan.id,"actualiser");
    expect(diagnostiquerContoursC24(fermee,plan.id)?.total).toBe(0);
    expect(miseAJour.ok && miseAJour.occurrence).toBe(g.occurrence);
  });
  it("ne marque plus d'extrémité quand la géométrie est fermée et distingue le plan absent",()=>{
    const f=Object.values(m.racine.faces)[0]!;
    const ferme=pousserTirer(m,f.id,2).modele;
    expect(diagnostiquerContoursC24(ferme,plan.id)).toEqual({planId:plan.id,total:0,extremites:[]});
    expect(materialiserFacesCoupe(ferme,plan.id,"creer").ok).toBe(true);
    expect(diagnostiquerContoursC24(m,"absent")).toBeNull();
  });
});
