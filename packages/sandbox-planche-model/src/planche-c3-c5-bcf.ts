import {REGLAGES_DEFAUT} from "./annotations.js";
import {empreintePlanche,serialisationStable} from "./delta.js";
import {changerDonneesExtension,lireDonneesExtension,lireValeurDonnee} from "./donnees-extensions.js";
import {ELOIGNEMENT_MAX,texteSitue} from "./copie-sans-position.js";
import {estIdentiteIfc,type Modele} from "./geometrie-libre.js";
import {cross,len,scale,sub,v3,type Vec3} from "./vecteur.js";

const espace="planche-c5-bcf";
const projet={genre:"projet"} as const;

// Seuls les sujets reçus sont soustraits de l'empreinte. Toute autre modification
// de la copie impose de vérifier à nouveau la provenance avant de lier un sujet.
export function revisionBcfC5(m:Modele){
  const r=changerDonneesExtension(m,espace,projet,{});
  if(!r.ok)return null;
  const copie=r.valeur?.modele??m;
  const traces=lireDonneesExtension(m,espace,projet);
  if(copie.annotations&&traces.ok&&traces.valeur["sans-reglages"]===true&&
     serialisationStable(copie.annotations.reglages)===serialisationStable(REGLAGES_DEFAUT)){
    const {reglages:_,...annotations}=copie.annotations;
    return empreintePlanche({...copie,annotations});
  }
  return empreintePlanche(copie);
}

export function produitsBcfC5(m:Modele){
  const uniques=new Map<string,string>(),doubles=new Set<string>();
  for(const o of Object.values(m.racine.occurrences)){
    if(!o.ifc)continue;
    const g=o.ifc.globalId;
    if(uniques.has(g)||!m.definitions[o.definition]||!estIdentiteIfc(o.ifc)||o.ifc.classe==="IfcBuildingElementProxy")doubles.add(g);
    else uniques.set(g,o.id);
  }
  for(const g of doubles)uniques.delete(g);
  return uniques;
}

export function remarquesBcfC5(m:Modele){
  return Object.values(m.annotations?.feuilles??{}).flatMap(f=>
    (f.chantier?.remarques??[]).map(r=>{
      const fenetres=f.fenetres.filter(v=>v.id===r.fenetre);
      const id=fenetres.length===1?fenetres[0]?.scene:null;
      const scene=id&&m.racine.sommets[r.sommet]?m.annotations?.scenes?.[id]:null;
      // Une vue parallèle sans hauteur déclarée ne prouve pas l'échelle BCF.
      const vue=scene?.projection==="perspective"?cameraC5(scene.position,scene.cible,scene.champDeVision):null;
      return {cle:f.id+"/"+r.id,feuille:f.id,texte:r.texte,vue,scene:scene?.nom};
    }));
}
function cameraC5(position:Vec3,cible:Vec3,champ:number){
  const d=sub(cible,position);
  if(!Number.isFinite(len(d))||!len(d)||!Number.isFinite(champ))return null;
  const direction=scale(d,1/len(d));
  const verticale=v3(0,0,1);
  const droite=cross(direction,verticale);
  if(!len(droite))return null;
  const haut=cross(scale(droite,1/len(droite)),direction);
  return {camera:{type:"perspective" as const,position,direction,haut,champ},cible};
}

export interface SujetBcfC5 {
  sujet:string; titre:string; auteur:string; date:string;
  commentaires:{texte:string;auteur:string;date:string}[];
  revision:string; vue:string; composants:string[];
  camera:{type:"perspective";position:Vec3;direction:Vec3;haut:Vec3;champ:number};
  cible:Vec3;
}

/** Un fichier BCF part chez une autre personne : ses textes, sa caméra et sa cible restent dans le repère du dessin. */
export function bcfSansPositionC5(s:Pick<SujetBcfC5,"titre"|"auteur"|"commentaires"|"camera"|"cible">){
  return ![s.titre,s.auteur,...s.commentaires.flatMap(c=>[c.texte,c.auteur])].some(texteSitue)&&
    [s.camera.position,s.cible].every(p=>[p.x,p.y,p.z].every(n=>Number.isFinite(n)&&Math.abs(n)<=ELOIGNEMENT_MAX));
}

// L'hôte contrôle l'archive, le projet et le contrat BCF partagé. Ici, réexaminer le
// modèle courant à la confirmation, y compris si le dessin a changé depuis l'aperçu.
export function recevoirBcfC5(m:Modele,s:SujetBcfC5){
  if(!s.revision||revisionBcfC5(m)!==s.revision)return {etat:"revision"} as const;
  const produits=produitsBcfC5(m);
  if(!s.composants.length||new Set(s.composants).size!==s.composants.length||
     !s.composants.every(g=>produits.has(g)))return {etat:"objets"} as const;
  const cle="s-"+s.sujet.toLowerCase();
  const donnees=lireDonneesExtension(m,espace,projet);
  const valeur=lireValeurDonnee(s);
  if(!donnees.ok||!valeur)return {etat:"invalide"} as const;
  const precedent=donnees.valeur[cle];
  if(precedent!==undefined)return {etat:serialisationStable(precedent)===serialisationStable(s)?"identique":"conflit"} as const;
  let cible=m;
  if(!m.annotations?.reglages){
    const marqueur=changerDonneesExtension(m,espace,projet,{cle:"sans-reglages",valeur:{valeur:true}});
    if(!marqueur.ok||!marqueur.valeur)return {etat:"invalide"} as const;
    cible=marqueur.valeur.modele;
  }
  const r=changerDonneesExtension(cible,espace,projet,{cle,valeur});
  if(!r.ok||!r.valeur)return {etat:"invalide"} as const;
  return {etat:"pret",modele:r.valeur.modele} as const;
}

export function sujetsBcfC5(m:Modele){
  const d=lireDonneesExtension(m,espace,projet);
  if(!d.ok)return [];
  return Object.entries(d.valeur).flatMap(([cle,x])=>{
    if(!cle.startsWith("s-")||!x||typeof x!=="object")return [];
    const s=x as Partial<SujetBcfC5>;
    if(typeof s.titre!=="string"||typeof s.revision!=="string"||!Array.isArray(s.commentaires)||
       !s.commentaires.every(c=>c&&typeof c.texte==="string"&&typeof c.auteur==="string"))return [];
    return [{cle,titre:s.titre,revision:s.revision,commentaires:s.commentaires}];
  });
}
