import type { Feuille } from "./annotations.js";
import { appliquerEtatScene } from "./balises-l4.js";
import { projectionFenetre, vuePerimee } from "./feuilles.js";
import type { Id, Modele } from "./geometrie-libre.js";
import { projeterPlan, svgPlan, type PlanProjete, type VueProjection } from "./plan-vectoriel.js";
import { modeleDeVariante } from "./variantes.js";
import { DETAIL_OMIS_DEFAUT, baliseCacheeALEchelle, omettreDetails } from "./vues-derivees.js";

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
function former(m:Modele, source:SourceComparaison):{p:PlanProjete;echelle:number;cachees:"pointille"|"masquees"}|null {
  if(source.type==="plan"){
    const f:Feuille|undefined=m.annotations?.feuilles?.[source.feuilleId];
    const w=f?.fenetres.find(x=>x.id===source.fenetre);
    if (!f||!w||w.elevation||w.nature==="perspective"||w.nature==="axonometrie"||vuePerimee(m,w,f.fenetres)) return null;
    const brut=projectionFenetre(m,w,{fenetres:f.fenetres}).plan;
    // Même visibilité que la feuille (composerFeuille) : balises cachées par la fenêtre ou au-delà de leur échelle, poches retirées.
    const cachees=new Set(w.remplacements?.cachees??[]);
    const cachee=(b:Id|undefined)=>Boolean(b&&(cachees.has(b)||baliseCacheeALEchelle(m,b,w.echelle)));
    // Et même seuil de détail (D7-F11-065) : un trait omis sur la feuille n'est pas une différence documentaire.
    const seuil=w.detailOmis??(w.nature==="plan-etage"?DETAIL_OMIS_DEFAUT:0);
    const p:PlanProjete={...brut,traits:omettreDetails(brut.traits.filter(t=>!cachee(t.balise)),1000/w.echelle,seuil),
      poches:w.remplacements?.poche==="aucun"?[]:brut.poches.filter(po=>!cachee(po.balise))
        // « Poché gris » : aplat sans le motif de la matière, comme sur la feuille.
        .map(po=>w.remplacements?.poche==="gris"?{...po,materiau:null}:po)};
    // La feuille dessine en tirets les lignes cachées (dont ce qui est au-dessus de la coupe d'un plan d'étage).
    return p.cadre&&p.traits.length?{p,echelle:w.echelle,cachees:"pointille"}:null;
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
  return p.cadre&&p.traits.length?{p,echelle:s?.echelle??100,cachees:"masquees"}:null;
}
interface ProjectionDocumentaire {
  readonly p: PlanProjete;
  readonly echelle: number;
  readonly cachees: "pointille" | "masquees";
  readonly modele: Modele;
}
export type ProjectionsDocumentaires = readonly [ProjectionDocumentaire|null,ProjectionDocumentaire|null];
/** Coût géométrique : calculer une fois pour le modèle, les variantes choisies et les points de vue, jamais pour un zoom. */
export function preparerComparaisonDocumentaire(m:Modele, gauche:Id|null,droite:Id|null,
  sourceA:SourceComparaison,sourceB:SourceComparaison,synchronise:boolean):ProjectionsDocumentaires {
  if(gauche===droite) return [null,null];
  const calcul=(id:Id|null, source:SourceComparaison):ProjectionDocumentaire|null=>{
    if(id!==null&&!m.annotations?.variantes?.[id])return null;
    const modele=modeleDeVariante(m,id);
    const projection=former(modele,source);
    return projection?{...projection,modele}:null;
  };
  return [calcul(gauche,sourceA),calcul(droite,synchronise?sourceA:sourceB)];
}
/** Coût d’affichage : recadrer une projection existante et la sérialiser au format natif. */
export function rendreComparaisonDocumentaire(projections:ProjectionsDocumentaires,
  zoomA:number,zoomB:number,synchronise:boolean):ComparaisonDocumentaire {
  const [a,b]=projections;
  const cadre=synchronise&&a?.p.cadre&&b?.p.cadre?joint(a.p.cadre,b.p.cadre):null;
  const image=(p:ProjectionDocumentaire|null,zoom:number):VueComparee|null=>{
    if(!p?.p.cadre)return null;
    const plan=cadrer(p.p,cadre??p.p.cadre,zoom);
    const svg=svgPlan(plan,p.modele,{echelle:p.echelle,cachees:p.cachees,traits:{vu:.18,coupe:.5,cache:.13}});
    return {svg,echelle:p.echelle,cadre:plan.cadre!};
  };
  return [image(a,zoomA),image(b,synchronise?zoomA:zoomB)];
}
/** Réemploie les modèles de variantes et les projections vectorielles natives, jamais une scène supplémentaire. */
export function comparerDocumentsVariantes(m:Modele,gauche:Id|null,droite:Id|null,
  sourceA:SourceComparaison,sourceB:SourceComparaison,synchronise:boolean):ComparaisonDocumentaire {
  return rendreComparaisonDocumentaire(preparerComparaisonDocumentaire(m,gauche,droite,sourceA,sourceB,synchronise),
    sourceA.zoom,sourceB.zoom,synchronise);
}
