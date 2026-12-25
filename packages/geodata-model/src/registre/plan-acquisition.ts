/**
 * Plan d'acquisition contrôlée (programme « Source universelle », lot SU-5) : règles pures du plan — machine d'états,
 * lecture de la demande, choix de l'adaptateur et du stockage sélectif, activation d'une source, budget, éviction du cache
 * hybride. Aucune base, aucun réseau : le serveur lit les conditions réelles en base et décide ; ce module dit seulement si
 * c'est admissible et pourquoi.
 *
 * Principes (concept validé) :
 *  - quatre modalités : stockage permanent, accès distant, stockage hybride (distant + cache borné à durée de vie) et
 *    acquisition à la demande, combinable avec les trois ; une donnée disponible n'a pas besoin d'être stockée ;
 *  - aucune source n'est activée sur preuve documentaire seule : l'activation est la décision d'un rôle GeoData habilité,
 *    rattachée à une **fiche approuvée** du dépôt (liste fermée) dont les droits sont relus, jamais saisis ;
 *  - l'usage de Fadi est commercial : le droit `commercial` est toujours exigé ;
 *  - aucune adresse n'est reçue : l'adresse lue est construite depuis la fiche approuvée, au moment de l'exécution ;
 *  - une demande privée ne fait aucune requête externe paramétrée par une géométrie privée : un plan ne porte aucune
 *    géométrie, et une portée privée est refusée par la porte (les adaptateurs de ce lot remplissent le commun).
 */
import { motifEcrit } from "../motif.js";
import { USAGES, type DroitsVersion, type EtatDroit, type Usage } from "../droits.js";
import { lireTerritoireDemande } from "./matrice-disponibilite.js";
import { droitsRequis, evaluerAcquisition, libelleMotif, type ConditionsSource, type FormeAcquisition, type MotifBlocage } from "./acquisition.js";
import { estModalite, estPortee, type ModaliteDisponibilite, type PorteeDonnee } from "./disponibilite.js";
import { planEviction, type EntreeCache } from "../terrain/distant.js";

// ——— États et transitions ———

export const ETATS_PLAN = ["brouillon", "refuse", "autorise", "en-cours", "termine", "echoue", "annule"] as const;
export type EtatPlan = (typeof ETATS_PLAN)[number];
export const estEtatPlan = (x: unknown): x is EtatPlan => typeof x === "string" && (ETATS_PLAN as readonly string[]).includes(x);

export const LIBELLES_ETATS_PLAN: Readonly<Record<EtatPlan, string>> = {
  brouillon: "Brouillon",
  refuse: "Refusé",
  autorise: "Autorisé",
  "en-cours": "En cours",
  termine: "Terminé",
  echoue: "Échoué",
  annule: "Annulé",
};

export const ACTIONS_PLAN = ["evaluer", "autoriser", "lancer", "reprendre", "terminer", "echouer", "annuler"] as const;
export type ActionPlan = (typeof ACTIONS_PLAN)[number];

/** États sans suite : rien n'en sort. */
export const ETATS_TERMINAUX: readonly EtatPlan[] = ["termine", "annule"];

export type Transition = { readonly ok: true; readonly etat: EtatPlan } | { readonly ok: false; readonly motif: string };

/**
 * Transition d'un plan. `admissible` est le verdict de la porte **réévaluée par le serveur au moment de l'action** :
 * une autorisation, un lancement ou une reprise dont les conditions ne tiennent plus mène à « refusé ».
 */
export function transitionPlan(etat: EtatPlan, action: ActionPlan, admissible: boolean): Transition {
  const refus = (motif: string): Transition => ({ ok: false, motif });
  switch (action) {
    case "evaluer":
      return etat === "brouillon" || etat === "refuse" ? { ok: true, etat: admissible ? "brouillon" : "refuse" } : refus("Seul un plan en brouillon ou refusé est réévalué.");
    case "autoriser":
      return etat === "brouillon" ? { ok: true, etat: admissible ? "autorise" : "refuse" } : refus("Seul un plan en brouillon, admissible, est autorisé.");
    case "lancer":
      return etat === "autorise" ? { ok: true, etat: admissible ? "en-cours" : "refuse" } : refus("Seul un plan autorisé est lancé.");
    case "reprendre":
      return etat === "echoue" ? { ok: true, etat: admissible ? "en-cours" : "refuse" } : refus("Seul un plan échoué est repris.");
    case "terminer":
      return etat === "en-cours" ? { ok: true, etat: "termine" } : refus("Seul un plan en cours se termine.");
    case "echouer":
      return etat === "en-cours" ? { ok: true, etat: "echoue" } : refus("Seul un plan en cours échoue.");
    case "annuler":
      return ETATS_TERMINAUX.includes(etat) ? refus("Un plan terminé ou annulé ne s'annule plus.") : { ok: true, etat: "annule" };
  }
}

