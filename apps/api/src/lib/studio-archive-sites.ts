/**
 * Site repris par une étude Studio (`studio_etudes_sites`) à la restauration d'une archive de projet. La signature de
 * l'archive ne suffit pas : les sources GeoData ont pu être retirées, ou n'être ouvertes qu'au compte d'origine. Chaque
 * référence repasse donc le contrôle de la reprise (lisible, empreinte exacte, sources publiées et ouvertes au compte qui
 * restaure). Un site écarté n'empêche pas la restauration : l'étude revient sans site et une réserve le dit.
 */
import { executeurDeTransaction } from "./executeur-transaction.js";
import type { StudioArchiveRow } from "./studio-archive-manifest.js";
import { empreinteDeReference } from "./studio-etude-site.js";
import { couplesDeReference, verifierSources } from "./studio05-reference.js";
import type { Tx } from "./step-rows.js";

export async function sitesRepris(tx: Tx, compte: string, lignes: readonly StudioArchiveRow[]): Promise<{ lignes: StudioArchiveRow[]; ecartes: number }> {
  const ex = executeurDeTransaction(tx);
  const gardees: StudioArchiveRow[] = [];
  for (const ligne of lignes) {
    const empreinte = empreinteDeReference(ligne["reference"]);
    const couples = couplesDeReference(ligne["reference"]);
    if (empreinte !== null && empreinte === ligne["empreinte"] && couples !== null && await verifierSources(ex, compte, couples, "stockage")) gardees.push(ligne);
  }
  return { lignes: gardees, ecartes: lignes.length - gardees.length };
}
