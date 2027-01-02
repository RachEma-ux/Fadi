-- X-392 (D-GD-29) : domaine « hcp.douars.type » admis dans geodata_correspondances (libellés des types de douar lus en
-- base, plus dans le code). La contrainte de liste fermée est réécrite : elle garde tous les domaines déjà admis, quels
-- qu'ils soient (0146 ou ajoutés depuis), et ajoute seulement le nouveau s'il manque. Aucune donnée ici : les lignes
-- viennent du fichier sourcé des douars, chargé à l'import des sources (geodata-reference --archiver).
-- NOT VALID : la nouvelle liste contient l'ancienne, les lignes existantes la respectent déjà ; validation hors pic par
-- `npm run db:validate-constraints`. Retour arrière : l'ancien code ne lit pas ce domaine ; ses lignes restent inertes.
DO $$
DECLARE
  definition text;
  domaines text[];
BEGIN
  SELECT pg_get_constraintdef(c.oid) INTO definition
    FROM pg_constraint c
   WHERE c.conrelid = 'geodata_correspondances'::regclass AND c.conname = 'geodata_correspondances_domaine_ck';
  IF definition IS NULL THEN
    RAISE EXCEPTION 'geodata_correspondances_domaine_ck est absente : la liste des domaines admis est inconnue, rien n''est changé';
  END IF;
  -- Forme rendue par PostgreSQL : CHECK ((domaine = ANY (ARRAY['a'::text, 'b'::text]))) ; chaque domaine est cité.
  domaines := ARRAY(SELECT DISTINCT m[1] FROM regexp_matches(definition, '''([^'']+)''::text', 'g') AS m);
  IF NOT ('hcp.douars.type' = ANY (domaines)) THEN
    domaines := domaines || 'hcp.douars.type'::text;
  END IF;
  ALTER TABLE geodata_correspondances DROP CONSTRAINT geodata_correspondances_domaine_ck;
  -- Réécrite sous la même forme (liste de littéraux), pour qu'une évolution suivante la relise de la même façon.
  EXECUTE format('ALTER TABLE geodata_correspondances ADD CONSTRAINT geodata_correspondances_domaine_ck CHECK (domaine IN (%s)) NOT VALID',
    (SELECT string_agg(quote_literal(d), ', ' ORDER BY d) FROM unnest(domaines) AS d));
END
$$;
