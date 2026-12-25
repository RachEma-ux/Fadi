import { changerDonneesExtension, lireDonneesExtension, lireValeurDonnee } from "./donnees-extensions.js";
/** C3.6 — Comparer le relevé d'une copie figée à celui du dessin, en lecture seule.
 * Ce contrôle ne vaut ni identification du signataire ni décision du maître d'ouvrage.
 */
import type { Modele } from "./geometrie-libre.js";
import { sansRetoursC5 } from "./planche-c3-c5-revue.js";
import { releverSurfaces } from "./planche-c3-surfaces.js";

export type EtatReleve = "non-evalue" | "identique" | "modifie";

function releveComparable(m:Modele) {
  const r = releverSurfaces(m);
  if (!r || !r.parts.length || r.categories.some(c=>c.total===null)) return null;
  // L'ordre des attributs peut changer lors du stockage de la copie.
  const parCle = (a:{cle:string},b:{cle:string})=>a.cle===b.cle?0:a.cle<b.cle?-1:1;
  const point = ({x,y,z}:{x:number;y:number;z:number})=>[x,y,z];
  const parts = r.parts.slice().sort(parCle).map(p=>[
    p.cle,p.categorie,p.local,p.numero,p.nom,p.niveau,p.source,p.pourcentage,p.surface,p.retenue,
    p.contour?.repere,p.contour?.exterieur.map(point),p.contour?.trous.map(t=>t.map(point)),
  ]);
  const citations = r.comparaisons.slice().sort(parCle).map(c=>[
    c.cle,c.document,c.source,c.categorie,c.surface,
  ]);
  return JSON.stringify([parts,citations]);
}

export function comparerRelevesSurfaces(copie:Modele,dessin:Modele):EtatReleve {
  const avant = releveComparable(copie);
  const apres = releveComparable(dessin);
  if (avant===null || apres===null) return "non-evalue";
  return avant===apres ? "identique" : "modifie";
}

export type RubriqueConsultation = "surfaces" | "capacite" | "ombres" | "visite";
/** Durée d'un lien qui ouvre la visite virtuelle : une date de fin est obligatoire, à ce nombre de jours au plus. */
export const VISITE_JOURS_MAX = 90;
/** Dernier jour permis pour un lien avec visite créé le jour `aujourdhui` (AAAA-MM-JJ, heure suisse). */
export const finVisiteMax = (aujourdhui: string): string => new Date(Date.parse(aujourdhui + "T00:00:00Z") + VISITE_JOURS_MAX * 86_400_000).toISOString().slice(0, 10);
/** Date de fin recevable pour un lien avec visite ; dates AAAA-MM-JJ, déjà contrôlées. */
export const finVisiteRecevable = (echeance: string | null, aujourdhui: string): boolean => echeance !== null && echeance >= aujourdhui && echeance <= finVisiteMax(aujourdhui);
export interface DossierConsultation {
  readonly revision: string;
  readonly rubriques: readonly RubriqueConsultation[];
  /** Position du site incluse, sur choix de l'auteur ; absent = non. Le serveur contrôle son droit d'export. */
  readonly position?: true;
  /** Planche d'où vient la position, pour contrôler ce droit ; gardée par le serveur, jamais servie. */
  readonly planche?: string;
  /** Projets dont ce droit dépend, relevés par le serveur à la création ; jamais servis, jamais pris du navigateur. */
  readonly projets?: readonly string[];
}
export interface AvisSurfaces {
  readonly signataire:string;
  readonly date:string;
  readonly decision:"valider"|"corriger";
  readonly observation:string;
}
interface RetourSurfaces extends AvisSurfaces {
  readonly revision:string;
  readonly creeLe:string;
}
const dossier = "planche-c3-dossier";
const decisions = "planche-c3-decisions";
const projet = {genre:"projet"} as const;
const identifiant = (v:unknown):v is string=>typeof v==="string" && /^[a-zA-Z0-9-]{1,50}$/.test(v);
function dossierValide(v:unknown):v is DossierConsultation {
  if (!v || typeof v!=="object") return false;
  const d = v as DossierConsultation;
  return identifiant(d.revision) && Array.isArray(d.rubriques) && (d.rubriques.length>0 || d.position===true) &&
    (d.position===undefined || d.position===true) && (d.planche===undefined || (typeof d.planche==="string" && /^[A-Za-z0-9_-]{1,64}$/.test(d.planche))) &&
    (d.projets===undefined || (Array.isArray(d.projets) && d.projets.length<=1000 && d.projets.every(p=>typeof p==="string" && p.length<=100))) &&
    d.rubriques.every(r=>["surfaces","capacite","ombres","visite"].includes(r)) && new Set(d.rubriques).size===d.rubriques.length;
}
export function lireDossierConsultation(m:Modele) {
  const r = lireDonneesExtension(m,dossier,projet);
  return r.ok && dossierValide(r.valeur.copie) ? r.valeur.copie : null;
}

