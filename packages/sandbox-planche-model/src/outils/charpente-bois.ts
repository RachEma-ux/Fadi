/** F08.9 : une seule validation native, après aperçu explicite de la même saisie et de la même toiture. */
import { calculerCharpente, pointAxeCharpente, poserCharpente, trouverToitureCharpente, type ParametresCharpente, type RefusCharpente } from "../charpente-bois.js";
import type { Id, Modele } from "../geometrie-libre.js";
import { APERCU_VIDE, vue } from "./commun-formes.js";
import { viseeElement } from "./commun-modif.js";
import type { ContexteOutil, MachineOutil, Transition } from "./machine.js";

export interface EtatCharpente {
  readonly cible?: Id;
  readonly apercu?: { readonly modele:Modele; readonly id:Id; readonly p:ParametresCharpente };
  readonly erreur?: RefusCharpente;
}
export const MOTIFS_CHARPENTE: Record<RefusCharpente,string> = {
  source:"Sélectionnez une toiture native de la Planche.",
  type:"Charpente non évaluée pour ce type de toiture.",
  alteree:"La toiture source a été modifiée à la main ; charpente non évaluée.",
  parametres:"Saisissez l’entraxe, les sections et leur provenance.",
  complexite:"Charpente non évaluée : cet entraxe produit trop d’axes.",
  geometrie:"Charpente non évaluée : la géométrie ou la section ne convient pas.",
};
const cible = (e:EtatCharpente,ctx:ContexteOutil) => e.cible ?? (ctx.selection.length===1?ctx.selection[0]:undefined);
export function apercuCharpenteCourant(e:EtatCharpente,ctx:Pick<ContexteOutil,"modele"|"parametresCharpente"|"selection">) {
  const a=e.apercu;
  return !!a && a.modele===ctx.modele && a.p===ctx.parametresCharpente &&
    a.id===(e.cible??(ctx.selection.length===1?ctx.selection[0]:undefined));
}
function poser(e:EtatCharpente,ctx:ContexteOutil):Transition<EtatCharpente> {
  if (ctx.lecture || ctx.dans || !ctx.parametresCharpente || !apercuCharpenteCourant(e,ctx)) return {etat:e};
  const r=poserCharpente(ctx.modele,cible(e,ctx),ctx.parametresCharpente);
  return r.ok ? {etat:{},modele:r.modele,selection:[r.occurrence],operation:"Poser la charpente"} : {etat:{...e,erreur:r.motif}};
}
export const MACHINE_CHARPENTE_BOIS:MachineOutil<EtatCharpente> = {
  id:"charpente-bois",initial:()=>({}),
  configurer(e,option,_valeur,ctx) {
    if (option==="poser") return poser(e,ctx);
    if (option!=="apercu"||ctx.lecture||ctx.dans) return {etat:e};
    const id=cible(e,ctx),p=ctx.parametresCharpente;
    const r=calculerCharpente(ctx.modele,id,p??null);
    if (!r.ok) return {etat:{...e,erreur:r.motif}};
    return id&&p ? {etat:{cible:id,apercu:{modele:ctx.modele,id,p}}} : {etat:e};
  },
  traiter(e,ev,ctx) {
    if(ev.genre==="echap") return {etat:{}};
    if(ev.genre==="clic") {
      if(ctx.dans)return {etat:{erreur:"source"}};
      const {el}=viseeElement(ctx,ev);
      const id=el?.chemin[0];
      return trouverToitureCharpente(ctx.modele,id) && id
        ? {etat:{cible:id}} : {etat:{erreur:"source"}};
    }
    if(ev.genre==="touche"&&ev.touche==="Entree"&&ev.etat==="enfoncee")return poser(e,ctx);
    return {etat:e};
  },
  vue(e,ctx) {
    const r=apercuCharpenteCourant(e,ctx)?calculerCharpente(ctx.modele,cible(e,ctx),ctx.parametresCharpente??null):null;
    return vue(r?.ok?"Vérifiez les axes, puis posez la charpente.":"Choisissez une toiture puis préparez l’aperçu de la charpente.",
      null,null,r?.ok?{faces:[],lignes:r.axes.map(a=>[...pointAxeCharpente(a)])}:APERCU_VIDE,ctx,e.erreur?MOTIFS_CHARPENTE[e.erreur]:null);
  }
};
