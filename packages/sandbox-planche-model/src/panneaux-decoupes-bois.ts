/** Remplacement natif du contour d'un panneau pour les fileurs et réservations. Unités : mètres. */
import { contexte, remplacerFaces, type FaceExplicite, type Id, type Modele } from "./geometrie-libre.js";
import { cross, normalize, sub, v3, type Vec3 } from "./vecteur.js";
export type PointPlanBois = readonly [number, number];
export interface ReservationPlateau { readonly x:number; readonly y:number; readonly largeur:number; readonly profondeur:number }
const EPS = 1e-7;
const aire = (p:readonly PointPlanBois[]) => p.reduce((s,q,i)=>{ const r=p[(i+1)%p.length]!; return s+q[0]*r[1]-r[0]*q[1]; },0)/2;
const dans = (p:PointPlanBois,c:readonly PointPlanBois[]) => c.every((a,i)=>{
  const b=c[(i+1)%c.length]!;
  const dx=b[0]-a[0],dy=b[1]-a[1]; const L=Math.hypot(dx,dy);
  return L>EPS && (dx*(p[1]-a[1])-dy*(p[0]-a[0]))/L > EPS;
});

export function contourReservations(largeur:number, profondeur:number, reserves:readonly ReservationPlateau[]): readonly PointPlanBois[][]|null {
  if(reserves.length>32 || !(largeur>EPS) || !(profondeur>EPS))return null;
  const trous:PointPlanBois[][]=[];
  for (const [i,a] of reserves.entries()) {
    if(![a.x,a.y,a.largeur,a.profondeur].every(Number.isFinite) || !(a.largeur>EPS) || !(a.profondeur>EPS)
      || a.x<=EPS || a.y<=EPS || a.x+a.largeur>=largeur-EPS || a.y+a.profondeur>=profondeur-EPS) return null;
    if(reserves.slice(0,i).some(b=>a.x<=b.x+b.largeur+EPS && a.x+a.largeur+EPS>=b.x
      && a.y<=b.y+b.profondeur+EPS && a.y+a.profondeur+EPS>=b.y))return null;
    trous.push([[a.x,a.y],[a.x,a.y+a.profondeur],[a.x+a.largeur,a.y+a.profondeur],[a.x+a.largeur,a.y]]);
  }
  return trous;
}

/** Le contour est convexe et direct ; les trous sont inverses et ne se chevauchent pas (vus par contourReservations). */
export function panneauAdapteAuPlan(m:Modele, id:Id, epaisseur:number, contour:readonly PointPlanBois[], trous:readonly PointPlanBois[][]=[]):Modele|null {
  if(!Number.isFinite(epaisseur) || epaisseur<=EPS || contour.length<3 || aire(contour)<=EPS**2 || contour.some(p=>!p.every(Number.isFinite)))return null;
  if(trous.some(t=>t.length<3 || aire(t)>=-(EPS**2) || t.some(p=>!p.every(Number.isFinite) || !dans(p,contour))))return null;
  const boucles=[contour,...trous];
  const ring=(c:readonly PointPlanBois[],z:number)=>c.map(p=>v3(p[0],p[1],z));
  const faces:FaceExplicite[]=[
    {boucles:boucles.map(c=>ring(c,0).reverse()),normale:v3(0,0,-1)},
    {boucles:boucles.map(c=>ring(c,epaisseur)),normale:v3(0,0,1)},
  ];
  for(const c of boucles){
    const a=ring(c,0), b=ring(c,epaisseur);
    for(let i=0;i<c.length;i++){
      const j=(i+1)%c.length;
      if(Math.hypot(a[j]!.x-a[i]!.x,a[j]!.y-a[i]!.y)<=EPS)return null;
      const boucle:Vec3[]=[a[i]!,a[j]!,b[j]!,b[i]!];
      const normale=normalize(cross(sub(boucle[1]!,boucle[0]!),sub(boucle[2]!,boucle[1]!)));
      faces.push({boucles:[boucle],normale});
    }
  }
  return remplacerFaces(m,Object.keys(contexte(m,id).faces),faces,[],{dans:id}).modele;
}
