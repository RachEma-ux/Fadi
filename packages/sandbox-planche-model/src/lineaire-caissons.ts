/** F08.6 : optimisation discrète du linéaire et deux fileurs, sans faire pivoter ou déformer des caissons orthogonaux. */
import { referenceFacadeQualifiee, type ReferenceFacade } from "./facades-caisson.js";
const UNIT = 1_000_000; // Cotes entières en micromètres, en dessous de la tolérance du dessin.
const CAP = 30_000;
const MAX_MODULES = 80;
const ENTREE_MAX = 80;
const versUnites = (x:number): number | null => {
  if (!Number.isFinite(x) || x < 0 || !Number.isSafeInteger(Math.round(x*UNIT)) || Math.abs(x*UNIT-Math.round(x*UNIT)) > 1e-5) return null;
  return Math.round(x*UNIT);
};
const m = (x:number) => x/UNIT;
export interface LargeurSourcable { readonly largeur:number; readonly ref:ReferenceFacade }
export interface CotesLineaire {
  readonly longueur:number;
  /** Jeu installé entre deux modules, non pris dans les fileurs. */
  readonly jeu:number;
  readonly seuilFileur:number;
}
export type PlanLineaire = { readonly ok:true; readonly modules:readonly {debut:number; fin:number; ref:ReferenceFacade}[];
  readonly gauche:number; readonly droite:number; readonly alerteSeuil:boolean }
  | { readonly ok:false; readonly motif:"cotes"|"catalogue"|"emprise"|"complexite" };

export function planifierLineaire(c:CotesLineaire, refs:readonly LargeurSourcable[]): PlanLineaire {
  const L=versUnites(c.longueur), J=versUnites(c.jeu), S=versUnites(c.seuilFileur);
  if (L===null || J===null || S===null || L===0 || !Number.isSafeInteger(L+J)) return {ok:false,motif:"cotes"};
  if (!refs.length || refs.length > ENTREE_MAX || refs.some(r=>!referenceFacadeQualifiee(r.ref) || (versUnites(r.largeur)??0)===0)) return {ok:false,motif:"catalogue"};
  const trie = refs.map(r=>({l:versUnites(r.largeur)!,ref:r.ref})).sort((a,b)=>b.l-a.l || a.ref.id.localeCompare(b.ref.id,"en") || b.ref.version-a.ref.version);
  const max=L+J;
  const N = Math.floor(max / (trie.at(-1)!.l+J));
  if (N===0) return {ok:false,motif:"emprise"};
  if (N>MAX_MODULES) return {ok:false,motif:"complexite"};
  type Etat={ somme:number; avant:Etat | null; choix:number };
  let avant:Etat[]=[{somme:0,avant:null,choix:-1}];
  let meilleur=avant[0]!;
  const traites=new Set<number>([0]); // À somme égale et au plus autant de pièces, aucun état futur distinct.
  for (let n=0; n<N && avant.length; n++) {
    const apres:Etat[]=[];
    for (const a of avant) for (const [choix, x] of trie.entries()) {
      const somme=a.somme+x.l+J;
      if (somme>max || traites.has(somme)) continue;
      traites.add(somme);
      if (traites.size>CAP) return {ok:false,motif:"complexite"};
      const e={somme,avant:a,choix};
      apres.push(e);
      if(somme>meilleur.somme) meilleur=e;
    }
    if (meilleur.somme===max) break;
    avant=apres;
  }
  const choisis:number[]=[];
  for (let p:Etat|null=meilleur; p?.avant; p=p.avant) choisis.push(p.choix);
  if (!choisis.length) return {ok:false,motif:"emprise"};
  let x=(max-meilleur.somme)/2;
  const gauche=x;
  const modules=choisis.sort((a,b)=>a-b).map(i=>{
    const d=trie[i]!;
    const debut=x;
    x+=d.l+J;
    return {debut:m(debut),fin:m(x-J),ref:d.ref};
  });
  const droite=L-(x-J);
  return { ok:true,modules,gauche:m(gauche),droite:m(droite),alerteSeuil:(gauche>0 && gauche<S)||(droite>0 && droite<S) };
}

/** Sur une niche en biais, les fileurs gardent les deux largeurs relevées, sans étirer la chaîne des modules. */
export function ajusterFileursNiche(r:{
  readonly largeurAvant:number; readonly largeurArriere:number; readonly deportGaucheArriere:number;
}, chainee:{ readonly debut:number; readonly fin:number }) {
  if (![r.largeurAvant,r.largeurArriere,r.deportGaucheArriere,chainee.debut,chainee.fin].every(Number.isFinite) ||
    r.largeurAvant<=0 || r.largeurArriere<=0 || chainee.fin<=chainee.debut) return null;
  const result={ gauche:{avant:chainee.debut,arriere:chainee.debut-r.deportGaucheArriere},
    droite:{avant:r.largeurAvant-chainee.fin,arriere:r.deportGaucheArriere+r.largeurArriere-chainee.fin} };
  if ([result.gauche,result.droite].some(x=>x.avant<0 || x.arriere<0)) return null;
  return result;
}
