import {expect,it} from "vitest";
import {ajouterRectangle,baliserOccurrences,modeleVide} from "./geometrie-libre.js";
import {ANNOTATIONS_VIDES} from "./annotations.js";
import {creerFonctionsPlanche} from "./scripts.js";
import {v3} from "./vecteur.js";
import {ajouterReference,referencesDe,deplacerReference,verrouillerReference} from "./references.js";
import {creerLocal,supprimerLocal} from "./locaux.js";
import {creerReserve,leverReserve,reservesDe} from "./reserves.js";
import {lireModelePlanche} from "./delta.js";
import {rubriqueBim} from "./ifc-structure.js";
import {comparerSeancesC5,confirmerLocalC5,conserverSeanceC5,deciderSeanceC5,grilleVisiteC5,
  observerLocalC5,pieceVisaC5,releverSeanceC5,seancesC5,type SeanceC5} from "./planche-c3-c5-coordination.js";

const sol=()=>ajouterRectangle(modeleVide(),v3(0,0,0),v3(1,0,0),v3(0,1,0)).modele;
const fichier={id:"sbxref_123e4567-e89b-12d3-a456-426614174000",empreinte:"a".repeat(64),taille:1234};
const jour="2026-12-20";
const triangle=[0,0,0,1,0,0,0,1,0];
it("056 conserve les distances sans source et distingue zéro et absence",()=>{
  const r=ajouterReference(sol(),{nom:"Essai",format:"ifc",echelle:1,fichier,triangles:1,date:jour});
  if (!r.ok) throw Error(r.erreur);
  const ref=referencesDe(r.modele)[0]!;
  const lire=(v:number|null,s:string)=>pieceVisaC5(r.modele,ref,triangle,v,s)!;
  expect(lire(null,"Document").horsTolerance).toBeNull();
  expect(lire(0,"   ").distances.every(d=>d.depassement===null)).toBe(true);
  expect(lire(0,"Source").horsTolerance).toHaveLength(1);
  expect(lire(0,"Source").distances.filter(d=>d.distance===0)).toHaveLength(3);
  expect(lire(0,"Source").partenaire.empreinte).toBe(fichier.empreinte);
  expect(pieceVisaC5(r.modele,ref,[],0,"Source")).toBeNull();
  const libre=verrouillerReference(r.modele,r.id,false);
  if (!libre.ok) throw Error(libre.erreur);
  const place=deplacerReference(libre.modele,r.id,{...ref.placement,z:2});
  if (!place.ok) throw Error(place.erreur);
  expect(pieceVisaC5(place.modele,ref,triangle,0,"Source")).toBeNull();
  expect(pieceVisaC5(place.modele,referencesDe(place.modele)[0]!,triangle,0,"Source")!.distances.every(d=>d.distance>=2)).toBe(true);
});

function objets() {
  const f=creerFonctionsPlanche(modeleVide());
  const a=f.api.grouper(f.api.boite([0,0,2.5],6,0.3,0.5),"Essai") as string;
  const b=f.api.grouper(f.api.boite([2,-1,2.6],0.3,2,0.3),"Essai") as string;
  const m=f.modele();
  const balises=Object.fromEntries(["b1","b2"].map(id=>[id,{id,nom:id,couleur:"#888888",visible:true}]));
  const v=baliserOccurrences({...m,annotations:{...m.annotations??ANNOTATIONS_VIDES,balises}},[a],"b1").modele;
  return {m:baliserOccurrences(v,[b],"b2").modele,a,b};
}
it("N-D11-5 réutilise les GlobalId F16, même nom et familles inversées, relecture et décision",()=>{
  const {m,a,b}=objets();
  const s=releverSeanceC5(m,"b1","b2",jour,"un")!;
  expect(s.conflits).toHaveLength(1);
  expect([s.conflits[0]!.a,s.conflits[0]!.b].sort()).toEqual([a,b].map(id=>rubriqueBim(m,id)!.globalId).sort());
  const n=conserverSeanceC5(m,s)!;
  expect(conserverSeanceC5(n,s)).toBeNull();
  const t=releverSeanceC5(n,"b2","b1",jour,"deux")!;
  expect(comparerSeancesC5(s,t).lignes[0]?.etat).toBe("retrouve");
  const decision=deciderSeanceC5(conserverSeanceC5(n,t)!,"deux","Vérifier")!;
  const relu=lireModelePlanche(JSON.parse(JSON.stringify(decision)))!;
  expect(seancesC5(relu).map(x=>x.decision)).toEqual([null,"Vérifier"]);
  expect(releverSeanceC5(m,"absente","b2",jour,"vide")).toBeNull();
});
it("N-D11-5 aucune clôture par disparition, ni rapprochement ambigu ou tronqué",()=>{
  const {m}=objets();
  const s=releverSeanceC5(m,"b1","b2",jour,"un")!;
  const c=s.conflits[0]!;
  const bilan=(x:Partial<SeanceC5>)=>comparerSeancesC5(s,{...s,id:"deux",...x}).lignes;
  expect(bilan({conflits:[]})[0]?.etat).toBe("non-retrouve");
  expect(bilan({conflits:[{...c,a:c.b,b:c.a}]})[0]?.etat).toBe("retrouve");
  for (const x of [{tronque:true},{familles:["b1"]},{conflits:[c,c]},{conflits:[{...c,a:null}]}]) {
    expect(bilan(x).some(l=>l.etat==="a-verifier")).toBe(true);
    expect(bilan(x).some(l=>l.etat==="retrouve")).toBe(false);
  }
});
it("N-D11-1 aucune proximité, réservation inchangée, suppression et levée explicites",()=>{
  const m=sol();
  const l=creerLocal(m,Object.keys(m.racine.faces)[0]!,{nom:"Essai",numero:"A"});
  if (!l.ok) throw Error(l.erreur);
  const r=creerReserve(l.modele,{objet:null,point:v3(0.5,0.5,0),aujourdhui:jour,description:"Contrôle"});
  if (!r.ok) throw Error(r.erreur);
  const avant=reservesDe(r.modele);
  expect(grilleVisiteC5(r.modele).sansLocal).toHaveLength(1);
  expect(grilleVisiteC5(r.modele).locaux[0]!.reserves).toHaveLength(0);
  expect(confirmerLocalC5(r.modele,r.id,"inconnu")).toBeNull();
  const confirme=confirmerLocalC5(r.modele,r.id,l.id)!;
  const note=observerLocalC5(confirme,l.id,"Revenir")!;
  expect(reservesDe(note)).toEqual(avant);
  expect(grilleVisiteC5(note).locaux[0]).toMatchObject({observation:"Revenir",reserves:[{statut:"ouverte",echeance:null}]});
  const levee=leverReserve(note,r.id,jour);
  if (!levee.ok) throw Error(levee.erreur);
  expect(grilleVisiteC5(levee.modele).locaux[0]!.reserves[0]!.statut).toBe("levee");
  const supprime=supprimerLocal(note,l.id);
  if (!supprime.ok) throw Error(supprime.erreur);
  expect(grilleVisiteC5(supprime.modele).sansLocal).toHaveLength(1);
});

