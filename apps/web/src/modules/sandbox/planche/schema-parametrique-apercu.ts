import { appliquer as appliquerMatrice,matriceChemin,type Modele,type Vec3 } from "@parcours/sandbox-planche-model";

/** Surbrillance filaire dans la vue native ; ni nouvelle scène ni insertion dans le modèle visible. */
export function lignesApercuSchema(m:Modele,schema:string):Vec3[][]{
  const r:Vec3[][]=[];
  const id=m.annotations?.schemasParametriques?.[schema]?.groupe;
  if(!id)return r;
  const groupe=m.racine.occurrences[id];if(!groupe)return r;
  const limite=4000;
  function relever(definition:string,chemin:readonly string[],visite:ReadonlySet<string>){
    if(r.length>=limite||visite.has(definition)||chemin.length>64)return;
    const c=m.definitions[definition]?.contenu,M=matriceChemin(m,chemin);
    if(!c||!M)return;
    for(const a of Object.values(c.aretes)){
      const p=c.sommets[a.a]?.position,q=c.sommets[a.b]?.position;
      if(p&&q)r.push([appliquerMatrice(M,p),appliquerMatrice(M,q)]);
      if(r.length>=limite)return;
    }
    const suite=new Set(visite).add(definition);
    for(const enfant of Object.values(c.occurrences))relever(enfant.definition,[...chemin,enfant.id],suite);
  }
  relever(groupe.definition,[id],new Set());
  return r;
}
