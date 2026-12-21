// API réelle sur port local éphémère, identité injectée à la frontière auth.
// Base jetable migrée avec D3. Jamais de connexion implicite.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import express from "express";
import { COMPOSITION_INITIALE, DROITS_IMPORT_PERSONNEL } from "@parcours/geodata-model";
const url = new URL(process.env.DATABASE_URL);
assert.ok(process.env.FADI_RECETTE_JETABLE==="oui" && url.hostname==="127.0.0.1"
  && url.pathname==="/gde_l02_synthetique" && !url.search);
const { pool } = await import("../../db/client.ts");
const { diagrammesRouter } = await import("./diagrammes.ts");
const a=randomUUID(), b=randomUUID(), zoneId=randomUUID(), espace=randomUUID();
const serveur=express().use(express.json()).use((req,res,next)=>{
  req.user={ id:req.get("X-Temoin")==="b"?b:a }; next();
}).use(diagrammesRouter).listen(0,"127.0.0.1");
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
    VALUES ($1,$2,'T03','point',1)`,[coucheId,versionId]);
  await pool.query("INSERT INTO geodata_objets(couche_id,code,geom) VALUES ($1,'T03',ST_Point(0,0,4326))",[coucheId]);
  await pool.query("UPDATE geodata_versions SET etat='publiee',publiee_le=now() WHERE id=$1",[versionId]);
  const carte={...COMPOSITION_INITIALE,couches:[{coucheId,versionId,style:{mode:"categories"},visible:false,opacite:1,filtre:null}]};
  const saisie={zoneId,revisionZone:1,nom:"Témoin synthétique",mode:"cercle",carte,
    traces:["contour","sommets"].map(type=>({type,visible:true,opacite:1}))};
  assert.equal((await appel("",{...saisie,droits:{}})).status,400);
  assert.equal((await appel("",{...saisie,revisionZone:2})).status,404);
  assert.equal((await appel("",{...saisie,carte:{...carte,couches:[{...carte.couches[0],versionId:"version-inconnue"}]}})).status,404);
  assert.equal((await appel("",{...saisie,traces:[saisie.traces[0],saisie.traces[0]]})).status,400);
  assert.equal((await appel("",saisie,true)).status,404);
  const initial=await appel("",saisie);
  assert.equal(initial.status,200,JSON.stringify(initial));
  const id=initial.id;
  assert.equal((await appel("/"+id+"/1",undefined,true)).status,404);
  const modifier=mode=>appel("",{...saisie,mode,precedent:{id,revision:1}});
  const ecritures=await Promise.all([modifier("polygone"),modifier("rectangle")]);
  assert.deepEqual(ecritures.map(e=>e.status).sort(),[200,409]);
  assert.equal(ecritures.find(e=>e.status===409).revisionCourante,2);
  assert.equal((await appel("/"+id+"/1")).mode,"cercle");
  assert.equal((await appel("/"+id+"/publier",{attendue:1})).status,409);
  const publication=await appel("/"+id+"/publier",{attendue:2});
  assert.equal(publication.etat,"publie");
  assert.equal(publication.revision,3);
  assert.equal((await appel("",{...saisie,precedent:{id,revision:3}})).status,404);
  assert.equal((await appel("?zoneId="+zoneId)).revisions.length,3);
  const feuille={gabarit:"situation",version:"1",orientation:"portrait",legende:"dessous",terrain:null};
  const plan={...saisie,carte:{...carte,couches:[{...carte.couches[0],visible:true}]},feuille};
  assert.equal((await appel("",{...saisie,feuille})).status,404);
  assert.equal((await appel("",{...plan,feuille:{...feuille,gabarit:"superposition"}})).status,404);
  assert.equal((await appel("",{...plan,feuille:{...feuille,gabarit:"topographie",terrain:{versionId:"absente",equidistance:5}}})).status,404);
  assert.equal((await appel("?zoneId="+zoneId)).revisions.length,3);
  const page=await appel("",plan);
  assert.equal(page.status,200,JSON.stringify(page));
  assert.deepEqual((await appel("/"+page.id+"/1")).feuille,feuille);
  assert.deepEqual((await appel("/"+page.id+"/publier",{attendue:1})).feuille,feuille);
  const copie=await appel("",{...saisie,nom:"Copie"});
  assert.notEqual(copie.id,id);
  assert.equal(copie.revision,1);
  assert.equal((await appel("/"+id+"/3")).etat,"publie");
  await assert.rejects(pool.query("UPDATE geodata_diagrammes SET nom='X' WHERE id=$1",[id]),/immuable/);
  await assert.rejects(pool.query("DELETE FROM geodata_diagrammes WHERE id=$1",[id]),/immuable/);
  await pool.query("UPDATE geodata_versions SET etat='retiree',motif_retrait='T03' WHERE id=$1",[versionId]);
  assert.equal((await appel("/"+page.id+"/2")).status,404);
  const refuse=await appel("/"+id+"/3");
  assert.equal(refuse.status,404);
  assert.equal(refuse.carte,undefined);
  console.log("T03 OK : validation, espace, course 409, relecture, publication, immutabilité, retrait masqué");
} finally {
  serveur.close(); await pool.end();
}
