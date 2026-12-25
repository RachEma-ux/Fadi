/**
 * Client du travailleur de génération des documents (`generation.worker.ts`) sur l'hôte commun des Workers
 * (`lib/calcul/hote-worker.ts`, ADR-COMPUTE-01 ; Compute Engine, lot B8.2c, CE-08 publication).
 *
 * - Un hôte pour la page, créé à la première demande (le Worker naît alors, jamais à l'ouverture de l'Atelier).
 * - Délai par demande (`DELAI_GENERATION_MS`) ; une panne arrête le Worker (`interrompu`), recréé à la demande suivante ;
 *   après trois échecs consécutifs, la génération est `indisponible` jusqu'à ce que la personne la relance (« Réessayer »).
 * - Avec Worker, jamais de repli sur le fil principal (règle de B3-b et B8.1) : une panne est dite dans l'aperçu. Sans
 *   Worker module (essais, navigateur qui ne sait pas en lancer, détecté au départ par `workerModuleDisponible`,
 *   B8.2c-R) : les mêmes traitements, directement, dès la première demande.
 * - Canal : l'aperçu d'une vue et la composition d'une feuille ont chacun le leur ; une génération plus récente écarte la
 *   précédente (`remplacee`, jamais affichée) sans arrêter le Worker. Une demande sans canal (taille d'une vue à placer)
 *   n'écarte rien.
 * - Clé de calcul (`CleCalcul`) par demande : la même clé que le dernier résultat rendu sur le canal redonne ce résultat
 *   sans recalcul (une seule valeur retenue par canal, aucune table de cache). En développement, une valeur venue du Worker
 *   est gelée (`Object.freeze` en profondeur) : un appelant qui la modifierait échoue au lieu d'altérer le résultat
 *   suivant. En exécution directe, la valeur peut partager des objets avec le modèle : elle n'est pas gelée, pour ne
 *   jamais geler le modèle lui-même.
 * - Réponse validée avant usage (EX-063).
 * - Empreintes (B8.2e) : l'empreinte des entrées de chaque vue et feuille (fraîcheur, clé d'aperçu) est calculée par le
 *   même Worker, une demande par modèle pour toutes les définitions, mémorisée par référence de modèle (un modèle de
 *   l'Atelier n'est jamais modifié en place). Rien n'est haché sur le fil principal quand un Worker existe.
 * - Vue d'une version (B8.2e) : une version est immuable ; sa clé est la version, sa révision et les paramètres de la
 *   vue, sans hacher son modèle ; l'empreinte revient avec la vue générée.
 */
import { empreinteDe, type FeuilleComposee, type ModeleAtelier, type OptionsGeneration, type ParamsFeuille, type ParamsVue, type Projet, type VueGeneree } from "@parcours/atelier-model";
import { serialiserCleCalcul, type CleCalcul } from "../../../../lib/calcul/cle-calcul";
import { estEcartee, HoteWorker, type ErreurHote } from "../../../../lib/calcul/hote-worker";
import { executerDirectement } from "../../../../lib/calcul/protocole-worker";
import { workerModuleDisponible } from "../../../../lib/calcul/worker-module";
import {
  motifReponseEmpreintes, motifReponseFeuille, motifReponseVue, NATURE_EMPREINTES, NATURE_FEUILLE, NATURE_VUE, TRAITEMENTS_GENERATION, VERSION_GENERATION,
  type DemandeEmpreintes, type DemandeFeuille, type DemandeVue, type EmpreintesDocuments, type ReponseEmpreintes, type ReponseFeuille, type ReponseVue,
} from "./generation-traitements";

/** Borne de sûreté d'une génération (reprise de la composition de feuille de Studio), pas une mesure de performance. */
export const DELAI_GENERATION_MS = 30_000;
export const CANAL_VUE = "atelier.documents.vue";
export const CANAL_FEUILLE = "atelier.documents.feuille";
/** Vue d'une version comparée à l'aperçu courant (B8.2d) : canal propre, elle n'écarte jamais l'aperçu. */
export const CANAL_COMPARAISON = "atelier.documents.comparaison";
/** Empreintes des documents d'un modèle (B8.2e) : un modèle plus récent écarte le calcul du précédent. */
export const CANAL_EMPREINTES = "atelier.documents.empreinte";

/** Messages d'interface (français source, traduits par le dictionnaire). */
export const MESSAGE_GENERATION_INTERROMPUE = "Génération du document interrompue.";
export const MESSAGE_GENERATION_INDISPONIBLE = "Génération des documents indisponible : trois échecs consécutifs.";
export const MESSAGE_GENERATION_IMPOSSIBLE = "Le document n'a pas pu être généré à partir du modèle.";

