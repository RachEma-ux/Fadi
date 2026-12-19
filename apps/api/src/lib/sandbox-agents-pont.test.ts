import { describe,expect,it } from "vitest";
import { creerPontAgents, pngPontValide, reponsePontSchema, type ClePont } from "./sandbox-agents-pont.js";

const png="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/bYQAAAAASUVORK5CYII=";
const base:ClePont={compte:"A",destinataire:"a",planche:"p1",type:"capture",version:2,incarnation:"edition-a"};
const creer=(maintenant=()=>0)=>creerPontAgents(maintenant,()=>{});

describe("F23.2 · pont de vue ponctuel",()=>{
  it("attend le consentement ; résultat unique, ni autre compte, ni autre jeton, ni autre Planche ou version",()=>{
    const p=creer(),d=p.ouvrir(base,"Nom visible à la personne")!;
    expect(p.enAttente("B","p1",2,base.incarnation)).toEqual([]);
    expect(p.enAttente("A","p2",2,base.incarnation)).toEqual([]);
    expect(p.enAttente("A","p1",3,base.incarnation)).toEqual([]);
    expect(p.demande("B",d.id)).toBeNull();
    expect(p.enAttente("A","p1",2,base.incarnation)).toHaveLength(1);
    expect(p.prendre(base,d.id)).toEqual({etat:"attente"});
    expect(p.repondre({...base,destinataire:"b"},d.id,{type:"capture",png})).toBe(false);
    expect(p.repondre(base,d.id,{type:"capture",png})).toBe(true);
    for(const diff of [{destinataire:"b"},{compte:"B"},{version:3},{planche:"p2"},{type:"selection" as const}]){
      expect(p.prendre({...base,...diff},d.id)).toEqual({etat:"indisponible"});
    }
    expect(p.prendre(base,d.id)).toEqual({etat:"pret",reponse:{type:"capture",png}});
    expect(p.prendre(base,d.id)).toEqual({etat:"indisponible"});
  });
  it("refus, révocation et expiration suppriment le résultat utilisable",()=>{
    let t=0;const p=creer(()=>t);
    const a=p.ouvrir(base,"A")!;expect(p.repondre(base,a.id,{type:"refus"})).toBe(true);
    expect(p.prendre(base,a.id)).toEqual({etat:"pret",reponse:{type:"refus"}});
    const b=p.ouvrir(base,"A")!;p.retireJeton("A","a");
    expect(p.prendre(base,b.id)).toEqual({etat:"indisponible"});
    const c=p.ouvrir(base,"A")!;t=c.expiration;expect(p.prendre(base,c.id)).toEqual({etat:"indisponible"});
    expect(p.repondre(base,c.id,{type:"capture",png})).toBe(false);
  });
  it("borne les demandes, coalesce et refuse un corps, image ou type inattendu",()=>{
    expect(pngPontValide(png)).toBe(true);
    expect(pngPontValide(png.replace("AAAAA","BBBBB"))).toBe(false);
    expect(reponsePontSchema.safeParse({type:"capture",png:"x".repeat(240_004)}).success).toBe(false);
    expect(reponsePontSchema.safeParse({type:"selection",ids:Array(201).fill("f1"),chemin:[]}).success).toBe(false);
    const p=creer(),d=p.ouvrir(base,"A")!;
    expect(p.ouvrir(base,"A")?.id).toBe(d.id);
    expect(p.repondre(base,d.id,{type:"selection",ids:[],chemin:[]})).toBe(false);
    for(let n=1;n<=3;n++)expect(p.ouvrir({...base,planche:`p${n+1}`},"A")).not.toBeNull();
    expect(p.ouvrir({...base,planche:"p5"},"A")).toBeNull();
  });
  it("une sélection vide effectivement autorisée reste différente d'une lecture absente",()=>{
    const p=creer(),k={...base,type:"selection" as const};const d=p.ouvrir(k,"A")!;
    expect(p.repondre(k,d.id,{type:"selection",ids:[],chemin:[]})).toBe(true);
    expect(p.prendre(k,d.id)).toEqual({etat:"pret",reponse:{type:"selection",ids:[],chemin:[]}});
  });
  it("version égale, nouvelle incarnation : l'ancien résultat disparaît et la nouvelle demande est distincte",()=>{
    const p=creer(), d=p.ouvrir(base,"A")!;
    expect(p.repondre(base,d.id,{type:"capture",png})).toBe(true);
    p.retirerIncarnation(base.compte,base.planche,base.incarnation);
    const nouvelle={...base,incarnation:"edition-b"};
    expect(p.prendre(nouvelle,d.id)).toEqual({etat:"incarnation_modifiee"});
    expect(p.prendre({...nouvelle,destinataire:"b"},d.id)).toEqual({etat:"indisponible"});
    expect(p.repondre(base,d.id,{type:"capture",png})).toBe(false);
    expect(p.enAttente(base.compte,base.planche,base.version,base.incarnation)).toEqual([]);
    const suivante=p.ouvrir(nouvelle,"A")!;
    expect(suivante.id).not.toBe(d.id);
    expect(p.enAttente(base.compte,base.planche,base.version,nouvelle.incarnation)).toEqual([suivante]);
    expect(p.repondre(nouvelle,suivante.id,{type:"capture",png})).toBe(true);
    expect(p.prendre(nouvelle,suivante.id)).toEqual({etat:"pret",reponse:{type:"capture",png}});
  });

});
