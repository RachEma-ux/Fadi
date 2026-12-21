// API réelle sur port local éphémère, identité injectée à la frontière auth.
// Base jetable migrée avec D3. Jamais de connexion implicite.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { channel } from "node:diagnostics_channel";
import { once } from "node:events";
import { execFileSync } from "node:child_process";
import { fromFile } from "geotiff";
import { readFile, writeFile, mkdtemp, rename, rm, truncate, utimes, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
import { validerDeclarationTerrain, COMPOSITION_INITIALE, DROITS_IMPORT_PERSONNEL } from "@parcours/geodata-model";
const url = new URL(process.env.DATABASE_URL);
assert.ok(process.env.FADI_RECETTE_JETABLE==="oui" && url.hostname==="127.0.0.1"
  && url.pathname==="/gde_t07_synthetique" && !url.search);
const racine=await mkdtemp(join(tmpdir(),"gde-t07-"));
process.env.GEODATA_TERRAIN_DIR=racine;
const { pool } = await import("../../db/client.ts");
const { terrainRouter }=await import("./terrain.ts");
const { diagrammesRouter, transactionDiagramme } = await import("./diagrammes.ts");
const a=randomUUID(), b=randomUUID(), zoneId=randomUUID(), espace=randomUUID();
const serveur=express().use(express.json()).use((req,res,next)=>{
  req.user={ id:req.get("X-Temoin")==="b"?b:a }; next();
}).use(diagrammesRouter).use(terrainRouter).listen(0,"127.0.0.1");
await once(serveur,"listening");
async function appel(path="",data,autre=false) {
  const r=await fetch("http://127.0.0.1:"+serveur.address().port+"/diagrammes"+path,{
    method:data?"POST":"GET",headers:{"Content-Type":"application/json","X-Temoin":autre?"b":"a"},
    body:JSON.stringify(data),
  });
  return {status:r.status,...await r.json()};
}
try {
  for(const id of [a,b])await pool.query("INSERT INTO users(id,email,password_hash) VALUES ($1,$2,'inactif')",[id,id+"@example.invalid"]);
  await pool.query("INSERT INTO geodata_espaces(id,proprietaire_id) VALUES ($1,$2)",[espace,a]);
  await pool.query(`INSERT INTO geodata_zones(id,espace_id,nature,nom,provenance,geom)
    VALUES ($1,$2,'zone','T03','dessin',ST_MakeEnvelope(0,0,0.01,0.01,4326))`,[zoneId,espace]);
  const coucheId=randomUUID(),versionId=randomUUID(),source=randomUUID();
  await pool.query(`INSERT INTO geodata_sources(id,cle,titre,producteur,theme,couverture)
    VALUES ($1,$1,'T03','T03','T03','T03')`,[source]);
  await pool.query(`INSERT INTO geodata_versions(id,source_id,libelle,empreinte,licence,attribution,droits,crs_source,etat,qualification)
    VALUES ($1,$2,'T03',repeat('a',64),'T03','T03',$3,'CRS84','preparation','qualifiee')`,[versionId,source,DROITS_IMPORT_PERSONNEL]);
  await pool.query(`INSERT INTO geodata_couches(id,version_id,titre,type_geometrie,nombre_objets)
    VALUES ($1,$2,'T03','polygone',1)`,[coucheId,versionId]);
  await pool.query("INSERT INTO geodata_objets(couche_id,code,geom) VALUES ($1,'T03',ST_MakeEnvelope(0.001,0.001,0.005,0.005,4326))",[coucheId]);
  const autre=randomUUID();
  await pool.query(`INSERT INTO geodata_couches(id,version_id,titre,type_geometrie,nombre_objets)
    VALUES ($1,$2,'T03 B','polygone',1)`,[autre,versionId]);
  await pool.query("INSERT INTO geodata_objets(couche_id,code,geom) VALUES ($1,'T03 B',ST_MakeEnvelope(0.003,0.003,0.007,0.007,4326))",[autre]);
  await pool.query("UPDATE geodata_versions SET etat='publiee',publiee_le=now() WHERE id=$1",[versionId]);
  const carte={...COMPOSITION_INITIALE,couches:[{coucheId,versionId,style:{mode:"categories"},visible:false,opacite:1,filtre:null}]};
  const saisie={zoneId,revisionZone:1,nom:"Témoin synthétique",mode:"cercle",carte,
    traces:["contour","sommets"].map(type=>({type,visible:true,opacite:1}))};
  const feuille={gabarit:"situation",version:"1",orientation:"portrait",legende:"dessous",terrain:null};
  const plan={...saisie,carte:{...carte,couches:[{...carte.couches[0],visible:true}]},feuille};
  // Superposition positive, deux références distinctes du témoin.
  const superposition={...plan,feuille:{...feuille,gabarit:"superposition"},
    carte:{...carte,couches:[...plan.carte.couches,{...plan.carte.couches[0],coucheId:autre}]}};
  const duo=await appel("",superposition);
  assert.equal(duo.status,200,JSON.stringify(duo));
  assert.deepEqual((await appel("/"+duo.id+"/publier",{attendue:1})).feuille,superposition.feuille);
  assert.deepEqual((await appel("/"+duo.id+"/2")).feuille,superposition.feuille);

  // R3 : vérification serveur réelle du calcul L02 et des révisions depuis Chromium.
  const {decouperGDE,spatialGDE,METHODE_GDE}=await import("../../lib/geodata/decoupage-gde.ts");
  const {etatsDeVersions}=await import("./cartes.ts");
  const {chromium}=await import("playwright");
  const carteId=randomUUID();
  await pool.query(`INSERT INTO geodata_cartes(id,espace_id,proprietaire_id,nom,composition)
    VALUES($1,$2,$3,'T07',$4)`,[carteId,espace,a,superposition.carte]);
  const definition={
    format:"geospatial-diagram/1",id:randomUUID(),revision:1,gabarit:{id:"superposition",version:"1"},
    demande:{format:"geospatial-diagram-reference/1",methode:METHODE_GDE,
      zone:{zoneId,revision:1,crsSource:"OGC:CRS84"},composition:{carteId,revision:1}},
    sources:[coucheId,autre].map(coucheId=>({coucheId,versionId,empreinte:"a".repeat(64),
      analytique:true,spatial:spatialGDE("CRS84")})),
    decoupage:{mode:"zone",tolerance:0,unite:"m"},disponibilite:{etat:"disponible"},resultats:[],
    presentation:{carte:superposition.carte,legende:[],masque:null,projection:"orthographique",espacementM:0,annotations:[]},
  };
  const {transaction}=await import("../../lib/geodata/acces.ts");
  const {reference}=await transaction(db=>decouperGDE(db,{
    espaceId:espace,cloisonId:a,versionsPubliees:async ids=>{
      const etats=await etatsDeVersions(espace,ids,db);
      return ids.every(id=>etats.get(id)?.etat==="publiee");
    },
  },definition,false,()=>false));
  definition.resultats=[reference];
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  const enregistres=[];
  try {
    for (const [locale,width] of [["fr",1280],["en",390]]) {
      const page=await browser.newPage({locale,viewport:{width,height:900}});
      await page.goto("http://127.0.0.1:"+serveur.address().port+"/diagrammes?zoneId="+zoneId);
      const requete=(chemin,corps,statut=200)=>page.evaluate(async ({chemin,corps,statut})=>{
        const r=await fetch("/diagrammes"+chemin,corps?{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify(corps)}:{});
        const lu=await r.json();
        if(r.status!==statut)throw new Error(JSON.stringify({statut:r.status,lu}));
        return lu;
      },{chemin,corps,statut});
      const v=await requete("",{...superposition,definition});
      enregistres.push(v.id);
      const lu=await requete("/"+v.id+"/1");
      const publie=await requete("/"+v.id+"/publier",{attendue:1});
      for(const lecture of [v,lu,publie,await requete("/"+v.id+"/2")]){
        assert.deepEqual(lecture.definition.demande,definition.demande);
        assert.deepEqual(lecture.definition.resultats,[reference]);
      }
      for(const muter of [
        d=>{d.resultats[0].empreinte="0".repeat(64);},
        d=>{d.resultats[0].empreinteEntrees="0".repeat(64);},
        d=>{d.resultats[0].version="2";},
        d=>{d.demande.methode.version="autre";},
        d=>{d.resultats=[];},
      ]){
        const faux=structuredClone(definition);
        muter(faux);
        assert.equal((await requete("",{...superposition,definition:faux},422)).motif,"preuve_alteree");
      }
      await page.close();
      console.log("R3",locale,width,"application, enregistrement, relecture et publication OK");
    }
  } finally { await browser.close(); }
  await pool.query("UPDATE geodata_cartes SET revision=revision+1 WHERE id=$1",[carteId]);
  function verifierComposition(r){
    assert.equal(r.status,409);
    assert.equal(r.error,"actualisation_requise");
    assert.equal(r.cause,"composition");
    assert.equal(r.revisionZone,1);
    assert.equal(r.message,"La carte d'origine a changé : relancez le calcul");
  }
  for(const id of enregistres){
    verifierComposition(await appel("/"+id+"/2"));
    assert.equal((await appel("/"+id+"/2",undefined,true)).status,404);
  }
  verifierComposition(await appel("",{...superposition,definition}));

  // Même contrôle de domaine que le plan client, sans persistance résiduelle.
  const pole=randomUUID();
  await pool.query(`INSERT INTO geodata_zones(id,espace_id,nature,nom,provenance,geom)
    VALUES ($1,$2,'zone','T03 polaire','dessin',ST_MakeEnvelope(0,86,1,87,4326))`,[pole,espace]);
  const invalide=await appel("",{...plan,zoneId:pole});
  assert.equal(invalide.status,422);
  assert.equal(invalide.motif,"repere");
  assert.equal((await appel("?zoneId="+pole)).revisions.length,0);

  // Jeu de test uniquement. Import et dérivation réels via GDAL et PostGIS.
  const { ecrireFixture, ficheSynthetique, ETIQUETTE_TEST }=await import("../../lib/geodata/terrain/fixtures-synthetiques.ts");
  const { importerTerrain }=await import("../../lib/geodata/terrain/import.ts");
  const { traiterVersion, controlerQualite, deciderRevue }=await import("../../lib/geodata/terrain/traitement.ts");
  const { publierVersion, sourcePubliee }=await import("../../lib/geodata/terrain/services.ts");
  const { StockageTerrain, empreinteFichier }=await import("../../lib/geodata/terrain/stockage.ts");
  const stockage=new StockageTerrain(racine);
  await stockage.preparer();
  const cle="t03-"+randomUUID(), nom=cle+".tif", zoneT=randomUUID();
  const x=2662500,y=1210500,pas=0.25;
  ecrireFixture(stockage.cheminDepot(nom),{largeur:80,hauteur:80,origine:[x,y],pas,valeur:c=>500+c/2});
  const declaration=validerDeclarationTerrain(ficheSynthetique({cle,fichier:{nom,format:"GeoTIFF"}}));
  assert.ok(declaration.ok);
  const db=await pool.connect();
  try {
    await db.query("INSERT INTO geodata_roles (user_id,role) VALUES ($1,'responsable-publication')",[a]);
    async function publierTemoin(fiche,base){
      const {versionId:terrain}=await importerTerrain(db,stockage,fiche,{deposePar:null,quotaOctets:1e10});
      await traiterVersion(db,stockage,terrain);
      const points=Array.from({length:10},(_,i)=>({id:String(i),classe:"test",incertitude:null,
        x:x+(i+1.5)*pas,y:y-4*pas,z:base+(i+1)/2}));
      const q=await controlerQualite(db,stockage,terrain,{points,methode:"Plan incliné synthétique T03",
        cibles:{rmsez:0.1,p95:0.2,classe:null},par:a});
      assert.equal(q.etat,"conforme");
      await deciderRevue(db,terrain,"accepte",ETIQUETTE_TEST,a);
      await publierVersion(db,terrain,a,ETIQUETTE_TEST);
      return terrain;
    }
    const terrain=await publierTemoin(declaration.declaration,500);
    const autreCle="t03-"+randomUUID(), autreNom=autreCle+".tif";
    ecrireFixture(stockage.cheminDepot(autreNom),{largeur:80,hauteur:80,origine:[x,y],pas,valeur:c=>600+c/2});
    const autreFiche=validerDeclarationTerrain(ficheSynthetique({cle:autreCle,fichier:{nom:autreNom,format:"GeoTIFF"}}));
    assert.ok(autreFiche.ok);
    const autreTerrain=await publierTemoin(autreFiche.declaration,600);
    const calculs=[];
    // Le client de préparation reste réservé. Aucun autre client ne doit
    // être retenu par le routeur au moment où le calcul débute.
    channel("geodata.diagramme.calcul-cog").subscribe(({versionId})=>{
      calculs.push([versionId,pool.totalCount-pool.idleCount]);
    });
    await db.query(`INSERT INTO geodata_zones(id,espace_id,nature,nom,provenance,geom)
      VALUES ($1,$2,'zone','T03 terrain','dessin',ST_Transform(ST_MakeEnvelope($3,$4,$5,$6,2056),4326))`,
      [zoneT,espace,x+4,y-16,x+16,y-4]);
    const chemin="/terrains?zoneId="+zoneT+"&revisionZone=1";
    const jeux=await appel(chemin);
    assert.ok(jeux.jeux?.some(t=>t.versionId===autreTerrain),JSON.stringify(jeux));
    assert.deepEqual(calculs,[]);
    const j=jeux.jeux?.find(t=>t.versionId===terrain);
    assert.ok(j,JSON.stringify(jeux));
    assert.equal(j.etiquette,ETIQUETTE_TEST);
    const topo={...feuille,gabarit:"topographie",terrain:{versionId:terrain,equidistance:j.equidistance}};
    const demande={...plan,zoneId:zoneT,feuille:topo};
    const brouillon=await appel("",demande);
    assert.equal(brouillon.status,200,JSON.stringify(brouillon));
    const ref="/"+brouillon.id;
    assert.deepEqual((await appel(ref+"/publier",{attendue:1})).feuille,topo);
    assert.deepEqual((await appel(ref+"/2")).feuille,topo);
    const {rows:[centre]}=await db.query("SELECT ST_X(ST_Centroid(geom)) AS lon,ST_Y(ST_Centroid(geom)) AS lat FROM geodata_zones WHERE id=$1",[zoneT]);
    function tuile(z){
      const n=2**z,lat=centre.lat*Math.PI/180;
      return [z,Math.floor((centre.lon+180)/360*n),Math.floor((1-Math.asinh(Math.tan(lat))/Math.PI)*n/2)].join("/");
    }
    const service="http://127.0.0.1:"+serveur.address().port+"/terrain/";
    const altitude=await fetch(service+"tuiles/"+terrain+"/altitude/"+tuile(20)+".png");
    assert.equal(altitude.status,200);
    const {PNG}=await import("pngjs");
    const image=PNG.sync.read(Buffer.from(await altitude.arrayBuffer()));
    assert.ok(image.data.some((octet,i)=>i%4===3&&octet>0));
    const courbes=await fetch(service+"courbes/"+terrain+"/"+tuile(16)+".pbf?equidistance="+j.equidistance);
    assert.equal(courbes.status,200);
    assert.ok((await courbes.arrayBuffer()).byteLength>0);
    const double=await appel("",demande);
    assert.equal(double.status,200);
    const cleCog=(await sourcePubliee(db,terrain)).altitude;
    const cog=stockage.chemin(cleCog);
    assert.deepEqual(calculs,[[terrain,1]]);
    const original=await readFile(cog);
    const date=new Date(Math.floor(Date.now()/1000)*1000-10000);
    await utimes(cog,date,date);
    assert.deepEqual((await appel(ref+"/2")).feuille,topo);
    assert.deepEqual(calculs,[[terrain,1],[terrain,1]]);
    const avant=await stat(cog,{bigint:true});
    const degrade=Buffer.from(original);
    degrade[degrade.length-1]^=1;
    await writeFile(cog,degrade);
    await utimes(cog,date,date);
    const apres=await stat(cog,{bigint:true});
    assert.equal(apres.size,avant.size);
    assert.equal(apres.mtimeNs,avant.mtimeNs);
    assert.notEqual(apres.ctimeNs,avant.ctimeNs);
    assert.equal((await appel(ref+"/2")).motif,"empreinte");
    assert.equal((await appel("/"+double.id+"/publier",{attendue:1})).motif,"empreinte");
    assert.ok(!(await appel(chemin)).jeux.some(t=>t.versionId===terrain));
    assert.deepEqual(calculs,[[terrain,1],[terrain,1],[terrain,1]]);
    await writeFile(cog,original);
    await rename(cog,cog+".absent");
    assert.ok(!(await appel(chemin)).jeux.some(t=>t.versionId===terrain));
    assert.equal((await appel(ref+"/2")).status,422);
    const aCorriger={...demande,precedent:{id:double.id,revision:1}};
    assert.equal((await appel("",aCorriger)).motif,"terrain");
    const situation={...aCorriger,feuille};
    assert.equal((await appel("",situation,true)).status,404);
    const corrige=await appel("",situation);
    assert.equal(corrige.id,double.id);
    assert.equal(corrige.revision,2);
    assert.deepEqual((await appel("/"+double.id+"/2")).feuille,feuille);
    assert.equal((await appel("",situation)).error,"conflit");
    assert.equal((await appel("/"+double.id+"/1")).status,422);
    // Restauration partielle. Le premier bloc se lit encore, le centre est perdu.
    execFileSync("gdal_translate",["-q","-of","COG","-co","BLOCKSIZE=128","-co","COMPRESS=DEFLATE",
      "-outsize","400","400",cog+".absent",cog]);
    // Caler la longueur du témoin sur celle de la contre-épreuve (remplissage hors blocs).
    const taille=12026;
    const utile=(await stat(cog)).size;
    assert.ok(utile<=taille,String(utile));
    await truncate(cog,taille);
    const {empreinte}=await empreinteFichier(cog);
    const {controlerCog}=await import("./cog-diagramme.ts");
    // Simuler une référence modifiée entre la lecture hors verrou et la reprise.
    // La seconde transaction ne doit pas accepter une autre version, même
    // si elle désigne le même COG avec le même SHA-256.
    const refCog={id:terrain,cle_stockage:cleCog,taille:String(taille),empreinte};
    const changement=await transactionDiagramme({espaceId:espace,auteur:a},(_,p)=>
      controlerCog(stockage,p.cog ? {...refCog,id:autreTerrain} : refCog,false,p.cog));
    assert.equal(changement,"empreinte");
    await utimes(cog,date,date);
    const autreHash=await transactionDiagramme({espaceId:espace,auteur:a},(_,p)=>
      controlerCog(stockage,p.cog ? {...refCog,empreinte:"0".repeat(64)} : refCog,false,p.cog));
    assert.equal(autreHash,"empreinte");
    const verifier=hash=>transactionDiagramme({espaceId:espace,auteur:a},(_,p)=>
      controlerCog(stockage,{id:terrain,cle_stockage:cleCog,taille:String(taille),empreinte:hash},false,p.cog))
      .catch(e=>{if(e.motif==="empreinte")return e.motif;throw e;});
    assert.equal(await verifier(empreinte),true);
    assert.equal(await verifier(null),"empreinte");
    assert.equal(await verifier("0".repeat(64)),"empreinte");
    const complet=await fromFile(cog);
    try {
      const raster=await complet.getImage();
      const dir=raster.getFileDirectory();
      assert.equal(Math.ceil(raster.getWidth()/raster.getTileWidth())*Math.ceil(raster.getHeight()/raster.getTileHeight()),16);
      const fin=Number(await dir.loadValueIndexed("TileOffsets",0))+Number(await dir.loadValueIndexed("TileByteCounts",0));
      assert.ok(fin<Number(await dir.loadValueIndexed("TileOffsets",5)) && fin!==(await stat(cog+".absent")).size);
      const centre=Number(await dir.loadValueIndexed("TileOffsets",5));
      const intact=await readFile(cog);
      const corrompu=Buffer.from(intact);
      corrompu[centre]^=255;
      await writeFile(cog,corrompu);
      assert.equal((await stat(cog)).size,taille);
      const altere=await fromFile(cog);
      try {
        const image=await altere.getImage();
        assert.equal((await image.readRasters({window:[0,0,1,1]}))[0].length,1);
        await assert.rejects(image.readRasters({window:[200,200,201,201]}));
      } finally {await altere.close();}
      assert.equal(await verifier(empreinte),"empreinte");
      await writeFile(cog,intact);
      await truncate(cog,fin);
    } finally { await complet.close(); }
    const partiel=await fromFile(cog);
    try {
      const raster=await partiel.getImage();
      assert.equal((await raster.readRasters({window:[0,0,1,1]}))[0].length,1);
      await assert.rejects(raster.readRasters({window:[200,200,201,201]}));
    } finally { await partiel.close(); }
    assert.ok(!(await appel(chemin)).jeux.some(t=>t.versionId===terrain));
    assert.equal((await appel(ref+"/2")).status,422);
    assert.equal((await appel("",demande)).status,422);
    assert.equal((await appel("/"+double.id+"/publier",{attendue:1})).status,409);
    assert.equal((await db.query("SELECT id FROM geodata_diagrammes WHERE id=$1",[double.id])).rowCount,2);
    await rename(cog+".absent",cog);
    assert.deepEqual((await appel(ref+"/2")).feuille,topo);
    await db.query("UPDATE geodata_terrain_versions SET etat='retire',etat_le=now() WHERE id=$1",[terrain]);
    assert.equal((await appel(ref+"/2")).status,422);
    assert.equal((await appel(ref+"/2",undefined,true)).status,404);
    console.log("T07 OK : Superposition, pôle, terrain T03 synthétique, COG manquant et tronqué 16 blocs, restauration et retrait");
  } finally {db.release();}
} finally {
  serveur.close(); await pool.end(); await rm(racine,{recursive:true,force:true});
}
