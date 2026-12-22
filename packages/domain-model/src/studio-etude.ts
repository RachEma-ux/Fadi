import { z } from "zod";
import { MOTIFS_UNITE_PARCELLE } from "./site-projet.js";

const texte = z.string().trim().min(1);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
export const RevisionEtudeSchema = z.strictObject({ id: texte, revision: texte });
export type RevisionEtude = z.infer<typeof RevisionEtudeSchema>;
const revision = RevisionEtudeSchema;
const repere = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("geographic"), crs: z.literal("OGC:CRS84") }),
  z.strictObject({ type: z.literal("cadastral"), crs: texte, unite: texte }),
  z.strictObject({ type: z.literal("local"), origine: revision, unite: texte }),
]);
const surface = z.strictObject({ m2: z.number().nonnegative(), source: revision });
export const SiteContextSchema = z.strictObject({
  format: z.literal("fadi.site-context/1"), site: revision,
  qualificationParcelle: z.strictObject({
    etat: z.literal("non évaluée"),
    motif: z.enum(MOTIFS_UNITE_PARCELLE),
    uniteRecue: z.string().nullable(),
  }).optional(),
  perimetres: z.array(z.strictObject({
    role: z.enum(["parcelle-juridique", "zone-etude", "contexte", "comparaison"]),
    geometrie: revision, repere, surfaceDeclaree: surface.nullable(), surfaceMesuree: surface.nullable(),
  })),
  transformations: z.array(z.strictObject({ depuis: repere, vers: repere, methode: revision })),
});
export type ContexteSiteStudio05 = z.infer<typeof SiteContextSchema>;

export const SelectionContexteStudio05Schema = z.strictObject({
  site: revision,
  zones: z.array(z.strictObject({
    role: z.enum(["zone-etude", "contexte", "comparaison"]),
    zone: revision,
  })).max(3).refine(zones => new Set(zones.map(zone => zone.role)).size === zones.length),
});
export type SelectionContexteStudio05 = z.infer<typeof SelectionContexteStudio05Schema>;

export function selectionDuContexteStudio05(contexte: ContexteSiteStudio05): SelectionContexteStudio05 {
  return {
    site: contexte.site,
    zones: contexte.perimetres.flatMap(perimetre => perimetre.role === "parcelle-juridique"
      ? []
      : [{ role: perimetre.role, zone: perimetre.geometrie }]),
  };
}

export const DefinitionEtudeSchema = z.strictObject({
  format: z.literal("studio.study-definition/1"), etude: revision, espaceId: texte, proprietaireId: texte,
  question: texte, site: revision, sources: z.array(revision), scenarios: z.array(revision),
  methode: revision, parametres: z.record(texte, z.json()), unites: z.array(texte),
  reperes: z.array(repere), hypotheses: z.array(texte),
});
export const ResultatEtudeSchema = z.strictObject({
  format: z.literal("studio.analysis-result/1"), resultat: revision, definition: revision,
  executionId: texte, empreinteEntrees: hash, methode: revision, sources: z.array(revision),
  valeurs: z.array(z.strictObject({ grandeur: texte, valeur: z.number(), unite: texte })),
  geometries: z.array(z.strictObject({ geometrie: revision, repere })),
  couverture: z.number().min(0).max(1).nullable(), qualite: texte, limites: z.array(texte),
});
export const RepresentationEtudeSchema = z.strictObject({
  format: z.literal("studio.representation/1"), representation: revision, resultats: z.array(revision),
  vue: texte, mode: texte.optional(), camera: z.record(texte, z.json()), style: revision.nullable(),
  legendes: z.array(texte), annotations: z.array(texte), narration: revision.nullable(),
});
export const TransfertPriveSchema = z.strictObject({
  format: z.literal("fadi.private-transfer/1"), requeteId: texte, ressource: revision,
  espaceSource: texte, destinataireId: texte, usage: z.enum(["consultation", "calcul", "stockage", "partage", "telechargement", "export"]),
});
export const HandoffEtudeSchema = z.strictObject({
  format: z.literal("studio.parcours-handoff/1"), publication: revision, transfert: TransfertPriveSchema,
  preuves: z.array(revision), artefacts: z.array(z.strictObject({ fichier: revision, sha256: hash })),
  permissions: z.array(revision), recu: revision.nullable(),
});
export type DefinitionEtude = z.infer<typeof DefinitionEtudeSchema>;
export type ResultatEtude = z.infer<typeof ResultatEtudeSchema>;
export type RepresentationEtude = z.infer<typeof RepresentationEtudeSchema>;
export type TransfertPrive = z.infer<typeof TransfertPriveSchema>;

/** Le serveur injecte la session et les décisions actuelles pour la ressource et le destinataire. */
export interface AutoriteTransfert {
  autoriser(transfert: Readonly<TransfertPrive>): Promise<boolean>;
  ouvrir(transfert: Readonly<TransfertPrive>): Promise<RevisionEtude>;
}
export async function ouvrirTransfertPrive(entree: unknown, autorite: AutoriteTransfert) {
  const transfert = TransfertPriveSchema.parse(entree);
  if (!await autorite.autoriser(transfert)) throw new Error("Transfert privé refusé.");
  return RevisionEtudeSchema.parse(await autorite.ouvrir(transfert));
}
