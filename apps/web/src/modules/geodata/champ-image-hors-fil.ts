/**
 * Image d'un champ hors du fil principal (GeoData SU-6c ; Compute Engine, lot B8.1, CE-08 extension au SIG) : client du
 * travailleur `champ-image.worker.ts` sur l'hôte commun `lib/calcul/hote-worker.ts` (ADR-COMPUTE-01).
 *
 * - Un hôte par volet « Champs et récits », gardé tant que le volet est monté : l'animation demande une image par seconde.
 * - Canal unique : une demande plus récente (autre pas, autre couche) écarte la précédente, jamais affichée ; le Worker
 *   n'est pas arrêté pour autant (l'animation garde le même travailleur).
 * - Clé de calcul (`CleCalcul`) par demande : la même clé que la dernière image rendue redonne cette image sans recalcul
 *   (une seule image retenue, aucune table de cache).
 * - Réponse validée avant usage (EX-063) ; délai, panne et indisponibilité (trois échecs) sont ceux de l'hôte commun.
 * - Sans Worker (essais, navigateur ancien) : la même fonction, directement. Avec Worker, jamais de repli silencieux.
 */
import { serialiserCleCalcul, type CleCalcul } from "../../lib/calcul/cle-calcul";
import { estEcartee, HoteWorker } from "../../lib/calcul/hote-worker";
import { executerDirectement } from "../../lib/calcul/protocole-worker";
import { copieTransferable, RAMPE_NATIVE, type Rampe } from "./champs-ops";
import {
  motifReponseChampImage, NATURE_CHAMP_IMAGE, TRAITEMENTS_CHAMP_IMAGE, VERSION_CHAMP_IMAGE,
  type DemandeChampImage, type ImageChamp, type ReponseChampImage,
} from "./champ-image-traitements";

/** Borne d'une image : au-delà, le travailleur est arrêté et l'image dite indisponible (emprise seule). */
export const DELAI_CHAMP_IMAGE_MS = 5000;
export const CANAL_CHAMP_IMAGE = "geodata.champ";
/** Portée de droits des couches de champ : courantes et qualifiées, lues par la route publique `/geodata/api/champs`. */
export const PORTEE_CHAMPS = "geodata.champs-courants";
/** Message affiché quand l'image ne peut pas être calculée (français source, traduit par le dictionnaire). */
export const MESSAGE_IMAGE_INDISPONIBLE = "Image du champ indisponible : seule l'emprise est affichée.";

export type IssueImageChamp =
  | { readonly genre: "image"; readonly image: ImageChamp | null; readonly ms: number }
  | { readonly genre: "ecartee" }
  | { readonly genre: "erreur"; readonly message: string };

/** Clé de calcul d'une image : couche et révision, pas, bornes, rampe RVB, repère, méthode et version. */
export function cleImageChamp(c: { id: string; revision: string; crs: string; unite: string }, indexPas: number, bornes: { min: number; max: number }, rampe: Rampe = RAMPE_NATIVE): CleCalcul {
  return {
    methode: NATURE_CHAMP_IMAGE,
    versionAlgorithme: VERSION_CHAMP_IMAGE,
    parametres: { pas: indexPas, min: bornes.min, max: bornes.max, rampe },
    references: [{ id: c.id, revision: c.revision }],
    crs: c.crs,
    unite: c.unite,
    porteeDroits: PORTEE_CHAMPS,
  };
}

export interface CalculImageChamp {
  demander(cle: CleCalcul, demande: DemandeChampImage): Promise<IssueImageChamp>;
  arreter(): void;
  /** Diagnostic et essais : Workers créés, calculs réellement lancés. */
  readonly diagnostic: { readonly creations: number; readonly calculs: number };
}

export function creerCalculImageChamp(o: { creer?: () => Worker; workerDisponible?: () => boolean } = {}): CalculImageChamp {
  const sansWorker = o.workerDisponible ? !o.workerDisponible() : typeof Worker === "undefined";
  const hote = new HoteWorker({
    creer: o.creer ?? (() => new Worker(new URL("./champ-image.worker.ts", import.meta.url), { type: "module", name: "fadi-geodata-champ-image" })),
    delaiMs: DELAI_CHAMP_IMAGE_MS,
    valider: (nature, valeur) => (nature === NATURE_CHAMP_IMAGE ? motifReponseChampImage(valeur) : "nature inattendue"),
    ...(o.workerDisponible ? { workerDisponible: o.workerDisponible } : {}),
    ...(sansWorker ? { direct: executerDirectement(TRAITEMENTS_CHAMP_IMAGE) } : {}),
  });
  let derniere: { cle: string; image: ImageChamp | null } | null = null;
  let calculs = 0;
  return {
    async demander(cle, demande) {
      const cleTexte = serialiserCleCalcul(cle);
      // Même clé que la dernière image rendue : aucun recalcul. Une demande encore en cours n'est pas arrêtée (arrêter le
      // Worker coûterait sa recréation) : l'appelant ne retient que la réponse de sa demande la plus récente.
      if (derniere?.cle === cleTexte) return { genre: "image", image: derniere.image, ms: 0 };
      calculs++;
      try {
        // Canal unique : une demande plus récente écarte celle-ci (« remplacée »), sans arrêter le Worker.
        // Lot B8.1-c : avec un Worker, une copie typée propre à la demande est transférée (la grille de la couche reste
        // lisible pour l'animation) ; sans Worker, la grille est lue sur place.
        const envoi = sansWorker ? null : copieTransferable(demande.grille);
        const r = await hote.demander<ReponseChampImage>(NATURE_CHAMP_IMAGE, envoi ? { ...demande, grille: envoi.grille } : demande,
          { canal: CANAL_CHAMP_IMAGE, ...(envoi ? { transfert: envoi.tampons } : {}) });
        derniere = { cle: cleTexte, image: r.image };
        return { genre: "image", image: r.image, ms: r.ms };
      } catch (e) {
        return estEcartee(e) ? { genre: "ecartee" } : { genre: "erreur", message: MESSAGE_IMAGE_INDISPONIBLE };
      }
    },
    arreter: () => hote.arreter(),
    get diagnostic() { return { creations: hote.creations, calculs }; },
  };
}
