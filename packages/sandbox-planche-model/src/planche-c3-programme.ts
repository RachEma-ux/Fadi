import { changerDonneesExtension, estCleDonnee, lireDonneesExtension, lireValeurDonnee } from "./donnees-extensions.js";
import type { Modele } from "./geometrie-libre.js";
import { tableauLocaux } from "./locaux.js";

/** Les comparaisons reprennent uniquement le sens et la valeur saisis, sans marge implicite. */
export interface CritereLocal {
  readonly source: string;
  readonly sens: "minimum" | "maximum" | "egal";
  readonly valeur: number | null;
}
export type EtatControleLocal = "satisfait" | "ecart" | "non-evalue";
export interface ExigenceLocal {
  readonly local: string;
  readonly libelle: string;
  readonly grandeur: "hauteurLibre" | "hauteur" | "surface" | "volume";
  readonly critere: CritereLocal;
}
const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export function comparerCritereLocal(mesure: number | null, c: CritereLocal): EtatControleLocal {
  if (!fini(mesure) || !fini(c.valeur) || !c.source.trim()) return "non-evalue";
  switch (c.sens) {
    case "minimum": return mesure >= c.valeur ? "satisfait" : "ecart";
    case "maximum": return mesure <= c.valeur ? "satisfait" : "ecart";
    case "egal": return mesure === c.valeur ? "satisfait" : "ecart";
    default: return "non-evalue";
  }
}

/** C3.5a/b : le local et ses mesures sont relus à chaque contrôle. */
export function verifierProgramme(m: Modele, exigences: readonly ExigenceLocal[]) {
  const locaux = new Map(tableauLocaux(m).lignes.map(l => [l.local.id,l]));
  return exigences.map(e => {
    const l = locaux.get(e.local);
    const mesure = l?.[e.grandeur] ?? null;
    const etat: EtatControleLocal = e.libelle.trim() ? comparerCritereLocal(mesure,e.critere) : "non-evalue";
    return { ...e, numero:l?.local.numero ?? null, mesure, etat,
      origineHauteur:e.grandeur === "hauteur" ? l?.origineHauteur ?? null : null };
  });
}


export interface LigneProgramme extends ExigenceLocal {
  readonly fiche: "hauteurs" | "programme";
}
const extension = "planche-c3-programme";
const projet = {genre:"projet"} as const;
const texte = (v:unknown) => typeof v==="string" && v.trim().length>0;
function exigenceValide(v:unknown): v is LigneProgramme {
  if (!v || typeof v!=="object") return false;
  const e = v as Partial<LigneProgramme>;
  const c = e.critere;
  if (!c || !texte(c.source) || !fini(c.valeur) || !["minimum","maximum","egal"].includes(c.sens)) return false;
  if (!texte(e.libelle) || !texte(e.local)) return false;
  return e.fiche==="hauteurs" ? e.grandeur==="hauteur" || e.grandeur==="hauteurLibre"
    : e.fiche==="programme" && (e.grandeur==="surface" || e.grandeur==="hauteurLibre" || e.grandeur==="volume");
}

export function lireExigences(m:Modele) {
  const r = lireDonneesExtension(m,extension,projet);
  if (!r.ok) return null;
  const lignes: (LigneProgramme & {cle:string})[] = [];
  for (const [cle,v] of Object.entries(r.valeur)) {
    if (!estCleDonnee(cle) || !exigenceValide(v)) return null;
    lignes.push({...v,cle});
  }
  return lignes;
}

export function saisirExigence(m:Modele,cle:string,e:LigneProgramme|null) {
  if (!estCleDonnee(cle) || !lireExigences(m)) return null;
  if (e && (!exigenceValide(e) || !Object.hasOwn(m.annotations?.locaux ?? {},e.local))) return null;
  const valeur = e && lireValeurDonnee(e);
  if (e && !valeur) return null;
  const r = changerDonneesExtension(m,extension,projet,valeur?{cle,valeur}:{cle});
  return r.ok ? r.valeur?.modele ?? m : null;
}
