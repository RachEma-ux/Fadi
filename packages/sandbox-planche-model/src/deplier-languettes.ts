import type { CalculPatron, BordPatron } from "./deplier-patron.js";
import { trianglesSeRecouvrent, type PointPatron, type TrianglePatron } from "./deplier-recouvrement.js";

export type FormeLanguette = "triangle" | "trapeze";
export interface ReglageLanguette {
  readonly paire: string;
  readonly face: string;
  readonly forme: FormeLanguette;
  /** Largeur perpendiculaire au pli, en mètres. */
  readonly largeur: number;
}
export interface LanguettePatron extends ReglageLanguette {
  readonly base: readonly [PointPatron, PointPatron];
  readonly contour: readonly PointPatron[];
}
const EPS = 1e-7;
type Bornes = readonly [number, number, number, number];
const borner=(p: readonly PointPatron[]): Bornes => [
  Math.min(...p.map(q=>q.x)),Math.min(...p.map(q=>q.y)),
  Math.max(...p.map(q=>q.x)),Math.max(...p.map(q=>q.y)),
];
const inter=(a:Bornes,b:Bornes) =>
  Math.min(a[2],b[2])-Math.max(a[0],b[0])>EPS && Math.min(a[3],b[3])-Math.max(a[1],b[1])>EPS;
type Resultat =
  | {readonly ok: true; readonly languettes: readonly LanguettePatron[]}
  | {readonly ok: false; readonly raison: "languette"|"recouvrement-languette"; readonly paire: string};

function forme(b:BordPatron,r:ReglageLanguette):LanguettePatron|null {
  const {a,b:d}=b, dx=d.x-a.x,dy=d.y-a.y, longueur=Math.hypot(dx,dy);
  if (!(longueur>EPS) || !Number.isFinite(r.largeur) || !(r.largeur>EPS)) return null;
  const sommet=(abscisse:number): PointPatron => ({
    x:a.x+dx*abscisse-dy/longueur*b.exterieur*r.largeur,
    y:a.y+dy*abscisse+dx/longueur*b.exterieur*r.largeur,
  });
  const retrait=Math.min(.25,r.largeur/longueur);
  const contour=r.forme==="triangle"?[a,d,sommet(.5)]:[a,d,sommet(1-retrait),sommet(retrait)];
  return contour.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))?{...r,base:[a,d],contour}:null;
}

/** À partir des bords de coupe réels ; un contact de bord est permis, une intersection d’intérieurs ne l’est pas. */
export function calculerLanguettes(p:Extract<CalculPatron,{ok:true}>,reglages:readonly ReglageLanguette[]):Resultat {
  if(!reglages.length)return {ok:true,languettes:[]};
  const paires=new Map(p.paires.map(x=>[x.cle,x]));
  const triangles=p.ilots.flatMap(i=>i.faces.flatMap(f=>f.triangles.map(t=>({t,b:borner(t)}))));
  const deja=new Set<string>(), languettes:LanguettePatron[]=[];
  for(const r of reglages){
    const paire=paires.get(r.paire), bord=paire?.bords.find(b=>b.face===r.face);
    if(!paire||paire.reunie||!bord||deja.has(r.paire)||(r.forme!=="triangle"&&r.forme!=="trapeze"))
      return {ok:false,raison:"languette",paire:r.paire};
    const l=forme(bord,r);
    if(!l)return {ok:false,raison:"languette",paire:r.paire};
    const b=borner(l.contour);
    const [a,d,e,f]=l.contour;
    const tri:TrianglePatron[]=f?[[a!,d!,e!],[a!,e!,f]]:[[a!,d!,e!]];
    if(triangles.some(x=>inter(x.b,b)&&tri.some(t=>trianglesSeRecouvrent(t,x.t,EPS))))
      return {ok:false,raison:"recouvrement-languette",paire:r.paire};
    deja.add(r.paire);languettes.push(l);
    triangles.push(...tri.map(t=>({t,b:borner(t)})));
  }
  return {ok:true,languettes};
}
