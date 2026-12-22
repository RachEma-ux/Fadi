import { idScript, refsSchema, type ControleSchema, type NoeudSchema, type SchemaParametrique } from "@parcours/sandbox-planche-model";
import { portsEntreeSchema } from "./schema-parametrique-liens";

/** Brouillon : les ports vides ne sont jamais sauvegardés. */
export function nouveauSchema(nom:string,ids:readonly string[]):SchemaParametrique{
  const propose=idScript(nom,ids).slice(0,36);
  let i=1,id=propose.startsWith("script-")||/^[a-z]/.test(propose)?propose:"schema";
  const racine=id;
  while(ids.includes(id))id=`${racine}-${i++}`;
  return {id,nom,version:2,noeuds:[]};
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
/** M1 : mesures du dessin d'un nœud (px du graphe). Les ports d'entrée sont sous le titre, la sortie à droite. */
export const LARGEUR_NOEUD_SCHEMA=130, Y_SORTIE_SCHEMA=21;
const Y_PORT0=50, PAS_PORT=16;
export const yPortSchema=(i:number)=>Y_PORT0+i*PAS_PORT;
export const hauteurNoeudSchema=(ports:number)=>ports?yPortSchema(ports-1)+14:42;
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
    const col=niveau(n.id,new Set()),y=lignes.get(col)??12,h=hauteurNoeudSchema(portsEntreeSchema(n).length);
    lignes.set(col,y+h+16);
    const x=12+col*156;
    largeur=Math.max(largeur,x+142);hauteur=Math.max(hauteur,y+h+10);
    return {n,x,y,h};
  });
  return {places,largeur:Math.max(largeur,155),hauteur:Math.max(hauteur,60)};
}
export interface PortDessineSchema{readonly noeud:string;readonly cle:string;readonly valeur:string;readonly facultatif:boolean;readonly x:number;readonly y:number}
export interface LienDessineSchema{readonly cible:string;readonly cle:string;readonly source:string;readonly sx:number;readonly sy:number;readonly ex:number;readonly ey:number}
/** Dessin du graphe : nœuds placés, ports d'entrée et de sortie, liens (un par port relié à un nœud existant). */
export function geometrieGrapheSchema(noeuds:readonly NoeudSchema[]){
  const d=dispositionSchema(noeuds);
  const place=new Map(d.places.map(x=>[x.n.id,x]));
  const entrees:PortDessineSchema[]=[],sorties:{id:string;x:number;y:number}[]=[],liens:LienDessineSchema[]=[];
  for(const {n,x,y} of d.places){
    sorties.push({id:n.id,x:x+LARGEUR_NOEUD_SCHEMA,y:y+Y_SORTIE_SCHEMA});
    portsEntreeSchema(n).forEach((p,i)=>{
      const e={noeud:n.id,cle:p.cle,valeur:p.valeur,facultatif:p.facultatif,x,y:y+yPortSchema(i)};
      entrees.push(e);
      const s=p.valeur?place.get(p.valeur):undefined;
      if(s)liens.push({cible:n.id,cle:p.cle,source:s.n.id,sx:s.x+LARGEUR_NOEUD_SCHEMA,sy:s.y+Y_SORTIE_SCHEMA,ex:e.x,ey:e.y});
    });
  }
  return {...d,entrees,sorties,liens};
}
export type GeometrieGrapheSchema=ReturnType<typeof geometrieGrapheSchema>;
/** Tracé d'un lien (courbe de Bézier cubique, tangentes horizontales). */
export const cheminLienSchema=(l:{sx:number;sy:number;ex:number;ey:number})=>{
  const c=Math.max(24,Math.abs(l.ex-l.sx)/2);
  return `M${l.sx},${l.sy} C${l.sx+c},${l.sy} ${l.ex-c},${l.ey} ${l.ex},${l.ey}`;
};
function pointLien(l:{sx:number;sy:number;ex:number;ey:number},t:number){
  const c=Math.max(24,Math.abs(l.ex-l.sx)/2),u=1-t;
  const bx=(a:number,b:number,c2:number,d:number)=>u*u*u*a+3*u*u*t*b+3*u*t*t*c2+t*t*t*d;
  return {x:bx(l.sx,l.sx+c,l.ex-c,l.ex),y:bx(l.sy,l.sy,l.ey,l.ey)};
}
export type CibleGrapheSchema=
  |{readonly genre:"sortie";readonly id:string}
  |{readonly genre:"entree";readonly noeud:string;readonly cle:string}
  |{readonly genre:"lien";readonly cible:string;readonly cle:string}
  |{readonly genre:"noeud";readonly id:string};
/**
 * Ce que vise un point du graphe : le port le plus proche dans le rayon (zone de toucher de 44 px : rayon 22 px
 * ramené à l'échelle du dessin), sinon un lien dans le rayon, sinon le nœud sous le point. Le dessin ne grossit pas.
 */
export function cibleGrapheSchema(g:GeometrieGrapheSchema,pt:{x:number;y:number},rayon:number):CibleGrapheSchema|null{
  let meilleur:CibleGrapheSchema|null=null,d0=rayon;
  const d=(x:number,y:number)=>Math.hypot(x-pt.x,y-pt.y);
  for(const s of g.sorties){const e=d(s.x,s.y);if(e<=d0){d0=e;meilleur={genre:"sortie",id:s.id};}}
  for(const p of g.entrees){const e=d(p.x,p.y);if(e<d0){d0=e;meilleur={genre:"entree",noeud:p.noeud,cle:p.cle};}}
  if(meilleur)return meilleur;
  d0=rayon;
  for(const l of g.liens)for(let i=0;i<=24;i++){const q=pointLien(l,i/24),e=d(q.x,q.y);if(e<=d0){d0=e;meilleur={genre:"lien",cible:l.cible,cle:l.cle};}}
  if(meilleur)return meilleur;
  const n=g.places.find(({x,y,h})=>pt.x>=x&&pt.x<=x+LARGEUR_NOEUD_SCHEMA&&pt.y>=y&&pt.y<=y+h);
  return n?{genre:"noeud",id:n.n.id}:null;
}
