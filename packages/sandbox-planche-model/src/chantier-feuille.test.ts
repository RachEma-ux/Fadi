import { describe, expect, it } from "vitest";
import { ajouterFenetre, composerFeuille, creerFeuille, modifierFenetre, modifierFeuille, pdfFeuilles, relirePdf, supprimerFenetre, svgFeuille } from "./feuilles.js";
import { ajouterRectangle, baliserEntites, baliserOccurrences, grouper, masquerEntites, modeleVide, modifierAnnotations, peindreFaces, pousserTirer, type Modele } from "./geometrie-libre.js";
import { ajouterMotifs, associerMotif, familleSimple } from "./plan-vectoriel.js";
import { ajouterScenes, capturerEtatScene, modifierBalise } from "./balises-l4.js";
import { lireModelePlanche } from "./delta.js";
import { creerReserve, leverReserve, supprimerReserve } from "./reserves.js";
import { composerReperesChantier, pagesProcesVerbal } from "./chantier-feuille-rendu.js";
import { estChantierFeuille } from "./chantier-feuille.js";
import { modifierChantierFeuille } from "./edition-chantier-feuille.js";
import { comparerDocumentsVariantes, preparerComparaisonDocumentaire, rendreComparaisonDocumentaire } from "./comparaison-documentaire.js";
import { activerVariante, creerVariante, suivreVariante } from "./variantes.js";

const L={projet:"Projet",phase:"Phase",titre:"Titre",date:"Date",numero:"N°",indice:"Indice",echelles:"Échelles",vueDessus:"Dessus"};
const v=(x:number,y:number,z=0)=>({x,y,z});
const ok=<T extends {ok:boolean}>(r:T):Extract<T,{ok:true}>=>{
  if(!r.ok)throw new Error(JSON.stringify(r));
  return r as Extract<T,{ok:true}>;
};
const photo="data:image/jpeg;base64,AAAB";
function fixture(){
  const sol=ajouterRectangle(modeleVide(),v(0,0),v(4,0),v(0,3)).modele;
  const r=ok(creerReserve(sol,{point:v(1,1),objet:null,aujourdhui:"2026-12-06",lot:"Gros œuvre",description:"Contrôler le seuil.",photo}));
  const f=ok(creerFeuille(r.modele,{numero:"D8",nom:"Plan"}));
  const w=ok(ajouterFenetre(f.modele,f.id,{scene:null,coupe:"aucune",echelle:100,x:40,y:30}));
  const li=ok(modifierChantierFeuille(w.modele,f.id,{type:"lier",reserve:r.id,fenetre:w.id}));
  const fi=ok(modifierFeuille(li.modele,f.id,{indice:"A"}));
  return {m:fi.modele,f:f.id,w:w.id,r:r.id,s:Object.keys(sol.racine.sommets)[0]!};
}
const feuille=(m:Modele,id:string)=>m.annotations!.feuilles![id]!;
const page=(m:Modele,id:string)=>composerFeuille(m,feuille(m,id),L);

