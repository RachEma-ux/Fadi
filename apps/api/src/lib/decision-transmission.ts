/**
 * Décision de l'administration sur une transmission au Parcours, même règle pour Studio 05 et Studio 06 : approuver se fait
 * avec ou sans motif ; refuser ou retirer demande un motif, que l'auteur lit dans son étude. L'écran le demande aussi, mais
 * c'est ici que la règle tient.
 */
import type { Usage } from "@parcours/geodata-model";
import { z } from "zod";

/**
 * Usages relus sur chaque source d'un rapport pour le transmettre à d'autres que son auteur : la consulter et l'exporter.
 * Même exigence à la proposition, au détail et à la décision de l'administrateur, à la relecture K5 et au Portfolio.
 */
export const USAGES_TRANSMISSION = ["consultation", "export"] as const satisfies readonly Usage[];

/** Signes sans dessin : Unicode en classe certains comme des lettres (U+3164, U+115F…) ; U+2800 est un braille vide. */
const SANS_DESSIN = /[\p{Default_Ignorable_Code_Point}\u2800]/gu;
/** Caractères de contrôle (la tabulation et les retours à la ligne restent permis) et signes qui retournent le texte. */
const INTERDITS = /[^\P{Cc}\t\n\r]|[\u202a-\u202e\u2066-\u2069]/u;
const seLit = (t: string) => t.replace(SANS_DESSIN, "").trim() !== "";

const decision = z.strictObject({
  etat: z.enum(["approuvee", "retiree"]),
  motif: z.string().trim().max(2000).refine((t) => seLit(t) && !INTERDITS.test(t)).nullable(),
});
/** Refus ou retrait sans texte lisible : motif absent, nul, blanc ou fait de seuls signes invisibles. */
const sansMotif = z.strictObject({ etat: z.literal("retiree"), motif: z.string().refine((t) => !INTERDITS.test(t) && !seLit(t)).nullish() });

export type DecisionTransmission = z.infer<typeof decision>;
export type RefusDecision = { statut: 400 | 422; code: "invalid_input" | "reason_required"; message: string };

export function lireDecisionTransmission(corps: unknown): { ok: true; decision: DecisionTransmission } | { ok: false; refus: RefusDecision } {
  if (sansMotif.safeParse(corps).success) {
    return { ok: false, refus: { statut: 422, code: "reason_required", message: "Refuser ou retirer une transmission demande un motif." } };
  }
  const lu = decision.safeParse(corps);
  return lu.success ? { ok: true, decision: lu.data } : { ok: false, refus: { statut: 400, code: "invalid_input", message: "Décision invalide." } };
}
