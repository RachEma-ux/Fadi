import { EstimationEtudeSchema } from "@parcours/domain-model";
import { z } from "zod";
import { apiRequest } from "../../../lib/api";
import { MOTIFS_DOSSIER } from "./messages-recit";

const reponse = z.object({
  relueLe: z.iso.datetime(),
  cartes: z.int().nonnegative(),
  perimees: z.array(z.object({ carte: z.string().min(1), genre: z.enum(["situation", "diagramme", "resultat"]), motif: z.string() })),
  estimation: EstimationEtudeSchema.optional().catch(undefined),
});
/** Références du récit relues à l'instant de l'impression (STU-674). */
export type RelectureImpression = z.infer<typeof reponse>;

export async function relireImpression(cible: { id: string; revision: number }, signal: AbortSignal): Promise<RelectureImpression> {
  return reponse.parse(await apiRequest<unknown>(
    "/studio05/api/studies/" + encodeURIComponent(cible.id) + "/relecture-impression/" + cible.revision, { method: "POST", cache: "no-store", signal }));
}

/** Pourquoi une référence ne se relit plus, dit à un lecteur du papier. Un motif inconnu garde la phrase générale. */
export function motifDossier({ genre, motif }: RelectureImpression["perimees"][number]): string {
  if (motif === "empreinte_divergente" || motif === "preuve_alteree") return genre === "resultat" ? MOTIFS_DOSSIER.mesure_divergente : MOTIFS_DOSSIER.diagramme_divergent;
  return Object.hasOwn(MOTIFS_DOSSIER, motif) ? MOTIFS_DOSSIER[motif as keyof typeof MOTIFS_DOSSIER] : MOTIFS_DOSSIER.autre;
}
