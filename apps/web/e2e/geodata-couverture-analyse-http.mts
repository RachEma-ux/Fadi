/** GeoData lot 08 : recette HTTP PostGIS, avec une base jetable et le transport e-mail console. */
import assert from "node:assert/strict";
import { request, type APIResponse } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
const base = new URL(process.env.BASE_URL ?? "");
assert.ok(base.protocol === "http:" && base.hostname === "127.0.0.1" && base.port,
  "recette de données synthétiques : API locale et base jetable uniquement");
const api = base.origin + "/geodata/api", headers = { origin: base.origin };
const r = await request.newContext();
const lire = async (reponse: APIResponse, statut: number) => {
  assert.equal(reponse.status(), statut, await reponse.text());
  return reponse.json();
};
const poly = (x: number, y: number, l: number, h: number) =>
  ({ type: "Polygon", coordinates: [[[x,y],[x+l,y],[x+l,y+h],[x,y+h],[x,y]]] });
const run = Date.now();
try {
  assert.equal((await inscrireAvecContexte(r,base.origin,{ email: `analyse-couverture-${run}@example.com`, password:"gd-recette-locale-123" })).status,201);
  const z = await lire(await r.post(api+"/zones",{ headers,data:{ nom:"Zone de test", nature:"zone", geometrie:poly(-7.5,32,.02,.02) } }),201);
  const importer = async (id: string, geometries: ReturnType<typeof poly>[]) => {
    const payload={type:"FeatureCollection",features:geometries.map((geometry,i)=>({type:"Feature",geometry,properties:{code:String(i+1),nom:`Unité ${i+1}`}}))};
    const imp=await lire(await r.post(api+"/imports",{headers,data:{requestId:`gde08-${run}-${id}`,nomFichier:`${id}.geojson`,contenu:JSON.stringify(payload)}}),201);
    assert.equal(imp.etat,"valide");
    return (await lire(await r.post(api+"/imports/"+imp.id+"/confirmer",{headers,data:{titre:`Témoin ${id}`}}),201)).coucheId as string;
  };
  const analyser = (coucheId: string) => r.post(api+"/analyses",{headers,data:{zoneId:z.id,coucheId}}).then(reponse=>lire(reponse,201));
  const a=await analyser(await importer("chevauchement",[poly(-7.5,32,.01,.02),poly(-7.5,32,.01,.02)]));
  const ratio=a.resultat.aireHorsCouvertureM2/a.resultat.aireZoneM2;
  console.log("Double recouvrement de la moitié — méthode",a.versionMethode,"part hors couverture",ratio);
  assert.ok(Math.abs(ratio-.5)<.0001,`la couverture attendue est de 50 %, obtenu hors couverture ${ratio}`);
  assert.equal(a.versionMethode,"2");
  assert.equal(a.resultat.unitesIntersectees,2);
  assert.equal(a.zoneRevision,z.revision);
  assert.ok(a.versionId && a.resultat.version.attribution && a.resultat.version.licence);
  const aucune=await analyser(await importer("aucune",[poly(-7.6,32,.01,.02)]));
  assert.equal(aucune.resultat.unitesIntersectees,0);
  assert.equal(aucune.resultat.aireHorsCouvertureM2,aucune.resultat.aireZoneM2);
  const pleine=await analyser(await importer("totale",[poly(-7.5,32,.01,.02),poly(-7.49,32,.01,.02)]));
  assert.ok(pleine.resultat.aireHorsCouvertureM2<1);
  const contact=await analyser(await importer("contact",[poly(-7.52,32,.02,.02)]));
  assert.equal(contact.resultat.aireHorsCouvertureM2,contact.resultat.aireZoneM2);
  await lire(await r.put(api+"/zones/"+z.id,{headers,data:{revisionAttendue:z.revision,geometrie:poly(-7.6,32,.02,.02)}}),200);
  const apres=await lire(await r.get(api+"/analyses/"+a.id),200);
  assert.equal(apres.aRecalculer,true);
  assert.deepEqual(apres.resultat,a.resultat);
  assert.deepEqual(apres.geometrieEntree,z.geometrie);
  console.log("GeoData : recouvrement, couverture complète, vide, contact sans surface et provenance native figée vérifiés.");
} finally { await r.dispose(); }
