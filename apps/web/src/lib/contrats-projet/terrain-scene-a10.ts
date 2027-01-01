import { verifierRecuProfil, versionDuProfil } from "@parcours/geodata-model";
import { preparerRepereK1, type DemandeRepereA10, type PorteeRepereA10, type RepereA10 } from "./adaptateur-k1-terrain";
import { lireContratK1, type VersionK1 } from "./contrat-geodata-k1";
import type { ComparaisonK1 } from "./comparaison-k1";
import type { DemandeTuilageK1, HoteTuilageK1 } from "./tuilage-k1";
import type { TuileTerrainMaillee } from "../moteur-3d/terrain-multiechelle";

export interface QualificationTerrainA10 extends VersionK1 {
  readonly empreinteSite: string;
  readonly source: string | null;
  readonly couverture: string | null;
  /** X-015 : raison des points manquants ; absent d'un serveur antérieur, null si la grille n'a pas de bornes connues. */
  readonly absences?: { readonly horsEmprise: number; readonly sansDonnee: number } | null;
  readonly pasNatifMetres: number | null;
  readonly precisionMetres: number | null;
  readonly attribution: string | null;
  /** Code et libellé de la référence verticale de la source : deux noms du même système. */
  readonly nomsVerticaux?: readonly string[];
}

type ReliefSansRecu = "site-non-renseigne" | "version-numerique-non-attestee";

export type TerrainSceneA10 = {
  readonly positionnement: RepereA10["controle"] | null;
} & (
  | { readonly etat: ReliefSansRecu; readonly tuiles: null }
  /** Document d'un autre site, ou dessin sans repère déclaré : le relief n'est jamais posé. */
  | (Exclude<ComparaisonK1, { etat: "conforme" }> & { readonly tuiles: null })
  | { readonly etat: "relief-indisponible"; readonly tuiles: null; readonly motif: "terrain-absent" | "non-evalue" }
  | { readonly etat: "evalue"; readonly tuiles: readonly TuileTerrainMaillee[]; readonly qualification: QualificationTerrainA10 | null }
);

export function terrainSceneSansRecu(siteRenseigne: boolean): TerrainSceneA10 {
  return { etat: siteRenseigne ? "version-numerique-non-attestee" : "site-non-renseigne", tuiles: null, positionnement: null };
}

/** À composer par l'hôte du document avec sa révision et ses droits relus. Aucune acquisition implicite. */
export async function preparerTerrainSceneA10(
  hote: HoteTuilageK1,
  requete: DemandeTuilageK1 & { readonly portee: PorteeRepereA10 },
  demandeRepere: DemandeRepereA10,
  qualification: QualificationTerrainA10 | null,
  signal?: AbortSignal,
): Promise<TerrainSceneA10> {
  const lecture = lireContratK1(requete.contrat, requete.portee);
  if (!lecture.ok) return { etat: "relief-indisponible", tuiles: null, motif: "non-evalue", positionnement: null };
  const repere = preparerRepereK1(lecture.contrat, requete.portee, demandeRepere);
  if (!repere.ok) return { etat: "relief-indisponible", tuiles: null, motif: "non-evalue", positionnement: null };
  const positionnement = repere.valeur.controle;
  const resultat = await hote.calculer({ ...requete, contrat: lecture.contrat }, signal);
  if (resultat.etat !== "evalue") {
    if (resultat.motif === "version-numerique-non-attestee" || resultat.motif === "recu-incompatible") {
      return { etat: "version-numerique-non-attestee", tuiles: null, positionnement };
    }
    return {
      etat: "relief-indisponible",
      tuiles: null,
      motif: resultat.motif === "terrain-absent" ? resultat.motif : "non-evalue",
      positionnement: resultat.motif === "revision-perimee" || resultat.motif === "annulee" ? null : positionnement,
    };
  }
  if (!resultat.valeur.tuiles.some((tuile) => tuile.indices.length > 0)) {
    return { etat: "relief-indisponible", tuiles: null, motif: "non-evalue", positionnement };
  }
  const terrain = lecture.contrat.terrain;
  const qualifiee = qualification && terrain && qualification.empreinteSite === repere.valeur.empreinteSite
    && qualification.versionId === terrain.versionId && qualification.empreinteVersion === terrain.empreinteVersion;
  return { etat: "evalue", tuiles: resultat.valeur.tuiles, qualification: qualifiee ? qualification : null, positionnement };
}

/** Validations pures à fournir au lecteur de rangs de l’hôte, sans client HTTP. */
export const controleProfilA10 = { verifierRecuProfil, versionDuProfil } as const;
