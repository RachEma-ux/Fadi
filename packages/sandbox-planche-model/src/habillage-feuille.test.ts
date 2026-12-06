import { describe, expect, it } from "vitest";
import { creerFeuille, composerFeuille, estFeuille, modifierFeuille, pdfFeuilles, svgFeuille, type LibellesFeuille } from "./feuilles.js";
import { poserHabillageFeuille, retirerHabillageFeuille } from "./edition-habillage-feuille.js";
import { estListeHabillagesFeuille } from "./habillage-feuille.js";
import { dxfFeuille, epaisseurDxf } from "./dxf-feuilles.js";
import { modeleVide } from "./geometrie-libre.js";

const l: LibellesFeuille = { projet:"Projet",phase:"Phase",titre:"Titre",date:"Date",numero:"Numéro",indice:"Indice",echelles:"Échelles",vueDessus:"Dessus" };
const feuille = () => {
  const f=creerFeuille(modeleVide(),{numero:"1",nom:"Papier"});
  if(!f.ok) throw Error(f.erreur);
  return f;
};
describe("F10.C2.2 — plume de l'habillage dans le DXF (constat Codex #749)",()=>{
  it("un segment papier à 0,70 mm sort en LINE avec l'épaisseur 70 portée par l'entité",()=>{
    const f=feuille(), a=poserHabillageFeuille(f.modele,f.id,{genre:"ligne",points:[{x:40,y:40},{x:90,y:40}],plume:.7});
    if(!a.ok) throw Error(a.erreur);
    const dxf=dxfFeuille(composerFeuille(a.modele,a.modele.annotations!.feuilles![f.id]!,l));
    const lignes=dxf.split("\n0\nLINE\n").slice(1).map(e=>e.split("\n0\n")[0]!);
    expect(lignes.some(e=>/\n370\n70\n/.test(`\n${e}\n`)&&/\n10\n40\n/.test(`\n${e}\n`))).toBe(true);
    expect([epaisseurDxf(.7),epaisseurDxf(.25),epaisseurDxf(.05),epaisseurDxf(2)]).toEqual([70,25,5,200]);
  });
});
describe("F10.C2.2 — habillage en mm papier",()=>{
  it("produit texte ISO et polyline dans le calque d’habillage, même sans fenêtre",()=>{
    const f=feuille(), t=poserHabillageFeuille(f.modele,f.id,{genre:"texte",point:{x:60,y:120},texte:"Note papier",hauteur:3.5});
    if(!t.ok) throw Error(t.erreur);
    const a=poserHabillageFeuille(t.modele,f.id,{genre:"polyligne",points:[{x:30,y:130},{x:52,y:140},{x:70,y:140}],plume:.25});
    if(!a.ok) throw Error(a.erreur);
    const vue=a.modele.annotations!.feuilles![f.id]!;
    expect(estFeuille(f.id,JSON.parse(JSON.stringify(vue)))).toBe(true);
    expect(a.modele.racine).toEqual(f.modele.racine);
    const c=composerFeuille(a.modele,vue,l);
    expect(c.fenetres).toHaveLength(0);
    expect(c.primitives).toContainEqual({genre:"texte",x:60,y:120,taille:3.5,texte:"Note papier",calque:"habillage"});
    expect(c.primitives.filter(p=>p.genre==="trait"&&p.epaisseur===.25&&p.calque==="habillage").length).toBeGreaterThanOrEqual(2);
    expect(svgFeuille(c,{calques:true})).toMatch(/font-size="3.5">Note papier</);
    const ancienne = composerFeuille(f.modele, f.modele.annotations!.feuilles![f.id]!, l, true);
    const nouvelle = composerFeuille(a.modele, vue, l, true);
    expect(ancienne.revision?.marques.some(m => m.id === "reperage-feuille")).toBe(false);
    expect(nouvelle.revision?.marques.some(m => m.id === "reperage-feuille")).toBe(true);
    expect(Buffer.from(pdfFeuilles([c],"Papier")).toString("latin1")).toContain("Note papier");
    const retire=retirerHabillageFeuille(a.modele,f.id,"hb1");
    if(!retire.ok)throw Error(retire.erreur);
    expect(retire.modele.annotations?.feuilles?.[f.id]?.habillages?.map(h=>h.id)).toEqual(["hb2"]);
  });
  it("rejette hors cadre, texte non ISO, segment nul et références dupliquées",()=>{
    const f=feuille();
    expect(poserHabillageFeuille(f.modele,f.id,{genre:"texte",point:{x:0,y:120},texte:"Hors cadre",hauteur:3.5})).toMatchObject({ok:false,erreur:"position"});
    const h={id:"hb1",genre:"texte",point:{x:30,y:25},texte:"Note",hauteur:3};
    expect(estListeHabillagesFeuille([h])).toBe(false);
    expect(estListeHabillagesFeuille([{...h,hauteur:3.5},{...h,hauteur:3.5}])).toBe(false);
    expect(poserHabillageFeuille(f.modele,f.id,{genre:"ligne",points:[{x:40,y:40},{x:40,y:40}],plume:.25})).toMatchObject({ok:false,erreur:"position"});
  });
  it("refuse de recadrer un format si un dessin papier serait amputé",()=>{
    const f=feuille();
    const r=poserHabillageFeuille(f.modele,f.id,{genre:"ligne",points:[{x:290,y:125},{x:390,y:150}],plume:.35});
    if(!r.ok) throw Error(r.erreur);
    expect(modifierFeuille(r.modele,f.id,{format:4})).toMatchObject({ok:false,erreur:"position"});
    expect(modifierFeuille(r.modele,f.id,{format:2}).ok).toBe(true);
    expect(r.modele.annotations?.feuilles?.[f.id]?.format).toBe(3);
  });
  it("une variation d’échelle d’une fenêtre et sa suppression ne déplacent pas l’habillage",()=>{
    const f=feuille(), r=poserHabillageFeuille(f.modele,f.id,{genre:"texte",point:{x:60,y:120},texte:"Note papier",hauteur:3.5});
    if(!r.ok) throw Error(r.erreur);
    const natif=r.modele.annotations!.feuilles![f.id]!;
    const w={id:"v1",scene:null,coupe:"aucune" as const,echelle:20,x:20,y:20};
    const attendu=(m: typeof r.modele, feuille: typeof natif)=>composerFeuille(m,feuille,l).primitives.find(p=>p.genre==="texte"&&p.texte==="Note papier");
    expect(attendu(r.modele,{...natif,fenetres:[w]})).toEqual(attendu(r.modele,{...natif,fenetres:[{...w,echelle:50}]}));
    const bascule=modifierFeuille(r.modele,f.id,{sens:"portrait"});
    if(!bascule.ok)throw Error(bascule.erreur);
    expect(attendu(bascule.modele,bascule.modele.annotations!.feuilles![f.id]!)).toEqual(attendu(r.modele,natif));
  });
});
