/**
 * ASP-L14b2 (Studio 05), aligné sur Studio 06 (ECO-L08b-4) : une étude dont une publication est transmise au Parcours
 * (décision K5 approuvée) ne s'archive pas ; la transmission serait retirée en silence du Portfolio. L'approbation
 * verrouille l'étude en partage ; l'archivage la verrouille en écriture : les deux gestes ne se croisent pas.
 */
import { requete, type Executeur } from "./geodata/acces.js";

export async function transmissionApprouvee05(ex: Executeur, etude: string): Promise<boolean> {
  const [l] = await requete<{ un: number }>(`
    SELECT 1 AS un FROM studio05_decisions_k5 d JOIN studio05_publications p ON p.id = d.publication_id
     WHERE p.etude_id = $1 AND d.etat = 'approuvee' LIMIT 1`, [etude], ex);
  return l !== undefined;
}
