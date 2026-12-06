/** Intégration réelle des services de terrain ; exclusivement DB neuve et fichiers jetables. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve,join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
const root=resolve(process.env.FADI_SOURCE??process.cwd());
const dsn=process.env.CE00_DSN??"";
assert.match(dsn,/^postgresql:\/\/fadi@127\.0\.0\.1:\d+\/ce00_jetable$/);
assert.equal(process.env.DATABASE_URL,dsn);
const dir=resolve(root,"apps/api/src/lib/geodata/terrain");
const refs={"traitement.ts":"dcbb1070b42fe6657043901a5d481198aa26efe9","exports.ts":"da88ef8f08fa7dae42d8bb5e9bf281d555b72d7a","stockage.ts":"2acce1be141164450d188affa3b10ec948da072a","fixtures-synthetiques.ts":"87c5b853fe34af1547267dcb86a9eb9270a8f3fb"};
for(const [n,h] of Object.entries(refs)){
  const b=await readFile(resolve(dir,n));
  assert.equal(createHash("sha1").update(`blob ${b.length}\0`).update(b).digest("hex"),h);
}
const load=(p:string)=>import(pathToFileURL(resolve(dir,p)).href);
const {StockageTerrain,empreinteFichier}=await load("stockage.ts");
const {importerTerrain}=await load("import.ts");
const {traiterVersion,deciderRevue}=await load("traitement.ts");
const {publierVersion}=await load("services.ts");
const {demanderExport,traiterUnExport,exportDuDemandeur,expirerExports}=await load("exports.ts");
const {ecrireFixture,ficheSynthetique}=await load("fixtures-synthetiques.ts");
const {validerDeclarationTerrain}=await import(pathToFileURL(resolve(root,"packages/geodata-model/src/index.ts")).href);
const {Pool}=createRequire(resolve(root,"package.json"))("pg");
const pool=new Pool({connectionString:dsn,statement_timeout:30000});
const c=await pool.connect();
const volume=await mkdtemp(join(tmpdir(),"ce00-cycle-terrain-"));
const mesures: object[]=[];
function chrono(){return performance.now();}
function trace(nom:string,t:number,plus:object={}){mesures.push({nom,ms:performance.now()-t,...plus});}
try{
  const {db,postgis}=(await c.query("SELECT current_database() db,postgis_full_version() postgis")).rows[0];
  assert.equal(db,"ce00_jetable");
  assert.equal(Number((await c.query("SELECT count(*) n FROM users")).rows[0].n),0);
  const s=new StockageTerrain(volume); await s.preparer();
  for(const u of ["pub","lecteur","autre"])await c.query("INSERT INTO users (id,email,password_hash) VALUES ($1,$2,'non-connexion')",[`usr_ce00_${u}`,`ce00-${u}@example.test`]);
  const pub="usr_ce00_pub",lecteur="usr_ce00_lecteur",autre="usr_ce00_autre";
  await c.query("INSERT INTO geodata_roles (user_id,role) VALUES ($1,'responsable-publication')",[pub]);
  const nom="ce00.tif";
  ecrireFixture(s.cheminDepot(nom),{largeur:80,hauteur:60,pas:.25,valeur:(col:number)=>500+5*col});
  const declaration=validerDeclarationTerrain(ficheSynthetique({cle:"ce00-terrain",fichier:{nom,format:"GeoTIFF"},pasNatif:{valeur:.25,unite:"m"}}));
  assert.equal(declaration.ok,true);
  let t=chrono();
  const ing=await importerTerrain(c,s,declaration.declaration,{deposePar:null,quotaOctets:100_000_000});
  assert.equal(ing.etat,"traitement"); trace("import",t);
  t=chrono();const premiere=await traiterVersion(c,s,ing.versionId,pub);trace("traitement",t,{courbes:premiere.courbes,surfaceM2:premiere.surfaceM2});
  assert.equal(premiere.deja,false);assert.ok(premiere.surfaceM2>0 && premiere.courbes>0);
  t=chrono();const reprise=await traiterVersion(c,s,ing.versionId,pub);trace("rejeu-identique",t);
  assert.equal(reprise.deja,true);assert.equal(reprise.courbes,premiere.courbes);assert.equal(reprise.surfaceM2,premiere.surfaceM2);
  await deciderRevue(c,ing.versionId,"accepte","Données synthétiques réservées à la recette",pub);
  await publierVersion(c,ing.versionId,pub,"Validation locale CE-00");
  const coord=async (x:number,y:number)=>{
    const p=(await c.query("SELECT ST_X(p) lon,ST_Y(p) lat FROM (SELECT ST_Transform(ST_SetSRID(ST_MakePoint($1,$2),2056),4326) p) t",[x,y])).rows[0];
    return [p.lon,p.lat];
  };
  const emprise=[...await coord(2662503,1210488),...await coord(2662517,1210497)];
  const tids=[];
  for(const fmt of ["geotiff","courbes-geojson","courbes-dxf"]){
    t=chrono();const {id}=await demanderExport(c,ing.versionId,lecteur,fmt,emprise,fmt==="courbes-geojson"?20:null);
    trace("enfile-"+fmt,t);assert.equal((await exportDuDemandeur(c,id,lecteur)).etat,"en_attente");
    await assert.rejects(()=>exportDuDemandeur(c,id,autre), /introuvable/i);
    tids.push(id);
  }
  for(const id of tids){
    t=chrono();assert.equal(await traiterUnExport(c,s),true);const item=await exportDuDemandeur(c,id,lecteur);
    assert.equal(item.etat,"pret",JSON.stringify(item));
    const f=await empreinteFichier(s.chemin(item.cle_stockage));
    assert.equal(f.empreinte,item.empreinte);assert.equal(f.taille,item.taille);
    if(item.format==="courbes-geojson"){
      const geo=JSON.parse(await readFile(s.chemin(item.cle_stockage),"utf8"));
      assert.ok(geo.features.length>0);assert.equal(geo.fadi.equidistance,20);
    }
    trace("artefact-"+item.format,t,{taille:f.taille,sha256:f.empreinte});
  }
  assert.equal(await traiterUnExport(c,s),false);
  await c.query("UPDATE geodata_terrain_exports SET expire_le=now()-interval '1 second' WHERE id=ANY($1::text[])",[tids]);
  assert.equal(await expirerExports(c,s),3);
  for(const id of tids)assert.equal((await exportDuDemandeur(c,id,lecteur)).etat,"expire");
  console.log(JSON.stringify({base:"185fcbd8f464d3888b594a711d4ffdcaf51511da",refs,postgis,mesures,
  controles:["original, dérivés et rejeu idempotent","export en file puis production","intégrité fichiers","refus autre compte","expiration"],limites:"services métier réels, pas de route HTTP, corpus synthétique"},null,2));
}finally{c.release();await pool.end();await rm(volume,{recursive:true,force:true});}
