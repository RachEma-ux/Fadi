-- Clore une session de dessin sans hôte (22 décembre 2026) : le propriétaire du projet peut clore une session dont l'hôte est
-- parti. `close_par` dit qui a clos ; vide pour les sessions closes avant cette migration (rien n'est rempli après coup).
-- Additive : l'ancien code ignore la colonne.
ALTER TABLE sandbox_sessions_dessin ADD COLUMN IF NOT EXISTS close_par text REFERENCES users (id) ON DELETE SET NULL;

-- Hôte parti : compte supprimé, ou plus aucun accès au projet. Un compte ou une participation suspendus gardent la session :
-- la suspension se lève.
CREATE OR REPLACE FUNCTION session_dessin_sans_hote(projet text, hote text) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM users u WHERE u.id = hote AND u.status = 'closed')
    OR NOT (
      EXISTS (SELECT 1 FROM project_effective_access a WHERE a.project_id = projet AND a.user_id = hote)
      OR EXISTS (SELECT 1 FROM project_participations pp JOIN people pe ON pe.id = pp.person_id
                  WHERE pp.project_id = projet AND pe.user_id = hote AND pp.status = 'suspendue')
    );
$$;
