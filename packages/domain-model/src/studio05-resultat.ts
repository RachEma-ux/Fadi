import { z } from "zod";
import {
  RepresentationEtudeSchema, ResultatEtudeSchema, type RepresentationEtude, type ResultatEtude, type RevisionEtude,
} from "./studio-etude.js";

/**
 * ASP-L15a : un ratio spatial L05 (`emprise-couche-sur-perimetre`, version 1) mis sous la forme
 * `studio.analysis-result/1`. Ces fonctions sont pures : le serveur recalcule la mesure, puis s'en sert
 * pour écrire une ligne figée. Le client ne fournit jamais de valeur, seulement les entrées.
 */
export const METHODE_RATIO_SPATIAL: RevisionEtude = { id: "emprise-couche-sur-perimetre", revision: "1" };
/**
 * Projection où la méthode mesure les aires (définition L05). Elle appartient à la méthode, pas à la géométrie :
 * la zone citée reste dans son repère de stockage, WGS 84 en longitude et latitude (revue L15, P3-6).
 */
export const PROJECTION_RATIO_SPATIAL = "EPSG:6933";

const texte = z.string().trim().min(1).max(160);
const hash = z.string().regex(/^[a-f0-9]{64}$/);

/** Ce que le client désigne : la révision de zone et la version exacte de la couche. */
export const EntreesRatioSchema = z.strictObject({
  zone: z.strictObject({ id: texte, revision: z.int().positive() }),
  couche: z.strictObject({ id: texte, version: texte, empreinte: hash }),
});
export type EntreesRatio = z.infer<typeof EntreesRatioSchema>;

/** Une mesure qualifiée par `qualifierRatio` (état « mesure » seulement). */
export const MesureRatioSchema = z.strictObject({
  etat: z.literal("mesure"),
  numerateurM2: z.number().nonnegative(), denominateurM2: z.number().positive(),
  nonClasseM2: z.number().nonnegative(), pourcentage: z.number().min(0).max(100),
});
export type MesureRatio = z.infer<typeof MesureRatioSchema>;

/**
 * Forme canonique des entrées, dans un ordre de clés fixe. Son SHA-256 est l'`empreinteEntrees`
 * du résultat : deux enregistrements des mêmes entrées dans une même révision d'étude sont un seul résultat.
 */
export function entreesCanoniques(entrees: EntreesRatio): string {
  const { zone, couche } = EntreesRatioSchema.parse(entrees);
  return JSON.stringify({
    methode: `${METHODE_RATIO_SPATIAL.id}/${METHODE_RATIO_SPATIAL.revision}`,
    zone: { id: zone.id, revision: zone.revision },
    couche: { id: couche.id, version: couche.version, empreinte: couche.empreinte },
  });
}

export interface ResultatRatioDemande {
  /** Identifiant attribué par le serveur ; la révision reste « 1 » (une nouvelle mesure est un nouveau résultat). */
  readonly resultatId: string;
  /** Révision d'étude où le résultat est enregistré. */
  readonly etude: RevisionEtude;
  readonly executionId: string;
  readonly empreinteEntrees: string;
  readonly entrees: EntreesRatio;
  readonly mesure: MesureRatio;
  /** Limites déclarées par la définition de la méthode, recopiées telles quelles. */
  readonly limites: readonly string[];
}

const TOLERANCE_RELATIVE = 1e-9;

/** Grandeurs d'une mesure de ratio, après contrôle de sa cohérence. */
export function valeursDuRatio(mesure: MesureRatio): ResultatEtude["valeurs"] {
  const echelle = mesure.denominateurM2 * TOLERANCE_RELATIVE;
  if (Math.abs(mesure.numerateurM2 + mesure.nonClasseM2 - mesure.denominateurM2) > echelle ||
      Math.abs(mesure.pourcentage - 100 * mesure.numerateurM2 / mesure.denominateurM2) > 100 * TOLERANCE_RELATIVE) {
    throw new Error("La mesure n'est pas cohérente.");
  }
  return [
    { grandeur: "pourcentage", valeur: mesure.pourcentage, unite: "%" },
    { grandeur: "numerateur", valeur: mesure.numerateurM2, unite: "m2" },
    { grandeur: "denominateur", valeur: mesure.denominateurM2, unite: "m2" },
    { grandeur: "non-classe", valeur: mesure.nonClasseM2, unite: "m2" },
  ];
}

export function resultatDepuisRatio(demande: ResultatRatioDemande): ResultatEtude {
  const entrees = EntreesRatioSchema.parse(demande.entrees);
  const mesure = MesureRatioSchema.parse(demande.mesure);
  return ResultatEtudeSchema.parse({
    format: "studio.analysis-result/1",
    resultat: { id: demande.resultatId, revision: "1" },
    definition: demande.etude,
    executionId: demande.executionId,
    empreinteEntrees: demande.empreinteEntrees,
    methode: METHODE_RATIO_SPATIAL,
    sources: [{ id: entrees.couche.version, revision: entrees.couche.empreinte }],
    valeurs: valeursDuRatio(mesure),
    geometries: [{
      geometrie: { id: entrees.zone.id, revision: String(entrees.zone.revision) },
      repere: { type: "geographic", crs: "OGC:CRS84" },
    }],
    // Une seule couche ne dit pas où la donnée manque : la couverture n'est pas connue.
    couverture: null,
    qualite: "mesure",
    limites: [...demande.limites],
  });
}

/** Lit les valeurs d'un résultat de ratio enregistré, ou `null` si ce n'est pas un ratio L05 complet. */
export function mesureDuResultat(resultat: ResultatEtude): MesureRatio | null {
  if (resultat.methode.id !== METHODE_RATIO_SPATIAL.id || resultat.methode.revision !== METHODE_RATIO_SPATIAL.revision) return null;
  const valeur = (grandeur: string) => resultat.valeurs.find(v => v.grandeur === grandeur)?.valeur;
  const lue = MesureRatioSchema.safeParse({
    etat: "mesure", pourcentage: valeur("pourcentage"), numerateurM2: valeur("numerateur"),
    denominateurM2: valeur("denominateur"), nonClasseM2: valeur("non-classe"),
  });
  return lue.success ? lue.data : null;
}

/** Représentation première d'un résultat : liée à lui seul, sans style ni annotation. */
export function representationDuResultat(
  resultat: ResultatEtude, representationId: string, vue: string, mode?: string,
): RepresentationEtude {
  return RepresentationEtudeSchema.parse({
    format: "studio.representation/1",
    representation: { id: representationId, revision: "1" },
    resultats: [ResultatEtudeSchema.parse(resultat).resultat],
    vue, ...(mode === undefined ? {} : { mode }),
    camera: {}, style: null, legendes: [], annotations: [], narration: null,
  });
}
