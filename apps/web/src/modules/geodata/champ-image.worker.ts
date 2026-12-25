/// <reference lib="webworker" />
/**
 * Travailleur « Image d'un champ » (GeoData, SU-6c ; Compute Engine, lot B8.1) : colorie la grille d'un pas hors du fil
 * principal. Protocole commun des Workers (`lib/calcul`, ADR-COMPUTE-01) : demande `{ id, nature, charge }`, une réponse
 * valeur (tampon RGBA transféré) ou erreur.
 */
import { brancher, type PorteeWorker } from "../../lib/calcul/protocole-worker";
import { TRAITEMENTS_CHAMP_IMAGE } from "./champ-image-traitements";

brancher(self as unknown as PorteeWorker, TRAITEMENTS_CHAMP_IMAGE);