// ——— Cible : fiche approuvée du dépôt (liste fermée) ———

export const TYPES_CIBLE = ["terrain", "fiche-qualifiee"] as const;
export type TypeCible = (typeof TYPES_CIBLE)[number];
export const LIBELLES_TYPES_CIBLE: Readonly<Record<TypeCible, string>> = {
  terrain: "Fiche de terrain (jeu d'altitudes)",
  "fiche-qualifiee": "Fiche qualifiée (chaîne d'import)",
};

/** Nom d'une fiche du dépôt : un nom, jamais un chemin ni une adresse. */
export const NOM_FICHE_APPROUVEE = /^[a-z0-9][a-z0-9-]{2,79}$/;

export interface CibleAcquisition { readonly type: TypeCible; readonly fiche: string }

/**
 * Méthode de la fiche approuvée, relue par le serveur : `telechargement` (fichier publié tel quel), `fenetre` (extrait d'un
 * COG), `distant` (lecture à la demande par plages, cache du service distant), `depot` (fichier déposé par l'exploitant),
 * `livree` (fichier de données livré avec la fiche : aucun réseau), `adresse` (fiche qualifiée téléchargée par la chaîne).
 */
export const METHODES_FICHE = ["telechargement", "fenetre", "distant", "depot", "livree", "adresse", "connecteur"] as const;
export type MethodeFiche = (typeof METHODES_FICHE)[number];

/** Ce que le serveur sait de la fiche désignée (relue dans le dépôt, jamais reçue du client). */
export interface FicheApprouvee {
  readonly trouvee: boolean;
  /** Référence de version : `<type>:<fiche>@<sha256 de la fiche>` — elle change dès que la fiche change. */
  readonly versionRef: string | null;
  readonly methode: MethodeFiche | null;
  /** Droits déclarés par la fiche (relue) ; un usage absent vaut « inconnu ». */
  readonly droits: Readonly<Partial<Record<Usage, EtatDroit>>>;
}

export const FICHE_ABSENTE: FicheApprouvee = Object.freeze({ trouvee: false, versionRef: null, methode: null, droits: Object.freeze({}) });

/**
 * Modalités qu'un adaptateur de ce lot sait exécuter pour une fiche :
 *  - terrain `telechargement` / `fenetre` → permanent (original archivé, version importée puis publiée par la revue) ;
 *  - terrain `distant` → hybride (service distant : lecture par plages, cache borné, durée de vie, éviction) ou distant
 *    (même lecture, aucun bloc écrit : le service doit être réglé pour cette fiche, vérifié à l'exécution) ;
 *  - fiche qualifiée `livree` → permanent (la chaîne d'import prépare la version, publiée par le geste existant) ;
 *  - fiche qualifiée `connecteur` → permanent, catalogue fermé avec empreinte et taille, transport du travailleur requis ;
 *  - fiche qualifiée `adresse` : aucune dans ce lot (la chaîne télécharge sans borne d'octets : budget non tenu) ;
 *  - `depot` : aucune (le fichier est déposé par l'exploitant, rien n'est acquis).
 */
export function modalitesAdaptateur(type: TypeCible, methode: MethodeFiche | null): readonly ModaliteDisponibilite[] {
  if (type === "terrain") {
    if (methode === "telechargement" || methode === "fenetre") return ["permanent"];
    if (methode === "distant") return ["hybride", "distant"];
    return [];
  }
  return methode === "livree" || methode === "connecteur" ? ["permanent"] : [];
}

/** La fiche fait-elle sortir une requête vers le fournisseur ? (`livree` et `depot` : non.) */
export const appelExterne = (methode: MethodeFiche | null): boolean => methode !== null && methode !== "livree" && methode !== "depot";

// ——— Stockage sélectif ———

