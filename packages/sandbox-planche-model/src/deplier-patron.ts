import { newell } from "./geometrie-libre.js";
import { triangulerFace } from "./maillage.js";
import { cross, dot, len, normalize, sub, type Vec3 } from "./vecteur.js";
import { trianglesSeRecouvrent, type PointPatron, type TrianglePatron } from "./deplier-recouvrement.js";

type Sommet = { readonly id: string; readonly point: Vec3 };
export interface FacePatron { readonly id: string; readonly boucles: readonly (readonly Sommet[])[] }
type PoseFace = { readonly id: string; readonly boucles: readonly (readonly PointPatron[])[]; readonly triangles: readonly TrianglePatron[]; readonly sommets: ReadonlyMap<string, PointPatron> };
type FaceControlee = { readonly face: FacePatron; readonly n: Vec3; readonly indices: readonly number[] };
type Incidence = { readonly idFace: string; readonly a: Sommet; readonly b: Sommet; readonly interieur: 1 | -1 };
type Pli = { readonly cle: string; readonly a: PointPatron; readonly b: PointPatron };
export interface BordPatron {
  readonly face: string;
  readonly a: PointPatron;
  readonly b: PointPatron;
  /** Côté extérieur au matériau dans le repère (a,b), également pour un trou. */
  readonly exterieur: -1 | 1;
}
export interface PairePatron {
  readonly cle: string;
  readonly numero: number;
  readonly bords: readonly [BordPatron, BordPatron];
  readonly reunie: boolean;
}
type Ilot = { readonly faces: PoseFace[]; readonly plis: Pli[] };
type Borne = readonly [number, number, number, number];
const EPS_PATRON = 1e-7;
export const clePairePatron = (a: string, b: string) => a < b ? JSON.stringify([a,b]) : JSON.stringify([b,a]);

function borner(b: readonly PointPatron[]): Borne {
  let xmin=Infinity,ymin=Infinity,xmax=-Infinity,ymax=-Infinity;
  for(const {x,y} of b) { xmin=Math.min(xmin,x); ymin=Math.min(ymin,y); xmax=Math.max(xmax,x); ymax=Math.max(ymax,y); }
  return [xmin,ymin,xmax,ymax];
}
function memeBoite(a:Borne,b:Borne):boolean {
  return Math.min(a[2],b[2])-Math.max(a[0],b[0])>EPS_PATRON && Math.min(a[3],b[3])-Math.max(a[1],b[1])>EPS_PATRON;
}
const comparer = (a:string,b:string) => a<b?-1:a>b?1:0;

function placer(f: FaceControlee, depart: Sommet, second: Sommet, A:PointPatron, B:PointPatron, signe:1|-1): PoseFace {
  const L=Math.hypot(B.x-A.x,B.y-A.y);
  const ux=(B.x-A.x)/L, uy=(B.y-A.y)/L;
  const x=normalize(sub(second.point,depart.point));
  const y=cross(f.n,x);
  const sommets=new Map<string,PointPatron>();
  const boucles=f.face.boucles.map(b=>b.map(v=>{
    const d=sub(v.point,depart.point), p=dot(d,x), q=dot(d,y)*signe;
    const t=v.id===depart.id?A:v.id===second.id?B:{x:A.x+ux*p-uy*q,y:A.y+uy*p+ux*q};
    sommets.set(v.id,t);return t;
  }));
  const tous=boucles.flat(), triangles:TrianglePatron[]=[];
  for(let i=0;i<f.indices.length;i+=3)triangles.push([tous[f.indices[i]!]!,tous[f.indices[i+1]!]!,tous[f.indices[i+2]!]!]);
  return {id:f.face.id,boucles,sommets,triangles};
}

export type CalculPatron = { readonly ok:false; readonly raison:"selection"|"degeneree"|"non-manifold"|"plafond"|"liaison"|"recouvrement" } |
  { readonly ok:true; readonly ilots:readonly Ilot[]; readonly paires:readonly PairePatron[]; readonly liaisons: readonly string[] };

