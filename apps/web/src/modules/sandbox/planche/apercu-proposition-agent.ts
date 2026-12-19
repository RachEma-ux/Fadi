import { boiteOccurrence,positionsFace,v3,type Modele,type Vec3,type BilanProposition } from "@parcours/sandbox-planche-model";

function contours(m:Modele,ids:readonly string[],limite:number):Vec3[][]{
  const c=m.racine, lignes:Vec3[][]=[];
  function fermer(a:Vec3[]){if(a.length>=2&&lignes.length<limite)lignes.push([...a,a[0]!]);}
  for(const id of ids){
    if(lignes.length>=limite)break;
    const f=c.faces[id];
    if(f){const p=positionsFace(c,f);fermer(p.exterieur);for(const trou of p.trous)fermer(trou);continue;}
    const a=c.aretes[id];
    if(a){const p=c.sommets[a.a]?.position,q=c.sommets[a.b]?.position;if(p&&q)lignes.push([p,q]);continue;}
    const boite=c.occurrences[id]?boiteOccurrence(m,id):null;
    if(!boite)continue;
    const {min,max}=boite;
    const coin=(x:number,y:number,z:number)=>v3(x?max.x:min.x,y?max.y:min.y,z?max.z:min.z);
    for(const z of [0,1])fermer([coin(0,0,z),coin(1,0,z),coin(1,1,z),coin(0,1,z)]);
    for(const x of [0,1])for(const y of [0,1])if(lignes.length<limite)lignes.push([coin(x,y,0),coin(x,y,1)]);
  }
  return lignes;
}
export function lignesPropositionAgent(avant:Modele,apres:Modele,bilan:BilanProposition,cible?:string){
  const montrer=(ids:readonly string[])=>cible?ids.filter(i=>i===cible):ids;
  return {bleu:contours(apres,montrer([...bilan.crees,...bilan.modifies]),2000),
    rouge:contours(avant,montrer(bilan.effaces),2000)};
}
