/**
 * Emplacement historique de Studio : l'hôte de Worker vit dans `lib/calcul/hote-worker.ts` (ADR-COMPUTE-01, lot B2), avec
 * l'enveloppe des messages (`lib/calcul/enveloppe-worker.ts`). La validation des valeurs par nature reste à Studio
 * (`validation-messages.ts`) et est injectée par `OptionsHote.valider`. Ce relais garde les imports et les tests inchangés.
 */
export * from "../../../lib/calcul/hote-worker";
