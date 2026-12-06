/** BASE_URL=http://127.0.0.1:3001 API_LOG=… node --import tsx apps/web/e2e/planche-chantier-feuille-http.mts
 * Recette HTTP : une seule base jetable, API locale, transport mail console. Pas de navigateur. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { request } from "playwright";
import * as M from "@parcours/sandbox-planche-model";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
const base=(process.env.BASE_URL??"").replace(/\/$/,"");
const cible=new URL(base);
assert.equal(cible.protocol,"http:");
assert.ok(["127.0.0.1","localhost","[::1]"].includes(cible.hostname),"Recette réservée à une API loopback jetable.");
const client=await request.newContext(), autre=await request.newContext();
const headers={origin:base};
const ok=<T extends {ok:boolean}>(r:T):Extract<T,{ok:true}>=>{assert.ok(r.ok,JSON.stringify(r));return r as any};
const racine=base+"/sandbox/planches/pd8";
try {
  for(const [i,c] of [client,autre].entries()){
    const r=await inscrireAvecContexte(c,base,{email:`d8-http-${i}-${Date.now()}@example.com`,password:randomBytes(18).toString("hex")});assert.equal(r.status,201);
  }
  const v=M.v3;
  const sol=M.ajouterRectangle(M.modeleVide(),v(0,0,0),v(4,0,0),v(0,3,0)).modele;
  const r=ok(M.creerReserve(sol,{point:v(1,1,0),objet:null,aujourdhui:"2026-12-06",lot:"A",description:"Prévoir le seuil",photo:"data:image/jpeg;base64,AAAB"}));
  const f=ok(M.creerFeuille(r.modele,{numero:"D8",nom:"PV"}));
  const w=ok(M.ajouterFenetre(f.modele,f.id,{scene:null,coupe:"aucune",echelle:100,x:40,y:30}));
  const e=ok(M.modifierChantierFeuille(w.modele,f.id,{type:"lier",reserve:r.id,fenetre:w.id}));
  const s=Object.keys(sol.racine.sommets)[0]!;
  const n=ok(M.modifierChantierFeuille(e.modele,f.id,{type:"remarque",fenetre:w.id,sommet:s,texte:"Remarque de revue suivie"}));
  const q=ok(M.modifierChantierFeuille(n.modele,f.id,{type:"pv",reserves:[r.id]}));
  const a=ok(M.modifierFeuille(q.modele,f.id,{indice:"A"}));
  const save=async(modele:M.Modele,versionBase:number)=>{
    const rep=await client.put(racine,{headers,data:{nom:"Recette D8",modele,versionBase,operations:[]}});
    assert.ok(rep.ok(),await rep.text());return (await rep.json()).version as number;
  };
  const issue=async(indice:string,version:number)=>client.post(racine+`/feuilles/${f.id}/editions`,{headers,data:{indice,version,tentative:"recette-d8-"+indice,organisation:null}});
  const vA=await save(a.modele,0);
  const relecture=M.lireModelePlanche((await (await client.get(racine)).json()).modele)!;
  assert.deepEqual(relecture.annotations!.feuilles![f.id]!.chantier?.pv,[r.id]);
  assert.equal(relecture.annotations!.feuilles![f.id]!.chantier?.remarques[0]?.sommet,s);
  const A0=await issue("A",vA);assert.equal(A0.status(),201,await A0.text()); const A=await A0.json();
  const pdf=(jeton:string)=>base+`/sandbox/planches/editions/${jeton}/pdf`;
  const octetsA=await (await client.get(pdf(A.jeton))).body();
  assert.equal(M.relirePdf(octetsA)?.pages.length,2);
  assert.equal((await autre.get(pdf(A.jeton))).status(),404);
  const levee=ok(M.leverReserve(a.modele,r.id,"2026-12-07"));
  const b=ok(M.modifierFeuille(levee.modele,f.id,{indice:"B"})); const vB=await save(b.modele,vA);
  const B0=await issue("B",vB);assert.equal(B0.status(),201,await B0.text()); const B=await B0.json();
  assert.notEqual(B.sha256,A.sha256);assert.equal(B.courant,A.courant);
  assert.deepEqual(await (await client.get(pdf(A.jeton))).body(),octetsA);
  const sans=ok(M.supprimerReserve(b.modele,r.id));
  const c=ok(M.modifierFeuille(sans.modele,f.id,{indice:"C"}));
  const vC=await save(c.modele,vB);
  const C=await issue("C",vC);
  assert.equal(C.status(),422,await C.text());
  assert.deepEqual(await C.json(),{error:"pv_source_indisponible"});
  console.log("D8 API/PostGIS réels : repère et remarque rechargés, PV A/B (2 pages) figés, A inchangé, autre compte 404, source PV retirée : 422.");
} finally {await client.dispose();await autre.dispose();}
