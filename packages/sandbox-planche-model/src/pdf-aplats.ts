/** (F15.6) Contours simples en mm papier. Une topologie ambiguë n'est pas reconstruite. */
import type { PointPdf } from "./pdf-recu.js";

export type RegionAplat = readonly (readonly PointPdf[])[];
const EPS = 1e-8;
export const SOMMETS_APLAT_PDF_MAX = 256;
const croix = (a:PointPdf,b:PointPdf,c:PointPdf) => (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const aire = (p:readonly PointPdf[]) => p.reduce((s,a,i)=>s+croix(p[0]!,a,p[(i+1)%p.length]!),0)/2;
const proche = (a:PointPdf,b:PointPdf) => Math.hypot(a.x-b.x,a.y-b.y)<=EPS;
const borne = (a:number,b:number,c:number) => c>=Math.min(a,b)-EPS && c<=Math.max(a,b)+EPS;

function contact(a:PointPdf,b:PointPdf,c:PointPdf,d:PointPdf):boolean {
  const cote=(u:PointPdf,v:PointPdf,p:PointPdf)=>{
    const x=croix(u,v,p);
    return Math.abs(x)<=EPS*Math.hypot(v.x-u.x,v.y-u.y)?0:Math.sign(x);
  };
  const s=[cote(a,b,c),cote(a,b,d),cote(c,d,a),cote(c,d,b)] as const;
  const inclus=(u:PointPdf,v:PointPdf,p:PointPdf)=>borne(u.x,v.x,p.x)&&borne(u.y,v.y,p.y);
  return s[0]*s[1]<0 && s[2]*s[3]<0 || s[0]===0&&inclus(a,b,c) || s[1]===0&&inclus(a,b,d) ||
    s[2]===0&&inclus(c,d,a) || s[3]===0&&inclus(c,d,b);
}
function contient(c:readonly PointPdf[],q:PointPdf):boolean {
  let dedans=false;
  for(let i=0;i<c.length;i++){
    const a=c[i]!,b=c[(i+1)%c.length]!;
    if((a.y>q.y)!==(b.y>q.y)&&q.x<(b.x-a.x)*(q.y-a.y)/(b.y-a.y)+a.x) dedans=!dedans;
  }
  return dedans;
}
export function regionsAplat(contours:readonly (readonly PointPdf[])[], paire:boolean):RegionAplat[]|null {
  if(!contours.length||contours.reduce((acc,c)=>acc+c.length,0)>SOMMETS_APLAT_PDF_MAX)return null;
  const p=contours.map(c=>{
    const pts=c.filter((q,i)=>i===0||!proche(q,c[i-1]!));
    if(pts.length>1&&proche(pts[0]!,pts.at(-1)!))pts.pop();
    return {pts,aire:aire(pts)};
  }).sort((a,b)=>Math.abs(b.aire)-Math.abs(a.aire));
  if(p.some(c=>c.pts.length<3||!Number.isFinite(c.aire)||Math.abs(c.aire)<EPS))return null;
  for(let i=0;i<p.length;i++) for(let j=i;j<p.length;j++){
    const a=p[i]!.pts,b=p[j]!.pts;
    for(let u=0;u<a.length;u++) for(let v=0;v<b.length;v++){
      if(i===j && (v<=u+1||u===0&&v===b.length-1))continue;
      if(contact(a[u]!,a[(u+1)%a.length]!,b[v]!,b[(v+1)%b.length]!))return null;
    }
  }
  const sortie:PointPdf[][][]=[];
  const zones:{somme:number;remplie:boolean;face:number}[]=[];
  for(let i=0;i<p.length;i++){
    const c=p[i]!;
    let parent=-1;
    for(let j=i-1;j>=0;j--)if(contient(p[j]!.pts,c.pts[0]!)){parent=j;break;}
    const avant=zones[parent]??{somme:0,remplie:false,face:-1};
    const somme=avant.somme+(paire?1:Math.sign(c.aire));
    const remplie=paire?somme%2!==0:somme!==0;
    let face=avant.face;
    if(remplie&&!avant.remplie){
      face=sortie.length;
      sortie.push([c.aire>0?c.pts:[...c.pts].reverse()]);
    }else if(!remplie&&avant.remplie){
      sortie[face]!.push(c.aire<0?c.pts:[...c.pts].reverse());
      face=-1;
    }
    zones.push({somme,remplie,face});
  }
  return sortie;
}
