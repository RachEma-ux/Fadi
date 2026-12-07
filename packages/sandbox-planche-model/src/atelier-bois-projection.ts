/** F08.8 : les quatre projections d’atelier réutilisent le projecteur natif, sans autre modèle de dessin. */
import { appliquer, boiteOccurrence, contexte, IDENTITE, inverserMatrice, matriceChemin, type Id, type Matrice4, type Modele } from "./geometrie-libre.js";
import { projeterPlan, repereVue, type P2, type PlanProjete, type VueProjection } from "./plan-vectoriel.js";
import { valeurPleine } from "./cotes.js";
import { dot, v3 } from "./vecteur.js";

export const VUES_ATELIER_BOIS=["face","cote","dessus","coupe"] as const;
export type VueAtelierBois=typeof VUES_ATELIER_BOIS[number];
export interface FenetreAtelierBois {readonly occurrence:Id;readonly vue:VueAtelierBois}
export function estFenetreAtelierBois(x:unknown):x is FenetreAtelierBois{
  if(typeof x!=="object"||x===null||Array.isArray(x))return false;
  const w=x as Record<string,unknown>;
  return Object.keys(w).every(k=>k==="occurrence"||k==="vue") && typeof w.occurrence==="string" && /^[A-Za-z0-9._-]{1,100}$/.test(w.occurrence)
    && VUES_ATELIER_BOIS.includes(w.vue as VueAtelierBois);
}

interface CoteAtelier {readonly lignes:readonly (readonly P2[])[];readonly etiquette:P2;readonly texte:string}
export interface DessinAtelierBois {
  readonly plan:PlanProjete;
  readonly cotes:readonly CoteAtelier[];
  readonly titre:string;
}
const DIRECTIONS:Record<VueAtelierBois,VueProjection>={
  face:{direction:v3(0,1,0),haut:v3(0,0,1)},
  cote:{direction:v3(-1,0,0),haut:v3(0,0,1)},
  dessus:{direction:v3(0,0,-1),haut:v3(0,1,0)},
  coupe:{direction:v3(0,1,0),haut:v3(0,0,1)},
};
export const TITRES_ATELIER_BOIS:Readonly<Record<VueAtelierBois,string>>={face:"Face atelier",cote:"Côté atelier",dessus:"Dessus atelier",coupe:"Coupe atelier"};

function isoler(m:Modele,id:Id):Modele|null {
  const occ=m.racine.occurrences[id];
  const d=occ?m.definitions[occ.definition]:null;
  const b=d?.donnees?.bois;
  if(!occ||!b||!["caisson/1","lineaire/1","tiroir/1"].includes(b.format as string))return null;
  const R=b.repereLocal===undefined?IDENTITE:b.repereLocal;
  if(!Array.isArray(R)||R.length!==16||!R.every(x=>typeof x==="number"&&Number.isFinite(x)))return null;
  const T=inverserMatrice(R as Matrice4);
  if(!T)return null;
  const {masquee:_a,...o}=occ;
  return {...m,racine:{sommets:{},aretes:{},faces:{},courbes:{},occurrences:{[id]:{...o,transformation:T}}}};
}

export function projectionAtelierBois(m:Modele,w:FenetreAtelierBois,echelle:number,sep:"."|","=","):DessinAtelierBois|null {
  const extrait=isoler(m,w.occurrence);
  if(!extrait||!Number.isFinite(echelle)||echelle<=0)return null;
  const b=boiteOccurrence(extrait,w.occurrence);
  if(!b)return null;
  const q=w.vue==="coupe"?{
    id:"coupe-atelier",nom:TITRES_ATELIER_BOIS.coupe,origine:v3(0,(b.max.y+b.min.y)/2,0),normale:v3(0,-1,0),
    u:v3(1,0,0),w:v3(0,0,1),demiU:(b.max.x-b.min.x)/2,demiW:(b.max.z-b.min.z)/2,actif:true,inverse:false,
  }:null;
  const vue=DIRECTIONS[w.vue],plan=projeterPlan(extrait,vue,{plan:q});
  const cadre=plan.cadre;
  if(!cadre)return null;
  const p=repereVue(vue),cotes:CoteAtelier[]=[];
  const e=3*echelle/1000; // 3 mm papier entre dessin et cote, convention graphique de cette feuille.
  const ajouter=(a:P2,b:P2,horiz:boolean,recul:number)=>{
    const L=horiz?b.x-a.x:b.y-a.y;
    if(!(L>1e-7))return;
    const c=horiz?{...a,y:a.y-recul}:{...a,x:a.x-recul};
    const d=horiz?{...b,y:b.y-recul}:{...b,x:b.x-recul};
    const milieu={x:(c.x+d.x)/2,y:(c.y+d.y)/2};
    cotes.push({lignes:[[a,c],[c,d],[d,b]],etiquette:milieu,texte:valeurPleine(L,sep)});
  };
  const {min,max}=cadre;
  ajouter(min,{x:max.x,y:min.y},true,2*e);
  ajouter(min,{x:min.x,y:max.y},false,e);
  // Largeurs de façades : dériver les emprises des groupes natifs, non pas des libellés ni de l’ordre des pièces.
  if(w.vue==="face"){
    const c=contexte(extrait,w.occurrence);
    for(const a of Object.values(c.occurrences)){
      const d=extrait.definitions[a.definition];
      if(d?.donnees?.bois?.format!=="facades/1")continue;
      for(const f of Object.values(d.contenu.occurrences)){
        const M=matriceChemin(extrait,[w.occurrence,a.id,f.id]);
        const boite=boiteOccurrence(extrait,f.id,[w.occurrence,a.id,f.id]);
        if(!M||!boite)continue;
        const pts=[appliquer(IDENTITE,boite.min),appliquer(IDENTITE,boite.max)];
        const xs=pts.map(x=>dot(x,p.x)).sort((a,b)=>a-b);
        const ys=pts.map(x=>dot(x,p.y)).sort((a,b)=>a-b);
        ajouter({x:xs[0]!,y:ys[0]!},{x:xs[1]!,y:ys[0]!},true,e);
      }
    }
  }
  return {plan,cotes,titre:TITRES_ATELIER_BOIS[w.vue]};
}