export const STOCKAGES = ["versions-publiees", "cache-borne", "aucune-copie"] as const;
export type Stockage = (typeof STOCKAGES)[number];
export const LIBELLES_STOCKAGES: Readonly<Record<Stockage, string>> = {
  "versions-publiees": "Versions publiées immuables (après revue)",
  "cache-borne": "Cache borné, à durée de vie, évincé",
  "aucune-copie": "Aucune copie",
};
/** Permanent → versions publiées ; hybride → cache borné à durée de vie ; distant → aucune copie. */
export const stockagePour = (m: ModaliteDisponibilite): Stockage => (m === "permanent" ? "versions-publiees" : m === "hybride" ? "cache-borne" : "aucune-copie");

// ——— Limites techniques (décision SU-5) ———

export const LIMITES_PLAN = Object.freeze({
  /** Durée de vie maximale du cache d'un plan hybride : 30 jours (épinglage de la source relu au moins une fois par mois). */
  dureeCacheMaxSecondes: 30 * 24 * 3600,
  /** Motif d'une décision (activation, révocation, annulation) : texte borné. */
  motifMax: 2000,
  /** Preuve d'une condition vérifiée : texte borné. */
  preuveMax: 2000,
});

// ——— Demande de plan ———

export interface BudgetPlan { readonly octets: number; readonly requetes: number }

export interface DemandePlan {
  readonly pays?: string;
  readonly unite?: { readonly code: string; readonly rang: number | null };
  readonly sourceId: string;
  readonly cible: CibleAcquisition;
  readonly modalite: ModaliteDisponibilite;
  readonly aLaDemande: boolean;
  readonly portee: PorteeDonnee;
  readonly usage: Usage;
  readonly budget: BudgetPlan;
  /** Durée du cache (s), pour l'hybride seulement ; null sinon. */
  readonly dureeCacheSecondes: number | null;
  /** Version visée : la référence de la version activée (facultative) ; une autre référence bloque le plan. */
  readonly versionVisee: string | null;
}

const CHAMPS_DEMANDE = ["source", "cible", "modalite", "aLaDemande", "portee", "usage", "budget", "dureeCacheSecondes", "versionVisee", "pays", "unite"] as const;
/** Champs jamais reçus : l'adresse vient de la fiche approuvée, aucune géométrie n'entre dans un plan. */
const CHAMPS_INTERDITS = /^(url|uri|adresse|lien|href|endpoint|geometrie|geometry|emprise|bbox|site|coordonnees)$/i;

export type LectureDemande = { readonly ok: true; readonly demande: DemandePlan } | { readonly ok: false; readonly champ: string; readonly motif: string };

const entierNonNegatif = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0;
const ID_SOURCE = /^[A-Za-z0-9._-]{1,120}$/;

export function lireCible(x: unknown): CibleAcquisition | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  if (Object.keys(o).some((k) => k !== "type" && k !== "fiche")) return null;
  if (!(TYPES_CIBLE as readonly string[]).includes(o["type"] as string)) return null;
  if (typeof o["fiche"] !== "string" || !NOM_FICHE_APPROUVEE.test(o["fiche"])) return null;
  return { type: o["type"] as TypeCible, fiche: o["fiche"] };
}

