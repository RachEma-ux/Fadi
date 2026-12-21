import { changerDonneesExtension, estCleDonnee, lireDonneesExtension, lireValeurDonnee } from "./donnees-extensions.js";
import type { Modele } from "./geometrie-libre.js";
import { comparerCritereLocal, type CritereLocal, type EtatControleLocal } from "./planche-c3-programme.js";

export interface PassageDeclare {
  readonly depart: string;
  readonly arrivee: string;
  readonly repere: string;
  readonly grandeur: string;
  readonly unite: string;
  readonly mesure: number | null;
  readonly sourceMesure: string;
  readonly critere: CritereLocal;
}
export interface CheminDeclare {
  readonly depart: string;
  readonly arrivee: string;
  readonly passages: readonly PassageDeclare[];
}

/** C3.5d : continuité des passages déclarés, sans déduire de largeur utile d'une baie. */
export function verifierChemin(m: Modele, chemin: CheminDeclare) {
  const locaux = m.annotations?.locaux ?? {};
  const existe = (id: string) => Object.hasOwn(locaux,id) && Object.hasOwn(m.racine.faces,locaux[id]!.face);
  let precedent = chemin.depart;
  const lignes = chemin.passages.map(p => {
    const connu = existe(precedent) && existe(p.depart) && existe(p.arrivee);
    const continu = connu ? p.depart === precedent && p.depart !== p.arrivee : null;
    precedent = p.arrivee;
    const documente = connu && p.repere.trim() &&
      p.grandeur.trim() && p.unite.trim() && p.sourceMesure.trim();
    const etat: EtatControleLocal = continu === false ? "ecart" : documente ? comparerCritereLocal(p.mesure,p.critere) : "non-evalue";
    return { ...p, continu, etat };
  });
  const incomplet = !lignes.length || !existe(chemin.depart) || !existe(chemin.arrivee);
  const ruptureFinale = !incomplet && existe(precedent) && precedent !== chemin.arrivee;
  const obstacle = lignes.findIndex(l => l.etat === "ecart");
  const etat: EtatControleLocal = obstacle >= 0 || ruptureFinale ? "ecart" :
    incomplet || lignes.some(l => l.etat === "non-evalue") ? "non-evalue" : "satisfait";
  return { lignes, etat, ruptureFinale, premierObstacle:obstacle < 0 ? null : obstacle };
}

export interface FonctionUnite {
  readonly fonction: string;
  readonly source: string;
  readonly local: string;
  readonly chemin: CheminDeclare | null;
}

/** C3.5c : aucune fonction prédéfinie. Un chemin vérifié pour un autre local ne suffit pas. */
export function verifierUnite(m: Modele, entree: string, fonctions: readonly FonctionUnite[]) {
  const lignes = fonctions.map(f => {
    const c = f.chemin;
    const lie = c && c.depart === entree && c.arrivee === f.local;
    const etat: EtatControleLocal = f.fonction.trim() && f.source.trim() && lie
      ? verifierChemin(m,c).etat : "non-evalue";
    return { ...f, etat };
  });
  const etat: EtatControleLocal = lignes.some(l => l.etat === "ecart") ? "ecart" :
    lignes.length && lignes.every(l => l.etat === "satisfait") ? "satisfait" : "non-evalue";
  return { lignes, etat };
}

/** Un parcours nommé est partagé par référence, sans recopier de résultat figé. */
export type EntreeAccessibilite =
  | {genre:"chemin"; nom:string; chemin:CheminDeclare}
  | {genre:"fonction"; logement:string; entree:string; fonction:string; source:string; local:string; parcours:string};

const extension = "planche-c3-accessibilite";
const projet = {genre:"projet"} as const;
const texte = (s:unknown)=>typeof s==="string" && s.trim().length>0;
const facultatif = (n:unknown)=>n===null || (typeof n==="number" && Number.isFinite(n));

function passageValide(p:PassageDeclare) {
  return p && texte(p.depart) && texte(p.arrivee) && texte(p.repere) && texte(p.grandeur) && texte(p.unite) &&
    facultatif(p.mesure) && typeof p.sourceMesure==="string" && (p.mesure===null || texte(p.sourceMesure)) &&
    p.critere && texte(p.critere.source) && facultatif(p.critere.valeur) &&
    ["minimum","maximum","egal"].includes(p.critere.sens);
}
function valide(v:unknown):v is EntreeAccessibilite {
  if (!v || typeof v!=="object") return false;
  const e = v as EntreeAccessibilite;
  if (e.genre==="fonction") return [e.logement,e.entree,e.fonction,e.source,e.local].every(texte) &&
    (e.parcours==="" || estCleDonnee(e.parcours));
  if (e.genre!=="chemin" || !texte(e.nom) || !e.chemin) return false;
  const c = e.chemin;
  return texte(c.depart) && texte(c.arrivee) && Array.isArray(c.passages) && c.passages.length>0 && c.passages.every(passageValide);
}
export function lireAccessibilite(m:Modele) {
  const r = lireDonneesExtension(m,extension,projet);
  if (!r.ok) return null;
  const chemins = new Map<string,{nom:string;chemin:CheminDeclare}>();
  const fonctions: (Extract<EntreeAccessibilite,{genre:"fonction"}> & {cle:string})[] = [];
  for (const [cle,v] of Object.entries(r.valeur)) {
    if (!estCleDonnee(cle) || !valide(v)) return null;
    if (v.genre==="chemin") chemins.set(cle,v);
    else fonctions.push({...v,cle});
  }
  return {chemins,fonctions};
}

export function saisirAccessibilite(m:Modele,cle:string,e:EntreeAccessibilite|null) {
  const donnees = lireAccessibilite(m);
  if (!donnees || !estCleDonnee(cle) || (e && !valide(e))) return null;
  const existe = (id:string)=>Object.hasOwn(m.annotations?.locaux ?? {},id);
  if (e?.genre==="fonction") {
    if (donnees.chemins.has(cle) || !existe(e.entree) || !existe(e.local)) return null;
    if (donnees.fonctions.some(f=>f.cle!==cle && f.logement===e.logement && f.entree!==e.entree)) return null;
    const c = donnees.chemins.get(e.parcours)?.chemin;
    if (e.parcours && (!c || c.depart!==e.entree || c.arrivee!==e.local)) return null;
  }
  if (e?.genre==="chemin") {
    if (donnees.fonctions.some(f=>f.cle===cle)) return null;
    const c = e.chemin;
    if (!existe(c.depart) || !existe(c.arrivee) || c.passages.some(p=>!existe(p.depart) || !existe(p.arrivee))) return null;
  }
  const valeur = e && lireValeurDonnee(e);
  if (e && !valeur) return null;
  const r = changerDonneesExtension(m,extension,projet,valeur?{cle,valeur}:{cle});
  return r.ok ? r.valeur?.modele ?? m : null;
}

export function releverUnites(m:Modele) {
  const d = lireAccessibilite(m);
  if (!d) return null;
  return [...new Set(d.fonctions.map(f=>f.logement))].map(logement=>{
    const fonctions = d.fonctions.filter(f=>f.logement===logement);
    const entree = fonctions[0]!.entree;
    const bilan = verifierUnite(m,entree,fonctions.map(f=>({...f,chemin:d.chemins.get(f.parcours)?.chemin ?? null})));
    return {logement,entree,etat:bilan.etat,lignes:fonctions.map((f,i)=>({...f,etat:bilan.lignes[i]!.etat}))};
  });
}
