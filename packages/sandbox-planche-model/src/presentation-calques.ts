/** Lecture C2 des transformations visuelles de calques. Pas de lecture réseau, d'accès aux sources ni de moteur 3D. */
import type { SceneLecteur } from "./lecteur-presentation.js";
import type { Id, Modele } from "./geometrie-libre.js";
import { type PlanDeVol, instantsDesStations, plagesDuPlan, planALaProgression, planDeVolPresente } from "./plan-de-vol.js";
import { cleDuPlan, reglagesPresentationDe } from "./presentation.js";
import { modeleCompte } from "./variantes-vue.js";

export type EtapeCalqueC2 = { readonly calqueId:string; readonly visible:boolean;
  readonly decalageDebutM:number; readonly decalageFinM:number };
export type ChapitreCalquesC2 = { readonly clePlan:string; readonly calques:readonly EtapeCalqueC2[] };
export type PoseCalqueC2 = { readonly calqueId:string; readonly visible:boolean; readonly decalageM:number };

/**
 * Contrat pour l'adaptateur de présentation : IDs établis dans le diagramme déjà qualifié, version de composition
 * fixée par l'hôte. Le résultat remplace entièrement les surcharges transitoires précédentes ; une liste vide les retire. Ce contrôleur n'autorise ni ne
 * conserve de données et ne change jamais les altitudes du résultat géographique.
 *
 * Le mouvement s'achève à l'arrivée sur la station du plan, où « Suivant » s'arrête, et y reste ; au premier plan, dont la
 * station est le départ, il s'achève à la fin du plan. En mouvement réduit, pose finale fixe par chapitre. En lecture normale la pose ne dépend que de la progression
 * C2 (pas d'intégration temporelle), y compris en recul, accès direct ou répétition.
 */
export function preparerCalquesC2(s:SceneLecteur,calquesConnus:ReadonlySet<string>,chapitres:readonly ChapitreCalquesC2[]):
  ((t:number,mouvementReduit:boolean)=>readonly PoseCalqueC2[])|null {
  const cles=s.plans.map(cleDuPlan);
  // Deux plans de même clé (deux vues d'ensemble) partagent leur chapitre, comme leur son.
  if(s.plans.length!==s.vol.plans.length||!cles.length)return null;
  const plages=plagesDuPlan(s.vol);
  if(s.vol.plans.some(p=>!Number.isFinite(p.duree)||p.duree<=0)||
    plages.some(p=>!Number.isFinite(p.debut)||!Number.isFinite(p.fin)||p.fin<=p.debut))return null;
  const admission=new Set(cles);
  const prepares=new Map<string,readonly EtapeCalqueC2[]>();
  for(const {clePlan,calques} of chapitres) {
    if(!admission.has(clePlan)||prepares.has(clePlan))return null;
    const vus=new Set<string>();
    const copies:EtapeCalqueC2[]=[];
    for(const e of calques) {
      if(!calquesConnus.has(e.calqueId)||vus.has(e.calqueId)||typeof e.visible!=="boolean"||
        ![e.decalageDebutM,e.decalageFinM].every(v=>Number.isFinite(v)&&Math.abs(v)<=10000))return null;
      vus.add(e.calqueId);
      copies.push({calqueId:e.calqueId,visible:e.visible,decalageDebutM:e.decalageDebutM,decalageFinM:e.decalageFinM});
    }
    prepares.set(clePlan,copies);
  }
  return (t,mouvementReduit)=>{
    if(!Number.isFinite(t))return [];
    const i=planALaProgression(s.vol,t);
    const {debut,fin}=mouvementDuPlan(s.vol,i);
    const u=mouvementReduit?1:Math.min(1,Math.max(0,(t-debut)/(fin-debut)));
    return (prepares.get(cles[i]!)??[]).map(e=>({calqueId:e.calqueId,visible:e.visible,
      decalageM:e.decalageDebutM+(e.decalageFinM-e.decalageDebutM)*u}));
  };
}

/** Progressions entre lesquelles le mouvement d'un plan se joue. */
export function mouvementDuPlan(vol:PlanDeVol,i:number):{readonly debut:number;readonly fin:number} {
  const {debut,fin}=plagesDuPlan(vol)[i]!;
  return {debut,fin:i===0?fin:instantsDesStations(vol)[i]!};
}