describe("C2 D8 · repères, revue et PV",()=>{
  it("suit le repère de fenêtre sans dupliquer la photo privée dans la feuille",()=>{
    const {m,f,w,r}=fixture();
    const rep=page(m,f).reperesChantier![0]!;
    expect(rep).toMatchObject({id:r,genre:"reserve",fenetre:w,point:{x:50,y:50}});
    expect(JSON.stringify(feuille(m,f))).not.toContain(photo);
    expect(svgFeuille(page(m,f))).not.toContain(photo);
    const b=ok(modifierFenetre(m,f,w,{x:45,y:38}));
    expect(page(b.modele,f).reperesChantier![0]?.point).toEqual({x:55,y:58});
    expect(b.modele.annotations!.reserves![r]!.photo).toBe(photo);
  });
  it("ne transfère pas un repère vers une fenêtre suivante ni une autre réserve",()=>{
    const {m,f,w,r}=fixture();
    const a=ok(supprimerFenetre(m,f,w));
    const b=ok(ajouterFenetre(a.modele,f,{scene:null,coupe:"aucune",echelle:100,x:40,y:30}));
    expect(b.id).not.toBe(w);
    expect(feuille(b.modele,f).chantier?.epingles).toEqual([{reserve:r,fenetre:w}]);
    expect(page(b.modele,f).reperesChantier).toBeUndefined();
    const c=ok(supprimerReserve(m,r));
    expect(page(c.modele,f).reperesChantier?.[0]?.point).toBeNull();
    expect(feuille(c.modele,f).chantier?.epingles).toHaveLength(1);
  });
  it("une remarque conserve son repère et son indice, distincte de la réserve",()=>{
    const {m,f,w,r,s}=fixture();
    const a=ok(modifierChantierFeuille(m,f,{type:"remarque",fenetre:w,sommet:s,texte:"Vérifier la cote."}));
    const b=ok(leverReserve(a.modele,r,"2026-12-07"));
    const c=ok(modifierFeuille(b.modele,f,{indice:"B"}));
    const lu=lireModelePlanche(JSON.parse(JSON.stringify(c.modele)))!;
    expect(feuille(lu,f).chantier?.remarques).toMatchObject([{texte:"Vérifier la cote.",indice:"A",sommet:s}]);
    expect(page(lu,f).reperesChantier?.find(r=>r.genre==="remarque")?.point).toBeTruthy();
    expect(estChantierFeuille({...feuille(lu,f).chantier,pv:["q9"]})).toBe(false);
  });
  it("émet le PV natif paginé, avec états distincts par indice et refus si la source disparaît",()=>{
    const {m,f,r}=fixture();
    const a=ok(modifierChantierFeuille(m,f,{type:"pv",reserves:[r]}));
    const p1=page(a.modele,f);
    const pa=pagesProcesVerbal(a.modele,feuille(a.modele,f),p1);
    expect(pa.ok).toBe(true); if(!pa.ok) return;
    const pdfA=pdfFeuilles([p1,...pa.pages],"D8 A");
    expect(relirePdf(pdfA)).toMatchObject({sansAjustement:true,pages:[{}, {largeur:210,hauteur:297}]});
    const b=ok(leverReserve(a.modele,r,"2026-12-07"));
    const pb=pagesProcesVerbal(b.modele,feuille(b.modele,f),page(b.modele,f));
    if(!pb.ok)throw new Error("PV B");
    expect(pa.pages[0]?.primitives.some(p=>p.genre==="texte"&&p.texte.includes("Ouverte"))).toBe(true);
    expect(pb.pages[0]?.primitives.some(p=>p.genre==="texte"&&p.texte.includes("Levée"))).toBe(true);
    expect(JSON.stringify(pa.pages)).not.toContain(photo);
    const abs=ok(supprimerReserve(a.modele,r));
    expect(pagesProcesVerbal(abs.modele,feuille(abs.modele,f),page(abs.modele,f))).toEqual({ok:false});
  });
});
describe("C2 D8 · comparaison documentaire locale",()=>{
  it("compare deux plans avec la même échelle et le même cadrage sans changer la variante active",()=>{
    const {m,f,w}=fixture();
    const a=ok(creerVariante(m,"B"));
    const ajout=ajouterRectangle(a.modele,v(7,2),v(2,0),v(0,4)).modele;
    const variant=suivreVariante(a.modele,ajout);
    const avant=JSON.stringify(variant);
    const s={type:"plan",feuilleId:f,fenetre:w,zoom:1} as const;
    const r=comparerDocumentsVariantes(variant,null,a.id,s,{...s,zoom:2},true);
    expect(r[0]?.echelle).toBe(100);expect(r[0]?.cadre).toEqual(r[1]?.cadre);
    expect(r[0]?.svg).not.toEqual(r[1]?.svg);
    expect(JSON.stringify(variant)).toBe(avant);
    const e=comparerDocumentsVariantes(variant,null,a.id,s,{...s,fenetre:"v130"},false);
    expect(e[0]).not.toBeNull();expect(e[1]).toBeNull();
  });
  it("emploie une orientation native et refuse une scène perdue d’un seul côté en mode indépendant",()=>{
    const {m}=fixture();
    const a=ok(creerVariante(m,"B"));
    const p={type:"vue",scene:null,angle:40,zoom:1} as const;
    const r=comparerDocumentsVariantes(a.modele,null,a.id,p,{...p,scene:"sPerdue",angle:90},true);
    expect(r[0]?.cadre).toEqual(r[1]?.cadre);
    expect(r[0]?.svg).toContain("<line");
    const desync=comparerDocumentsVariantes(a.modele,null,a.id,p,{...p,scene:"sPerdue"},false);
    expect(desync[0]).not.toBeNull();expect(desync[1]).toBeNull();
  });
});

