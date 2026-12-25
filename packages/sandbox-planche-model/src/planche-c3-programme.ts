import { changerDonneesExtension, estCleDonnee, lireDonneesExtension, lireValeurDonnee } from "./donnees-extensions.js";
import type { Modele } from "./geometrie-libre.js";
import { surfaceSousHauteur } from "./hauteur-libre.js";
import { type MesureLocal, tableauLocauxGarde } from "./locaux.js";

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

/**
 * Pourquoi un contrôle n'est pas donné pour satisfait alors que la valeur du local suffirait : la hauteur n'a été lue
 * qu'au centre du local (`centre`), un obstacle connu passe sous la valeur demandée (`obstacle`), ou un objet
 * suspendu sans classe passe peut-être dessous (`suspendu`).
 */
export type ReserveControle = "centre" | "obstacle" | "suspendu";
const EPS = 1e-3;
function reserveDe(l: MesureLocal, e: ExigenceLocal): ReserveControle | null {
  if (e.grandeur !== "hauteur" && e.grandeur !== "volume") return null;
  const bas = l.plusBasse.etat === "evaluee" ? l.plusBasse.hauteur : null;
  if (l.origineHauteur === "mesuree") {
    if (bas === null) return "centre";
    if (e.grandeur === "volume" && Math.abs(bas - l.hauteur!) > EPS) return "centre";
  }
  if (e.grandeur === "hauteur" && e.critere.sens !== "maximum" && bas !== null && bas < e.critere.valeur! - 1e-9) return "obstacle";
  if (e.grandeur === "hauteur" && e.critere.sens !== "maximum" && l.plusBasse.etat === "non-evaluee" && l.plusBasse.motif === "objet-suspendu") return "suspendu";
  return null;
}

/** C3.5a/b : le local et ses mesures sont relus à chaque contrôle. */
export function verifierProgramme(m: Modele, exigences: readonly ExigenceLocal[]) {
  const locaux = new Map(tableauLocauxGarde(m).lignes.map(l => [l.local.id,l]));
  return exigences.map(e => {
    const l = locaux.get(e.local);
    const mesure = l?.[e.grandeur] ?? null;
    const lu: EtatControleLocal = e.libelle.trim() ? comparerCritereLocal(mesure,e.critere) : "non-evalue";
    const reserve = l && lu === "satisfait" ? reserveDe(l,e) : null;
    const etat: EtatControleLocal = reserve ? "non-evalue" : lu;
    const seuil = e.grandeur === "hauteurLibre" && e.critere.sens === "minimum" && lu !== "non-evalue" ? e.critere.valeur : null;
    return { ...e, numero:l?.local.numero ?? null, mesure, etat, reserve,
      /** Hauteur libre la plus basse moins le seuil demandé (m), et surface du local sous ce seuil (m²). */
      marge: seuil === null || mesure === null ? null : Math.round((mesure - seuil) * 1e9) / 1e9,
      sousSeuil: seuil === null || !l ? null : surfaceSousHauteur(m,l.local,l.niveau,l.dalle,seuil),
      origineHauteur:e.grandeur === "hauteur" ? l?.origineHauteur ?? null : null };
  });
}

export interface TextesCsvHauteurs {
  readonly entetes: readonly string[];
  readonly obstacle: (l: MesureLocal) => string;
  readonly motif: (l: MesureLocal) => string;
  readonly etats: Readonly<Record<EtatControleLocal, string>>;
  readonly nonEvalue: string;
}
/** Relevé des hauteurs libres : une ligne par local et par critère de hauteur libre, une seule pour un local sans critère. */
export function csvHauteurs(m: Modele, exigences: readonly ExigenceLocal[], x: TextesCsvHauteurs): string {
  const nombre = (v: number | null) => (v === null ? x.nonEvalue : String(v).replace(".", ","));
  // Un texte saisi qui commence comme une formule reste un texte dans le tableur.
  const champ = (v: string) => { const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v; return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const bilans = verifierProgramme(m, exigences.filter((e) => e.grandeur === "hauteurLibre"));
  const lignes = tableauLocauxGarde(m).lignes.flatMap((l) => {
    const debut = [champ(l.local.numero), champ(l.local.nom), champ(l.niveau?.nom ?? ""), nombre(l.hauteurLibre), champ(x.obstacle(l)), champ(x.motif(l))];
    const siens = bilans.filter((b) => b.local === l.local.id);
    if (siens.length === 0) return [[...debut, "", "", "", "", ""]];
    return siens.map((b) => [...debut, champ(b.critere.source), nombre(b.critere.valeur), nombre(b.marge), nombre(b.sousSeuil), x.etats[b.etat]]);
  });
  return "\uFEFF" + [x.entetes.map(champ), ...lignes].map((l) => l.join(";")).join("\r\n") + "\r\n";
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
