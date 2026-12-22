-- Compute Engine, lot B5-b, suite de la revue (P2-1) : unicité du rejeu des jobs Studio. Un même identifiant de requête
-- (`request_id`, migration 0101) ne désigne qu'un job par variante et par type ; la prise d'un essai le vérifie déjà sous le
-- verrou du projet (`studio-jobs.ts`), l'index rend la règle sûre face à toute écriture concurrente hors de ce verrou.
-- Jobs d'avant 0101 (`request_id` nul) hors du périmètre. Posé sans bloquer les écritures de `studio_jobs`.
-- Échec possible si une base contient déjà des doublons : relevé préalable
--   SELECT variant_id, kind, request_id, count(*) FROM studio_jobs WHERE request_id IS NOT NULL GROUP BY 1, 2, 3 HAVING count(*) > 1;
-- (l'index laissé invalide est supprimé puis recréé au passage suivant ; retour arrière : DROP INDEX CONCURRENTLY).
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS studio_jobs_variante_requete_uq ON studio_jobs (variant_id, kind, request_id) WHERE request_id IS NOT NULL;
