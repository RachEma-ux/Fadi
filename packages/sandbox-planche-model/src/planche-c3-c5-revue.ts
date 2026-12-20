import type { Modele } from "./geometrie-libre.js";
import type { RemarqueChantier } from "./chantier-feuille.js";
import { modifierChantierFeuille, type ActionChantier } from "./edition-chantier-feuille.js";
import { empreintePlanche } from "./delta.js";
import { changerDonneesExtension, estCleDonnee, lireDonneesExtension, lireValeurDonnee } from "./donnees-extensions.js";
import type { pieceVisaC5 } from "./planche-c3-c5-coordination.js";

const projet={genre:"projet"} as const;
const espace="planche-c5-revue";
function donnees(m:Modele) {
  const r=lireDonneesExtension(m,espace,projet);
  return r.ok?r.valeur:{};
}
function inscrire(m:Modele,cle:string,objet:unknown) {
  const valeur=lireValeurDonnee(objet);
  if(!valeur || !estCleDonnee(cle)) return null;
  const r=changerDonneesExtension(m,espace,projet,{cle,valeur});
  return r.ok?r.valeur?.modele??m:null;
}
const texte=(x:unknown):x is string=>typeof x==="string" && !!x.trim();
const objet=(x:unknown):x is Record<string,unknown>=>typeof x==="object" && !!x && !Array.isArray(x);
const sha=(x:unknown):x is string=>texte(x)&&/^[a-f0-9]{64}$/.test(x);
const revision=(x:unknown):x is string=>texte(x)&&/^[a-f0-9]{16}$/.test(x);
const date=(x:unknown):x is string=>texte(x)&&/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;

export interface CibleRevueC5 { projet:string; paquet:string; constat:string; revisionId:string }
function cible(x:unknown):x is CibleRevueC5 {
  return objet(x)&&[x.projet,x.paquet,x.constat,x.revisionId].every(texte);
}
const cleLien=(feuille:string,id:string)=>"r-"+feuille+"-"+id;
function ancre(m:Modele,feuille:string,id:string) {
  const f=m.annotations?.feuilles?.[feuille];
  const lignes=f?.chantier?.remarques.filter(r=>r.id===id);
  const r=lignes?.length===1?lignes[0]:null;
  return r && m.racine.sommets[r.sommet] && f?.fenetres.some(v=>v.id===r.fenetre)?r:null;
}
function identique(a:RemarqueChantier,b:unknown) {
  return objet(b)&&a.id===b.id&&a.sommet===b.sommet&&a.fenetre===b.fenetre&&a.texte===b.texte&&a.indice===b.indice;
}
export function lierRevueC5(m:Modele,feuille:string,id:string,c:CibleRevueC5) {
  const remarque=ancre(m,feuille,id);
  if(!remarque||!cible(c))return null;
  // Ne jamais recopier un DTO de revue, même si l'appelant présente des champs supplémentaires.
  const {projet,paquet,constat,revisionId}=c;
  return inscrire(m,cleLien(feuille,id),{feuille,remarque,revision:empreintePlanche(m),cible:{projet,paquet,constat,revisionId}});
}
export function lienRevueC5(m:Modele,feuille:string,id:string) {
  const r=ancre(m,feuille,id);
  const x=donnees(m)[cleLien(feuille,id)];
  return r&&objet(x)&&x.feuille===feuille&&revision(x.revision)&&identique(r,x.remarque)&&cible(x.cible)?x.cible:null;
}
/** D8 réutilise les numéros. Retrait et purge du lien forment une seule opération annulable. */
export function chantierRevueC5(m:Modele,feuille:string,a:ActionChantier) {
  const r=modifierChantierFeuille(m,feuille,a);
  if(!r.ok || (a.type!=="retirer-remarque"&&a.type!=="remarque"))return r;
  const id=a.type==="retirer-remarque"?a.id:r.modele.annotations?.feuilles?.[feuille]?.chantier?.remarques.at(-1)?.id;
  if(!id)return r;
  const efface=changerDonneesExtension(r.modele,espace,projet,{cle:cleLien(feuille,id)});
  return efface.ok&&efface.valeur?{...r,modele:efface.valeur.modele}:r;
}

