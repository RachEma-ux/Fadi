import { TeteOptions } from "./tete-options";
import { ChampNombre } from "./champ-nombre";
import { entreeOutil, GENRES_QUINCAILLERIE_BOIS, type EntreeCatalogueBois, type GenreQuincaillerieBois, type ParametresOutilPercagesBois } from "@parcours/sandbox-planche-model";
import { t as tr } from "../messages";

export const LIBELLES_PERCAGES_BOIS={
  titre:"planche.percages-bois.titre",
  source:"planche.percages-bois.source",
  genre:"planche.percages-bois.genre",
  charniere:"planche.percages-bois.charniere",
  coulisse:"planche.percages-bois.coulisse",
  taquet:"planche.percages-bois.taquet",
  pas:"planche.percages-bois.pas",
  origineX:"planche.percages-bois.origineX",
  origineY:"planche.percages-bois.origineY",
  direction:"planche.percages-bois.direction",
  trous:"planche.percages-bois.trous",
  confirmer:"planche.percages-bois.confirmer",
  svg:"planche.percages-bois.svg",
  nonEvalue:"planche.percages-bois.nonEvalue",
  plan:"planche.percages-bois.plan",
  commande:"planche.percages-bois.commande",
  sourceAbsente:"planche.percages-bois.sourceAbsente",
} as const;
export function libellePercagesBois(k:keyof typeof LIBELLES_PERCAGES_BOIS){return tr(LIBELLES_PERCAGES_BOIS[k]);}
export interface SaisiePercagesBois{
  readonly reference:string;readonly genre:GenreQuincaillerieBois;readonly pas:string;readonly origineX:string;readonly origineY:string;
  readonly axe:"x"|"y"|"xy";readonly trous:string;
}
export const videPercagesBois=():SaisiePercagesBois=>({reference:"",genre:"charniere",pas:"",origineX:"",origineY:"",axe:"xy",trous:""});
const cle=(x:EntreeCatalogueBois)=>`${x.id}@${x.version}`;
function m(s:string):number|null{
  const a=/^([+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+))\s*(mm|cm|m)?$/i.exec(s.trim());
  if(!a)return null;
  const v=Number(a[1]!.replace(",","."))/(a[2]?.toLowerCase()==="mm"?1000:a[2]?.toLowerCase()==="cm"?100:1);
  return Number.isFinite(v)?v:null;
}
export function lirePercagesBois(s:SaisiePercagesBois,c:readonly EntreeCatalogueBois[]|null):ParametresOutilPercagesBois|null{
  const e=c?.find(x=>x.genre==="quincaillerie"&&cle(x)===s.reference), pas=m(s.pas),x=m(s.origineX),y=m(s.origineY);
  if(!e||pas===null||pas<=0||x===null||y===null||!s.trous.trim())return null;
  const v=s.trous.trim().split(/\n/).map(l=>l.split(";").map(m));
  if(v.length>500||v.some(l=>l.length!==4||l.some(x=>x===null)))return null;
  return {trame:{axe:s.axe,pas,origine:{x,y},source:"saisie"},gabarit:{ref:{id:e.id,version:e.version,source:e.source},genre:s.genre,
    percages:v.map(([x,y,diametre,profondeur])=>({x:x!,y:y!,diametre:diametre!,profondeur:profondeur!}))}};
}
interface Props{
  readonly s:SaisiePercagesBois;readonly onSaisie:(s:SaisiePercagesBois)=>void;readonly catalogue:readonly EntreeCatalogueBois[]|null;
  readonly lecture:boolean;readonly valide:boolean;readonly onConfirmer:()=>void;readonly onSvg:()=>void;readonly svgDisponible:boolean;
}
export function BarrePercagesBois({s,onSaisie,catalogue,lecture,valide,onConfirmer,onSvg,svgDisponible}:Props){
  const t=libellePercagesBois, outil=entreeOutil("quincaillerie-percages"),stop=(e:{stopPropagation():void})=>e.stopPropagation();
  return <div className="planche-options-outil planche-mur-barre" role="toolbar" aria-label={t("titre")} data-planche-percages-bois>
    <TeteOptions outil="percages-bois" nom={t("titre")} picto={outil.pictogramme} raccourci={outil.raccourci ?? ""} manque={!valide} />
    <label>{t("source")} <select value={s.reference} onChange={e=>onSaisie({...s,reference:e.target.value})} onKeyDown={stop} disabled={lecture} data-planche-percages-reference>
      <option value="">{t("nonEvalue")}</option>{catalogue?.filter(e=>e.genre==="quincaillerie").map(e=><option key={cle(e)} value={cle(e)} translate="no">{e.nom} · {e.reference} · {e.source} · v{e.version}</option>)}
    </select></label>
    <label>{t("genre")} <select value={s.genre} onChange={e=>onSaisie({...s,genre:e.target.value as GenreQuincaillerieBois})} onKeyDown={stop} disabled={lecture}>
      {GENRES_QUINCAILLERIE_BOIS.map(g=><option key={g} value={g}>{t(g)}</option>)}</select></label>
    {(["pas","origineX","origineY"] as const).map(k=><label key={k}>{t(k)} <ChampNombre value={s[k]} disabled={lecture} inputMode="decimal" onKeyDown={stop}
      onChange={e=>onSaisie({...s,[k]:e.target.value})} data-planche-percages-champ={k}/></label>)}
    <label>{t("direction")} <select value={s.axe} disabled={lecture} onKeyDown={stop} onChange={e=>onSaisie({...s,axe:e.target.value as SaisiePercagesBois["axe"]})}>
      {(["x","y","xy"] as const).map(a=><option key={a} value={a}>{a.toUpperCase()}</option>)}</select></label>
    <label>{t("trous")} <textarea value={s.trous} onChange={e=>onSaisie({...s,trous:e.target.value})} onKeyDown={stop} disabled={lecture} data-planche-percages-lignes/></label>
    <button type="button" disabled={lecture||!valide} onClick={onConfirmer} data-options-action="oui" data-planche-percages-confirmer>{t("confirmer")}</button>
    <button type="button" disabled={!svgDisponible} onClick={onSvg} data-options-action="oui" data-planche-percages-svg>{t("svg")}</button>
  </div>;
}