import { positionsReference } from "./references.js";
it("056 ignore les faces sans aire et ne valide pas le témoin à cinq mètres",()=>{
  const m=ajouterRectangle(modeleVide(),v3(0,0,5),v3(1,0,5),v3(0,1,5)).modele;
  const r=ajouterReference(m,{nom:"Essai",format:"ifc",echelle:1,fichier,triangles:2,date:jour});
  if(!r.ok)throw Error(r.erreur);
  const ref=referencesDe(r.modele)[0]!;
  const brut=[...triangle,0,0,5];
  const mixte=positionsReference([{positions:brut,triangles:[0,1,2,3,3,3]}]);
  expect(mixte.triangles).toBe(1);
  const plat=[0,0,5,0,0,5,0,0,5];
  expect(pieceVisaC5(r.modele,ref,plat,0,"Essai")).toBeNull();
  expect(pieceVisaC5(r.modele,ref,[0,0,5,1,1,5,2,2,5],0,"Essai")).toBeNull();
  const piece=pieceVisaC5(r.modele,ref,[...triangle,...plat],0,"Essai")!;
  expect(Math.min(...piece.distances.map(d=>d.distance))).toBe(5);
  expect(piece.horsTolerance).toHaveLength(4);
});

import { maillagesReference } from "./formats-3d.js";
for(const face of ["f 1 2 3","f 2 3 1","f 3 1 2"]){
  it.each([[0.1,0.3,0.5,1.5],[0.10000000000000053,0.9000000000000048,1,9],[0.1,1,1,10],[1,1+2**-23,3,3*(1+2**-23)]])("056 "+face+" écarte la face OBJ alignée à la source (%s, %s), à l’import et à la réouverture",(x,y,u,v)=>{
    const m=ajouterRectangle(modeleVide(),v3(0,0,5),v3(1,0,5),v3(0,1,5)).modele;
    const r=ajouterReference(m,{nom:"Essai",format:"obj",echelle:1,fichier,triangles:1,date:jour});
    if(!r.ok)throw Error(r.erreur);
    const obj=["v 0 0 5",`v ${x} ${y} 5`,`v ${u} ${v} 5`,face].join("\n");
    const lire=(texte:string)=>positionsReference(maillagesReference("obj",new TextEncoder().encode(texte)).maillages);
    for(const modele of [r.modele,lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!]){
      const ref=referencesDe(modele)[0]!;
      const seule=lire(obj);
      expect(seule.triangles).toBe(0);
      expect(pieceVisaC5(modele,ref,seule.positions,0,"Essai")).toBeNull();
      const mixte=lire(obj+"\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 4 5 6");
      expect(mixte.triangles).toBe(1);
      const piece=pieceVisaC5(modele,ref,mixte.positions,0,"Essai")!;
      expect(Math.min(...piece.distances.map(d=>d.distance))).toBe(5);
    }
  });
  it("056 "+face+" conserve une face mince à un pas Float32 de l’alignement",()=>{
    const obj=["v 0 0 5","v 1 1 5",`v 2 ${2+2**-22} 5`,face].join("\n");
    const {maillages}=maillagesReference("obj",new TextEncoder().encode(obj));
    expect(positionsReference(maillages).triangles).toBe(1);
  });
}