/** Lecture stricte d'une demande de plan : tout champ inconnu est refusé (une adresse ou une géométrie plus encore). */
export function lireDemandePlan(x: unknown): LectureDemande {
  const refus = (champ: string, motif: string): LectureDemande => ({ ok: false, champ, motif });
  if (!x || typeof x !== "object" || Array.isArray(x)) return refus("demande", "Objet attendu.");
  const o = x as Record<string, unknown>;
  for (const k of Object.keys(o)) {
    if (CHAMPS_INTERDITS.test(k)) return refus(k, "Aucune adresse ni géométrie n'est reçue : l'adresse est construite depuis la fiche approuvée.");
    if (!(CHAMPS_DEMANDE as readonly string[]).includes(k)) return refus(k, "Champ inconnu.");
  }
  if (typeof o["source"] !== "string" || !ID_SOURCE.test(o["source"])) return refus("source", "Identifiant de source invalide.");
  const cible = lireCible(o["cible"]);
  if (!cible) return refus("cible", "Cible attendue : { type: terrain | fiche-qualifiee, fiche: <nom de fiche du dépôt> }.");
  if (!estModalite(o["modalite"])) return refus("modalite", "Modalité inconnue.");
  if (typeof o["aLaDemande"] !== "boolean") return refus("aLaDemande", "Booléen attendu.");
  const portee = o["portee"] ?? "commune";
  if (!estPortee(portee)) return refus("portee", "Portée inconnue.");
  const usage = o["usage"] ?? "consultation";
  if (typeof usage !== "string" || !(USAGES as readonly string[]).includes(usage)) return refus("usage", "Usage inconnu.");
  const b = o["budget"];
  if (!b || typeof b !== "object" || Array.isArray(b) || Object.keys(b).some((k) => k !== "octets" && k !== "requetes")) return refus("budget", "Budget attendu : { octets, requetes }.");
  const { octets, requetes } = b as Record<string, unknown>;
  if (!entierNonNegatif(octets) || !entierNonNegatif(requetes)) return refus("budget", "Budget : entiers positifs attendus.");
  const duree = o["dureeCacheSecondes"] ?? null;
  if (duree !== null && !entierNonNegatif(duree)) return refus("dureeCacheSecondes", "Durée de cache : entier de secondes attendu.");
  if (duree !== null && o["modalite"] !== "hybride") return refus("dureeCacheSecondes", "Durée de cache réservée à la modalité hybride.");
  const pays = o["pays"];
  const unite = o["unite"];
  let territoire: Pick<DemandePlan, "pays" | "unite"> = {};
  if (pays !== undefined || unite !== undefined) {
    if (unite !== undefined && (!unite || typeof unite !== "object" || Array.isArray(unite) ||
      Object.keys(unite).some((k) => k !== "code" && k !== "rang"))) return refus("unite", "Unité territoriale invalide.");
    const u = unite as Record<string, unknown> | undefined;
    if (u && (typeof u["code"] !== "string" || !u["code"] ||
      (u["rang"] !== null && u["rang"] !== undefined && !Number.isSafeInteger(u["rang"])))) return refus("unite", "Unité territoriale invalide.");
    const t = lireTerritoireDemande({ pays, code: u?.["code"], rang: u?.["rang"] == null ? undefined : String(u["rang"]) });
    if (!t.ok) return refus(t.champ === "pays" ? "pays" : "unite", "Territoire invalide.");
    territoire = { pays: t.pays, ...(t.code ? { unite: { code: t.code, rang: t.rang } } : {}) };
  }
  const vv = o["versionVisee"] ?? null;
  if (vv !== null && (typeof vv !== "string" || !vv.trim() || vv.length > 300)) return refus("versionVisee", "Référence de version invalide.");
  return {
    ok: true,
    demande: {
      sourceId: o["source"], ...territoire, cible, modalite: o["modalite"], aLaDemande: o["aLaDemande"], portee, usage: usage as Usage,
      budget: { octets, requetes }, dureeCacheSecondes: duree as number | null, versionVisee: vv as string | null,
    },
  };
}

// ——— Porte du plan ———

export const MOTIFS_PLAN = ["fiche", "adaptateur", "preference-fournisseur", "couverture-fournisseur"] as const;
export type MotifPlan = MotifBlocage | (typeof MOTIFS_PLAN)[number];

export const LIBELLES_MOTIFS_PLAN: Readonly<Record<(typeof MOTIFS_PLAN)[number], string>> = {
  "couverture-fournisseur": "Couverture non vérifiée pour le territoire sélectionné",
  "preference-fournisseur": "Le fournisseur ou le type n’est pas sélectionné pour cet espace.",
  fiche: "Fiche approuvée introuvable dans le dépôt",
  adaptateur: "Aucun adaptateur pour cette modalité et cette fiche",
};

export function libelleMotifPlan(m: MotifPlan, libellesUsages?: Readonly<Record<Usage, string>>): string {
  if (m === "fiche" || m === "adaptateur" || m === "preference-fournisseur" || m === "couverture-fournisseur") return LIBELLES_MOTIFS_PLAN[m];
  if (m === "duree-cache") return "Durée de cache absente, invalide ou supérieure à 30 jours";
  return libelleMotif(m, libellesUsages);
}

/** Forme soumise à la porte de SU-1 : usage commercial toujours exigé, stockage commun, aucune divulgation de géométrie. */
export function formeDuPlan(d: Pick<DemandePlan, "usage" | "modalite" | "aLaDemande" | "portee">): FormeAcquisition {
  return {
    usage: d.usage, modalite: d.modalite, aLaDemande: d.aLaDemande, portee: d.portee,
    // Les adaptateurs de ce lot remplissent le commun (versions communes, cache du service distant).
    porteeStockage: "commune",
    // Aucune géométrie privée n'est transmise : aucun consentement n'existe dans ce lot (point d'accroche de SU-3).
    divulgationAutorisee: false,
    usageCommercial: true,
  };
}

