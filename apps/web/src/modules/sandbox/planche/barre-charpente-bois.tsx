import { TeteOptions } from "./tete-options";
import { ChampNombre } from "./champ-nombre";
import { entreeOutil, MOTIFS_CHARPENTE, type ParametresCharpente, type RefusCharpente, type Toiture } from "@parcours/sandbox-planche-model";
import { t } from "../messages";

const champs = { entraxe:"Entraxe des chevrons (mm)", largeurChev:"Largeur du chevron (mm)", hauteurChev:"Hauteur du chevron (mm)",
  largeurPanne:"Largeur de la panne (mm)", hauteurPanne:"Hauteur de la panne (mm)", provenance:"Provenance" } as const;
type Champ = keyof typeof champs;
export type SaisieCharpente = Readonly<Record<Champ,string>>;
export const charpenteVide = ():SaisieCharpente => ({entraxe:"",largeurChev:"",hauteurChev:"",largeurPanne:"",hauteurPanne:"",provenance:""});
function metres(s:string):number {
  const a=/^(\d+(?:[.,]\d+)?|[.,]\d+)\s*(mm|cm|m)?$/i.exec(s.trim());
  if(!a)return NaN;
  return Number(a[1]!.replace(",","."))/(a[2]?.toLowerCase()==="m"?1:a[2]?.toLowerCase()==="cm"?100:1000);
}
export function lireCharpente(s:SaisieCharpente):ParametresCharpente|null{
  const [entraxe,lC,hC,lP,hP]=[s.entraxe,s.largeurChev,s.hauteurChev,s.largeurPanne,s.hauteurPanne].map(metres) as [number,number,number,number,number];
  const provenance=s.provenance.trim();
  if(![entraxe,lC,hC,lP,hP].every(n=>Number.isFinite(n)&&n>0)||!provenance||provenance.length>250)return null;
  return {entraxe,chevron:[lC,hC],panne:[lP,hP],provenance};
}
interface Props {
  readonly s:SaisieCharpente; readonly changer:(s:SaisieCharpente)=>void;
  readonly toiture:Toiture|undefined; readonly niveau:string|undefined; readonly erreur:RefusCharpente|undefined;
  readonly lecture:boolean;readonly valide:boolean;readonly apercu:boolean;
  readonly configurer:(option:string,valeur:string)=>void;
}
export function BarreCharpenteBois({s,changer,toiture,niveau,erreur,lecture,valide,apercu,configurer}:Props){
  const o=entreeOutil("charpente-bois");
  return <div className="planche-options-outil planche-mur-barre" role="toolbar" aria-label="Charpente" data-planche-charpente>
    <TeteOptions outil="charpente-bois" nom="Charpente" picto={o.pictogramme} raccourci={o.raccourci ?? ""} manque={!valide || !toiture} />
    <output data-planche-charpente-toiture={toiture?.id??""}>
      {toiture ? <><span>Toiture</span> {toiture.id} · <span>{t(`planche.toiture.type.${toiture.type}`)}</span> ·
        <span>Niveau</span> {niveau??<span>Non rattaché</span>} · <span>Côté d’égout</span> {toiture.egout+1}</> : "Aucune toiture sélectionnée"}
    </output>
    {(Object.keys(champs) as Champ[]).map(k=><label key={k}>{champs[k]} <ChampNombre data-planche-charpente-champ={k} value={s[k]}
      inputMode={k==="provenance"?"text":"decimal"} maxLength={k==="provenance"?250:28}
      disabled={lecture} onChange={e=>changer({...s,[k]:e.target.value})} onKeyDown={e=>e.stopPropagation()}/></label>)}
    <button type="button" disabled={lecture||!valide||!toiture} onClick={()=>configurer("apercu","")} data-options-action="oui" data-planche-charpente-apercu>Aperçu</button>
    <button type="button" disabled={lecture||!apercu} onClick={()=>configurer("poser","")} data-options-action="oui" data-planche-charpente-poser>Poser la charpente</button>
    <span role="status" data-options-refus={erreur?"":undefined} data-planche-charpente-statut>{erreur?MOTIFS_CHARPENTE[erreur]:apercu?"Vérifiez les axes, puis posez la charpente.":""}</span>
    <span>Fermes, pannes intermédiaires et liteaux : non évalués.</span>
  </div>;
}
