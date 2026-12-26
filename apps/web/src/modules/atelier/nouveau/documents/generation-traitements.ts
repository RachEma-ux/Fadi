/**
 * Génération des documents de l'Atelier (vues et feuilles) hors du fil principal : Compute Engine, lot B8.2c (CE-08,
 * publication). Traitements branchés sur le protocole commun des Workers (`lib/calcul/protocole-worker.ts`,
 * ADR-COMPUTE-01). La même table sert au travailleur (`generation.worker.ts`) et à l'exécution directe sans Worker : même
 * code pur que le serveur (`genererVue`, `composerFeuille`), mêmes résultats
 * (`generation-hors-fil.test.ts`).
 *
 * Entrée : le modèle (copié, il reste lu par l'interface) et les paramètres du document ; sortie : la vue ou la feuille,
 * objet de primitives sans tampon (aucun transfert). Ni React ni DOM.
 */
import {
  composerFeuille, empreinteFeuille, empreinteVue, genererVue, paramsDeDefinition, VERSION_CALCUL_DESSINS,
  type FeuilleComposee, type ModeleAtelier, type OptionsGeneration, type ParamsFeuille, type ParamsVue, type Projet, type VueGeneree,
} from "@parcours/atelier-model";
import type { Traitements } from "../../../../lib/calcul/protocole-worker";

export const NATURE_VUE = "atelier.documents.vue";
export const NATURE_FEUILLE = "atelier.documents.feuille";
/** Empreintes des entrées de toutes les vues et feuilles d'un modèle (B8.2e) : fraîcheur et clés d'aperçu. */
export const NATURE_EMPREINTES = "atelier.documents.empreinte";
/** Version de l'algorithme de génération : celle du modèle, la même que dans l'empreinte du catalogue (`version-calcul.ts`). */
export const VERSION_GENERATION = VERSION_CALCUL_DESSINS;

export interface DemandeVue {
  readonly etat: ModeleAtelier;
  readonly params: ParamsVue;
  readonly definitionId: string;
  readonly options: OptionsGeneration;
}

export interface DemandeFeuille {
  readonly etat: ModeleAtelier;
  readonly params: ParamsFeuille;
  readonly revision: number;
  readonly projet: Projet;
  readonly definitionId: string;
  readonly options: OptionsGeneration;
}

export interface ReponseVue {
  readonly vue: VueGeneree;
  /** Durée du calcul seul (ms), mesurée là où il tourne. */
  readonly ms: number;
}

export interface ReponseFeuille {
  readonly feuille: FeuilleComposee;
  readonly ms: number;
}

/** Demande d'empreintes : le modèle et le projet (cartouche des feuilles). */
export interface DemandeEmpreintes {
  readonly etat: ModeleAtelier;
  readonly projet: Projet;
}

/** Empreinte de chaque vue et de chaque feuille du modèle, par identifiant de définition. */
export interface EmpreintesDocuments {
  readonly vues: Readonly<Record<string, string>>;
  readonly feuilles: Readonly<Record<string, string>>;
}

export interface ReponseEmpreintes extends EmpreintesDocuments {
  readonly ms: number;
}

/** Mêmes empreintes que `empreinteVue` et `empreinteFeuille` (code pur du serveur), pour toutes les définitions. */
export function empreintesDocuments(etat: ModeleAtelier, projet: Projet): EmpreintesDocuments {
  const vues: Record<string, string> = {};
  const feuilles: Record<string, string> = {};
  for (const d of Object.values(etat.definitions)) {
    if (d.classe === ("vue" as typeof d.classe)) vues[d.id] = empreinteVue(etat, paramsDeDefinition(d));
    else if (d.classe === ("feuille" as typeof d.classe)) feuilles[d.id] = empreinteFeuille(etat, d.params as unknown as ParamsFeuille, projet);
  }
  return { vues, feuilles };
}

const objet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const texte = (v: unknown): v is string => typeof v === "string";
const tableau = (v: unknown): v is unknown[] => Array.isArray(v);

/** Contrôle commun d'une demande : modèle, identifiant de définition, options. Null = acceptée. */
function motifCommun(d: Record<string, unknown>): string | null {
  if (!objet(d.etat) || !objet(d.etat.definitions) || !objet(d.etat.niveaux)) return "modèle absent";
  if (!texte(d.definitionId) || d.definitionId === "") return "définition absente";
  if (!objet(d.options)) return "options absentes";
  if (d.options.externes !== undefined && !tableau(d.options.externes)) return "traits externes invalides";
  return null;
}

/** Contrôle d'une demande de vue (entrée du travailleur) : null = acceptée, sinon motif. */
export function motifDemandeVue(d: unknown): string | null {
  if (!objet(d)) return "demande invalide";
  const m = motifCommun(d);
  if (m) return m;
  if (!objet(d.params) || !texte(d.params.type) || typeof d.params.echelle !== "number") return "paramètres de vue invalides";
  return null;
}