export interface VerdictPlan {
  readonly admissible: boolean;
  readonly motifs: readonly MotifPlan[];
  readonly stockage: Stockage;
  readonly droitsRequis: readonly Usage[];
}

/**
 * Porte d'un plan : celle de SU-1 (conditions réelles, droits « inconnu » bloquants, budget, durée de cache), puis la fiche
 * approuvée (trouvée, inchangée depuis l'activation), l'adaptateur et la durée de cache maximale. Tous les motifs sont rendus.
 */
export function evaluerPlan(c: ConditionsSource, d: DemandePlan, f: FicheApprouvee): VerdictPlan {
  const forme = formeDuPlan(d);
  const motifs: MotifPlan[] = [...evaluerAcquisition(c, forme, { maxOctets: d.budget.octets, maxRequetes: d.budget.requetes, ...(d.dureeCacheSecondes !== null ? { dureeCacheSecondes: d.dureeCacheSecondes } : {}) }).motifs];
  const ajouter = (m: MotifPlan) => { if (!motifs.includes(m)) motifs.push(m); };
  // Version : celle de l'activation, identique à la fiche relue maintenant, et à la version visée si elle est donnée.
  if (c.versionId && f.versionRef && c.versionId !== f.versionRef) ajouter("version");
  if (d.versionVisee !== null && d.versionVisee !== c.versionId) ajouter("version");
  if (d.modalite === "hybride" && d.dureeCacheSecondes !== null && d.dureeCacheSecondes > LIMITES_PLAN.dureeCacheMaxSecondes) ajouter("duree-cache");
  if (!f.trouvee) ajouter("fiche");
  else if (!modalitesAdaptateur(d.cible.type, f.methode).includes(d.modalite)) ajouter("adaptateur");
  return { admissible: motifs.length === 0, motifs, stockage: stockagePour(d.modalite), droitsRequis: droitsRequis(forme) };
}

// ——— Activation d'une source ———

export interface SaisieActivation {
  readonly cible: CibleAcquisition;
  /** Preuve de la couverture effective vérifiée (relevé, essai, rapport) : texte, jamais une adresse à lire. */
  readonly couverturePreuve: string;
  /** Preuve de la qualité évaluée ; null = qualité « non évaluée » (bloquante pour un plan). */
  readonly qualitePreuve: string | null;
  readonly motif: string;
}

export type LectureActivation = { readonly ok: true; readonly saisie: SaisieActivation } | { readonly ok: false; readonly champ: string; readonly motif: string };

const texteBorne = (x: unknown, max: number): x is string => typeof x === "string" && x.length <= max && motifEcrit(x, 3, max) !== null;

export function lireSaisieActivation(x: unknown): LectureActivation {
  const refus = (champ: string, motif: string): LectureActivation => ({ ok: false, champ, motif });
  if (!x || typeof x !== "object" || Array.isArray(x)) return refus("activation", "Objet attendu.");
  const o = x as Record<string, unknown>;
  for (const k of Object.keys(o)) {
    if (CHAMPS_INTERDITS.test(k)) return refus(k, "Aucune adresse n'est reçue : l'activation se rattache à une fiche approuvée.");
    if (k === "droits") return refus(k, "Les droits ne se saisissent pas : ils sont relus dans la fiche approuvée.");
    if (!["cible", "couverturePreuve", "qualitePreuve", "motif"].includes(k)) return refus(k, "Champ inconnu.");
  }
  const cible = lireCible(o["cible"]);
  if (!cible) return refus("cible", "Cible attendue : { type: terrain | fiche-qualifiee, fiche: <nom de fiche du dépôt> }.");
  if (!texteBorne(o["couverturePreuve"], LIMITES_PLAN.preuveMax)) return refus("couverturePreuve", "Preuve de la couverture vérifiée requise.");
  const q = o["qualitePreuve"] ?? null;
  if (q !== null && !texteBorne(q, LIMITES_PLAN.preuveMax)) return refus("qualitePreuve", "Preuve de la qualité : texte, ou null si elle n'est pas évaluée.");
  if (!texteBorne(o["motif"], LIMITES_PLAN.motifMax)) return refus("motif", "Motif de la décision requis.");
  return { ok: true, saisie: { cible, couverturePreuve: o["couverturePreuve"] as string, qualitePreuve: q as string | null, motif: o["motif"] as string } };
}

