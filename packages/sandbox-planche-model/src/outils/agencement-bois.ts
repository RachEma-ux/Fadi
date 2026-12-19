/** Raccord pur des deux outils bois F08.5/F08.6 au moteur natif et au champ Mesures. */
import { appliquer, composer, contexte, IDENTITE, inverserMatrice, matriceChemin, type Id, type Matrice4 } from "../geometrie-libre.js";
import { calculerFacades } from "../facades-caisson.js";
import { poserFacadesNatives, type ParametresFacadesNatives } from "../facades-caisson-natif.js";
import { convertirBoiteEnTiroir, type ParametresTiroir } from "../quincaillerie-facades-natif.js";
import { planLineaireDansNiche, poserLineaireNatif, type ConfigurationLineaire } from "../lineaire-caissons-natif.js";
import { analyserSaisie } from "../saisie-vcb.js";
import { type Inference } from "../inference.js";
import { type Vec3, add, dot, len, normalize, scale, sub, v3 } from "../vecteur.js";
import { viserBoite } from "./caisson.js";
import { APERCU_VIDE, contexteSaisie, mesures, viserLibre, vue } from "./commun-formes.js";
import { enLocal, viseeElement } from "./commun-modif.js";
import type { ContexteOutil, EvenementOutil, MachineOutil, Transition, VueOutil } from "./machine.js";

export type ParametresOutilAgencement =
  | { readonly mode:"facades"; readonly valeurs:ParametresFacadesNatives }
  | { readonly mode:"tiroir"; readonly valeurs:ParametresTiroir }
  | { readonly mode:"lineaire"; readonly valeurs:ConfigurationLineaire };

interface CibleFacade {
  readonly id:Id;
  readonly largeur:number;
  readonly hauteur:number;
  readonly placement:Matrice4;
}
interface EtatAgencement {
  readonly facade:CibleFacade|null;
  readonly tiroir:ReturnType<typeof viserBoite>;
  readonly inference:Inference|null;
  readonly a:Vec3|null;
  readonly b:Vec3|null;
  readonly distance:number|null;
  readonly message:string|null;
}
const initial=():EtatAgencement=>({ facade:null,tiroir:null,inference:null,a:null,b:null,distance:null,message:null });
const REFUS="Agencement non évalué : vérifiez la géométrie, les cotes et les références.";
const VOIR="Visez l’ouvrage dans la vue, puis confirmez.";
const TERMINER="Vérifiez l’aperçu et confirmez avec Entrée.";

function cibleFacade(ctx:ContexteOutil, ev:Extract<EvenementOutil,{genre:"clic"}>):CibleFacade|null {
  const { el,cible }=viseeElement(ctx,ev);
  if(el?.genre!=="face" || cible?.genre!=="occurrence")return null;
  const id=cible.id,o=contexte(ctx.modele,ctx.dans).occurrences[id];
  if(!o || o.verrouille)return null;
  const bois=ctx.modele.definitions[o.definition]?.donnees?.bois;
  if(bois?.format!=="caisson/1" || !bois.cotes || typeof bois.cotes!=="object")return null;
  const { largeur,hauteur }=bois.cotes as Record<string,unknown>;
  if(typeof largeur!=="number"||typeof hauteur!=="number")return null;
  const M=matriceChemin(ctx.modele,el.chemin.slice(0,el.chemin.indexOf(id)+1));
  if(!M)return null;
  const R=Array.isArray(bois.repereLocal) && bois.repereLocal.length===16 && bois.repereLocal.every(x=>typeof x==="number"&&Number.isFinite(x))?bois.repereLocal:IDENTITE;
  const T=composer(M,R), I=inverserMatrice(T);
  if(!I)return null;
  const avant=normalize(sub(appliquer(T,v3(0,-1,0)),appliquer(T,v3(0,0,0))));
  if(Math.abs(dot(avant,el.normale))<0.999 || el.exterieur.some(v=>appliquer(I,v).y>1e-6))return null;
  return {id,largeur,hauteur,placement:T};
}
function longueur(e:EtatAgencement):number|null{
  return e.a && e.b ? e.distance ?? len(sub(e.b,e.a)) : null;
}
function finLigne(e:EtatAgencement):Vec3|null{
  if(!e.a || !e.b)return null;
  const d=sub(e.b,e.a);
  return len(d)>1e-7 && e.distance!==null?add(e.a,scale(normalize(d),e.distance)):e.b;
}