/** Contrôle d'une demande de feuille (entrée du travailleur) : null = acceptée, sinon motif. */
export function motifDemandeFeuille(d: unknown): string | null {
  if (!objet(d)) return "demande invalide";
  const m = motifCommun(d);
  if (m) return m;
  if (!objet(d.params) || !texte(d.params.format) || !texte(d.params.orientation) || !tableau(d.params.vues)) return "paramètres de feuille invalides";
  if (typeof d.revision !== "number" || !Number.isSafeInteger(d.revision)) return "révision invalide";
  if (!objet(d.projet) || !texte(d.projet.nom) || !texte(d.projet.code)) return "projet invalide";
  return null;
}

/** Contrôle d'une demande d'empreintes : null = acceptée, sinon motif. */
export function motifDemandeEmpreintes(d: unknown): string | null {
  if (!objet(d)) return "demande invalide";
  if (!objet(d.etat) || !objet(d.etat.definitions) || !objet(d.etat.niveaux)) return "modèle absent";
  if (!objet(d.projet) || !texte(d.projet.nom) || !texte(d.projet.code)) return "projet invalide";
  return null;
}

const EMPREINTE = /^[0-9a-f]{16}$/;
const table = (v: unknown): boolean => objet(v) && Object.values(v).every((x) => texte(x) && EMPREINTE.test(x));

/** Contrôle d'une réponse d'empreintes (EX-063) : deux tables d'empreintes de 16 chiffres hexadécimaux. */
export function motifReponseEmpreintes(v: unknown): string | null {
  if (!objet(v) || !duree(v)) return "réponse invalide";
  if (!table(v.vues) || !table(v.feuilles)) return "empreintes invalides";
  return null;
}

/** Forme commune d'un document rendu : primitives typées, empreinte, avertissements. Null = accepté. */
function motifDocument(v: unknown): string | null {
  if (!objet(v)) return "document absent";
  if (!tableau(v.primitives) || !v.primitives.every((p) => objet(p) && texte(p.type))) return "primitives invalides";
  if (!texte(v.empreinte) || v.empreinte === "") return "empreinte absente";
  if (!tableau(v.avertissements) || !v.avertissements.every(texte)) return "avertissements invalides";
  return null;
}

const duree = (v: Record<string, unknown>): boolean => typeof v.ms === "number" && Number.isFinite(v.ms);

/** Contrôle d'une réponse de vue (EX-063, niveau 2) : forme de la vue rendue, sans relire le dessin. Null = acceptée. */
export function motifReponseVue(v: unknown): string | null {
  if (!objet(v) || !duree(v)) return "réponse invalide";
  const m = motifDocument(v.vue);
  if (m) return m;
  const vue = v.vue as Record<string, unknown>;
  if (!tableau(vue.objets) || !vue.objets.every(texte)) return "objets invalides";
  if (!objet(vue.mesures)) return "mesures absentes";
  return null;
}

/** Contrôle d'une réponse de feuille (EX-063, niveau 2) : dimensions, vues et tableaux placés. Null = acceptée. */
export function motifReponseFeuille(v: unknown): string | null {
  if (!objet(v) || !duree(v)) return "réponse invalide";
  const m = motifDocument(v.feuille);
  if (m) return m;
  const f = v.feuille as Record<string, unknown>;
  if (typeof f.largeur !== "number" || typeof f.hauteur !== "number" || !(f.largeur > 0) || !(f.hauteur > 0)) return "dimensions invalides";
  if (!tableau(f.vues) || !f.vues.every((x) => objet(x) && texte(x.vueId) && objet(x.cadre))) return "vues placées invalides";
  if (!tableau(f.tableaux) || !f.tableaux.every((x) => objet(x) && objet(x.cadre))) return "tableaux placés invalides";
  return null;
}

export const TRAITEMENTS_GENERATION: Traitements = {
  [NATURE_EMPREINTES]: {
    executer: (d: DemandeEmpreintes): ReponseEmpreintes => {
      const motif = motifDemandeEmpreintes(d);
      if (motif) throw new Error(`Empreintes des documents refusées : ${motif}.`);
      const t0 = performance.now();
      const e = empreintesDocuments(d.etat, d.projet);
      return { ...e, ms: Math.round(performance.now() - t0) };
    },
  },
  [NATURE_VUE]: {
    executer: (d: DemandeVue): ReponseVue => {
      const motif = motifDemandeVue(d);
      if (motif) throw new Error(`Génération de la vue refusée : ${motif}.`);
      const t0 = performance.now();
      const vue = genererVue(d.etat, d.params, d.definitionId, d.options);
      return { vue, ms: Math.round(performance.now() - t0) };
    },
  },
  [NATURE_FEUILLE]: {
    executer: (d: DemandeFeuille): ReponseFeuille => {
      const motif = motifDemandeFeuille(d);
      if (motif) throw new Error(`Composition de la feuille refusée : ${motif}.`);
      const t0 = performance.now();
      const feuille = composerFeuille(d.etat, d.params, d.revision, d.projet, d.definitionId, d.options);
      return { feuille, ms: Math.round(performance.now() - t0) };
    },
  },
};
