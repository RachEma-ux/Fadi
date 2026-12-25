/// <reference lib="webworker" />
/**
 * Travailleur « Génération des documents » de l'Atelier : vues (plans, coupes, façades) et feuilles calculées hors du fil
 * principal par le même code pur que sur le serveur, pour que l'interface reste réactive pendant une façade de grand
 * modèle. Protocole commun des Workers (`lib/calcul`, ADR-COMPUTE-01 ; Compute Engine, lot B8.2c) : demande
 * `{ id, nature, charge }`, une réponse valeur ou erreur.
 */
import { brancher, type PorteeWorker } from "../../../../lib/calcul/protocole-worker";
import { TRAITEMENTS_GENERATION } from "./generation-traitements";

export type { DemandeFeuille, DemandeVue, ReponseFeuille, ReponseVue } from "./generation-traitements";

brancher(self as unknown as PorteeWorker, TRAITEMENTS_GENERATION);
