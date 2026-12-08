// Produit un script psql transactionnel. Les tables temporaires masquent toute donnée existante.
import { sqlRatioSpatial } from "../../../../apps/api/src/lib/geodata/ratio-spatial.ts";
console.log(`
\\set ON_ERROR_STOP on
BEGIN;
CREATE TEMP TABLE geodata_zones(id text, espace_id text, nature text, etat text, revision integer, geom geometry);
CREATE TEMP TABLE geodata_objets(couche_id text, geom geometry);
CREATE FUNCTION pg_temp.wgs(geom geometry) RETURNS geometry LANGUAGE SQL AS
'SELECT ST_Transform(ST_SetSRID(geom, 6933), 4326)';
INSERT INTO geodata_zones VALUES
 ('site','a','zone','active',1,pg_temp.wgs(ST_GeomFromText('POLYGON((0 0,10 0,10 10,0 10,0 0),(4 4,4 6,6 6,6 4,4 4))'))),
 ('polaire','a','zone','active',1, ST_MakeEnvelope(0,87,1,88,4326));
INSERT INTO geodata_objets VALUES
 ('objets',pg_temp.wgs(ST_MakeEnvelope(-1,-1,5,11))),
 ('objets',pg_temp.wgs(ST_MakeEnvelope(3,-1,7,11))),
 ('objets',pg_temp.wgs(ST_MakeEnvelope(3,-1,7,11))),
 ('objets',pg_temp.wgs(ST_MakeEnvelope(20,0,21,1))),
 ('multi',pg_temp.wgs(ST_GeomFromText('MULTIPOLYGON(((1 1,2 1,2 2,1 2,1 1)),((8 8,9 8,9 9,8 9,8 8)))'))),
 ('bord',pg_temp.wgs(ST_MakeEnvelope(10,0,11,10))),
 ('invalide',pg_temp.wgs(ST_GeomFromText('POLYGON((0 0,10 10,0 10,10 0,0 0))')));
CREATE FUNCTION pg_temp.aires(text,text,integer,text)
 RETURNS TABLE(denominateur float8,couverte float8,refuses integer) LANGUAGE SQL AS $calcul$
${sqlRatioSpatial}
$calcul$;
DO $test$
DECLARE r record;
BEGIN
 SELECT * INTO STRICT r FROM pg_temp.aires('site','a',1,'objets');
 IF abs(r.denominateur-96)>1e-6 OR abs(r.couverte-66)>1e-6 OR r.refuses<>0 THEN RAISE EXCEPTION 'trou, chevauchements, doublon, hors zone: %',r; END IF;
 SELECT * INTO STRICT r FROM pg_temp.aires('site','a',1,'multi');
 IF abs(r.couverte-2)>1e-6 THEN RAISE EXCEPTION 'multipolygone: %',r; END IF;
 SELECT * INTO STRICT r FROM pg_temp.aires('site','a',1,'bord');
 IF r.couverte>1e-6 THEN RAISE EXCEPTION 'contact de bord: %',r; END IF;
 SELECT * INTO STRICT r FROM pg_temp.aires('site','a',1,'absente');
 IF r.couverte<>0 THEN RAISE EXCEPTION 'zone non classée: %',r; END IF;
 SELECT * INTO STRICT r FROM pg_temp.aires('site','a',1,'invalide');
 IF r.refuses<>1 THEN RAISE EXCEPTION 'géométrie invalide: %',r; END IF;
 SELECT * INTO STRICT r FROM pg_temp.aires('polaire','a',1,'absente');
 IF r.denominateur IS NOT NULL THEN RAISE EXCEPTION 'domaine de projection: %',r; END IF;
 IF EXISTS(SELECT FROM pg_temp.aires('site','autre',1,'objets')) OR EXISTS(SELECT FROM pg_temp.aires('site','a',2,'objets')) THEN
   RAISE EXCEPTION 'espace ou révision incorrecte'; END IF;
END $test$;
ROLLBACK;
`);