export const MOTIFS_ACTIVATION = ["fiche", "commercial", "consultation"] as const;
export type MotifActivation = (typeof MOTIFS_ACTIVATION)[number];
export const LIBELLES_MOTIFS_ACTIVATION: Readonly<Record<MotifActivation, string>> = {
  fiche: "Fiche approuvée introuvable dans le dépôt : aucune activation sur preuve documentaire seule",
  commercial: "Usage commercial non autorisé par la fiche (l'usage de Fadi est commercial)",
  consultation: "Consultation non autorisée par la fiche",
};

/** Motifs d'un refus d'activation : fiche approuvée trouvée, droits commercial et consultation autorisés par la fiche. */
export function motifsActivation(f: FicheApprouvee): MotifActivation[] {
  if (!f.trouvee) return ["fiche"];
  const m: MotifActivation[] = [];
  if (f.droits.commercial !== "autorise") m.push("commercial");
  if (f.droits.consultation !== "autorise") m.push("consultation");
  return m;
}

/** Activation courante d'une source, telle qu'elle est en base. */
export interface ActivationSource {
  readonly versionRef: string;
  readonly droits: Readonly<Partial<Record<Usage, EtatDroit>>>;
  readonly qualiteEvaluee: boolean;
}

/**
 * Conditions réelles d'une source : sans activation, celles du registre documentaire (source non active) ; avec une
 * activation, celles qu'un rôle habilité a vérifiées (connecteur = fiche approuvée, couverture prouvée, qualité prouvée ou
 * non évaluée, version = fiche relue) et les droits de la fiche approuvée.
 */
export function conditionsActivees(registre: ConditionsSource, a: ActivationSource | null): ConditionsSource {
  if (!a) return { ...registre, sourceActive: false };
  return { sourceActive: true, versionId: a.versionRef, connecteurVerifie: true, couvertureVerifiee: true, qualiteVerifiee: a.qualiteEvaluee, droits: a.droits };
}

/** Droits complets (un usage absent vaut « inconnu »). */
export const droitsComplets = (d: Readonly<Partial<Record<Usage, EtatDroit>>>): DroitsVersion =>
  Object.fromEntries(USAGES.map((u) => [u, d[u] === "autorise" || d[u] === "refuse" ? d[u] : "inconnu"])) as unknown as DroitsVersion;

// ——— Budget consommé ———

export interface Consommation { readonly octets: number; readonly requetes: number }

/** Motif d'un budget dépassé, ou null. */
export function budgetDepasse(b: BudgetPlan, c: Consommation): string | null {
  if (c.octets > b.octets) return `Budget d'octets dépassé : ${c.octets} reçus pour ${b.octets} autorisés.`;
  if (c.requetes > b.requetes) return `Budget de requêtes dépassé : ${c.requetes} pour ${b.requetes} autorisées.`;
  return null;
}

// ——— Cache hybride : durée de vie puis éviction du moins récemment utilisé ———

export interface EntreeCacheHybride extends EntreeCache { readonly ecritLe: number }

export const expiree = (e: Pick<EntreeCacheHybride, "ecritLe">, ttlMs: number | null, maintenant: number): boolean => ttlMs !== null && maintenant - e.ecritLe >= ttlMs;

/**
 * Entrées à évincer : d'abord toutes les entrées expirées (âge depuis l'écriture ≥ durée de vie), puis, si le total
 * dépasse encore le quota, les moins récemment utilisées jusqu'à la cible. Une entrée protégée (lecture en cours) n'est
 * jamais évincée ; expirée, elle n'est plus servie (l'appelant la relit à l'origine).
 */
export function planEvictionHybride(
  entrees: readonly EntreeCacheHybride[],
  o: { readonly quota: number; readonly cible: number; readonly ttlMs: number | null; readonly maintenant: number; readonly protegees?: ReadonlySet<string> },
): string[] {
  const protegees = o.protegees ?? new Set<string>();
  const expirees = entrees.filter((e) => !protegees.has(e.cle) && expiree(e, o.ttlMs, o.maintenant)).map((e) => e.cle);
  const restantes = entrees.filter((e) => !expirees.includes(e.cle));
  return [...expirees, ...planEviction(restantes, o.quota, o.cible, protegees)];
}
