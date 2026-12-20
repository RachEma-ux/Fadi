/** SVG GDE : verdict serveur natif sur API locale et base jetable certifiée par l'adresse du banc. */
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { request, type APIResponse } from "playwright";
import pg from "pg";
import { COMPOSITION_INITIALE, DROITS_IMPORT_PERSONNEL } from "@parcours/geodata-model";
import { ecrireVersion } from "../../api/src/lib/geodata/versions.ts";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const base=new URL(process.env.BASE_URL??""), baseSql=new URL(process.env.DATABASE_URL??"");
assert.equal(base.protocol,"http:");assert.equal(base.hostname,"127.0.0.1");
assert.equal(baseSql.hostname,"127.0.0.1");assert.equal(baseSql.pathname,"/fadi_gde15_svg");
const owner=await request.newContext(), autre=await request.newContext(), api=base.origin+"/geodata/api";
const headers={origin:base.origin};
const lire=async(r:APIResponse,code:number)=>{assert.equal(r.status(),code,(await r.text()).slice(0,350));return r.json()};
const t=Date.now(), db=new pg.Pool({connectionString:baseSql.href});
const geo={type:"Polygon" as const,coordinates:[[[-7.5,32],[-7.49,32],[-7.49,32.01],[-7.5,32.01],[-7.5,32]]]};
async function publier(suffixe:string,autorise:boolean){
  const c=await db.connect(), cle=`test-svg-${t}-${suffixe}`;
  try{
    await c.query("BEGIN");
    const v=await ecrireVersion(c,{source:{cle,titre:"Source synthétique",producteur:"Recette",theme:"test",couverture:"Fictive",description:"SVG"},
      espaceId:null,version:{libelle:"v1",empreinte:createHash("sha256").update(cle).digest("hex"),fichierNom:"svg-fixture.geojson",fichierTaille:1,
        urlSource:null,recupereLe:null,periode:null,licence:"Licence témoin",attribution:"Attribution témoin & Co",droits:{...DROITS_IMPORT_PERSONNEL,export:autorise?"autorise":"refuse"},
        crsSource:"CRS84",precision:null,transformations:[],controles:{ok:true},synthetique:true},
      couche:{titre:"Contour témoin",description:"",niveau:"TEST",champCode:"code",champNom:null,proprietesExposees:["code"],styleDefaut:{mode:"simple",couleur:"#123456"}},
      objets:[{geometrie:geo,proprietes:{code:"site-test"}}],indicateurs:[],superficie:false,preparePar:null});
    await c.query("UPDATE geodata_versions SET etat='publiee',publiee_le=NOW() WHERE id=$1",[v.versionId]);
    await c.query("COMMIT");
    return v;
  }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
}
try{
  for(const [i,ctx] of [owner,autre].entries())
    assert.equal((await inscrireAvecContexte(ctx,base.origin,{email:`gde-svg-${t}-${i}@example.com`,password:randomBytes(18).toString("hex")})).status,201);
  const [ok,nok]=await Promise.all([publier("admis",true),publier("refuse",false)]);
  const zone=await lire(await owner.post(api+"/zones",{headers,data:{nom:"Zone A & B",nature:"zone",geometrie:geo}}),201);
  const composition=(v:typeof ok,fond="neutre")=>({...COMPOSITION_INITIALE,fond,couches:[{
    coucheId:v.coucheId,versionId:v.versionId,visible:true,opacite:1,filtre:null,style:{mode:"simple",couleur:"#123456"}}]});
  const carte=(v:typeof ok,fond?:string)=>owner.post(api+"/cartes",{headers,data:{nom:"Carte SVG",composition:composition(v,fond)}}).then(r=>lire(r,201));
  const a=await carte(ok), b=await carte(nok), f=await carte(ok,"navigateur:mapbox:streets");
  const demande=(c:typeof a,v:typeof ok)=>({carteId:c.id,revisionAttendue:c.revision,
    planSvg:{zoneId:zone.id,revision:zone.revision,cadre:"cercle",coucheId:v.coucheId,objetCode:"site-test"}});
  const post=async(data:unknown,status=201,ctx=owner)=>lire(await ctx.post(api+"/exports",{headers,data}),status);
  const permis=await post(demande(a,ok));
  assert.equal(permis.etat,"autorise");
  assert.equal(permis.planSvg.mediaType,"image/svg+xml");
  assert.ok(permis.planSvg.contenu.startsWith("<svg"));
  assert.ok(permis.planSvg.contenu.includes("Attribution témoin &amp; Co"));
  assert.ok(permis.planSvg.contenu.includes(`data-version="${ok.versionId}"`));
  assert.equal((await owner.get(base.origin+permis.fiche)).status(),200);
  for(const [c,v] of [[b,nok],[f,ok]]){
    const refus=await post(demande(c,v));
    assert.equal(refus.etat,"refuse");assert.equal(refus.planSvg,null);assert.equal(refus.fiche,null);
    assert.ok(refus.refus.length);
  }
  const d=demande(a,ok);
  const revision=await post({...d,planSvg:{...d.planSvg,revision:zone.revision+1}});
  assert.equal(revision.planSvg,null);assert.equal(revision.etat,"refuse");
  const discordance=await post({...d,planSvg:{...d.planSvg,objetCode:"autre-contour"}});
  assert.equal(discordance.planSvg,null);assert.equal(discordance.etat,"refuse");
  const analyseJointe=await post({...d,analyseIds:["autre"]},400);
  assert.equal(analyseJointe.error,"plan_svg_analyses");
  await post(d,404,autre);
  // Transition normale du registre sur le témoin local ; ne pas désactiver les protections d'immuabilité.
  await db.query("UPDATE geodata_versions SET etat='retiree',retiree_le=NOW(),motif_retrait='Témoin retiré' WHERE id=$1",[ok.versionId]);
  const retire=await post(d);
  assert.equal(retire.etat,"refuse");assert.equal(retire.planSvg,null);
  console.log("SVG serveur : rendu autorisé avec empreinte de provenance ; aucun SVG si droit refusé, fond fournisseur, version retirée, zone/révision ou objet discordant ; tiers refusé et aucune analyse jointe.");
} finally { await Promise.all([owner.dispose(),autre.dispose(),db.end()]); }
