// À transmettre à psql sur un conteneur PostGIS jetable. Toutes les tables de recette sont temporaires.
import { sqlContraintesSite } from "../../../../apps/api/src/lib/studio05/contraintes.ts";
import { VERSION_CONSULTABLE } from "../../../../apps/api/src/lib/geodata/acces.ts";
console.log(`
\\set ON_ERROR_STOP on
BEGIN;
CREATE TEMP TABLE geodata_zones(id text, espace_id text, etat text, nature text, revision integer, geom geometry);
CREATE TEMP TABLE geodata_versions(id text, source_id text, espace_id text, etat text, droits jsonb, qualification text, synthetique boolean, attribution text, licence text);
CREATE TEMP TABLE geodata_sources(id text, cle text, espace_id text);
CREATE TEMP TABLE geodata_prix_sources(fiche_geodata text, statut text);
CREATE TEMP TABLE geodata_couches(id text, version_id text, proprietes_exposees jsonb);
CREATE TEMP TABLE geodata_objets(couche_id text, code text, proprietes jsonb, geom geometry);
INSERT INTO geodata_zones VALUES('zone','owner','active','zone',7,ST_MakeEnvelope(0,0,5,5,4326));
INSERT INTO geodata_versions VALUES('v1','source',NULL,'publiee','{"calcul":"autorise","consultation":"autorise"}','qualifiee',false,'Agence de recette','licence-test');
INSERT INTO geodata_couches VALUES('c','v1','["studio05_nature","document"]');
INSERT INTO geodata_objets VALUES
 ('c','interieur','{"studio05_nature":"clause","document":"D1","cache":"prive"}',ST_MakeEnvelope(1,1,2,2,4326)),
 ('c','hors','{"studio05_nature":"clause"}',ST_MakeEnvelope(6,6,7,7,4326)),
 ('c','bord','{"studio05_nature":"clause"}',ST_MakeEnvelope(5,0,6,1,4326)),
 ('c','eau','{"studio05_nature":"eau"}',ST_MakeEnvelope(1,1,2,2,4326));
CREATE FUNCTION pg_temp.constats(text,text,text,integer,text[])
 RETURNS TABLE(revision integer,version text,attribution text,licence text,source text,objets jsonb)
 LANGUAGE SQL AS $query$${sqlContraintesSite(VERSION_CONSULTABLE("v","$1"))}$query$;
DO $test$
DECLARE v jsonb;
BEGIN
 SELECT objets INTO STRICT v FROM pg_temp.constats('owner','zone','c',7,ARRAY['clause']);
 IF v <> '[{"code":"interieur","p":{"studio05_nature":"clause","document":"D1"}}]'::jsonb THEN RAISE EXCEPTION 'portée ou propriété exposée inattendue: %',v; END IF;
 SELECT objets INTO STRICT v FROM pg_temp.constats('owner','zone','c',6,ARRAY['clause']);
 IF v <> '[]'::jsonb THEN RAISE EXCEPTION 'ancienne révision'; END IF;
 IF EXISTS(SELECT FROM pg_temp.constats('autre','zone','c',7,ARRAY['clause'])) THEN RAISE EXCEPTION 'autre compte'; END IF;
 UPDATE geodata_versions SET droits=jsonb_set(droits,'{calcul}','"refuse"');
 IF EXISTS(SELECT FROM pg_temp.constats('owner','zone','c',7,ARRAY['clause'])) THEN RAISE EXCEPTION 'droit révoqué'; END IF;
END $test$;
ROLLBACK;`);
