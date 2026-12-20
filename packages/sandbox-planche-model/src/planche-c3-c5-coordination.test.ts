import { lireMaillages } from "./echanges-import.js";
import { maillagesReference } from "./formats-3d.js";
import {expect,it} from "vitest";
import {ajouterRectangle,baliserOccurrences,modeleVide} from "./geometrie-libre.js";
import {ANNOTATIONS_VIDES} from "./annotations.js";
import {creerFonctionsPlanche} from "./scripts.js";
import {v3} from "./vecteur.js";
import {ajouterReference,referencesDe,deplacerReference,verrouillerReference,positionsReference,distancePointTriangle,trianglesAuProjet} from "./references.js";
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


const ordresOBJ = ["1 2 3","2 3 1","3 1 2","1 3 2","3 2 1","2 1 3"];
for (const x of [0,10,500000]) {
  for (const lecture of ["import","réouverture"] as const) {
    const lire = (obj:string) => {
      const octets = new TextEncoder().encode(obj);
      return positionsReference((lecture==="import" ? lireMaillages("obj",octets) : maillagesReference("obj",octets)).maillages);
    };
    const dessin = (est:number,nord:number) => {
      const m=ajouterRectangle(modeleVide(),v3(est,nord,5),v3(1,0,0),v3(0,1,0)).modele;
      const r=ajouterReference(m,{nom:"Essai",format:"obj",echelle:1,fichier,triangles:1,date:jour});
      if (!r.ok) throw Error(r.erreur);
      const modele=lecture==="import" ? r.modele : lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!;
      return (positions:Float32Array)=>pieceVisaC5(modele,referencesDe(modele)[0]!,positions,null,"");
    };
    it.each(ordresOBJ)(`056 ${lecture} X=${x} ne dépasse pas le seuil zéro au sommet de la face %s`,ordre=>{
      const a=[x,0,0] as const;
      const b=[x+Math.fround(1.2),Math.fround(1.3),Math.fround(1.4)] as const;
      const c=[x+Math.fround(0.1),Math.fround(1.9),Math.fround(1.7)] as const;
      const face=lire([a,b,c].map(s=>"v "+s.join(" ")).concat("f "+ordre).join("\n"));
      const m=ajouterRectangle(modeleVide(),v3(...b),v3(1,0,0),v3(0,1,0)).modele;
      const r=ajouterReference(m,{nom:"Essai",format:"obj",echelle:1,fichier,triangles:1,date:jour});
      if (!r.ok) throw Error(r.erreur);
      const modele=lecture==="import" ? r.modele : lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!;
      const piece=pieceVisaC5(modele,referencesDe(modele)[0]!,face.positions,0,"Essai")!;
      const sommet=piece.distances.find(d=>b.every((v,i)=>v===d.local[i]));
      expect(sommet).toMatchObject({distance:0,depassement:false});
      expect(piece.horsTolerance?.some(d=>d.point===sommet!.point)).toBe(false);
      expect(piece.horsTolerance?.length).toBeGreaterThan(0);
    });
    it.each(ordresOBJ)(`056 ${lecture} X=${x} refuse la face alignée %s seule et en mélange`,ordre=>{
      const visa=dessin(x,0);
      const obj=[`v ${x} 0 5`,`v ${x+0.1} 0.3 5`,`v ${x+0.5} 1.5 5`,`f ${ordre}`].join("\n");
      const seule=lire(obj);
      expect(seule.triangles).toBe(0);
      expect(visa(seule.positions)).toBeNull();
      const mixte=lire([obj,`v ${x} 0 0`,`v ${x+1} 0 0`,`v ${x} 1 0`,"f 4 5 6"].join("\n"));
      expect(mixte.triangles).toBe(1);
      expect(Math.min(...visa(mixte.positions)!.distances.map(d=>d.distance))).toBe(5);
    });
    it.each(ordresOBJ)(`056 ${lecture} X=${x} conserve la face mince %s et sa distance intérieure`,ordre=>{
      const a=[x,0,5] as const;
      const b=[x+1.9850174188613892,1.9850175380706787,5] as const;
      const c=[x+1.8007174730300903,1.8007175922393799,5] as const;
      const p=[(a[0]+b[0]+2*c[0])/4,(b[1]+2*c[1])/4,5] as const;
      const points=[a,b,c];
      const [u,v,w]=ordre.split(" ").map(i=>points[Number(i)-1]!);
      const face=lire([...points.map(s=>"v "+s.join(" ")),"f "+ordre].join("\n"));
      expect(face.triangles).toBe(1);
      expect(distancePointTriangle(p,u!,v!,w!)).toBe(0);
      expect(distancePointTriangle([p[0],p[1],7],u!,v!,w!)).toBe(2);
      const piece=dessin(p[0],p[1])(face.positions)!;
      expect(piece.distances.find(d=>d.local[0]===p[0] && d.local[1]===p[1])?.distance).toBe(0);
    });
  }
}

it("056 ne réintroduit pas une face confondue en Float32 et aligne la source sur les seules faces gardées",()=>{
  const mince=[500000,0,0,500000.001,0,0,500000,1,0];
  const saine=[500000.1,0,5,500001,0,5,500000,1,5];
  const {positions,triangles}=positionsReference([{positions:[...mince,...saine],triangles:[0,1,2,3,4,5]}]);
  expect(triangles).toBe(1);
  expect(positions).toBeInstanceOf(Float32Array);
  const r={echelle:1,placement:{x:0,y:0,z:0,rotation:0}};
  expect([...trianglesAuProjet(r,positions)]).toEqual(saine);
  positions[0]=0;
  expect(trianglesAuProjet(r,positions)[0]).toBe(0);
});

it("056 une arête réduite à un point ne crée ni résidu ni zone de tolérance",()=>{
  const a=[0,0,0] as const;
  const b=[Math.fround(1.2),Math.fround(1.3),Math.fround(1.4)] as const;
  expect(distancePointTriangle(b,a,b,b)).toBe(0);
  expect(distancePointTriangle(b,b,b,b)).toBe(0);
  expect(distancePointTriangle([b[0],b[1],b[2]+Number.EPSILON],b,b,b)).toBe(Number.EPSILON);
});