function confirmer(e:EtatAgencement, ctx:ContexteOutil):Transition<EtatAgencement>{
  const p=ctx.parametresAgencement;
  if(ctx.lecture || !p)return {etat:{...e,message:REFUS}};
  const b=finLigne(e);
  const r=p.mode==="facades"?e.facade&&poserFacadesNatives(ctx.modele,e.facade.id,p.valeurs,ctx.dans)
     :p.mode==="tiroir"?e.tiroir&&convertirBoiteEnTiroir(ctx.modele,e.tiroir.id,e.tiroir.axes,p.valeurs,ctx.dans)
     :e.a&&b&&poserLineaireNatif(ctx.modele,{a:enLocal(ctx).point(e.a),b:enLocal(ctx).point(b)},p.valeurs,ctx.dans);
  if(!r?.ok)return {etat:{...e,message:REFUS}};
  return {etat:initial(),modele:r.modele,selection:[r.occurrence],operation:p.mode==="facades"?"Poser les façades du caisson":p.mode==="tiroir"?"Convertir en tiroir":"Poser le linéaire"};
}
function machine(lineaire:boolean):MachineOutil<EtatAgencement>{
  return {id:lineaire?"lineaire-niche":"facades-tiroirs",initial,
    traiter(e,ev,ctx){
      if(ev.genre==="echap")return {etat:initial()};
      if(ev.genre==="touche"&&ev.touche==="Entree"&&ev.etat==="enfoncee")return confirmer(e,ctx);
      if(ev.genre==="saisie"&&lineaire){
        const r=analyserSaisie(ev.texte,contexteSaisie("longueur",ctx));
        return {etat:r.genre==="longueur"&&r.valeur>0&&Number.isFinite(r.valeur)?{...e,distance:r.valeur,message:null}:{...e,message:REFUS}};
      }
      if(!lineaire&&ev.genre==="clic"){
        const type=ctx.parametresAgencement?.mode;
        const facade=type==="facades"?cibleFacade(ctx,ev):null;
        const tiroir=type==="tiroir"?viserBoite(ctx,ev):null;
        return {etat:{...e,facade,tiroir,message:facade||tiroir?null:REFUS}};
      }
      if(lineaire&&(ev.genre==="survol"||ev.genre==="clic")){
        const { inference }=viserLibre(ctx,ev);
        if(ev.genre==="survol"||e.b)return {etat:{...e,inference}};
        return {etat:e.a?{...e,inference,b:inference.point,message:null}:{...e,inference,a:inference.point,message:null}};
      }
      return {etat:e};
    },
    vue(e,ctx){
      const p=ctx.parametresAgencement;
      let apercu:VueOutil["apercu"]=APERCU_VIDE;
      let note:string|null=null;
      if(p?.mode==="facades"&&e.facade){
        const f=e.facade;
        const q=calculerFacades({largeur:f.largeur,hauteur:f.hauteur,rangs:p.valeurs.rangs,colonnes:p.valeurs.colonnes},
          p.valeurs.jeux,p.valeurs.recouvrement,p.valeurs.profil,p.valeurs.epaisseur,p.valeurs.cadre);
        if(q.ok)apercu={lignes:q.facades.flatMap(fa=>fa.pieces.map(b=>{
          const t=(x:number,z:number)=>appliquer(f.placement,v3(x,-0.0001,z));
          return [t(b.x.debut,b.z.debut),t(b.x.fin,b.z.debut),t(b.x.fin,b.z.fin),t(b.x.debut,b.z.fin),t(b.x.debut,b.z.debut)];
        })),faces:[]};
      }
      const b=finLigne(e)??e.inference?.point,L=longueur(e);
      if(p?.mode==="lineaire"&&e.a&&b){
        const a=e.a;
        apercu={lignes:[[a,b]],faces:[]};
        if(L!==null&&L>1e-7){
          const q=planLineaireDansNiche(L,p.valeurs);
          if(q.ok){
            const u=normalize(sub(b,a));
            const v=v3(-u.y,u.x,0), dep=p.valeurs.module.profondeur;
            apercu={lignes:q.plan.modules.map(m=>{
              const i=add(a,scale(u,m.debut+q.debut)),j=add(a,scale(u,m.fin+q.debut));
              return [i,j,add(j,scale(v,dep)),add(i,scale(v,dep)),i];
            }),faces:[]};
            if(q.plan.alerteSeuil)note="Un fileur est plus étroit que le seuil saisi.";
          }
        }
      }
      const m=lineaire?mesures("Longueur du linéaire",L===null?"":String(L).replace(".",ctx.separateurDecimal),contexteSaisie("longueur",ctx)):null;
      const v=vue(e.b||e.facade||e.tiroir?TERMINER:VOIR,m,e.inference,apercu,ctx,e.message);
      return note?{...v,note}:v;
    },
  };
}
export const MACHINE_FACADES_TIROIRS=machine(false);
export const MACHINE_LINEAIRE_NICHE=machine(true);
