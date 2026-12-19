/** Propositions métier racine : adaptateurs du modèle natif, sans nouveau moteur, réseau ni ordre d’export. */
import type { Id, Modele } from "./geometrie-libre.js";
import { creerLocal } from "./locaux.js";
import { rattacherAuNiveau } from "./niveaux.js";
import { murDeOccurrence } from "./murs.js";
import { modifierBaie } from "./baies.js";
import { dalleDeOccurrence, modifierDalle } from "./dalles.js";
import { toitureDeOccurrence, modifierToiture } from "./toitures.js";
import { escalierDeOccurrence, modifierEscalier } from "./escaliers.js";

export const ACTIONS_NATIVES = ["declarerlocal", "rattacherniveau", "dimensionnerbaie", "epaissirdalle",
  "epaissirtoiture", "elargirescalier"] as const;
export type IdActionNative = typeof ACTIONS_NATIVES[number];
export const estActionNative = (x: string): x is IdActionNative => (ACTIONS_NATIVES as readonly string[]).includes(x);
export type GroupeActionNative = "locaux"|"niveaux"|"baies"|"dalles"|"toitures"|"escaliers";
export const GROUPES_ACTIONS_NATIVES: Readonly<Record<IdActionNative,GroupeActionNative>> = {
  declarerlocal:"locaux",rattacherniveau:"niveaux",dimensionnerbaie:"baies",
  epaissirdalle:"dalles",epaissirtoiture:"toitures",elargirescalier:"escaliers",
};
type Resultat = {readonly ok:true; readonly modele:Modele} | {readonly ok:false; readonly erreur:string};
const refuser = (erreur:string) => ({ok:false as const,erreur});
const AnnotationAction: Readonly<Partial<Record<IdActionNative,keyof NonNullable<Modele["annotations"]>>>> = {
  declarerlocal:"locaux",dimensionnerbaie:"murs",epaissirdalle:"dalles",epaissirtoiture:"toitures",elargirescalier:"escaliers",
};
function aUnEffet(v:unknown):boolean {
  if(v===undefined||v===null)return false;
  if(typeof v==="object")return Object.keys(v).length!==0;
  return true;
}
/** Une action métier ne peut écrire que sa table native attendue ; toute nouvelle donnée d'une autre table est refusée. */
const identiques=(a:unknown,b:unknown)=>a===b || (!aUnEffet(a)&&!aUnEffet(b)) || JSON.stringify(a)===JSON.stringify(b);
function annotationsDansContrat(op:IdActionNative,m:Modele,n:Modele):boolean {
  const a=m.annotations,b=n.annotations;
  if(a===b)return true;
  const avant=(a??{}) as Record<string,unknown>;
  const apres=(b??{}) as Record<string,unknown>;
  return [...new Set([...Object.keys(avant),...Object.keys(apres)])].every(k=>
    k===AnnotationAction[op] || identiques(avant[k],apres[k]));
}
/** Un effet dans la table prévue doit être rattachable à une vraie face/occurrence, jamais un champ global. */
function annotationsDuSupport(op:IdActionNative,m:Modele,n:Modele,support:Id):boolean {
  const table=AnnotationAction[op];
  if(!table)return true;
  const a=(m.annotations?.[table]??{}) as Record<string,unknown>;
  const b=(n.annotations?.[table]??{}) as Record<string,unknown>;
  const attache=op==="declarerlocal"?"face":"occurrence";
  for(const id of new Set([...Object.keys(a),...Object.keys(b)])){
    if(identiques(a[id],b[id]))continue;
    // Les recréations Dalle/Toiture changent l'occurrence mais conservent l'identifiant métier.
    const avant=a[id] as Record<string,unknown>|undefined, apres=b[id] as Record<string,unknown>|undefined;
    if(avant && avant[attache]!==support)return false;
    if(!avant && (!apres || apres[attache]!==support))return false;
    if(avant && apres && apres[attache]!==support &&
      (!(op==="epaissirdalle"||op==="epaissirtoiture"||op==="dimensionnerbaie") || typeof apres[attache]!=="string"
        || Object.hasOwn(m.racine.occurrences,apres[attache]) || !Object.hasOwn(n.racine.occurrences,apres[attache])))return false;
  }
  return true;
}

