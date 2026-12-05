/**
 * Porte d'acquisition (programme « Source universelle », SU-1 ; reprise et correction de la porte de la PR #688) : règle
 * pure qui dit si une acquisition serait admissible et, sinon, **tous** les motifs de blocage. Elle n'exécute rien,
 * n'appelle aucun fournisseur et ne crée aucun plan ni travail : la décision est prise côté serveur, jamais par le client.
 *
 * Les usages sont ceux de `droits.ts` (`USAGES`) : un droit absent ou inconnu bloque comme un refus (droit inconnu =
 * bloquant). Les modalités sont celles de `disponibilite.ts`.
 */
import { USAGES, type EtatDroit, type Usage } from "../droits.js";
import type { ModaliteDisponibilite, PorteeDonnee } from "./disponibilite.js";

/** Conditions réelles connues d'une source (lues en base, jamais reçues du client). */
export interface ConditionsSource {
  /** Source activée pour l'exploitation (`autorisation_exploitation`). */
  readonly sourceActive: boolean;
  /** Version de données qualifiée à laquelle l'acquisition se rattache ; `null` = aucune. */
  readonly versionId: string | null;
  readonly connecteurVerifie: boolean;
  readonly couvertureVerifiee: boolean;
  /** Qualité évaluée ; `false` quand elle est « non évaluée ». */
  readonly qualiteVerifiee: boolean;
  readonly droits: Readonly<Partial<Record<Usage, EtatDroit>>>;
}

/** Forme de l'acquisition demandée. */
export interface FormeAcquisition {
  readonly usage: Usage;
  readonly modalite: ModaliteDisponibilite;
  /** Acquisition déclenchée par un besoin précis (site, emprise) ; combinable avec chaque modalité. */
  readonly aLaDemande: boolean;
  /** Portée de la demande : une demande privée (site d'un compte) ne remplit jamais le commun. */
  readonly portee: PorteeDonnee;
  /** Portée du stockage visé ; par défaut celle de la demande. */
  readonly porteeStockage?: PorteeDonnee;
  /** Transmission au fournisseur d'une géométrie privée expressément autorisée par son propriétaire. */
  readonly divulgationAutorisee: boolean;
  readonly usageCommercial: boolean;
}

/** Paramètres d'un plan (budget et durée de cache) : absents d'un simple diagnostic. */
export interface ParametresPlan {
  readonly maxOctets: number;
  readonly maxRequetes: number;
  /** Durée du cache en secondes (entier strictement positif), obligatoire pour la modalité `hybride` ; aucune borne
   *  maximale n'est fixée par le code (décision à prendre par lot SU-5 avec les conditions de chaque source). */
  readonly dureeCacheSecondes?: number;
}

export const MOTIFS_FIXES = ["source", "version", "connecteur", "couverture", "qualite", "confidentialite", "portee", "budget", "duree-cache"] as const;
export type MotifBlocage = (typeof MOTIFS_FIXES)[number] | `droit:${Usage}`;

export const LIBELLES_MOTIFS: Readonly<Record<(typeof MOTIFS_FIXES)[number], string>> = {
  source: "Source non activée pour l'exploitation",
  version: "Aucune version de données qualifiée",
  connecteur: "Connecteur non vérifié",
  couverture: "Couverture effective non vérifiée",
  qualite: "Qualité non évaluée",
  confidentialite: "Transmission d'une donnée privée non autorisée",
  portee: "Portée de stockage différente de celle de la demande",
  budget: "Budget de requêtes ou d'octets invalide",
  "duree-cache": "Durée de cache absente ou invalide",
};

/** Libellé d'un motif (droit : libellé de l'usage fourni par l'appelant, sinon le code). */
export function libelleMotif(m: MotifBlocage, libellesUsages?: Readonly<Record<Usage, string>>): string {
  if (m.startsWith("droit:")) {
    const u = m.slice(6) as Usage;
    return `Droit non autorisé : ${libellesUsages?.[u] ?? u}`;
  }
  return LIBELLES_MOTIFS[m as (typeof MOTIFS_FIXES)[number]];
}

/** Usages dont le droit est requis par la forme demandée (consultation toujours ; ordre de `USAGES`). */
export function droitsRequis(f: FormeAcquisition): Usage[] {
  const requis = new Set<Usage>(["consultation", f.usage]);
  // Permanent : copie obtenue et conservée ; hybride : copie conservée le temps du cache.
  if (f.modalite === "permanent") { requis.add("stockage"); requis.add("telechargement"); }
  if (f.modalite === "hybride") requis.add("stockage");
  if (f.usageCommercial) requis.add("commercial");
  return USAGES.filter((u) => requis.has(u));
}

/** Motifs tenant à la source et à la forme demandée (sans budget ni cache) : c'est le diagnostic. */
export function diagnostiquerAcquisition(c: ConditionsSource, f: FormeAcquisition): MotifBlocage[] {
  const motifs: MotifBlocage[] = [];
  if (c.sourceActive !== true) motifs.push("source");
  if (!c.versionId?.trim()) motifs.push("version");
  // Tout appel à un fournisseur passe par un connecteur vérifié : distant, hybride, ou toute acquisition à la demande.
  if ((f.modalite !== "permanent" || f.aLaDemande) && c.connecteurVerifie !== true) motifs.push("connecteur");
  if (c.couvertureVerifiee !== true) motifs.push("couverture");
  if (c.qualiteVerifiee !== true) motifs.push("qualite");
  const appelDistant = f.modalite !== "permanent" || f.aLaDemande;
  if (f.portee === "privee" && appelDistant && f.divulgationAutorisee !== true) motifs.push("confidentialite");
  // Portées croisées refusées dans les deux sens (repris de #710) : une demande privée ne remplit jamais le commun, une
  // demande commune ne range jamais sa copie dans un espace privé.
  if ((f.porteeStockage ?? f.portee) !== f.portee) motifs.push("portee");
  for (const u of droitsRequis(f)) if (c.droits[u] !== "autorise") motifs.push(`droit:${u}`);
  return motifs;
}

/** Porte complète d'un plan : diagnostic + budget + durée de cache. */
export function evaluerAcquisition(c: ConditionsSource, f: FormeAcquisition, p: ParametresPlan): { readonly autorise: boolean; readonly motifs: readonly MotifBlocage[] } {
  const motifs = diagnostiquerAcquisition(c, f);
  const positif = (n: unknown) => Number.isSafeInteger(n) && (n as number) > 0;
  if (!positif(p.maxOctets) || !positif(p.maxRequetes)) motifs.push("budget");
  if (f.modalite === "hybride" && !positif(p.dureeCacheSecondes)) motifs.push("duree-cache");
  return { autorise: motifs.length === 0, motifs };
}
