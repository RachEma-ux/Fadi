import { z } from "zod";
import { ResultatEtudeSchema, type ResultatEtude, type RevisionEtude } from "./studio-etude.js";
import { EntreesRatioSchema, MesureRatioSchema, valeursDuRatio } from "./studio05-resultat.js";

/**
 * Comparer, étape 2 : part d'une variante couverte par une couche, sous la forme `studio.analysis-result/1`. La variante
 * est une zone GeoData ; le périmètre d'étude est commun à toutes. Le client désigne des révisions, jamais une valeur.
 */
export const METHODE_RATIO_VARIANTE: RevisionEtude = { id: "emprise-couche-sur-variante", revision: "1" };
/** Contrôle d'une contrainte dure par un seuil sur cette mesure. Il a sa propre définition et sa propre admission. */
export const METHODE_SEUIL_VARIANTE = { id: "seuil-emprise-couche-sur-variante", revision: "1" } as const;

/**
 * Révisions de la mesure et de son contrôle. La 2 calcule comme la 1 ; elle peut seulement lire le contour d'une variante
 * dans la copie gardée avec l'étude, quand la zone a changé depuis. Une révision s'admet et s'enregistre à part de l'autre.
 */
export const REVISIONS_MESURE_VARIANTE = ["1", "2"] as const;
export type RevisionMesureVariante = (typeof REVISIONS_MESURE_VARIANTE)[number];
/** Révision qui sait mesurer une variante conservée. */
export const REVISION_VARIANTE_CONSERVEE: RevisionMesureVariante = "2";
export const methodeRatioVariante = (revision: RevisionMesureVariante): RevisionEtude => ({ id: METHODE_RATIO_VARIANTE.id, revision });
export const nomMethodeRatio = (revision: RevisionMesureVariante) => `${METHODE_RATIO_VARIANTE.id}/${revision}` as const;
export const nomMethodeSeuil = (revision: RevisionMesureVariante) => `${METHODE_SEUIL_VARIANTE.id}/${revision}` as const;

const { zone, couche } = EntreesRatioSchema.shape;
export const EntreesRatioVarianteSchema = z.strictObject({ perimetre: zone, variante: zone, couche })
  .refine(e => e.perimetre.id !== e.variante.id, { path: ["variante"] });
export type EntreesRatioVariante = z.infer<typeof EntreesRatioVarianteSchema>;

/**
 * `precision` : écart en points que l'arrondi des sommets de la variante rend indiscernable.
 * `couverture` : part du périmètre renseignée par la source ; null quand son emprise n'est pas déclarée.
 */
export const MesureRatioVarianteSchema = MesureRatioSchema.extend({
  precision: z.number().positive(), couverture: z.number().min(0).max(1).nullable(),
});
export type MesureRatioVariante = z.infer<typeof MesureRatioVarianteSchema>;

export function entreesVarianteCanoniques(entrees: EntreesRatioVariante, revision: RevisionMesureVariante = "1"): string {
  const { perimetre: p, variante: v, couche: c } = EntreesRatioVarianteSchema.parse(entrees);
  return JSON.stringify({
    methode: nomMethodeRatio(revision),
    perimetre: { id: p.id, revision: p.revision },
    variante: { id: v.id, revision: v.revision },
    couche: { id: c.id, version: c.version, empreinte: c.empreinte },
  });
}

export function resultatDepuisRatioVariante(demande: {
  readonly resultatId: string; readonly etude: RevisionEtude; readonly executionId: string;
  readonly empreinteEntrees: string; readonly entrees: EntreesRatioVariante; readonly mesure: MesureRatioVariante;
  readonly limites: readonly string[]; readonly revisionMethode?: RevisionMesureVariante;
}): ResultatEtude {
  const entrees = EntreesRatioVarianteSchema.parse(demande.entrees);
  const { couverture, precision, ...ratio } = MesureRatioVarianteSchema.parse(demande.mesure);
  const geometrie = ({ id, revision }: EntreesRatioVariante["variante"]) => ({
    geometrie: { id, revision: String(revision) }, repere: { type: "geographic" as const, crs: "OGC:CRS84" as const },
  });
  return ResultatEtudeSchema.parse({
    format: "studio.analysis-result/1",
    resultat: { id: demande.resultatId, revision: "1" },
    definition: demande.etude,
    executionId: demande.executionId,
    empreinteEntrees: demande.empreinteEntrees,
    methode: methodeRatioVariante(demande.revisionMethode ?? "1"),
    sources: [{ id: entrees.couche.version, revision: entrees.couche.empreinte }],
    valeurs: [...valeursDuRatio(ratio), { grandeur: "precision", valeur: precision, unite: "%" }],
    // La variante mesurée d'abord, puis le périmètre d'étude commun.
    geometries: [geometrie(entrees.variante), geometrie(entrees.perimetre)],
    couverture,
    qualite: "mesure",
    limites: [...demande.limites],
  });
}

/** Lit la mesure d'un résultat enregistré à cette révision de la méthode, ou `null` si ce n'est pas une mesure complète. */
export function mesureDeVariante(resultat: ResultatEtude, revision: RevisionMesureVariante = "1"): MesureRatioVariante | null {
  if (resultat.methode.id !== METHODE_RATIO_VARIANTE.id || resultat.methode.revision !== revision) return null;
  const valeur = (grandeur: string) => resultat.valeurs.find(v => v.grandeur === grandeur)?.valeur;
  const lue = MesureRatioVarianteSchema.safeParse({
    etat: "mesure", pourcentage: valeur("pourcentage"), numerateurM2: valeur("numerateur"),
    denominateurM2: valeur("denominateur"), nonClasseM2: valeur("non-classe"), precision: valeur("precision"), couverture: resultat.couverture,
  });
  return lue.success ? lue.data : null;
}

/** Une variante est une zone GeoData à sa révision : la même référence la désigne et la définit. */
export function choixDeVariante({ id, revision }: EntreesRatioVariante["variante"]) {
  const reference = { id, revision: String(revision) };
  return { scenario: reference, definition: reference };
}

type CoucheCitee = Pick<EntreesRatioVariante["couche"], "id" | "empreinte">;

/** Relie un critère à la mesure d'une couche exacte. La couche fixe sa version, l'empreinte fixe son contenu. */
export function definitionDeCritere({ id, empreinte }: CoucheCitee, revision: RevisionMesureVariante = "1"): RevisionEtude {
  return { id: `${nomMethodeRatio(revision)}:${id}`, revision: empreinte };
}

/** Révision de la mesure demandée par la définition d'un critère, ou `null` si elle relève d'une autre méthode. */
export function revisionDeMesure(definition: RevisionEtude): RevisionMesureVariante | null {
  return REVISIONS_MESURE_VARIANTE.find(revision => definition.id.startsWith(`${nomMethodeRatio(revision)}:`)) ?? null;
}

/** Couche désignée par la définition d'un critère, ou `null` si elle relève d'une autre méthode. */
export function coucheDuCritere(definition: RevisionEtude): CoucheCitee | null {
  const revision = revisionDeMesure(definition);
  if (!revision) return null;
  const lue = couche.pick({ id: true, empreinte: true })
    .safeParse({ id: definition.id.slice(nomMethodeRatio(revision).length + 1), empreinte: definition.revision });
  return lue.success ? lue.data : null;
}
