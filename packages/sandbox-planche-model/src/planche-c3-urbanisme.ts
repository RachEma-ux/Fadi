import { changerDonneesExtension, estCleDonnee, lireDonneesExtension, lireValeurDonnee } from "./donnees-extensions.js";
import type { Modele } from "./geometrie-libre.js";
import { comparerCritereLocal, type EtatControleLocal } from "./planche-c3-programme.js";

interface Grandeur { grandeur:string; unite:string; source:string }
export interface RegleUrba extends Grandeur {
  genre:"regle"; sens:"minimum"|"maximum"|"egal"; valeur:number;
  proposition?:{id:string; article:string; extrait:string};
}
export interface VarianteUrba extends Grandeur {
  genre:"variante"; nom:string; mesure:number|null; regle:string;
}
export type RepereUrba = "local"|"cadastral"|"geographic";
export interface RepereDeclare { repere:RepereUrba; reference:string; unite:string }
export interface PermisUrba {
  genre:"permis"; permis:string; point:string;
  commun:RepereDeclare; origine:RepereDeclare;
  autorise:number|null; realise:number|null; source:string;
  conversion:{valeur:number;source:string}|null;
  tolerance:number|null; sourceTolerance:string;
}
export type EntreeUrba = RegleUrba | VarianteUrba | PermisUrba;
const fini = (v:unknown):v is number=>typeof v==="number" && Number.isFinite(v);
const texte = (v:unknown):v is string=>typeof v==="string" && v.trim().length>0;
const mesure = (v:unknown)=>v===null || fini(v);
function repere(r:RepereDeclare) {
  return !!r && ["local","cadastral","geographic"].includes(r.repere) && texte(r.reference) && texte(r.unite);
}
function valide(v:unknown):v is EntreeUrba {
  if (!v || typeof v!=="object") return false;
  const e = v as EntreeUrba;
  if (e.genre==="permis") return texte(e.permis) && texte(e.point) && repere(e.commun) && repere(e.origine)
    && mesure(e.autorise) && mesure(e.realise) && typeof e.source==="string" && typeof e.sourceTolerance==="string"
    && (e.tolerance===null || (fini(e.tolerance) && e.tolerance>=0))
    && (e.conversion===null || (!!e.conversion && fini(e.conversion.valeur) && texte(e.conversion.source)));
  if (!texte(e.grandeur) || !texte(e.unite) || !texte(e.source)) return false;
  if (e.genre==="variante") return texte(e.nom) && mesure(e.mesure) && estCleDonnee(e.regle);
  return e.genre==="regle" && fini(e.valeur) && ["minimum","maximum","egal"].includes(e.sens)
    && (e.proposition===undefined || (!!e.proposition && texte(e.proposition.id) && texte(e.proposition.article) && texte(e.proposition.extrait)));
}

export function comparerVariante(v:VarianteUrba,r:RegleUrba|undefined):EtatControleLocal {
  if (!r || !valide(v) || !valide(r) || v.grandeur.trim()!==r.grandeur.trim() || v.unite.trim()!==r.unite.trim()) return "non-evalue";
  return comparerCritereLocal(v.mesure,r);
}

export function controlerPermis(e:PermisUrba):{ecart:number|null;etat:EtatControleLocal} {
  const absent = {ecart:null,etat:"non-evalue"} as const;
  if (!valide(e) || !texte(e.source) || e.autorise===null || e.realise===null) return absent;
  const meme = e.commun.repere===e.origine.repere && e.commun.reference.trim()===e.origine.reference.trim()
    && e.commun.unite.trim()===e.origine.unite.trim();
  const dansRepere = meme ? e.realise : e.conversion?.valeur;
  if (!fini(dansRepere)) return absent;
  const ecart = dansRepere-e.autorise;
  if (!fini(ecart)) return absent;
  return {ecart,etat:e.tolerance===null || !texte(e.sourceTolerance)?"non-evalue":Math.abs(ecart)<=e.tolerance?"satisfait":"ecart"};
}

const extension = "planche-c3-urbanisme";
const projet = {genre:"projet"} as const;
export function lireUrbanisme(m:Modele) {
  const r = lireDonneesExtension(m,extension,projet);
  if (!r.ok) return null;
  const regles = new Map<string,RegleUrba>();
  const variantes: (VarianteUrba & {cle:string})[] = [];
  const permis: (PermisUrba & {cle:string})[] = [];
  for (const [cle,v] of Object.entries(r.valeur)) {
    if (!estCleDonnee(cle) || !valide(v)) return null;
    if (v.genre==="regle") regles.set(cle,v);
    else if (v.genre==="variante") variantes.push({...v,cle});
    else permis.push({...v,cle});
  }
  return {regles,variantes:variantes.map(v=>({...v,etat:comparerVariante(v,regles.get(v.regle))})),
    permis:permis.map(e=>({...e,...controlerPermis(e)}))};
}

export function saisirUrbanisme(m:Modele,cle:string,e:EntreeUrba|null) {
  const d = lireUrbanisme(m);
  if (!d || !estCleDonnee(cle) || (e && !valide(e))) return null;
  if (e?.genre==="variante" && !d.regles.has(e.regle)) return null;
  if (e?.genre==="regle" && e.proposition && [...d.regles].some(([k,r])=>k!==cle && r.proposition?.id===e.proposition?.id)) return null;
  const valeur = e && lireValeurDonnee(e);
  if (e && !valeur) return null;
  const r = changerDonneesExtension(m,extension,projet,valeur?{cle,valeur}:{cle});
  return r.ok ? r.valeur?.modele ?? m : null;
}
