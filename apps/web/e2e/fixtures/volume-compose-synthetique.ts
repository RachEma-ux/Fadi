/** Octaèdres subdivisés, fermés, même topologie pour la recette et la mesure F04.4. */
import { creerGroupeDepuisFaces, IDENTITE, modeleVide, estSolide, type FacesPolygonales, type Modele, type Vec3 } from "@parcours/sandbox-planche-model";
const v=(x:number,y:number,z:number):Vec3=>({x,y,z});
const source=(niveau:number,dx:number):FacesPolygonales=>{
  const sommets=[v(1,0,0),v(-1,0,0),v(0,1,0),v(0,-1,0),v(0,0,1),v(0,0,-1)];
  const triangles=[[4,0,2],[4,2,1],[4,1,3],[4,3,0],[5,2,0],[5,1,2],[5,3,1],[5,0,3]];
  const pts:Vec3[][]=[];
  function div(a:Vec3,b:Vec3,c:Vec3,n:number){
    if(n===0){pts.push([a,b,c].map(q=>v(q.x+dx,q.y,q.z)));return;}
    const mil=(p:Vec3,q:Vec3)=>{const x=p.x+q.x,y=p.y+q.y,z=p.z+q.z,l=Math.hypot(x,y,z);return v(x/l,y/l,z/l);};
    const ab=mil(a,b),bc=mil(b,c),ca=mil(c,a);
    div(a,ab,ca,n-1);div(ab,b,bc,n-1);div(ca,bc,c,n-1);div(ab,bc,ca,n-1);
  }
  for(const [a,b,c] of triangles)div(sommets[a!]!,sommets[b!]!,sommets[c!]!,niveau);
  return pts.map(f=>[f]);
};
/** `ecart` : décalage du témoin B ; 3 rend les deux octaèdres disjoints (intersection refusée, contre-revue #761). */
export function casVolumeMesure(n:number,ecart=0.743){
  const a=creerGroupeDepuisFaces(modeleVide(),source(n,0),{nom:"Témoin A"});
  const b=creerGroupeDepuisFaces(a.modele,source(n,ecart),{nom:"Témoin B"});
  if(!estSolide(b.modele,a.occurrence)||!estSolide(b.modele,b.occurrence))throw Error("fixture non solide");
  const d=b.modele.definitions[a.definition]!;
  const modele:Modele={...b.modele,
    racine:{...b.modele.racine,occurrences:{[a.occurrence]:b.modele.racine.occurrences[a.occurrence]!}},
    definitions:{...b.modele.definitions,[d.id]:{...d,volumeCompose:{ouvert:false,sources:[
      {id:"o-test-a",definition:a.definition,transformation:IDENTITE,operation:"union",active:true},
      {id:"o-test-b",definition:b.definition,transformation:IDENTITE,operation:"union",active:true},
    ]}}},
  };
  // Définition du résultat distincte des sources pour éviter une auto-référence.
  const resultat="d-resultat";
  const v0=modele.definitions[d.id]!;
  const {volumeCompose,...src}=v0;
  return {modele:{...modele, definitions:{...modele.definitions,[d.id]:src,[resultat]:{...v0,id:resultat,volumeCompose:volumeCompose!}},
    racine:{...modele.racine,occurrences:{[a.occurrence]:{...modele.racine.occurrences[a.occurrence]!,definition:resultat}}}},
    occ:a.occurrence};
}
