/** Éprouver le transfert de référence GeoData par l'entrée IF-001 existante, sur API et DB locales. */
import assert from "node:assert/strict";
import { request, type APIResponse } from "playwright";
import { qualifierAnalysePourEtude } from "../../../packages/geodata-model/src/reference-analyse-etude.ts";
import { COMPOSITION_INITIALE } from "@parcours/geodata-model";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const base = new URL(process.env.BASE_URL ?? "");
assert.ok(base.protocol === "http:" && base.hostname === "127.0.0.1" && base.port, "base jetable et serveur local requis");
const r=await request.newContext(), gd=base.origin+"/geodata/api", headers={origin:base.origin};
const lire=async(res:APIResponse,code:number)=>{assert.equal(res.status(),code,await res.text());return res.json()};
const n=Date.now();
try {
  assert.equal((await inscrireAvecContexte(r,base.origin,{email:`gde08-studio-${n}@example.com`,password:"gde08-studio-demo-123"})).status,201);
  const projet=await lire(await r.post(base.origin+"/projects",{headers,data:{code:`GD.${n}`,name:"Projet synthétique de recette GeoData"}}),201);
  const studio=`${base.origin}/projects/${projet.id}/studio/studies`;
  const avant=await lire(await r.get(studio),200);
  assert.ok(Array.isArray(avant.studies));
  const geometrie={type:"Polygon",coordinates:[[[-7.5,32],[-7.48,32],[-7.48,32.02],[-7.5,32.02],[-7.5,32]]]};
  const z=await lire(await r.post(gd+"/zones",{headers,data:{nom:"Zone synthétique",nature:"zone",geometrie}}),201);
  const imp=await lire(await r.post(gd+"/imports",{headers,data:{requestId:`studio-${n}`,nomFichier:"etude.geojson",contenu:JSON.stringify({type:"FeatureCollection",features:[{type:"Feature",properties:{nom:"Unité témoin"},geometry:geometrie}]})}}),201);
  const conf=await lire(await r.post(gd+"/imports/"+imp.id+"/confirmer",{headers,data:{titre:"Source synthétique"}}),201);
  const source=await lire(await r.get(gd+"/couches/"+conf.coucheId),200);
  const carte=await lire(await r.post(gd+"/cartes",{headers,data:{nom:"Carte synthétique de recette",composition:{...COMPOSITION_INITIALE,couches:[{coucheId:source.id,versionId:source.version.id,visible:true,opacite:1,filtre:null,style:{mode:"simple",couleur:"#123456"}}]}}}),201);
  const analyse=await lire(await r.post(gd+"/analyses",{headers,data:{zoneId:z.id,coucheId:source.id}}),201);
  assert.equal(analyse.versionId,carte.composition.couches[0].versionId);
  assert.equal(analyse.zoneRevision,z.revision);
  assert.equal((await lire(await r.get(gd+"/analyses/"+analyse.id),200)).aRecalculer,false);
  const selection={carte,zone:z,analyse,couche:source,audience:"personnelle",contexte:"recette"} as const;
  const qualifiee=qualifierAnalysePourEtude(selection);
  assert.deepEqual(qualifiee,{ok:true,reference:{analyseId:analyse.id,zone:{id:z.id,revision:z.revision},
    carte:{id:carte.id,revision:carte.revision},couche:{id:source.id,versionId:source.version.id,empreinte:source.version.empreinte},
    methode:{id:"geodata-analyse-superficie",version:"2"}}});
  assert.deepEqual(qualifierAnalysePourEtude({...selection,audience:"partagee"}),{ok:false,motif:"droits"});
  assert.deepEqual(qualifierAnalysePourEtude({...selection,contexte:"site-confirme",couche:{...source,version:{...source.version,synthetique:true}}}),{ok:false,motif:"qualification"});
  assert.deepEqual(qualifierAnalysePourEtude({...selection,carte:{...carte,disponibilite:{[source.id]:{etat:"retiree"}}}}),{ok:false,motif:"version-indisponible"});
  assert.deepEqual(qualifierAnalysePourEtude({...selection,analyse:{...analyse,versionMethode:"1"}}),{ok:false,motif:"qualification"});
  assert.deepEqual(qualifierAnalysePourEtude({...selection,analyse:{...analyse,versionId:"autre-version"}}),{ok:false,motif:"selection-modifiee"});
  assert.deepEqual(qualifierAnalysePourEtude({...selection,zone:{...z,revision:z.revision+1}}),{ok:false,motif:"selection-modifiee"});
  assert.deepEqual(qualifierAnalysePourEtude({...selection,carte:{...carte,composition:{...carte.composition,
    couches:[{...carte.composition.couches[0],visible:false}]}}}),{ok:false,motif:"selection-modifiee"});
  const carteRestylee={...carte,revision:carte.revision+1,composition:{...carte.composition,
    couches:[{...carte.composition.couches[0],style:{mode:"simple",couleur:"#ABCDEF"}}]}};
  const restylee=qualifierAnalysePourEtude({...selection,carte:carteRestylee});
  assert.ok(qualifiee.ok && restylee.ok);
  assert.deepEqual({ ...restylee.reference, carte:qualifiee.reference.carte },qualifiee.reference);
  console.log("Projection de provenance native : 8 contrôles de qualification et invariance de l'analyse au changement de style.");
  const refus=await lire(await r.post(studio,{headers,data:{name:"Tentative normale d'attachement d'étude GeoData",contexte:{
    version:"studio-contexte-etude/1",site:{parcelles:[]},sources:[{type:"analyse-geodata",id:analyse.id}]
  }}}),400);
  assert.equal(refus.error,"invalid_input");
  assert.deepEqual((await lire(await r.get(studio),200)).studies,avant.studies);
  const native=await lire(await r.post(studio,{headers,data:{name:"Contrôle : étude IF-001 native",contexte:{version:"studio-contexte-etude/1",site:{parcelles:[]},sources:[]}}}),201);
  assert.equal(native.contexte.version,"studio-contexte-etude/1");
  assert.equal((await lire(await r.get(studio),200)).studies.length,avant.studies.length+1);
  console.log("GeoData zone/carte/couche/analyse réelles ; même version et révision. IF-001 valide : 201 ; source analyse-geodata non admise : 400 ; aucune étude partielle.");
} finally { await r.dispose(); }