/** Message d'un échec de génération ; `null` pour un résultat simplement écarté (annulé ou remplacé). */
export function messageGeneration(e: unknown): string | null {
  if (estEcartee(e)) return null;
  const code = (e as ErreurHote | null)?.code;
  if (code === "indisponible") return MESSAGE_GENERATION_INDISPONIBLE;
  if (code === "calcul") return MESSAGE_GENERATION_IMPOSSIBLE;
  return MESSAGE_GENERATION_INTERROMPUE;
}

/** Contexte d'une demande : projet (portée de la clé), canal éventuel, annulation. */
export interface ContexteGeneration {
  readonly projetId: string;
  readonly canal?: string;
  readonly signal?: AbortSignal;
}

/**
 * Clé de calcul d'un document : nature et version, définition et empreinte de ses entrées (celle du catalogue des
 * documents), révision pour une feuille (portée par son cartouche), empreinte des traits externes (absents ≠ vides).
 */
export function cleGeneration(nature: string, projetId: string, definitionId: string, empreinte: string, revision: number | null, options: OptionsGeneration): CleCalcul {
  return {
    methode: nature,
    versionAlgorithme: VERSION_GENERATION,
    parametres: { revision, externes: options.externes ? empreinteDe(options.externes) : null },
    references: [{ id: definitionId, revision: empreinte }],
    crs: null,
    unite: "mm",
    porteeDroits: `atelier.projet:${projetId}`,
  };
}

/**
 * Clé de la vue d'une version nommée (B8.2e) : une version est immuable, sa révision la désigne ; les paramètres de la
 * vue sont portés tels quels (aucun hachage du modèle de la version).
 */
export function cleGenerationVersion(projetId: string, definitionId: string, version: { readonly id: string; readonly revision: number }, params: ParamsVue): CleCalcul {
  return {
    methode: NATURE_VUE,
    versionAlgorithme: VERSION_GENERATION,
    parametres: { version: version.id, revisionVersion: version.revision, vue: params as unknown as CleCalcul["parametres"] },
    references: [{ id: definitionId, revision: `version:${version.id}@${version.revision}` }],
    crs: null,
    unite: "mm",
    porteeDroits: `atelier.projet:${projetId}`,
  };
}

export interface CalculGeneration {
  /** Empreintes de toutes les vues et feuilles du modèle ; sans cache de clé (la mémoire est par modèle, ci-dessous). */
  empreintes(demande: DemandeEmpreintes, c: ContexteGeneration): Promise<EmpreintesDocuments>;
  vue(cle: CleCalcul, demande: DemandeVue, c: ContexteGeneration): Promise<VueGeneree>;
  feuille(cle: CleCalcul, demande: DemandeFeuille, c: ContexteGeneration): Promise<FeuilleComposee>;
  arreter(): void;
  /** Relance demandée par la personne après l'indisponibilité : la demande suivante recrée un Worker. */
  relancer(): void;
  /** Diagnostic et essais : Workers créés, calculs réellement lancés. */
  readonly diagnostic: { readonly creations: number; readonly calculs: number };
}

/** Gel en profondeur d'une valeur retenue (développement seulement). */
function figer<T>(v: T): T {
  if (v !== null && typeof v === "object" && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const k of Object.keys(v)) figer((v as Record<string, unknown>)[k]);
  }
  return v;
}