type Piece=NonNullable<ReturnType<typeof pieceVisaC5>>;
const nombre=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x);
const positif=(x:unknown):x is number=>nombre(x)&&x>=0;
function partenaire(x:unknown):x is Piece["partenaire"] {
  if(!objet(x)||!objet(x.placement))return false;
  const p=x.placement;
  return texte(x.id)&&texte(x.nom)&&sha(x.empreinte)&&nombre(x.version)&&Number.isSafeInteger(x.version)&&x.version>0
    &&nombre(x.echelle)&&x.echelle>0&&(x.axe==="y"||x.axe==="z")&&date(x.chargeLe)
    &&[p.x,p.y,p.z,p.rotation].every(nombre);
}
/** Relire le format exact de 056 et vérifier la cohérence des agrégats, sans recalcul métier. */
export function lirePieceC5(x:unknown) {
  if(!objet(x)||x.repere!=="local"||x.unite!=="m"||!revision(x.revision)||!partenaire(x.partenaire)
    ||!Array.isArray(x.distances)||!x.distances.length||!positif(x.moyen)||!positif(x.max)
    ||(x.source!==null&&!texte(x.source))||(x.tolerance!==null&&(!positif(x.tolerance)||!texte(x.source))))return null;
  let somme=0,max=0;
  const hors:{point:number;ecart:number}[]=[];
  for(const [point,d] of x.distances.entries()){
    if(!objet(d)||d.point!==point||!Array.isArray(d.local)||d.local.length!==3||!d.local.every(nombre)||!positif(d.distance))return null;
    const depassement=x.tolerance===null?null:d.distance>x.tolerance;
    if(d.depassement!==depassement)return null;
    if(depassement)hors.push({point,ecart:d.distance});
    somme+=d.distance;
    max=Math.max(max,d.distance);
  }
  hors.sort((a,b)=>b.ecart-a.ecart);
  if(x.max!==max||x.moyen!==somme/x.distances.length)return null;
  if(x.tolerance===null?x.horsTolerance!==null:!Array.isArray(x.horsTolerance)||x.horsTolerance.length!==hors.length||
    !x.horsTolerance.every((h,i)=>objet(h)&&h.point===hors[i]?.point&&h.ecart===hors[i]?.ecart))return null;
  const {id,nom,version,empreinte,echelle,axe,chargeLe,placement:{x:px,y,z,rotation}}=x.partenaire;
  return {revision:x.revision,partenaire:{id,nom,version,empreinte,echelle,axe,chargeLe,placement:{x:px,y,z,rotation}}};
}
export type RemiseC5=NonNullable<ReturnType<typeof lirePieceC5>>&{sha256:string};
export interface RetourC5 { indice:string; auteur:string; date:string; avis:string; source:string }
export type FicheC5=RetourC5&{piece:RemiseC5};
function fiche(x:unknown):x is FicheC5 {
  return objet(x)&&texte(x.indice)&&texte(x.auteur)&&texte(x.avis)&&texte(x.source)&&date(x.date)
    &&objet(x.piece)&&sha(x.piece.sha256)&&revision(x.piece.revision)&&partenaire(x.piece.partenaire);
}
/** Ne pas copier les avis, y compris une fiche ancienne ou illisible.
 * Les liens de remarques (r-) restent distincts des retours nominatifs (v-). */
export function sansRetoursC5(m:Modele):Modele|null {
  let copie=m;
  for(const cle of Object.keys(donnees(m))){
    if(!cle.startsWith("v-"))continue;
    const r=changerDonneesExtension(copie,espace,projet,{cle});
    if(!r.ok)return null;
    copie=r.valeur?.modele??copie;
  }
  return copie;
}
export function retoursC5(m:Modele) {
  return Object.entries(donnees(m)).filter(([k])=>k.startsWith("v-")).map(([,v])=>v).filter(fiche);
}
export function consignerRetourC5(m:Modele,f:FicheC5) {
  if(!fiche(f))return null;
  const d=donnees(m);
  let n=1;
  while(Object.hasOwn(d,"v-"+n))n++;
  return inscrire(m,"v-"+n,f);
}
export function memeRemiseC5(f:FicheC5,p:RemiseC5,indice:string) {
  return f.indice===indice&&f.piece.sha256===p.sha256&&f.piece.revision===p.revision
    &&f.piece.partenaire.id===p.partenaire.id&&f.piece.partenaire.empreinte===p.partenaire.empreinte
    &&f.piece.partenaire.version===p.partenaire.version;
}