it("applique plusieurs zooms à la même projection de comparaison sans la modifier",()=>{
  const {m,f,w}=fixture();
  const a=ok(creerVariante(m,"B"));
  const s={type:"plan",feuilleId:f,fenetre:w,zoom:1} as const;
  const projections=preparerComparaisonDocumentaire(a.modele,null,a.id,s,s,true);
  const avant=JSON.stringify(projections);
  const le1=rendreComparaisonDocumentaire(projections,1,1,true);
  const le2=rendreComparaisonDocumentaire(projections,2,1,true);
  expect(le1[0]?.svg).not.toBe(le2[0]?.svg);
  expect(le2[0]?.cadre).toEqual(le2[1]?.cadre);
  expect(le1[0]?.echelle).toBe(le2[0]?.echelle);
  expect(JSON.stringify(projections)).toBe(avant);
});

describe("C2 D8 · visibilité de la fenêtre (relecture Codex #737)",()=>{
  /** Rectangle groupé en un objet balisé « Mobilier » (caché au-delà du 1:50 selon le test) et un rectangle libre ; fenêtre au 1:100. */
  function balise(){
    const sol=ajouterRectangle(modeleVide(),v(0,0),v(4,0),v(0,3));
    const g=grouper(sol.modele,[...Object.keys(sol.modele.racine.faces),...Object.keys(sol.modele.racine.aretes)]);
    let b="";
    // Un second rectangle, sans balise, garde la fenêtre non vide quand l'objet balisé est caché.
    const autre=ajouterRectangle(g.modele,v(5,0),v(1,0),v(0,1)).modele;
    const ann=modifierAnnotations(autre,(a,id)=>{b=id("b");a.balises[b]={id:b,nom:"Mobilier",couleur:"#808080",visible:true};}).modele;
    const m0=baliserOccurrences(ann,[g.occurrence],b).modele;
    const r=ok(creerReserve(m0,{point:v(1,1),objet:g.occurrence,aujourdhui:"2026-12-06",lot:"Gros œuvre",description:"Contrôler le seuil.",photo}));
    const f=ok(creerFeuille(r.modele,{numero:"D8",nom:"Plan"}));
    const w=ok(ajouterFenetre(f.modele,f.id,{scene:null,coupe:"aucune",echelle:100,x:40,y:30}));
    const li=ok(modifierChantierFeuille(w.modele,f.id,{type:"lier",reserve:r.id,fenetre:w.id}));
    return {m:li.modele,f:f.id,w:w.id,r:r.id,b};
  }
  it("le repère d'une réserve suit sa source cachée par l'échelle : ni marque ni PV",()=>{
    const {m,f,r,b}=balise();
    expect(page(m,f).reperesChantier?.[0]?.point).not.toBeNull();
    const c=modifierBalise(m,b,{echelleMax:50}).modele;
    expect(page(c,f).reperesChantier?.[0]?.point).toBeNull();
    const pv=ok(modifierChantierFeuille(c,f,{type:"pv",reserves:[r]}));
    expect(pagesProcesVerbal(pv.modele,feuille(pv.modele,f),page(pv.modele,f))).toEqual({ok:false});
  });
  it("la comparaison applique les balises cachées par la fenêtre ou par l'échelle",()=>{
    const {m,f,w,b}=balise();
    const a=ok(creerVariante(m,"B"));
    const s={type:"plan",feuilleId:f,fenetre:w,zoom:1} as const;
    expect(comparerDocumentsVariantes(a.modele,null,a.id,s,s,true)[0]).not.toBeNull();
    const traits=(x:Modele)=>(comparerDocumentsVariantes(x,null,a.id,s,s,true)[0]?.svg.match(/<line/g)??[]).length;
    const tous=traits(a.modele);
    expect(tous).toBeGreaterThan(4);
    expect(traits(modifierBalise(a.modele,b,{echelleMax:50}).modele)).toBe(4);
    expect(traits(ok(modifierFenetre(a.modele,f,w,{remplacements:{cachees:[b]}})).modele)).toBe(4);
  });
});