export function creerCalculGeneration(o: { creer?: () => Worker; workerDisponible?: () => boolean; figer?: boolean } = {}): CalculGeneration {
  // Détection au départ, une fois : sans Worker module, toutes les demandes vont d'emblée à l'exécution directe.
  const workerDisponible = o.workerDisponible ?? workerModuleDisponible;
  const sansWorker = !workerDisponible();
  const gel = !sansWorker && (o.figer ?? import.meta.env.DEV);
  const hote = new HoteWorker({
    creer: o.creer ?? (() => new Worker(new URL("./generation.worker.ts", import.meta.url), { type: "module", name: "fadi-documents" })),
    delaiMs: DELAI_GENERATION_MS,
    valider: (nature, valeur) =>
      nature === NATURE_VUE ? motifReponseVue(valeur) : nature === NATURE_FEUILLE ? motifReponseFeuille(valeur) : nature === NATURE_EMPREINTES ? motifReponseEmpreintes(valeur) : "nature inattendue",
    workerDisponible: () => !sansWorker,
    // Sans Worker seulement : avec Worker, une panne est dite, jamais rejouée sur le fil principal.
    ...(sansWorker ? { direct: executerDirectement(TRAITEMENTS_GENERATION) } : {}),
  });
  const derniers = new Map<string, { cle: string; valeur: unknown }>();
  let calculs = 0;
  async function demander<T>(nature: string, cle: CleCalcul, charge: unknown, c: ContexteGeneration, lire: (r: never) => T): Promise<T> {
    const cleTexte = serialiserCleCalcul(cle);
    const derniere = c.canal !== undefined ? derniers.get(c.canal) : undefined;
    // Même clé que le dernier résultat rendu sur ce canal : aucun recalcul.
    if (derniere?.cle === cleTexte) return derniere.valeur as T;
    calculs++;
    const r = await hote.demander<never>(nature, charge, { chargeImmuable: true, ...(c.canal !== undefined ? { canal: c.canal } : {}), ...(c.signal ? { signal: c.signal } : {}) });
    const valeur = gel ? figer(lire(r)) : lire(r);
    if (c.canal !== undefined) derniers.set(c.canal, { cle: cleTexte, valeur });
    return valeur;
  }
  return {
    empreintes: async (d, c) => {
      calculs++;
      const r = await hote.demander<ReponseEmpreintes>(NATURE_EMPREINTES, d, { chargeImmuable: true, ...(c.canal !== undefined ? { canal: c.canal } : {}), ...(c.signal ? { signal: c.signal } : {}) });
      const e: EmpreintesDocuments = { vues: r.vues, feuilles: r.feuilles };
      return gel ? figer(e) : e;
    },
    vue: (cle, d, c) => demander(NATURE_VUE, cle, d, c, (r: ReponseVue) => r.vue),
    feuille: (cle, d, c) => demander(NATURE_FEUILLE, cle, d, c, (r: ReponseFeuille) => r.feuille),
    arreter: () => hote.arreter(),
    relancer: () => hote.relancer(),
    get diagnostic() { return { creations: hote.creations, calculs }; },
  };
}

/** Calcul de la page, créé à la première demande. */
let calcul: CalculGeneration | null = null;
const calculDeLaPage = (): CalculGeneration => (calcul ??= creerCalculGeneration());
/** « Réessayer » : la génération de la page redevient possible après trois échecs. */
export const relancerGeneration = (): void => calcul?.relancer();

export function genererVueHorsFil(etat: ModeleAtelier, params: ParamsVue, definitionId: string, empreinte: string, options: OptionsGeneration, c: ContexteGeneration): Promise<VueGeneree> {
  return calculDeLaPage().vue(cleGeneration(NATURE_VUE, c.projetId, definitionId, empreinte, null, options), { etat, params, definitionId, options }, c);
}

/** Vue d'une version nommée (B8.2e), clé sans hachage ; canal de la comparaison. */
export function genererVueVersionHorsFil(modele: ModeleAtelier, params: ParamsVue, definitionId: string, version: { readonly id: string; readonly revision: number }, c: ContexteGeneration): Promise<VueGeneree> {
  return calculDeLaPage().vue(cleGenerationVersion(c.projetId, definitionId, version, params), { etat: modele, params, definitionId, options: {} }, c);
}

/** Empreintes mémorisées par modèle (référence) puis par projet (cartouche) ; une demande par modèle. */
const empreintesParModele = new WeakMap<ModeleAtelier, Map<string, Promise<EmpreintesDocuments>>>();

/**
 * Empreintes de toutes les vues et feuilles du modèle, calculées hors du fil principal (une seule demande par modèle,
 * partagée par la liste et le détail). Un échec ou un calcul écarté n'est pas retenu : la demande suivante le relance.
 */
export function empreintesDocumentsHorsFil(etat: ModeleAtelier, projet: Projet, c: ContexteGeneration, calcul: CalculGeneration = calculDeLaPage()): Promise<EmpreintesDocuments> {
  let parProjet = empreintesParModele.get(etat);
  if (!parProjet) empreintesParModele.set(etat, (parProjet = new Map()));
  const cle = `${c.projetId}\u0000${projet.code}\u0000${projet.nom}`;
  const deja = parProjet.get(cle);
  if (deja) return deja;
  const p = calcul.empreintes({ etat, projet }, { ...c, canal: c.canal ?? CANAL_EMPREINTES });
  parProjet.set(cle, p);
  p.catch(() => { if (parProjet!.get(cle) === p) parProjet!.delete(cle); });
  return p;
}

export function composerFeuilleHorsFil(etat: ModeleAtelier, params: ParamsFeuille, revision: number, projet: Projet, definitionId: string, empreinte: string, options: OptionsGeneration, c: ContexteGeneration): Promise<FeuilleComposee> {
  return calculDeLaPage().feuille(cleGeneration(NATURE_FEUILLE, c.projetId, definitionId, empreinte, revision, options), { etat, params, revision, projet, definitionId, options }, c);
}