/** Développement rigide par arête. Si une face recouvre l'îlot, elle attend un autre voisin ou devient un autre îlot. */
export function calculerPatron(faces:readonly FacePatron[], depart:string, ecart:number, liaisons?: ReadonlySet<string>):CalculPatron {
  const erreur=(raison:Extract<CalculPatron,{ok:false}>["raison"])=>({ok:false,raison} as const);
  if(!faces.some(f=>f.id===depart)||!Number.isFinite(ecart)||ecart<=EPS_PATRON)return erreur("selection");
  if(faces.length>500||faces.reduce((n,f)=>n+f.boucles.reduce((n,b)=>n+b.length,0),0)>12000)return erreur("plafond");
  const parId=new Map<string,FaceControlee>(), incidences=new Map<string,Incidence[]>(), coords=new Map<string,Vec3>();
  const voisines=new Map<string,Incidence[]>();
  let total=0;
  for(const f of faces) {
    if(parId.has(f.id)||!f.boucles.length||f.boucles.some(b=>b.length<3))return erreur("degeneree");
    const [ext,...trous]=f.boucles.map(b=>b.map(x=>x.point));
    const u=newell(ext!), n=normalize(u);
    if(len(u)<=EPS_PATRON*EPS_PATRON||f.boucles.flat().some(s=>![s.point.x,s.point.y,s.point.z].every(Number.isFinite)||Math.abs(dot(sub(s.point,ext![0]!),n))>EPS_PATRON))return erreur("degeneree");
    const indices=triangulerFace(ext!,trous,n,{strict:true});
    if(!indices.length||indices.length%3!==0)return erreur("degeneree");
    total+=indices.length/3;
    if(total>4000)return erreur("plafond");
    parId.set(f.id,{face:f,n,indices});
    const bords:Incidence[]=[];
    for(const [i,b] of f.boucles.entries()) {
      const s=dot(newell(b.map(s=>s.point)),n);
      if(Math.abs(s)<=EPS_PATRON*EPS_PATRON)return erreur("degeneree");
      const interieur:1|-1=(i===0?s:-s)>0?1:-1;
      for(const [j,a] of b.entries()) {
        const d=b[(j+1)%b.length]!, precedent=coords.get(a.id);
        if((precedent&&len(sub(precedent,a.point))>EPS_PATRON)||len(sub(a.point,d.point))<=EPS_PATRON)return erreur("degeneree");
        coords.set(a.id,a.point);
        const inc:Incidence={idFace:f.id,a,b:d,interieur};
        const k=clePairePatron(a.id,d.id), liste=incidences.get(k)??[];
        if(liste.length>=2||liste.some(item=>item.idFace===f.id))return erreur("non-manifold");
        liste.push(inc);incidences.set(k,liste);bords.push(inc);
      }
    }
    voisines.set(f.id,bords);
  }
  if (liaisons && [...liaisons].some(cle => incidences.get(cle)?.length !== 2)) return erreur("liaison");
  // Au départ le placement est automatique. Lors d'une édition les plis forment un arbre par îlot :
  // une réunion cyclique ou un recouvrement ne rétablit jamais des plis qui avaient été coupés.
  const posesSigne = new Map<string, 1|-1>();
  const restant=new Set(parId.keys()), ilots:Ilot[]=[];
  const realises=new Set<string>();
  const ordre=[depart,...[...restant].filter(id=>id!==depart).sort(comparer)];
  for(const id of ordre) {
    if(!restant.delete(id))continue;
    const f=parId.get(id)!, premier=voisines.get(id)![0]!;
    const racine=placer(f,premier.a,premier.b,{x:0,y:0},{x:len(sub(premier.b.point,premier.a.point)),y:0},1);
    const poses=[{p:racine,signe:1 as 1|-1}], plis:Pli[]=[];
    const boites=[borner(racine.boucles.flat())];
    posesSigne.set(id,1);
    for(let i=0;i<poses.length;i++){
      const {p,signe}=poses[i]!;
      for(const inc of voisines.get(p.id)!) {
        const cle=clePairePatron(inc.a.id,inc.b.id);
        if(liaisons&&!liaisons.has(cle))continue;
        const partage=incidences.get(cle)!.find(x=>x.idFace!==p.id);
        if(!partage||!restant.has(partage.idFace))continue;
        const A=p.sommets.get(inc.a.id)!, B=p.sommets.get(inc.b.id)!;
        const direction=partage.a.id===inc.a.id?1:-1;
        const signeEnfant=(-signe*inc.interieur*partage.interieur*direction) as 1|-1;
        const voisin=placer(parId.get(partage.idFace)!,inc.a,inc.b,A,B,signeEnfant);
        const boite=borner(voisin.boucles.flat());
        const bloque=poses.some(({p:ancien},j)=>memeBoite(boites[j]!,boite)&&ancien.triangles.some(a=>voisin.triangles.some(b=>trianglesSeRecouvrent(a,b,EPS_PATRON))));
        if(bloque){if(liaisons)return erreur("recouvrement");continue;}
        poses.push({p:voisin,signe:signeEnfant});boites.push(boite);plis.push({cle,a:A,b:B});
        posesSigne.set(partage.idFace,signeEnfant);realises.add(cle);restant.delete(partage.idFace);
      }
    }
    ilots.push({faces:poses.map(x=>x.p),plis});
  }
  if(liaisons&&realises.size!==liaisons.size)return erreur("liaison");
  let curseur=0;
  const espaces=ilots.map(ilot=>{
    const [xmin,ymin,xmax]=borner(ilot.faces.flatMap(f=>f.boucles.flat()));
    const p=(s:PointPatron)=>({x:s.x-xmin+curseur,y:s.y-ymin});
    const deja=ilot.faces.map(f=>({...f,boucles:f.boucles.map(b=>b.map(p)),triangles:f.triangles.map(([a,b,c]):TrianglePatron=>[p(a),p(b),p(c)]),sommets:new Map([...f.sommets].map(([id,v])=>[id,p(v)]))}));
    const plis=ilot.plis.map(({cle,a,b})=>({cle,a:p(a),b:p(b)}));
    curseur+=xmax-xmin+ecart;
    return {faces:deja,plis};
  });
  const poses=new Map(espaces.flatMap(i=>i.faces.map(f=>[f.id,f] as const)));
  const paires: PairePatron[]=[];
  const pairesIncidentes=[...incidences].filter(([,v])=>v.length===2).sort(([a],[b])=>comparer(a,b));
  const bord=(inc:Incidence):BordPatron=>{
    const pose=poses.get(inc.idFace)!;
    const exterieur=(-inc.interieur * posesSigne.get(inc.idFace)!) as -1|1;
    return {face:inc.idFace,a:pose.sommets.get(inc.a.id)!,b:pose.sommets.get(inc.b.id)!,exterieur};
  };
  for(const [i,[cle,v]] of pairesIncidentes.entries()){
    const [a,b]=[...v].sort((x,y)=>comparer(x.idFace,y.idFace));
    paires.push({cle,numero:i+1,bords:[bord(a!),bord(b!)],reunie:realises.has(cle)});
  }
  return {ok:true,ilots:espaces,paires,liaisons:[...realises].sort(comparer)};
}
