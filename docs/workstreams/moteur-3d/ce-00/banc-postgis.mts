/** Rejoue le bloc SQL exact de l'analyse de couverture sur tables temporaires. Aucun serveur Fadi requis. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
const root = resolve(process.env.FADI_SOURCE ?? process.cwd());
const candidat = process.env.CE00_VARIANTE === "candidate-7450782580";
const source = await readFile(process.env.CE00_SOURCE_ETUDES ?? resolve(root,"apps/api/src/routes/geodata/etudes.ts"));
const blob = candidat ? "87af8bd9d6406f6ed34bd5db74c132f29df2f770" : "00c9270ed701c9df5051d7e7daaea1872551f661";
assert.equal(createHash("sha1").update(`blob ${source.length}\0`).update(source).digest("hex"),blob);
const stmt = candidat ? source.toString().match(/`(WITH intersections AS MATERIALIZED \([\s\S]*?FROM agregat a, geodata_zones z WHERE z.id = \$2)`/) :
  source.toString().match(/`(SELECT o.code, o.nom, ST_Area\(ST_Intersection[\s\S]*?o.code LIMIT 5000)`/);
assert.ok(stmt?.[1], "le SQL doit être extrait inchangé de la route");
const dsn = process.env.CE00_DSN ?? "";
assert.match(dsn,/^postgresql:\/\/fadi@127\.0\.0\.1:\d+\/ce00_jetable$/);
const { Client } = createRequire(resolve(root,"package.json"))("pg");
const client = new Client({connectionString:dsn,statement_timeout:30000});
await client.connect();
try {
  const pg = (await client.query("SELECT current_database() db, version() moteur, postgis_full_version() postgis")).rows[0];
  assert.equal(pg.db,"ce00_jetable");
  await client.query(`CREATE TEMP TABLE geodata_zones (id text PRIMARY KEY,geom geometry(Polygon,4326));
    CREATE TEMP TABLE geodata_objets (couche_id text,code text,nom text,geom geometry(Polygon,4326));
    CREATE INDEX ON geodata_objets USING gist(geom);
    CREATE INDEX ON geodata_objets(couche_id);
    INSERT INTO geodata_zones VALUES ('z',ST_MakeEnvelope(-7.1,33,-7,33.1,4326));`);
  const aire=(await client.query("SELECT ST_Area(geom::geography) s FROM pg_temp.geodata_zones WHERE id='z'")).rows[0].s;
  const requete = async (couche="c") => {
    const rows=(await client.query(stmt[1], [couche,"z"])).rows;
    return candidat ? rows[0] : {nombre:rows.length, unites:rows, aire_hors:Math.max(0,aire-rows.reduce((s,u)=>s+Number(u.aire_intersection),0))};
  };
  const raw: object[] = [];
  for(const n of [100,2500,5001]){
    await client.query("TRUNCATE pg_temp.geodata_objets");
    // Grille reproductible : unités partiellement superposées, moitié Est de la zone volontairement vide.
    await client.query(`INSERT INTO pg_temp.geodata_objets
      SELECT 'c','u-'||i,'Témoin', ST_MakeEnvelope(-7.1+j*.00048,33+k*.0009,-7.1+j*.00048+.0007,33+k*.0009+.0012,4326)
      FROM (SELECT i,i%100 j,i/100 k FROM generate_series(0,$1::int-1) i) a`,[n]);
    await client.query("ANALYZE pg_temp.geodata_objets");
    let reference = "";
    for(let i=-2;i<8;i++){
      const t=performance.now();
      const r=await requete();
      const ms=performance.now()-t;
      assert.equal(r.nombre,candidat?n:Math.min(n,5000));
      if(candidat&&n>5000){ assert.equal(r.aire_hors,null); assert.deepEqual(r.unites,[]); }
      else { assert.equal(r.unites.length,Math.min(n,5000)); assert.ok(r.unites.every((x:{aire_intersection:number})=>x.aire_intersection>0)); }
      const sha256=createHash("sha256").update(JSON.stringify(r)).digest("hex");
      if(!reference) reference=sha256;
      else assert.equal(sha256,reference);
      raw.push({n,i,phase:i<0?"echauffement":"mesure",ms,hors:r.aire_hors,unites:r.unites.length,sha256});
    }
  }
  const vide=await requete("sans-donnees");
  assert.equal(vide.nombre,0); assert.equal(vide.aire_hors,aire);
  await client.query(`INSERT INTO pg_temp.geodata_objets
    SELECT 'double','d-'||i,'même surface deux fois',ST_MakeEnvelope(-7.1,33,-7.035,33.1,4326)
    FROM generate_series(1,2) i`);
  const double=await requete("double");
  const aireRestante=(await client.query(`SELECT ST_Area(ST_Difference(z.geom,o.geom)::geography) s
    FROM pg_temp.geodata_zones z,pg_temp.geodata_objets o WHERE o.code='d-1'`)).rows[0].s;
  assert.ok(aireRestante>0);
  if(candidat) assert.ok(Math.abs(double.aire_hors-aireRestante)<1e-4);
  else assert.equal(double.aire_hors,0);
  console.log(JSON.stringify({base:"185fcbd8f464d3888b594a711d4ffdcaf51511da",variante:candidat?"candidate-7450782580":"base",blob,pg,aire,raw,
    chevauchement:{aireHorsObservee:double.aire_hors,aireHorsAttendue:aireRestante},
    limites:"SQL exact, PostGIS réel, corpus synthétique. Hors auth/HTTP, verrous et persistance d'analyse."},null,2));
} finally {await client.end();}
