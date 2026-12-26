/** GeoData : la part hors couverture d'une analyse ne compte qu'une fois deux surfaces superposées (lot 08, Dot). Base jetable, courriel lu dans MAILPIT_URL ou API_LOG : hors préproduction. */
import assert from "node:assert/strict";
import { request } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
const base = new URL(process.env.BASE_URL ?? "");
assert.ok(base.protocol === "http:" && ["127.0.0.1", "localhost"].includes(base.hostname) && base.port,
  "recette de données synthétiques : API locale et base jetable uniquement");
const api = base.origin + "/geodata/api", headers = { origin: base.origin };
const r = await request.newContext();
const lire = async (reponse, statut) => {
  assert.equal(reponse.status(), statut, await reponse.text());
  return reponse.json();
};
const poly = (x, y, l, h) =>
  ({ type: "Polygon", coordinates: [[[x,y],[x+l,y],[x+l,y+h],[x,y+h],[x,y]]] });
const run = Date.now();
try {
  assert.equal((await inscrireAvecContexte(r,base.origin,{ email: `analyse-couverture-${run}@example.com`, password:"gd-recette-locale-123" })).status,201);
  const z = await lire(await r.post(api+"/zones",{ headers,data:{ nom:"Zone de test", nature:"zone", geometrie:poly(-7.5,32,.02,.02) } }),201);
  const importer = async (id, geometries) => {
    const payload={type:"FeatureCollection",features:geometries.map((geometry,i)=>({type:"Feature",geometry,properties:{code:String(i+1),nom:`Unité ${i+1}`}}))};
    const imp=await lire(await r.post(api+"/imports",{headers,data:{requestId:`gde08-${run}-${id}`,nomFichier:`${id}.geojson`,contenu:JSON.stringify(payload)}}),201);
    assert.equal(imp.etat,"valide");
    return (await lire(await r.post(api+"/imports/"+imp.id+"/confirmer",{headers,data:{titre:`Témoin ${id}`}}),201)).coucheId;
  };
  const analyser = (coucheId, zoneId = z.id) => r.post(api+"/analyses",{headers,data:{zoneId,coucheId}}).then(reponse=>lire(reponse,201));
  const a=await analyser(await importer("chevauchement",[poly(-7.5,32,.01,.02),poly(-7.5,32,.01,.02)]));
  const ratio=a.resultat.aireHorsCouvertureM2/a.resultat.aireZoneM2;
  console.log("Double recouvrement de la moitié — méthode",a.versionMethode,"part hors couverture",ratio);
  assert.ok(Math.abs(ratio-.5)<.0001,`la couverture attendue est de 50 %, obtenu hors couverture ${ratio}`);
  assert.equal(a.versionMethode,"2");
  assert.ok(Math.abs(a.resultat.aireSuperposeeM2/a.resultat.aireZoneM2-.5)<.0001,"la surface superposée est dite");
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
  // Jonctions en T : une unité en bas, plusieurs en haut. Le pavage exact ne laisse ni trou ni recouvrement ; un vrai
  // trou et un vrai recouvrement d'environ un mètre de large sont, eux, toujours comptés.
  for (const [cote,n] of [[.01,4],[.1,20]]) {
    const pas=cote/n, arrondi=v=>+v.toFixed(7), biais=.3;
    for (const incline of [false,true]) {
      const point=(x,y)=>incline?[-7.6+x-biais*y,33.5+y+biais*x]:[arrondi(-7.6+x),arrondi(33.5+y)];
      const boite=(x0,y0,x1,y1)=>({type:"Polygon",coordinates:[[point(x0,y0),point(x1,y0),point(x1,y1),point(x0,y1),point(x0,y0)]]});
      const {id:zoneId}=await lire(await r.post(api+"/zones",{headers,data:{nom:`Pavage ${cote}`,nature:"zone",geometrie:boite(0,0,cote,cote)}}),201);
      const pavage=(ecart)=>[boite(0,0,cote,cote/2),...Array.from({length:n},(_,i)=>boite(i*pas+(i===n-1?ecart:0),cote/2,(i+1)*pas,cote))];
      const mesurer=async(nom,ecart)=>(await analyser(await importer(`${nom}${incline?"-i":""}-${n}`,pavage(ecart)),zoneId)).resultat;
      const exact=await mesurer("pavage",0), trou=await mesurer("trou",1e-5), double=await mesurer("double",-1e-5);
      const attendu=exact.aireZoneM2*(1e-5/cote)/2, proche=v=>Math.abs(v/attendu-1)<.01;
      assert.deepEqual([exact.aireHorsCouvertureM2,exact.aireSuperposeeM2],[0,0],`pavage exact de ${cote}°, incliné ${incline}`);
      assert.ok(proche(trou.aireHorsCouvertureM2)&&trou.aireSuperposeeM2===0,`vrai trou : ${trou.aireHorsCouvertureM2} pour ${attendu} m²`);
      assert.ok(proche(double.aireSuperposeeM2)&&double.aireHorsCouvertureM2===0,`vrai recouvrement : ${double.aireSuperposeeM2} pour ${attendu} m²`);
    }
  }
  await lire(await r.put(api+"/zones/"+z.id,{headers,data:{revisionAttendue:z.revision,geometrie:poly(-7.6,32,.02,.02)}}),200);
  const apres=await lire(await r.get(api+"/analyses/"+a.id),200);
  assert.equal(apres.aRecalculer,true);
  assert.deepEqual(apres.resultat,a.resultat);
  assert.deepEqual(apres.geometrieEntree,z.geometrie);
  console.log("GeoData : recouvrement, pavages à jonctions en T de 1 et 10 km, couverture complète, vide, contact sans surface et provenance native figée vérifiés.");
} finally { await r.dispose(); }
