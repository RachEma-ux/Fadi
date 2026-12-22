import { createHash } from "node:crypto";
import { z } from "zod";
import { canonique, FORMAT_DIAGRAMME, lireDefinitionDiagramme } from "@parcours/geodata-model";

// GDE-L12b-0 : un module consommateur désigne une révision publiée d'un diagramme par son
// identité et son empreinte, sans copie. La référence n'est jamais une autorisation : la
// route de relecture relit la révision, l'empreinte, la zone et les droits à chaque ouverture.
// Le même contrat est déclaré côté Studio (`ReferenceDiagrammeEtudeSchema`, domain-model).
const identifiant = z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/);
// Colonnes `integer` de PostgreSQL (0076) : une révision au-delà de 2 147 483 647 est refusée à la saisie, jamais en 500.
const numero = z.int().positive().max(2147483647);
export const referenceDiagramme = z.strictObject({
  format: z.literal(FORMAT_DIAGRAMME), id: identifiant, revision: numero,
  zone: z.strictObject({ id: identifiant, revision: numero }), empreinte: z.string().regex(/^[a-f0-9]{64}$/),
});
export type ReferenceDiagramme = z.infer<typeof referenceDiagramme>;
export type MotifRelecture =
  | "absent" | "non_publie" | "empreinte_divergente" | "zone_divergente"
  | "actualisation_requise" | "preuve_alteree" | "feuille_indisponible" | "indisponible";

/** SHA-256 de la définition stockée, sous forme canonique (jsonb réordonne les clés). */
export const empreinteDiagramme = (definition: unknown) =>
  createHash("sha256").update(canonique(definition)).digest("hex");

/** Référence d'une révision stockée ; null si la définition ne se relit pas ou ne correspond pas à la ligne. */
export function referenceDe(definition: unknown, id: string, revision: number): ReferenceDiagramme | null {
  const def = lireDefinitionDiagramme(definition);
  if (!def || def.id !== id || def.revision !== revision) return null;
  return { format: FORMAT_DIAGRAMME, id, revision,
    zone: { id: def.demande.zone.zoneId, revision: def.demande.zone.revision }, empreinte: empreinteDiagramme(definition) };
}
