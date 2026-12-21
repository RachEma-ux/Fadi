import { refsSchema, type NoeudSchema } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { dispositionSchema } from "./schema-parametrique-edition";

export function libelleNoeudSchema(n:NoeudSchema):string {
  if(n.type==="appel")return t(`planche.scripts.fonction.${n.fonction}`);
  return t(`planche.schemas.noeud.${n.type}`);
}
export function SchemaGraphe({noeuds,actif,erreur,onChoisir}:{
  noeuds:readonly NoeudSchema[];actif:string|null;erreur?:string|undefined;onChoisir:(id:string)=>void;
}){
  const {places,largeur,hauteur}=dispositionSchema(noeuds);
  const idPlace=new Map(places.map(x=>[x.n.id,x]));
  return <div className="planche-schema-graphe" data-planche-schema-graphe>
    <svg role="img" aria-label={t("planche.schemas.graphe")} width={largeur} height={hauteur} viewBox={`0 0 ${largeur} ${hauteur}`}>
      {places.flatMap(({n,x,y})=>refsSchema(n).map((id,i)=>{
        const p=idPlace.get(id);if(!p)return null;
        const sx=p.x+130,sy=p.y+21,ex=x,ey=y+21;
        return <path key={`${n.id}:${i}`} d={`M${sx},${sy} C${sx+17},${sy} ${ex-17},${ey} ${ex},${ey}`} fill="none" stroke="currentColor" strokeWidth="1.5" opacity=".68"/>;
      }))}
      {places.map(({n,x,y})=><g key={n.id} transform={`translate(${x},${y})`} data-actif={n.id===actif} data-erreur={n.id===erreur} onClick={()=>onChoisir(n.id)}>
        <title>{libelleNoeudSchema(n)}</title>
        <rect width="130" height="42" rx="5"/>
        <text x="8" y="16">{n.type==="appel"?n.fonction:libelleNoeudSchema(n)}</text>
        <text x="8" y="33" className="planche-schema-id">{n.id.slice(0,18)}</text>
        {refsSchema(n).length!==0&&<circle cx="0" cy="21" r="3"/>}
        <circle cx="130" cy="21" r="3"/>
      </g>)}
    </svg>
  </div>;
}
