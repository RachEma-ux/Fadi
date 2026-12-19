import { baseDuPlan } from "./geometrie-libre.js";
import { ajusterPlan } from "./nuage-points.js";
import { repereDepuisFace } from "./reperes.js";
import { add,dot,scale,sub,type Vec3 } from "./vecteur.js";

type P2 = { readonly x:number;readonly y:number };
const EPS=1e-8;
const orientation=(a:P2,b:P2,c:P2)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);

/** Propose le repère natif et l'enveloppe convexe des mesures projetées, sans inventer une taille de face. */
export function proposerPosePlanNuage(points:readonly Vec3[]){
  if(points.some(p=>![p.x,p.y,p.z].every(Number.isFinite)))return {ok:false,erreur:"non-fini"} as const;
  const plan=ajusterPlan(points);
  if(!plan.ok)return plan;
  const r=repereDepuisFace(plan.origine,plan.normale,baseDuPlan(plan.normale).u);
  if(!r.ok)return {ok:false,erreur:"non-fini"} as const;
  const {repere}=r;
  const places=points.map(p=>{
    const d=sub(p,repere.origine);
    return {x:dot(d,repere.x),y:dot(d,repere.y)};
  }).sort((a,b)=>a.x-b.x||a.y-b.y);
  const uniques=places.filter((p,i)=>!i||Math.hypot(p.x-places[i-1]!.x,p.y-places[i-1]!.y)>EPS);
  const chaine=(ps:readonly P2[])=>{
    const brin:P2[]=[];
    for(const p of ps){
      while(brin.length>=2&&orientation(brin.at(-2)!,brin.at(-1)!,p)<=EPS*EPS)brin.pop();
      brin.push(p);
    }
    return brin.slice(0,-1);
  };
  const hull=[...chaine(uniques),...chaine([...uniques].reverse())];
  if(hull.length<3)return {ok:false,erreur:"alignes"} as const;
  const contour=hull.map(p=>add(repere.origine,add(scale(repere.x,p.x),scale(repere.y,p.y))));
  return {ok:true,plan,repere,contour} as const;
}
