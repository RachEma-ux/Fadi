/** F08.7 : qualification pure du gabarit et de la trame de perçage, en mètres. */
import { referenceFacadeQualifiee, type ReferenceFacade } from "./facades-caisson.js";
const EPS=1e-7;
const MAX=500;
const pos=(x:number)=>Number.isFinite(x)&&x>EPS;
export const GENRES_QUINCAILLERIE_BOIS=["charniere","coulisse","taquet"] as const;
export type GenreQuincaillerieBois=typeof GENRES_QUINCAILLERIE_BOIS[number];
export interface PercageBois {
  readonly x:number;
  readonly y:number;
  readonly diametre:number;
  readonly profondeur:number;
}
export interface GabaritPercagesBois {
  readonly ref:ReferenceFacade;
  readonly genre:GenreQuincaillerieBois;
  readonly percages:readonly PercageBois[];
}
export interface TrameBois {
  readonly origine:{readonly x:number;readonly y:number};
  readonly axe:"x"|"y"|"xy";
  readonly pas:number;
  readonly source:"saisie"|ReferenceFacade;
}
export interface PanneauPercable { readonly longueur:number; readonly largeur:number; readonly epaisseur:number }
export type ValidationPercages = {readonly ok:true;readonly percages:readonly PercageBois[]}
  | {readonly ok:false;readonly motif:"source"|"panneau"|"trame"|"hors-trame"|"hors-panneau"|"superposition"|"limite";readonly index?:number};

export function verifierPercages(p:PanneauPercable,g:GabaritPercagesBois,trame:TrameBois|null,deja:readonly PercageBois[]=[]):ValidationPercages{
  if(!referenceFacadeQualifiee(g.ref)||!GENRES_QUINCAILLERIE_BOIS.includes(g.genre))return {ok:false,motif:"source"};
  if(![p.longueur,p.largeur,p.epaisseur].every(pos))return {ok:false,motif:"panneau"};
  if(!trame || !pos(trame.pas) || !["x","y","xy"].includes(trame.axe) ||
     ![trame.origine.x,trame.origine.y].every(Number.isFinite) || (trame.source!=="saisie"&&!referenceFacadeQualifiee(trame.source)))return {ok:false,motif:"trame"};
  if(!g.percages.length||g.percages.length+deja.length>MAX)return {ok:false,motif:"limite"};
  const aligne=(x:number,o:number)=>Math.abs(x-o-Math.round((x-o)/trame.pas)*trame.pas)<=EPS;
  for(const [index,x] of g.percages.entries()){
    const r=x.diametre/2;
    if(![x.x,x.y,x.diametre,x.profondeur].every(Number.isFinite)||!pos(x.diametre)||!pos(x.profondeur)||
      x.profondeur>p.epaisseur+EPS||x.x-r<=EPS||x.y-r<=EPS||x.x+r>=p.longueur-EPS||x.y+r>=p.largeur-EPS)return {ok:false,motif:"hors-panneau",index};
    if((trame.axe!=="y"&&!aligne(x.x,trame.origine.x))||(trame.axe!=="x"&&!aligne(x.y,trame.origine.y)))return {ok:false,motif:"hors-trame",index};
    if([...deja,...g.percages.slice(0,index)].some(y=>Math.hypot(x.x-y.x,x.y-y.y)<=r+y.diametre/2+EPS))return {ok:false,motif:"superposition",index};
  }
  return {ok:true,percages:g.percages.map(x=>({...x}))};
}

export interface MontageBois {
  readonly id:string;
  readonly ref:ReferenceFacade;
  readonly genre:GenreQuincaillerieBois;
  readonly panneau:string;
  readonly percages:readonly PercageBois[];
}
export interface LigneQuincaillerieBois {readonly ref:ReferenceFacade;readonly genre:GenreQuincaillerieBois;readonly quantite:number;readonly percages:number}
export function listeQuincaillerieBois(montages:readonly MontageBois[]):readonly LigneQuincaillerieBois[]{
  const vus=new Set<string>(),lignes=new Map<string,LigneQuincaillerieBois>();
  for(const m of montages){
    if(vus.has(m.id)||!referenceFacadeQualifiee(m.ref)||!GENRES_QUINCAILLERIE_BOIS.includes(m.genre))continue;
    vus.add(m.id);
    const k=`${m.genre}/${m.ref.id}@${m.ref.version}`;
    const a=lignes.get(k);
    lignes.set(k,{ref:m.ref,genre:m.genre,quantite:(a?.quantite??0)+1,percages:(a?.percages??0)+m.percages.length});
  }
  return [...lignes].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,x])=>x);
}

/** Le plan vectoriel conserve les rayons analytiques : l'affichage 3D n'impose pas une polyligne à la CNC. */
export function cerclePercageSVG(p:PercageBois, mmParMetre:number, hauteurFeuille:number):string|null {
  if(!pos(mmParMetre)||!pos(hauteurFeuille)||!pos(p.diametre)||![p.x,p.y].every(Number.isFinite))return null;
  const c=(x:number)=>String(Math.round(x*1000)/1000);
  const cx=p.x*mmParMetre,cy=hauteurFeuille-p.y*mmParMetre,r=p.diametre*mmParMetre/2;
  if(![cx,cy,r].every(Number.isFinite)||cx<0||cy<0)return null;
  return `<circle cx="${c(cx)}" cy="${c(cy)}" r="${c(r)}" fill="none"/>`;
}
