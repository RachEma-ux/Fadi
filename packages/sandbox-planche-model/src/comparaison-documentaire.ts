import type { Feuille } from "./annotations.js";
import { appliquerEtatScene } from "./balises-l4.js";
import { projectionFenetre, vuePerimee } from "./feuilles.js";
import type { Id, Modele } from "./geometrie-libre.js";
import { projeterPlan, svgPlan, type PlanProjete, type VueProjection } from "./plan-vectoriel.js";
import { modeleDeVariante } from "./variantes.js";

export type SourceComparaison =
  | {readonly type:"vue";readonly scene:Id | null;readonly angle:number;readonly zoom:number}
  | {readonly type:"plan";readonly feuilleId:Id;readonly fenetre:string;readonly zoom:number};
export interface VueComparee {readonly svg:string;readonly echelle:number;readonly cadre:NonNullable<PlanProjete["cadre"]>}
export type ComparaisonDocumentaire = readonly [VueComparee|null,VueComparee|null];
function cadrer(p:PlanProjete,cadre:NonNullable<PlanProjete["cadre"]>,zoom:number):PlanProjete {
  const z=Number.isFinite(zoom)?Math.min(4,Math.max(0.5,zoom)):1;
  const x=(cadre.min.x+cadre.max.x)/2,y=(cadre.min.y+cadre.max.y)/2;
  const dx=Math.max(0.001,(cadre.max.x-cadre.min.x)/(2*z));
  const dy=Math.max(0.001,(cadre.max.y-cadre.min.y)/(2*z));
  return {...p,cadre:{min:{x:x-dx,y:y-dy},max:{x:x+dx,y:y+dy}}};
}
const joint = (a:NonNullable<PlanProjete["cadre"]>,b:NonNullable<PlanProjete["cadre"]>)=>({
  min:{x:Math.min(a.min.x,b.min.x),y:Math.min(a.min.y,b.min.y)},
  max:{x:Math.max(a.max.x,b.max.x),y:Math.max(a.max.y,b.max.y)},
});
function former(m:Modele, source:SourceComparaison):{p:PlanProjete;echelle:number}|null {
  if(source.type==="plan"){
    const f:Feuille|undefined=m.annotations?.feuilles?.[source.feuilleId];
    const w=f?.fenetres.find(x=>x.id===source.fenetre);
    if (!f||!w||w.elevation||w.nature==="perspective"||w.nature==="axonometrie"||vuePerimee(m,w,f.fenetres)) return null;
    const p=projectionFenetre(m,w,{fenetres:f.fenetres}).plan;
    return p.cadre&&p.traits.length?{p,echelle:w.echelle}:null;
  }
  const s=source.scene?m.annotations?.scenes?.[source.scene]:undefined;
  if (source.scene&&(!s||s.projection!=="parallele")) return null;
  const a=(Number.isFinite(source.angle)?source.angle:0)*Math.PI/180;
  const direction=s
    ? {x:s.cible.x-s.position.x,y:s.cible.y-s.position.y,z:s.cible.z-s.position.z}
    : {x:Math.cos(a),y:Math.sin(a),z:-0.72};
  if (Math.hypot(direction.x,direction.y,direction.z)<1e-8) return null;
  const haut=Math.hypot(direction.x,direction.y)<1e-8?{x:0,y:1,z:0}:{x:0,y:0,z:1};
  const v:VueProjection={direction,haut};
  const p=projeterPlan(s?.etat?appliquerEtatScene(m,s.etat):m,v,{plan:null});
  return p.cadre&&p.traits.length?{p,echelle:s?.echelle??100}:null;
}
/** Réemploie les modèles de variantes et les projections vectorielles natives, jamais une scène ou un moteur supplémentaire. */
export function comparerDocumentsVariantes(m:Modele, gauche:Id|null,droite:Id|null,
  sourceA:SourceComparaison,sourceB:SourceComparaison,synchronise:boolean):ComparaisonDocumentaire {
  if(gauche===droite) return [null,null];
  const ma=gauche===null||m.annotations?.variantes?.[gauche]?modeleDeVariante(m,gauche):null;
  const mb=droite===null||m.annotations?.variantes?.[droite]?modeleDeVariante(m,droite):null;
  const b = synchronise ? sourceA : sourceB;
  const pa=ma?former(ma,sourceA):null,pb=mb?former(mb,b):null;
  const cadre=synchronise&&pa?.p.cadre&&pb?.p.cadre?joint(pa.p.cadre,pb.p.cadre):null;
  const image=(p:typeof pa, source:SourceComparaison,mm:Modele|null):VueComparee|null=>{
    if(!p?.p.cadre||!mm)return null;
    const plan=cadrer(p.p,cadre??p.p.cadre,source.zoom);
    const svg=svgPlan(plan,mm,{echelle:p.echelle,cachees:"masquees",traits:{vu:.18,coupe:.5,cache:.13}});
    return {svg,echelle:p.echelle,cadre:plan.cadre!};
  };
  return [image(pa,sourceA,ma),image(pb,b,mb)];
}
