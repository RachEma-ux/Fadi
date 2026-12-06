/** Découpe de points mesurés par emprise horizontale : pur, en mètres dans le repère du projet. */
export type PointRecadrageNuage = Readonly<{ x:number; y:number }>;
export type RefusRecadrageNuage = "nombre"|"coordonnees"|"doublon"|"croisement"|"aire";
const TOL=1e-7;
const prod=(a:PointRecadrageNuage,b:PointRecadrageNuage,c:PointRecadrageNuage)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const proche=(a:PointRecadrageNuage,b:PointRecadrageNuage)=>Math.hypot(a.x-b.x,a.y-b.y)<=TOL;
const cote=(p:PointRecadrageNuage,a:PointRecadrageNuage,b:PointRecadrageNuage)=>{
  const v=prod(a,b,p), e=TOL*Math.hypot(b.x-a.x,b.y-a.y);
  return v>e?1:v< -e?-1:0;
};
const surSegment=(p:PointRecadrageNuage,a:PointRecadrageNuage,b:PointRecadrageNuage)=>
  cote(p,a,b)===0&&p.x>=Math.min(a.x,b.x)-TOL&&p.x<=Math.max(a.x,b.x)+TOL&&p.y>=Math.min(a.y,b.y)-TOL&&p.y<=Math.max(a.y,b.y)+TOL;
function croisement(a:PointRecadrageNuage,b:PointRecadrageNuage,c:PointRecadrageNuage,d:PointRecadrageNuage):boolean{
  const ab1=cote(c,a,b),ab2=cote(d,a,b),cd1=cote(a,c,d),cd2=cote(b,c,d);
  return ab1*ab2<0&&cd1*cd2<0 || (ab1===0&&surSegment(c,a,b)) || (ab2===0&&surSegment(d,a,b)) || (cd1===0&&surSegment(a,c,d)) || (cd2===0&&surSegment(b,c,d));
}
export function controlerPolygoneNuage(p:readonly PointRecadrageNuage[]):RefusRecadrageNuage|null{
  if(p.length<3||p.length>128)return "nombre";
  if(p.some(s=>!Number.isFinite(s.x)||!Number.isFinite(s.y)))return "coordonnees";
  if(p.some((s,i)=>p.slice(i+1).some(t=>proche(s,t))))return "doublon";
  for(let i=0;i<p.length;i++){
    const a=p[i]!, b=p[(i+1)%p.length]!, c=p[(i+2)%p.length]!;
    if(cote(c,a,b)===0&&(surSegment(c,a,b)||surSegment(a,b,c)))return "croisement";
    for(let j=i+2;j<p.length;j++){
      if(i===0&&j===p.length-1)continue;
      if(croisement(a,b,p[j]!,p[(j+1)%p.length]!))return "croisement";
    }
  }
  const aire=p.reduce((s,a,i)=>s+prod(p[0]!,a,p[(i+1)%p.length]!),0);
  return Math.abs(aire)>TOL*TOL?null:"aire";
}
/** Un point sur le bord est conservé. Le contour a été contrôlé avant usage. */
export function dansPolygoneNuage(point:PointRecadrageNuage,p:readonly PointRecadrageNuage[]):boolean{
  let dedans=false;
  for(const [i,a] of p.entries()){
    const b=p[(i+1)%p.length]!;
    if(surSegment(point,a,b))return true;
    if((a.y>point.y)!==(b.y>point.y) && point.x-a.x<(b.x-a.x)*(point.y-a.y)/(b.y-a.y))dedans=!dedans;
  }
  return dedans;
}
export interface FiltreNuage {
  readonly tranche?: Readonly<{altitude:number;epaisseur:number}>;
  readonly boite?: Readonly<{xmin:number;ymin:number;xmax:number;ymax:number}>|null;
  readonly polygone?:readonly PointRecadrageNuage[]|null;
}
export function recadrerNuage(points:Float32Array,filtre:FiltreNuage,couleurs?:Uint16Array):{readonly points:Float32Array;readonly couleurs?:Uint16Array}{
  if(couleurs&&couleurs.length!==points.length)throw new RangeError("Couleurs et points désalignés.");
  const {tranche,boite,polygone}=filtre;
  if(polygone){
    const refus=controlerPolygoneNuage(polygone);
    if(refus)throw new RangeError("Polygone : "+refus);
  }
  const [bas,haut]=tranche?[tranche.altitude-Math.max(0,tranche.epaisseur)/2,tranche.altitude+Math.max(0,tranche.epaisseur)/2]:[-Infinity,Infinity];
  if(!tranche&&!boite&&!polygone)return {points,...(couleurs?{couleurs}:{})};
  const mm=polygone?polygone.reduce((b,p)=>({xmin:Math.min(b.xmin,p.x),xmax:Math.max(b.xmax,p.x),ymin:Math.min(b.ymin,p.y),ymax:Math.max(b.ymax,p.y)}),
    {xmin:Infinity,xmax:-Infinity,ymin:Infinity,ymax:-Infinity}):null;
  const positions=new Float32Array(points.length), rgb=couleurs?new Uint16Array(points.length):null;
  let k=0;
  for(let i=0;i+2<points.length;i+=3){
    const x=points[i]!,y=points[i+1]!,z=points[i+2]!;
    if(z<bas||z>haut)continue;
    if(boite&&(x<boite.xmin||x>boite.xmax||y<boite.ymin||y>boite.ymax))continue;
    if(mm&&(x<mm.xmin-TOL||x>mm.xmax+TOL||y<mm.ymin-TOL||y>mm.ymax+TOL))continue;
    if(polygone&&!dansPolygoneNuage({x,y},polygone))continue;
    positions[k]=x;positions[k+1]=y;positions[k+2]=z;
    if(rgb&&couleurs){rgb[k]=couleurs[i]!;rgb[k+1]=couleurs[i+1]!;rgb[k+2]=couleurs[i+2]!;}
    k+=3;
  }
  return {points:positions.slice(0,k),...(rgb?{couleurs:rgb.slice(0,k)}:{})};
}
