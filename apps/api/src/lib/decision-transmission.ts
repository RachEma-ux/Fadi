/**
 * Décision de l'administration sur une transmission au Parcours, même règle pour Studio 05 et Studio 06 : approuver se fait
 * avec ou sans motif ; refuser ou retirer demande un motif, que l'auteur lit dans son étude. L'écran le demande aussi, mais
 * c'est ici que la règle tient.
 */
import { z } from "zod";

const decision = z.strictObject({ etat: z.enum(["approuvee", "retiree"]), motif: z.string().trim().min(1).max(2000).nullable() });
/** Refus ou retrait sans texte : motif absent, nul ou blanc. */
const sansMotif = z.strictObject({ etat: z.literal("retiree"), motif: z.string().trim().max(0).nullish() });

export type DecisionTransmission = z.infer<typeof decision>;
export type RefusDecision = { statut: 400 | 422; code: "invalid_input" | "reason_required"; message: string };

export function lireDecisionTransmission(corps: unknown): { ok: true; decision: DecisionTransmission } | { ok: false; refus: RefusDecision } {
  if (sansMotif.safeParse(corps).success) {
    return { ok: false, refus: { statut: 422, code: "reason_required", message: "Refuser ou retirer une transmission demande un motif." } };
  }
  const lu = decision.safeParse(corps);
  return lu.success ? { ok: true, decision: lu.data } : { ok: false, refus: { statut: 400, code: "invalid_input", message: "Décision invalide." } };
}