/** Au-delà, les étiquettes en trop gardent leur place. */
export const LOCAUX_PAR_CALQUE_MAX = 1000;

export interface AnimationCalquesC2 {
  readonly calques: readonly {readonly id:string;readonly locaux:readonly string[]}[];
  readonly chapitres:readonly ChapitreCalquesC2[];
}
const cleSaine=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9_.:-]{1,100}$/.test(v);
const objet=(v:unknown):Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};

/** Références visuelles seulement. Un éclairage local ne peut suivre deux calques. */
export function lireAnimationCalquesC2(v:unknown):AnimationCalquesC2|null {
  const {calques,chapitres}=objet(v);
  if(!Array.isArray(calques)||!calques.length||calques.length>20||!Array.isArray(chapitres)||!chapitres.length||chapitres.length>100)return null;
  const ids=new Set<string>(), locauxVus=new Set<string>(), plansVus=new Set<string>();
  const refs: {id:string;locaux:string[]}[]=[];
  const durees: ChapitreCalquesC2[]=[];
  for(const ref of calques){
    const {id,locaux}=objet(ref);
    if(!cleSaine(id)||ids.has(id)||!Array.isArray(locaux)||locaux.length>LOCAUX_PAR_CALQUE_MAX)return null;
    ids.add(id);
    const liste:string[]=[];
    for(const local of locaux){
      if(!cleSaine(local)||locauxVus.has(local))return null;
      locauxVus.add(local);liste.push(local);
    }
    refs.push({id,locaux:liste});
  }
  for(const c of chapitres){
    const {clePlan,calques}=objet(c);
    if(!cleSaine(clePlan)||plansVus.has(clePlan)||!Array.isArray(calques)||calques.length>ids.size)return null;
    plansVus.add(clePlan);
    const poses:EtapeCalqueC2[]=[], vus=new Set<string>();
    for(const p of calques) {
      const {calqueId,visible,decalageDebutM,decalageFinM}=objet(p);
      if(!cleSaine(calqueId)||!ids.has(calqueId)||vus.has(calqueId)||typeof visible!=="boolean"||
        typeof decalageDebutM!=="number"||!Number.isFinite(decalageDebutM)||Math.abs(decalageDebutM)>10000||
        typeof decalageFinM!=="number"||!Number.isFinite(decalageFinM)||Math.abs(decalageFinM)>10000)return null;
      vus.add(calqueId);poses.push({calqueId,visible,decalageDebutM,decalageFinM});
    }
    durees.push({clePlan,calques:poses});
  }
  return {calques:refs,chapitres:durees};
}

/** Objets du premier niveau du dessin qui portent la balise : eux seuls bougent, un objet dans un groupe suit son groupe. */
export const objetsDuCalque=(m:Modele,balise:Id):Id[]=>
  Object.values(m.racine.occurrences).filter(o=>o.balise===balise&&!o.masquee).map(o=>o.id);

/**
 * Calques animés déclarés dans la Planche, pour les plans acceptés seulement. Les identifiants sont neutres : ni le nom ni
 * l'identifiant des balises ne sortent dans la scène. Une balise sans objet est laissée de côté. `null` : rien à jouer.
 */
export function calquesDuModele(m:Modele):{readonly animation:AnimationCalquesC2;readonly occurrences:ReadonlyMap<Id,string>}|null {
  const declares=reglagesPresentationDe(m).calques;
  const plans=declares&&planDeVolPresente(m)?.plans;
  if(!declares||!plans)return null;
  m=modeleCompte(m);
  const ids=new Map<Id,string>(), occurrences=new Map<Id,string>();
  const chapitres=[...new Set(plans.map(cleDuPlan))].flatMap(clePlan=>{
    const calques=(Object.hasOwn(declares,clePlan)?declares[clePlan]!:[]).flatMap(c=>{
      const objets=objetsDuCalque(m,c.balise);
      if(!objets.length)return [];
      const calqueId=ids.get(c.balise)??`c${ids.size+1}`;
      ids.set(c.balise,calqueId);
      for(const o of objets)occurrences.set(o,calqueId);
      return [{calqueId,visible:c.montree,decalageDebutM:c.montree?c.debut:0,decalageFinM:c.montree?c.fin:0}];
    });
    return calques.length?[{clePlan,calques}]:[];
  });
  return ids.size?{animation:{calques:[...ids.values()].map(id=>({id,locaux:[]})),chapitres},occurrences}:null;
}
