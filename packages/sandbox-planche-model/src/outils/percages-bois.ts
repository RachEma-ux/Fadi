/** F08.7 : vise un panneau et affiche son gabarit qualifié avant toute modification. */
import { appliquer, composer, IDENTITE, matriceChemin, type Id, type Matrice4 } from "../geometrie-libre.js";
import { panneauDeOccurrence, type MetadonneesPanneau } from "../panneaux-bois.js";
import { percerPanneauBois } from "../quincaillerie-percages-natif.js";
import { verifierPercages, type GabaritPercagesBois, type TrameBois } from "../quincaillerie-percages-bois.js";
import { dot, normalize, sub, v3 } from "../vecteur.js";
import { APERCU_VIDE, vue } from "./commun-formes.js";
import { viseeElement } from "./commun-modif.js";
import type { MachineOutil } from "./machine.js";

export interface ParametresOutilPercagesBois {
  readonly gabarit:GabaritPercagesBois;
  readonly trame:TrameBois;
}
interface Cible {
  readonly id:Id;
  readonly dans?:Id;
  readonly panneau:MetadonneesPanneau;
  readonly pose:Matrice4;
}
interface Etat { readonly cible:Cible|null; readonly erreur:string|null; readonly dernier?:Id }
const initial=():Etat=>({cible:null,erreur:null});
const ERR="Perçages non évalués : vérifiez le panneau, la trame et la référence.";
const HORS_TRAME="Un perçage est hors de la trame saisie.";

export const MACHINE_PERCAGES_BOIS:MachineOutil<Etat>={
  id:"quincaillerie-percages",initial,
  traiter(e,ev,ctx){
    if(ev.genre==="echap")return {etat:initial()};
    if(ev.genre==="clic"){
      const {el}=viseeElement(ctx,ev);
      const id=el?.chemin.at(-1);
      if(!el||el.genre!=="face"||!id)return {etat:{cible:null,erreur:ERR}};
      const p=panneauDeOccurrence(ctx.modele,id)?.panneau;
      const M=matriceChemin(ctx.modele,el.chemin);
      if(!p||!M)return {etat:{cible:null,erreur:ERR}};
      const pose=composer(M,p.repere??IDENTITE), point=appliquer(pose,v3(0,0,p.epaisseur)), normale=normalize(sub(point,appliquer(pose,v3(0,0,p.epaisseur-1))));
      if(Math.abs(dot(normale,el.normale))<0.999||el.exterieur.some(p=>Math.abs(dot(sub(p,point),normale))>1e-6))return {etat:{cible:null,erreur:ERR}};
      const dans=el.chemin.at(-2);
      return {etat:{cible:{id,panneau:p,pose,...(dans?{dans}:{})},erreur:null}};
    }
    if(ev.genre==="touche"&&ev.touche==="Entree"&&ev.etat==="enfoncee"){
      const p=ctx.parametresPercagesBois,c=e.cible;
      if(!p||!c||ctx.lecture)return {etat:{...e,erreur:ERR}};
      const r=percerPanneauBois(ctx.modele,c.id,p.gabarit,p.trame,c.dans);
      return r.ok?{etat:{...initial(),dernier:c.id},modele:r.modele,operation:"Percer le panneau"}:{etat:{...e,erreur:r.motif==="hors-trame"?HORS_TRAME:ERR}};
    }
    return {etat:e};
  },
  vue(e,ctx){
    const c=e.cible,p=ctx.parametresPercagesBois;
    const v=c&&p?verifierPercages(c.panneau,p.gabarit,p.trame):null;
    const apercu=c&&v?.ok?{faces:[],lignes:v.percages.map(t=>Array.from({length:49},(_,i)=>{
      const a=i*2*Math.PI/48,r=t.diametre/2;
      return appliquer(c.pose,v3(t.x+r*Math.cos(a),t.y+r*Math.sin(a),c.panneau.epaisseur+0.0001));
    }))}:APERCU_VIDE;
    const erreur=e.erreur??(v&&!v.ok?(v.motif==="hors-trame"?HORS_TRAME:ERR):null);
    return vue(c?"Vérifiez les perçages puis confirmez avec Entrée.":"Visez la face supérieure du panneau à percer.",null,null,apercu,ctx,erreur);
  },
};