it("la comparaison applique le seuil de détail de la fenêtre (relecture Codex #737)",()=>{
  const {m,f,w}=fixture();
  const petit=ajouterRectangle(m,v(2,2),v(0.01,0),v(0,0.01)).modele;
  const a=ok(creerVariante(petit,"B"));
  const s={type:"plan",feuilleId:f,fenetre:w,zoom:1} as const;
  const traits=(x:Modele)=>(comparerDocumentsVariantes(x,null,a.id,s,s,true)[0]?.svg.match(/<line/g)??[]).length;
  expect(traits(a.modele)).toBe(8);
  const seuil=ok(modifierFenetre(a.modele,f,w,{detailOmis:0.5})).modele;
  expect(traits(seuil)).toBe(4);
});

describe("C2 D8 · repères selon la visibilité dessinée (relecture Codex #740)",()=>{
  it("un objet masqué après l'enregistrement de la scène n'a plus de repère ni de PV",()=>{
    const sol=ajouterRectangle(modeleVide(),v(0,0),v(4,0),v(0,3));
    const g=grouper(sol.modele,[...Object.keys(sol.modele.racine.faces),...Object.keys(sol.modele.racine.aretes)]);
    // Un grand cadre libre garde la fenêtre et son cadrage quand l'objet est masqué.
    const autre=ajouterRectangle(g.modele,v(-1,-1,-1),v(7,0,0),v(0,6,0)).modele;
    const sc=ajouterScenes(autre,[{nom:"Dessus",position:v(2,1.5,10),cible:v(2,1.5,0),champDeVision:35,projection:"parallele",etat:capturerEtatScene(autre)}]);
    const r=ok(creerReserve(sc.modele,{point:v(1,1),objet:g.occurrence,aujourdhui:"2026-12-06",lot:"Gros œuvre",description:"Seuil.",photo}));
    const f=ok(creerFeuille(r.modele,{numero:"D8",nom:"Plan"}));
    const w=ok(ajouterFenetre(f.modele,f.id,{scene:sc.extra[0]!,coupe:"aucune",echelle:100,x:40,y:30}));
    const li=ok(modifierChantierFeuille(w.modele,f.id,{type:"lier",reserve:r.id,fenetre:w.id}));
    expect(page(li.modele,f.id).reperesChantier?.[0]?.point).not.toBeNull();
    const masque=masquerEntites(li.modele,[g.occurrence]).modele;
    expect(page(masque,f.id).reperesChantier?.[0]?.point).toBeNull();
    const pv=ok(modifierChantierFeuille(masque,f.id,{type:"pv",reserves:[r.id]}));
    expect(pagesProcesVerbal(pv.modele,feuille(pv.modele,f.id),page(pv.modele,f.id))).toEqual({ok:false});
  });
  it("une remarque posée sur la géométrie d'une variante disparaît quand la base est affichée",()=>{
    const grand=ajouterRectangle(modeleVide(),v(0,0),v(8,0),v(0,6)).modele;
    const vb=ok(creerVariante(grand,"B"));
    const petit=suivreVariante(vb.modele,ajouterRectangle(vb.modele,v(2,2),v(1,0),v(0,1)).modele);
    const s=Object.keys(petit.racine.sommets).find(id=>!grand.racine.sommets[id])!;
    const f=ok(creerFeuille(petit,{numero:"D8",nom:"Plan"}));
    const w=ok(ajouterFenetre(f.modele,f.id,{scene:null,coupe:"aucune",echelle:100,x:40,y:30}));
    const rq=ok(modifierFeuille(w.modele,f.id,{indice:"A"}));
    const a=ok(modifierChantierFeuille(rq.modele,f.id,{type:"remarque",fenetre:w.id,sommet:s,texte:"Vérifier."}));
    expect(page(a.modele,f.id).reperesChantier?.find(x=>x.genre==="remarque")?.point).toBeTruthy();
    const base=ok(activerVariante(a.modele,null)).modele;
    expect(page(base,f.id).reperesChantier?.find(x=>x.genre==="remarque")?.point).toBeNull();
  });
});

