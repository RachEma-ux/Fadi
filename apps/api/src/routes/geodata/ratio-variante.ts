import { requete, type Executeur } from "../../lib/geodata/acces.js";
import { qualifierRatioVariante, sqlRatioVariante, type AiresVariante } from "../../lib/geodata/ratio-variante.js";
import { ouvrirMesure, type CoucheDemandee, type ZoneDemandee } from "./ratio-spatial.js";

export interface DemandeRatioVariante { perimetre: ZoneDemandee; variante: ZoneDemandee; couche: CoucheDemandee }

/** Autre lecture du contour de la variante, avec ses propres valeurs à partir de $7. */
export interface LectureVariante { sql: string; valeurs: readonly unknown[] }

/**
 * Mesure d'une couche sur une variante, dans la transaction fournie. Mêmes droits et mêmes refus que la mesure L05. Avec
 * une `lecture`, la variante doit toujours être une zone active du compte, mais sa révision est laissée à cette lecture.
 */
export async function calculerRatioVariante(ex: Executeur, utilisateur: string, demande: DemandeRatioVariante, lecture?: LectureVariante) {
  const { perimetre, variante, couche } = demande;
  const entrees = await ouvrirMesure(ex, utilisateur, couche, [perimetre, { ...variante, autreRevision: lecture !== undefined }]);
  if (entrees.statut !== 200) return entrees;
  const [aires] = await requete<AiresVariante>(lecture?.sql ?? sqlRatioVariante,
    [entrees.espaceId, perimetre.id, perimetre.revision, variante.id, variante.revision, couche.id, ...lecture?.valeurs ?? []], ex);
  if (!aires) return lecture
    ? { statut: 409, motif: "Le contour de cette révision n’est pas conservé avec l’étude.", zoneId: variante.id, nonConservee: true } as const
    : { statut: 404 } as const;
  const mesure = qualifierRatioVariante(aires);
  if (!lecture) return { statut: 200, mesure, couche: entrees.couche } as const;
  // Même transaction : la révision courante dit si le contour lu est celui de la zone ou sa copie gardée.
  const [zone] = await requete<{ revision: number }>("SELECT revision FROM geodata_zones WHERE id = $1", [variante.id], ex);
  return { statut: 200, mesure, couche: entrees.couche, contourConserve: zone?.revision !== variante.revision } as const;
}
