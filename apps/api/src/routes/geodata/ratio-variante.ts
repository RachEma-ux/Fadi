import { requete, type Executeur } from "../../lib/geodata/acces.js";
import { qualifierRatioVariante, sqlRatioVariante, type AiresVariante } from "../../lib/geodata/ratio-variante.js";
import { ouvrirMesure, type CoucheDemandee, type ZoneDemandee } from "./ratio-spatial.js";

export interface DemandeRatioVariante { perimetre: ZoneDemandee; variante: ZoneDemandee; couche: CoucheDemandee }

/** Mesure d'une couche sur une variante, dans la transaction fournie. Mêmes droits et mêmes refus que la mesure L05. */
export async function calculerRatioVariante(ex: Executeur, utilisateur: string, demande: DemandeRatioVariante) {
  const { perimetre, variante, couche } = demande;
  const entrees = await ouvrirMesure(ex, utilisateur, couche, [perimetre, variante]);
  if (entrees.statut !== 200) return entrees;
  const [aires] = await requete<AiresVariante>(sqlRatioVariante,
    [entrees.espaceId, perimetre.id, perimetre.revision, variante.id, variante.revision, couche.id], ex);
  if (!aires) return { statut: 404 } as const;
  return { statut: 200, mesure: qualifierRatioVariante(aires), couche: entrees.couche } as const;
}