it("la comparaison suit le mode de poché de la fenêtre : natif hachuré, gris en aplat, aucun sans poche (revue de Dot #740)",()=>{
  const sol=ajouterRectangle(modeleVide(),v(0,0),v(4,0),v(0,3)).modele;
  const f0=Object.keys(sol.racine.faces)[0]!;
  const boite=pousserTirer(sol,f0,sol.racine.faces[f0]!.normale.z>0?2:-2).modele;
  let matiere="";
  const peint0=modifierAnnotations(boite,(a,id)=>{matiere=id("m");a.materiaux[matiere]={id:matiere,nom:"Béton",couleur:"#808080"};}).modele;
  const peint=peindreFaces(peint0,Object.keys(peint0.racine.faces),matiere).modele;
  const mo=ajouterMotifs(peint,[{nom:"Béton",familles:[familleSimple(45,3)],source:{genre:"saisie"}}]);if(!mo.ok)throw new Error("motif");
  const as=associerMotif(mo.modele,matiere,mo.ids[0]!);if(!as.ok)throw new Error("association");
  const coupe=modifierAnnotations(as.modele,(a)=>{a.plansDeCoupe["c1"]={id:"c1",origine:v(0,0,1),normale:v(0,0,1),u:v(1,0,0),w:v(0,1,0),demiU:3,demiW:3,actif:true,inverse:false,nom:"Coupe 1"};}).modele;
  const f=ok(creerFeuille(coupe,{numero:"D8",nom:"Plan"}));
  const w=ok(ajouterFenetre(f.modele,f.id,{scene:null,coupe:"c1",echelle:50,x:40,y:30}));
  const a=ok(creerVariante(w.modele,"B"));
  const s={type:"plan",feuilleId:f.id,fenetre:w.id,zoom:1} as const;
  const svg=(x:Modele,zoom=1)=>{const p=preparerComparaisonDocumentaire(x,null,a.id,s,s,true);return rendreComparaisonDocumentaire(p,zoom,1,true)[0]?.svg??"";};
  const mode=(poche:"gris"|"aucun")=>ok(modifierFenetre(a.modele,f.id,w.id,{remplacements:{poche}})).modele;
  expect(svg(a.modele)).toContain("url(#");
  expect(svg(mode("gris"))).not.toContain("url(#");
  expect(svg(mode("gris"),2)).not.toContain("url(#");
  expect(svg(mode("gris"))).toMatch(/<path[^>]*fill=/);
  expect(svg(mode("aucun"))).not.toContain("url(#");
});

