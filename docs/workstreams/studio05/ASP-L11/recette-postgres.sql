INSERT INTO studio05_scenarios(etude_id,revision_etude,producteur,source_id,revision_source,objet_id,segment,auteur_source) VALUES(1,1,'00','s','2','segment','{}','auteur');
INSERT INTO studio05_scenarios(etude_id,revision_etude,producteur,source_id,revision_source,objet_id,segment,auteur_source) VALUES(1,1,'00','s','2','segment','{}','auteur') ON CONFLICT DO NOTHING;
DO $$ BEGIN
 IF (SELECT count(*) FROM studio05_scenarios) <> 1 THEN RAISE EXCEPTION 'doublon'; END IF;
 BEGIN
   INSERT INTO studio05_scenarios(etude_id,revision_etude,producteur,source_id,revision_source,objet_id,segment,auteur_source) VALUES(1,3,'00','s','2','segment','{}','auteur');
   RAISE EXCEPTION 'revision etude absente acceptee';
 EXCEPTION WHEN foreign_key_violation THEN NULL;
 END;
END $$;
SELECT version();