/** Copie d'où le serveur tire ce qu'il envoie (`copieDeConsultation`). Les avis nominatifs n'en font pas partie. */
export function figerDossierConsultation(m:Modele,d:DossierConsultation) {
  let copie = sansRetoursC5(m);
  if(!copie)return null;
  for (const cle of [decisions,dossier]) {
    const r = changerDonneesExtension(copie,cle,projet,{});
    if (!r.ok) return null;
    copie = r.valeur?.modele ?? copie;
  }
  if (!d.rubriques.length && !d.position) return copie;
  const valeur = dossierValide(d) && lireValeurDonnee(d);
  if (!valeur) return null;
  const r = changerDonneesExtension(copie,dossier,projet,{cle:"copie",valeur});
  return r.ok ? r.valeur?.modele ?? null : null;
}

function retourValide(v:unknown):v is RetourSurfaces {
  if (!v || typeof v!=="object") return false;
  const a = v as RetourSurfaces;
  return identifiant(a.revision) && typeof a.creeLe==="string" && Number.isFinite(Date.parse(a.creeLe)) &&
    typeof a.signataire==="string" && !!a.signataire.trim() && typeof a.observation==="string" &&
    (a.decision==="valider" || a.decision==="corriger") && typeof a.date==="string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(a.date) && Number.isFinite(Date.parse(a.date)) &&
    new Date(a.date).toISOString().slice(0,10)===a.date;
}
function champsAvis(a:RetourSurfaces):RetourSurfaces {
  return {revision:a.revision,creeLe:a.creeLe,signataire:a.signataire.trim(),date:a.date,
    decision:a.decision,observation:a.observation.trim()};
}

/** Aucun jeton de lecture dans le fichier. La référence publique de révision n'authentifie personne. */
export function exporterAvisSurfaces(copie:Modele,creeLe:string,a:AvisSurfaces) {
  const d = lireDossierConsultation(copie);
  if (!d?.rubriques.includes("surfaces")) return null;
  const retour = {...a,revision:d.revision,creeLe};
  if (!retourValide(retour) || !lireValeurDonnee(champsAvis(retour))) return null;
  const releve = releveComparable(copie);
  return releve===null ? null : {format:"fadi-surfaces/1",...champsAvis(retour),releve};
}

export function verifierAvisSurfaces(copie:Modele,creeLe:string,dessin:Modele,fichier:unknown) {
  if (!retourValide(fichier) || !("format" in fichier) || fichier.format!=="fadi-surfaces/1" ||
    !("releve" in fichier) || typeof fichier.releve!=="string") return "fichier" as const;
  const d = lireDossierConsultation(copie);
  if (!d?.rubriques.includes("surfaces") || d.revision!==fichier.revision || creeLe!==fichier.creeLe) return "copie" as const;
  const reference = releveComparable(copie);
  if (reference===null || fichier.releve!==reference || releveComparable(dessin)!==reference) return "releve" as const;
  const avis = champsAvis(fichier);
  return lireValeurDonnee(avis) ? avis : "fichier" as const;
}

export function rattacherAvisSurfaces(copie:Modele,creeLe:string,dessin:Modele,fichier:unknown) {
  const avis = verifierAvisSurfaces(copie,creeLe,dessin,fichier);
  if (typeof avis==="string") return null;
  const valeur = lireValeurDonnee(avis);
  if (!valeur) return null;
  const r = changerDonneesExtension(dessin,decisions,projet,{cle:"avis-"+avis.revision,valeur});
  return r.ok ? r.valeur?.modele ?? null : null;
}
export function lireAvisSurfaces(m:Modele) {
  const r = lireDonneesExtension(m,decisions,projet);
  return r.ok ? Object.values(r.valeur).filter(retourValide).map(champsAvis) : [];
}