export function executerActionNative(op:IdActionNative,m:Modele,args:readonly unknown[]):Resultat {
  const [id,second,troisieme,quatrieme]=args;
  if(typeof id!=="string")return refuser("support-invalide");
  const o=Object.hasOwn(m.racine.occurrences,id)?m.racine.occurrences[id]:undefined;
  if(o?.verrouille||(o?.balise&&m.annotations?.balises?.[o.balise]?.verrouillee))return refuser("verrou");
  let r:Resultat=refuser("parametres");
  switch(op){
    case "declarerlocal": {
      const face=Object.hasOwn(m.racine.faces,id)?m.racine.faces[id]:undefined;
      if(!face || (face.balise&&m.annotations?.balises?.[face.balise]?.verrouillee))return refuser("face");
      if(typeof second==="string"&&typeof troisieme==="string")
        r=creerLocal(m,id,{numero:second,nom:troisieme,...(typeof quatrieme==="string"&&quatrieme.trim()?{usage:quatrieme}:{})});
      break;
    }
    case "rattacherniveau": {
      if(!o || typeof second!=="string" || !Object.hasOwn(m.annotations?.niveaux??{},second))return refuser("niveau-absent");
      const x=rattacherAuNiveau(m,[id],second);
      r="erreur" in x?refuser(x.erreur):{ok:true,modele:x.modele};
      break;
    }
    case "dimensionnerbaie": {
      const w=o?murDeOccurrence(m,id):null;
      if(!w)return refuser("mur-absent");
      if(typeof second==="string"&&typeof troisieme==="number"&&typeof quatrieme==="number"){
        const actuelle=w.baies?.find(b=>b.id===second);
        r=actuelle?.largeur===troisieme&&actuelle.hauteur===quatrieme?{ok:true,modele:m}:
          modifierBaie(m,w.id,second,{largeur:troisieme,hauteur:quatrieme});
      }
      break;
    }
    case "epaissirdalle": {
      const d=o?dalleDeOccurrence(m,id):null;
      if(!d)return refuser("dalle-absente");
      if(typeof second==="number")r=d.epaisseur===second?{ok:true,modele:m}:modifierDalle(m,d.id,{epaisseur:second});
      break;
    }
    case "epaissirtoiture": {
      const t=o?toitureDeOccurrence(m,id):null;
      if(!t)return refuser("toiture-absente");
      if(typeof second==="number")r=t.epaisseur===second?{ok:true,modele:m}:modifierToiture(m,t.id,{epaisseur:second});
      break;
    }
    case "elargirescalier": {
      const e=o?escalierDeOccurrence(m,id):null;
      if(!e)return refuser("escalier-natif-absent");
      if(typeof second==="number")r=modifierEscalier(m,e.id,{largeur:second});
      break;
    }
  }
  if(!r.ok)return r;
  return annotationsDansContrat(op,m,r.modele)&&annotationsDuSupport(op,m,r.modele,id)?r:refuser("effet-non-enregistre");
}

/**
 * Effets non visibles par le diff de géométrie immédiate : métadonnées rattachées et définitions partagées.
 * Remonte les dépendances sans récursion avant de comparer la portée au moment de chaque action.
 */
export function effetsNatifs(a:Modele,b:Modele):readonly Id[] {
  if(a===b)return [];
  const touches=new Set<Id>();
  const anciennes=a.definitions, nouvelles=b.definitions;
  const defs=new Set<Id>([...new Set([...Object.keys(anciennes),...Object.keys(nouvelles)])]
    .filter(k=>anciennes[k]!==nouvelles[k]));
  const parents=new Map<Id,Set<Id>>();
  const relier=(d:Id,p:Id)=>{
    const s=parents.get(d)??new Set<Id>();s.add(p);parents.set(d,s);
  };
  for(const modele of [a,b]){
    for(const [k,d] of Object.entries(modele.definitions))
      for(const o of Object.values(d.contenu.occurrences))relier(o.definition,k);
  }
  const aRemonter=[...defs];
  for(let i=0;i<aRemonter.length;i++)
    for(const p of parents.get(aRemonter[i]!)??[])if(!defs.has(p)){defs.add(p);aRemonter.push(p);}
  for(const m of [a,b])
    for(const o of Object.values(m.racine.occurrences))if(defs.has(o.definition))touches.add(o.id);
  for(const table of ["locaux","murs","dalles","toitures","escaliers"] as const){
    const avant=a.annotations?.[table]??{}, apres=b.annotations?.[table]??{};
    const k=table==="locaux"?"face":"occurrence";
    for(const id of new Set([...Object.keys(avant),...Object.keys(apres)])){
      const x=(avant as Record<string,object>)[id], y=(apres as Record<string,object>)[id];
      if(identiques(x,y))continue;
      for(const n of [x,y]){const t=(n as Record<string,unknown>|undefined)?.[k];if(typeof t==="string")touches.add(t);}
    }
  }
  return [...touches].sort();
}
