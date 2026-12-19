/**
 * Gestionnaire des ressources d'exécution de Studio : le cycle neutre vit dans `lib/calcul/gestionnaire-ressources.ts`
 * (ADR-COMPUTE-01, lot B4, C05). Studio y injecte son catalogue de moteurs (`moteurs.ts` : liste, dépendances, moteurs
 * par barre et par outil) et garde ici ses libellés d'interface (français source, traduits dans en.json). Les imports,
 * les tests et les rattachements du registre restent inchangés.
 */
import {
  ErreurMoteur as ErreurMoteurGenerique,
  GestionnaireRessources as GestionnaireGenerique,
  type CatalogueMoteurs,
  type CodeErreurMoteur,
  type EtatMoteur as EtatMoteurGenerique,
  type EvenementRessource as EvenementRessourceGenerique,
  type OptionsGestionnaire as OptionsGestionnaireGenerique,
  type PhaseActivation,
  type PhaseMoteur,
  type ResultatActivation as ResultatActivationGenerique,
} from "../../../lib/calcul/gestionnaire-ressources";
import { fermetureMoteurs, MOTEURS, moteursDeOutil, type IdMoteur } from "./moteurs";

/**
 * Erreur d'un moteur de Studio : la classe du noyau (même `instanceof`), typée sur les identifiants de Studio
 * (`moteur: IdMoteur | null`, contrat public inchangé depuis B4 — revue de Codex D, #770).
 */
export type ErreurMoteur = ErreurMoteurGenerique<IdMoteur>;
/** Côté constructeur : statiques hérités d'`Error` conservés, signature `new` et prototype typés sur `IdMoteur` (revue Codex A/D, #770). */
type ConstructeurErreurMoteur = Omit<typeof ErreurMoteurGenerique, "prototype"> & {
  new (...a: ConstructorParameters<typeof ErreurMoteurGenerique<IdMoteur>>): ErreurMoteur;
  readonly prototype: ErreurMoteur;
};
export const ErreurMoteur: ConstructeurErreurMoteur = ErreurMoteurGenerique;
export type { ChargeurMoteur, CodeErreurMoteur, EtatActivation, GesteInacheve, OptionsActivation, PhaseActivation, PhaseMoteur, PolitiqueLiberation } from "../../../lib/calcul/gestionnaire-ressources";
export type EtatMoteur = EtatMoteurGenerique<IdMoteur>;
export type EvenementRessource = EvenementRessourceGenerique<IdMoteur>;
export type ResultatActivation = ResultatActivationGenerique<IdMoteur>;
export type OptionsGestionnaire = Omit<OptionsGestionnaireGenerique<IdMoteur>, "catalogue">;

/** Catalogue des moteurs de Studio, injecté dans le gestionnaire neutre. */
export const CATALOGUE_MOTEURS_STUDIO: CatalogueMoteurs<IdMoteur> = Object.freeze({
  ids: Object.freeze(MOTEURS.map((m) => m.id)),
  fermeture: fermetureMoteurs,
  deOutil: moteursDeOutil,
});

/** Gestionnaire de Studio : le gestionnaire neutre, avec le catalogue des moteurs de Studio. */
export class GestionnaireRessources extends GestionnaireGenerique<IdMoteur> {
  constructor(o: OptionsGestionnaire) {
    super({ ...o, catalogue: CATALOGUE_MOTEURS_STUDIO });
  }
}

/** Libellés des états (français source, traduits dans en.json). */
export const LIBELLES_ETATS = Object.freeze({
  oui: "oui",
  non: "non",
  nonEvalue: "non évalué",
  telecharge: "Téléchargé",
  initialise: "Initialisé",
  actif: "Actif",
  horsConnexion: "Disponible hors connexion",
});

/** Libellés des phases du cycle d'activation d'un outil (IF-005 ; français source, traduits dans en.json). */
export const LIBELLES_PHASES_ACTIVATION: Readonly<Record<PhaseActivation, string>> = Object.freeze({
  decouvert: "découvert",
  verification: "vérification du contexte et des droits",
  resolution: "résolution des dépendances",
  chargement: "chargement du code",
  initialisation: "initialisation",
  pret: "prêt",
  actif: "actif",
  suspendu: "suspendu",
  desactive: "désactivé",
  erreur: "erreur",
});

export const LIBELLES_PHASES: Readonly<Record<PhaseMoteur, string>> = Object.freeze({
  "non-charge": "non chargé",
  chargement: "chargement en cours",
  initialise: "prêt",
  libere: "libéré",
  echec: "échec du chargement",
});

export const MESSAGES_ERREUR_MOTEUR: Readonly<Record<CodeErreurMoteur, string>> = Object.freeze({
  "echec-chargement": "Le moteur n’a pas pu être chargé : réessayez.",
  "echec-noyau": "Le noyau de calcul n’a pas pu démarrer : réessayez.",
  incompatible: "Outil incompatible avec ce contexte.",
  "permission-refusee": "Permission refusée pour cet outil.",
  "hors-ligne": "Hors ligne : ce moteur n’est pas dans le cache de l’appareil.",
  inconnu: "Outil sans moteur connu.",
});