describe("C2 D8 · relecture Codex #740 (2)",()=>{
  it("la comparaison d'un plan garde en tirets les lignes cachées que la feuille dessine",()=>{
    const dalle=ajouterRectangle(modeleVide(),v(0,0,2),v(8,0,0),v(0,6,0)).modele;
    const dessous=ajouterRectangle(dalle,v(2,2,0),v(1,0,0),v(0,1,0)).modele;
    const f=ok(creerFeuille(dessous,{numero:"D8",nom:"Plan"}));
    const w=ok(ajouterFenetre(f.modele,f.id,{scene:null,coupe:"aucune",echelle:100,x:40,y:30}));
    const a=ok(creerVariante(w.modele,"B"));
    const s={type:"plan",feuilleId:f.id,fenetre:w.id,zoom:1} as const;
    expect(composerFeuille(a.modele,feuille(a.modele,f.id),L).primitives.some(q=>q.genre==="trait"&&q.classe==="cache")).toBe(true);
    expect(comparerDocumentsVariantes(a.modele,null,a.id,s,s,true)[0]?.svg).toContain("stroke-dasharray");
  });
  it("une remarque dont les arêtes sont sur une balise cachée par la fenêtre n'est plus dessinée",()=>{
    const grand=ajouterRectangle(modeleVide(),v(0,0),v(8,0),v(0,6)).modele;
    const petit=ajouterRectangle(grand,v(2,2),v(1,0),v(0,1)).modele;
    const neufs=[...Object.keys(petit.racine.faces),...Object.keys(petit.racine.aretes)].filter(id=>!grand.racine.faces[id]&&!grand.racine.aretes[id]);
    let b="";
    const ann=modifierAnnotations(petit,(a,id)=>{b=id("b");a.balises[b]={id:b,nom:"Détail",couleur:"#808080",visible:true};}).modele;
    const balise=baliserEntites(ann,neufs,b).modele;
    const s=Object.keys(petit.racine.sommets).find(id=>!grand.racine.sommets[id])!;
    const f=ok(creerFeuille(balise,{numero:"D8",nom:"Plan"}));
    const w=ok(ajouterFenetre(f.modele,f.id,{scene:null,coupe:"aucune",echelle:100,x:40,y:30}));
    const ind=ok(modifierFeuille(w.modele,f.id,{indice:"A"}));
    const r=ok(modifierChantierFeuille(ind.modele,f.id,{type:"remarque",fenetre:w.id,sommet:s,texte:"Vérifier."}));
    const rem=(x:Modele)=>page(x,f.id).reperesChantier?.find(q=>q.genre==="remarque")?.point;
    expect(rem(r.modele)).toBeTruthy();
    expect(rem(ok(modifierFenetre(r.modele,f.id,w.id,{remplacements:{cachees:[b]}})).modele)).toBeNull();
  });
  it("une remarque dont la géométrie tombe sous le seuil de détail de la fenêtre n'est plus dessinée",()=>{
    const grand=ajouterRectangle(modeleVide(),v(0,0),v(8,0),v(0,6)).modele;
    const petit=ajouterRectangle(grand,v(2,2),v(0.01,0),v(0,0.01)).modele;
    const s=Object.keys(petit.racine.sommets).find(id=>!grand.racine.sommets[id])!;
    const f=ok(creerFeuille(petit,{numero:"D8",nom:"Plan"}));
    const w=ok(ajouterFenetre(f.modele,f.id,{scene:null,coupe:"aucune",echelle:100,x:40,y:30}));
    const ind=ok(modifierFeuille(w.modele,f.id,{indice:"A"}));
    const r=ok(modifierChantierFeuille(ind.modele,f.id,{type:"remarque",fenetre:w.id,sommet:s,texte:"Vérifier."}));
    const rem=(x:Modele)=>page(x,f.id).reperesChantier?.find(q=>q.genre==="remarque")?.point;
    expect(rem(r.modele)).toBeTruthy();
    expect(rem(ok(modifierFenetre(r.modele,f.id,w.id,{detailOmis:0.5})).modele)).toBeNull();
  });
  it("une réserve liée à un objet sous le seuil de détail n'a plus de repère ni de PV",()=>{
    const grand=ajouterRectangle(modeleVide(),v(0,0),v(8,0),v(0,6)).modele;
    const petit=ajouterRectangle(grand,v(2,2),v(0.01,0),v(0,0.01)).modele;
    const neufs=[...Object.keys(petit.racine.faces),...Object.keys(petit.racine.aretes)].filter(id=>!grand.racine.faces[id]&&!grand.racine.aretes[id]);
    const g=grouper(petit,neufs);
    const r=ok(creerReserve(g.modele,{point:v(2.005,2.005),objet:g.occurrence,aujourdhui:"2026-12-06",lot:"Gros œuvre",description:"Seuil.",photo}));
    const f=ok(creerFeuille(r.modele,{numero:"D8",nom:"Plan"}));
    const w=ok(ajouterFenetre(f.modele,f.id,{scene:null,coupe:"aucune",echelle:100,x:40,y:30}));
    const li=ok(modifierChantierFeuille(w.modele,f.id,{type:"lier",reserve:r.id,fenetre:w.id}));
    expect(page(li.modele,f.id).reperesChantier?.[0]?.point).not.toBeNull();
    const seuil=ok(modifierFenetre(li.modele,f.id,w.id,{detailOmis:0.5})).modele;
    expect(page(seuil,f.id).reperesChantier?.[0]?.point).toBeNull();
    const pv=ok(modifierChantierFeuille(seuil,f.id,{type:"pv",reserves:[r.id]}));
    expect(pagesProcesVerbal(pv.modele,feuille(pv.modele,f.id),page(pv.modele,f.id))).toEqual({ok:false});
  });
  it("une réserve garde son repère quand l'objet n'est dessiné qu'en partie (arêtes rognées)",()=>{
    // Losange groupé (0,0)-(2,2)-(0,4)-(-2,2) ; seuls des morceaux de deux arêtes restent dessinés.
    const sol=ajouterRectangle(modeleVide(),v(0,0),v(2,2),v(-2,2));
    const g=grouper(sol.modele,[...Object.keys(sol.modele.racine.faces),...Object.keys(sol.modele.racine.aretes)]);
    const r=ok(creerReserve(g.modele,{point:v(-1,1),objet:g.occurrence,aujourdhui:"2026-12-06",lot:"Gros œuvre",description:"Seuil.",photo}));
    const f=ok(creerFeuille(r.modele,{numero:"D8",nom:"Plan"}));
    const w=ok(ajouterFenetre(f.modele,f.id,{scene:null,coupe:"aucune",echelle:100,x:40,y:30}));
    const li=ok(modifierChantierFeuille(w.modele,f.id,{type:"lier",reserve:r.id,fenetre:w.id}));
    const fe=feuille(li.modele,f.id), fw=fe.fenetres[0]!;
    const proj=(p:{x:number;y:number})=>({x:p.x,y:p.y}), cadre={min:{x:-5,y:-5},max:{x:5,y:5}};
    const rognes=[{a:{x:-2,y:2},b:{x:-1,y:3}},{a:{x:-2,y:2},b:{x:-1,y:1}}];
    expect(composerReperesChantier(li.modele,fe,fw,proj,cadre,proj,rognes)[0]?.point).not.toBeNull();
    expect(composerReperesChantier(li.modele,fe,fw,proj,cadre,proj,[{a:{x:3,y:3},b:{x:4,y:4}}])[0]?.point).toBeNull();
  });
  it("une réserve sur un objet dont le contenu est sur une balise cachée par la fenêtre n'a plus de repère ni de PV",()=>{
    const grand=ajouterRectangle(modeleVide(),v(0,0),v(8,0),v(0,6)).modele;
    const petit=ajouterRectangle(grand,v(2,2),v(1,0),v(0,1)).modele;
    const neufs=[...Object.keys(petit.racine.faces),...Object.keys(petit.racine.aretes)].filter(id=>!grand.racine.faces[id]&&!grand.racine.aretes[id]);
    let b="";
    const ann=modifierAnnotations(petit,(a,id)=>{b=id("b");a.balises[b]={id:b,nom:"Détail",couleur:"#808080",visible:true};}).modele;
    const g=grouper(baliserEntites(ann,neufs,b).modele,neufs);
    const r=ok(creerReserve(g.modele,{point:v(2.5,2.5),objet:g.occurrence,aujourdhui:"2026-12-06",lot:"Gros œuvre",description:"Seuil.",photo}));
    const f=ok(creerFeuille(r.modele,{numero:"D8",nom:"Plan"}));
    const w=ok(ajouterFenetre(f.modele,f.id,{scene:null,coupe:"aucune",echelle:100,x:40,y:30}));
    const li=ok(modifierChantierFeuille(w.modele,f.id,{type:"lier",reserve:r.id,fenetre:w.id}));
    expect(page(li.modele,f.id).reperesChantier?.[0]?.point).not.toBeNull();
    const cache=ok(modifierFenetre(li.modele,f.id,w.id,{remplacements:{cachees:[b]}})).modele;
    expect(page(cache,f.id).reperesChantier?.[0]?.point).toBeNull();
    const pv=ok(modifierChantierFeuille(cache,f.id,{type:"pv",reserves:[r.id]}));
    expect(pagesProcesVerbal(pv.modele,feuille(pv.modele,f.id),page(pv.modele,f.id))).toEqual({ok:false});
  });
  it("une réserve sur un objet dont toute la géométrie est masquée n'a plus de repère",()=>{
    const grand=ajouterRectangle(modeleVide(),v(0,0),v(8,0),v(0,6)).modele;
    const petit=ajouterRectangle(grand,v(2,2),v(1,0),v(0,1)).modele;
    const neufs=[...Object.keys(petit.racine.faces),...Object.keys(petit.racine.aretes)].filter(id=>!grand.racine.faces[id]&&!grand.racine.aretes[id]);
    const g=grouper(petit,neufs);
    const r=ok(creerReserve(g.modele,{point:v(2.5,2.5),objet:g.occurrence,aujourdhui:"2026-12-06",lot:"Gros œuvre",description:"Seuil.",photo}));
    const f=ok(creerFeuille(r.modele,{numero:"D8",nom:"Plan"}));
    const w=ok(ajouterFenetre(f.modele,f.id,{scene:null,coupe:"aucune",echelle:100,x:40,y:30}));
    const li=ok(modifierChantierFeuille(w.modele,f.id,{type:"lier",reserve:r.id,fenetre:w.id}));
    const fe=feuille(li.modele,f.id), fw=fe.fenetres[0]!;
    const proj=(p:{x:number;y:number})=>({x:p.x,y:p.y}), cadre={min:{x:-1,y:-1},max:{x:9,y:7}};
    const grandSeul=[{a:{x:0,y:0},b:{x:8,y:0}},{a:{x:8,y:0},b:{x:8,y:6}},{a:{x:8,y:6},b:{x:0,y:6}},{a:{x:0,y:6},b:{x:0,y:0}}];
    const contenu=li.modele.definitions[li.modele.racine.occurrences[g.occurrence]!.definition]!.contenu;
    const ids=[...Object.keys(contenu.faces),...Object.keys(contenu.aretes)];
    const masque=masquerEntites(li.modele,ids,{dans:g.occurrence}).modele;
    expect(Object.values(masque.definitions[masque.racine.occurrences[g.occurrence]!.definition]!.contenu.aretes).every(a=>a.masquee)).toBe(true);
    expect(composerReperesChantier(masque,feuille(masque,f.id),fw,proj,cadre,proj,grandSeul)[0]?.point).toBeNull();
    expect(composerReperesChantier(li.modele,fe,fw,proj,cadre,proj,[...grandSeul,{a:{x:2,y:2},b:{x:3,y:2}}])[0]?.point).not.toBeNull();
  });
});
