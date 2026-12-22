import { idScript, refsSchema, validerSchema, type ControleSchema, type NoeudSchema, type SchemaParametrique } from "@parcours/sandbox-planche-model";

/** Brouillon : les ports vides ne sont jamais sauvegardés. */
export function nouveauSchema(nom:string,ids:readonly string[]):SchemaParametrique{
  const propose=idScript(nom,ids).slice(0,36);
  let i=1,id=propose.startsWith("script-")||/^[a-z]/.test(propose)?propose:"schema";
  const racine=id;
  while(ids.includes(id))id=`${racine}-${i++}`;
  return {id,nom,version:2,noeuds:[]};
}
const normaliser=(s:SchemaParametrique)=>{const r=validerSchema(s);return r.ok?r.schema:s};
/** Contenu comparable d'un schéma : l'ordre des clés ne compte pas, un nombre laissé vide (NaN) se distingue de tout nombre. */
const contenuSchema=(s:SchemaParametrique)=>JSON.stringify(normaliser(s),(_cle,v:unknown)=>typeof v==="number"&&!Number.isFinite(v)?"vide"
  :v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0)):v);
/** Brouillon qu'un remplacement ferait perdre : il a des nœuds et n'est pas le schéma appliqué dans la Planche. */
export function brouillonNonApplique(s:SchemaParametrique|null,applique:SchemaParametrique|undefined):boolean{
  return !!s&&s.noeuds.length>0&&(!applique||contenuSchema(s)!==contenuSchema(applique));
}
export function modifierNoeudSchema(s:SchemaParametrique,n:NoeudSchema):SchemaParametrique{
  const present=s.noeuds.some(x=>x.id===n.id);
  return {...s,noeuds:present?s.noeuds.map(x=>x.id===n.id?n:x):[...s.noeuds,n]};
}
export function modifierControleSchema(s:SchemaParametrique,id:string,c:ControleSchema|null):SchemaParametrique{
  const controles={...s.controles};
  if(c)controles[id]=c;else delete controles[id];
  return {...s,version:2,controles};
}
export function retirerNoeudSchema(s:SchemaParametrique,id:string):SchemaParametrique{
  const controles={...s.controles};delete controles[id];
  // Les liens pendants restent visibles comme ports à réparer ; le validateur refuse la pose.
  const {controles:_anciens,...reste}=s;
  return {...reste,...(s.version===2?{controles}:{}),noeuds:s.noeuds.filter(x=>x.id!==id)};
}
export function dispositionSchema(noeuds:readonly NoeudSchema[]){
  const table=new Map(noeuds.map(n=>[n.id,n])),niveaux=new Map<string,number>();
  function niveau(id:string,boucle:ReadonlySet<string>):number{
    if(boucle.has(id))return 0;
    const lu=niveaux.get(id);if(lu!==undefined)return lu;
    const n=table.get(id);if(!n)return 0;
    const chemin=new Set(boucle).add(id);
    const entrees=refsSchema(n).filter(r=>table.has(r));
    const chiffre=entrees.length?1+Math.max(...entrees.map(r=>niveau(r,chemin))):0;
    niveaux.set(id,chiffre);return chiffre;
  }
  let largeur=0,hauteur=0;
  const lignes=new Map<number,number>();
  const places=noeuds.map(n=>{
    const col=niveau(n.id,new Set()),rang=lignes.get(col)??0;
    lignes.set(col,rang+1);
    const x=12+col*156,y=12+rang*58;
    largeur=Math.max(largeur,x+142);hauteur=Math.max(hauteur,y+52);
    return {n,x,y};
  });
  return {places,largeur:Math.max(largeur,155),hauteur:Math.max(hauteur,60)};
}
