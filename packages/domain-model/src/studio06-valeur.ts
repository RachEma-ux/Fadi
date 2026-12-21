/**
 * Studio 06 · valeurs et sources économiques (ECO-L00), dans leur propre module pour être partagées par
 * l'étude et le diagnostic territorial (ECO-L05) sans import circulaire.
 */
import { z } from "zod";

export const texte = z.string().trim().min(1).max(2000);
export const identifiant = z.string().trim().min(1).max(200);
export const devise = z.string().regex(/^[A-Z]{3}$/);
export const dateIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const fini = z.number().refine(Number.isFinite, "nombre fini");

/** Référence à une source autorisée : renvoi seulement, jamais une valeur embarquée (§7). */
export const SourceEconomiqueSchema = z.strictObject({ id: identifiant, revision: identifiant, titre: texte.optional() });
export type SourceEconomique = z.infer<typeof SourceEconomiqueSchema>;

/**
 * Les six états d'une entrée (§4.3). Une valeur numérique porte toujours son unité ; une observation
 * porte sa source ; une hypothèse sa justification ; une valeur calculée sa méthode.
 */
export const ValeurEconomiqueSchema = z.discriminatedUnion("etat", [
  z.strictObject({ etat: z.literal("observee"), valeur: fini, unite: identifiant, source: SourceEconomiqueSchema, periode: texte.optional() }),
  z.strictObject({
    etat: z.literal("hypothese"), valeur: fini, unite: identifiant, justification: texte, auteur: identifiant,
    source: SourceEconomiqueSchema.optional(),
  }),
  z.strictObject({ etat: z.literal("calculee"), valeur: fini, unite: identifiant, methode: identifiant }),
  z.strictObject({ etat: z.literal("manquante"), motif: texte }),
  z.strictObject({ etat: z.literal("non-applicable"), motif: texte }),
  z.strictObject({ etat: z.literal("non-accessible"), motif: texte }),
]);
export type ValeurEconomique = z.infer<typeof ValeurEconomiqueSchema>;
export type EtatValeurEconomique = ValeurEconomique["etat"];
export const ETATS_NUMERIQUES: readonly EtatValeurEconomique[] = ["observee", "hypothese", "calculee"];

