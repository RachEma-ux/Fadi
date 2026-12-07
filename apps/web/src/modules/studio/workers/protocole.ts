/**
 * Emplacement historique de Studio : le protocole côté Worker vit dans `lib/calcul/protocole-worker.ts`
 * (ADR-COMPUTE-01, lot B3, pour qu'un autre module branche ses propres traitements). Ce relais garde les imports inchangés.
 */
export * from "../../../lib/calcul/protocole-worker";
