/** Recette transversale C2 sur une seule Planche et une base locale jetable. */
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {request} from "playwright";
import * as M from "@parcours/sandbox-planche-model";
import {inscrireAvecContexte} from "./lib-inscription.mjs";

const base=(process.env.BASE_URL??"").replace(/\/$/,"");
const url=new URL(base);
assert.equal(url.protocol,"http:");
assert.ok(["127.0.0.1","localhost","[::1]"].includes(url.hostname),"API locale de recette requise");
const client=await request.newContext(), autre=await request.newContext();
const headers={origin:base};
const racine=base+"/sandbox/planches/pc2cycle";
function ok<T extends {ok:boolean}>(r:T):Extract<T,{ok:true}> {
  assert.ok(r.ok,JSON.stringify(r)); return r as Extract<T,{ok:true}>;
}
async function sauvegarder(modele:M.Modele,versionBase:number) {
  const r=await client.put(racine,{headers,data:{nom:"Recette intégrée C2",modele,versionBase,operations:[]}});
  assert.ok(r.ok(),await r.text());return (await r.json()).version as number;
}
async function relire() {
  const r=await client.get(racine);assert.ok(r.ok(),await r.text());
  const modele=M.lireModelePlanche((await r.json()).modele);assert.ok(modele);return modele;
}
try {
  for(const [i,c] of [client,autre].entries()) {
    const r=await inscrireAvecContexte(c,base,{email:`cycle-c2-${i}-${Date.now()}@example.com`,password:randomBytes(18).toString("hex")});
    assert.equal(r.status,201);
  }
  const v=M.v3;
  const g={format:"fadi-gabarit/1",nom:"Agence témoin",source:"Recette",balises:[{nom:"A",couleur:"#224455"}],
    symboles:[{nom:"Trait",categorie:"detail-type",svg:'<svg viewBox="0 0 10 10"><line x1="0" y1="5" x2="10" y2="5"/></svg>',taille:10}]};
  const sol=M.ajouterRectangle(M.modeleVide(),v(0,0,0),v(4,0,0),v(0,3,0)).modele;
  const projet=M.modifierAnnotations(sol,a=>{
    a.reglages={...M.REGLAGES_DEFAUT,gabarit:{nom:"Agence témoin",source:"Recette",nomFichier:"cycle-c2.json",texte:JSON.stringify(g),scenesTypes:[]}};
  }).modele;
  const feuille=ok(M.creerFeuilleDepuisGabarit(projet,"pc2","Implantation",100));
  const id=feuille.id;
  const edition=(indice:string,version:number)=>client.post(racine+`/feuilles/${id}/editions`,
    {headers,data:{indice,version,tentative:`cycle-c2-${indice}-${version}`,organisation:null}});
  const info=(jeton:string)=>base+`/sandbox/planches/editions/${jeton}/pdf`;
  const a0=ok(M.modifierFeuille(feuille.modele,id,{indice:"A",cartouche:{projet:"Projet cycle C2",phase:"PC2",date:"2026-12-06"}}));
  const v0=await sauvegarder(a0.modele,0);
  const refuse=await edition("A",v0);
  assert.equal(refuse.status(),422,await refuse.text());
  assert.deepEqual(await refuse.json(),{error:"gabarit_incomplet"});
  const w=ok(M.ajouterFenetre(a0.modele,id,{scene:null,coupe:"aucune",echelle:100,x:40,y:40}));
  const d5=ok(M.poserSymbole(w.modele,id,{nom:"Trait",x:35,y:50,taille:10,rotation:0}));
  const d7a=ok(M.lierRoleDocumentaire(d5.modele,id,"implantation",w.id));
  const vA=await sauvegarder(d7a.modele,v0);
  const la=await relire(), fa=la.annotations!.feuilles![id]!;
  assert.equal(fa.cartouche.projet,"Projet cycle C2");
  assert.equal(fa.symboles?.[0]?.nom,"Trait");
  const ra=await edition("A",vA);assert.equal(ra.status(),201,await ra.text());const A=await ra.json();
  const pdfA=await (await client.get(info(A.jeton))).body();
  assert.equal(M.relirePdf(pdfA)?.pages.length,1);
  const amende=ok(M.preparerPermisModificatif(la,id,100));
  const comparatif=ok(M.lierRoleDocumentaire(amende.modele,id,"comparatif",w.id));
  const reserve=ok(M.creerReserve(comparatif.modele,{point:v(1,1,0),objet:null,aujourdhui:"2026-12-06",lot:"A",description:"Vérifier le seuil"}));
  const epingle=ok(M.modifierChantierFeuille(reserve.modele,id,{type:"lier",reserve:reserve.id,fenetre:w.id}));
  const sommet=Object.keys(sol.racine.sommets)[0]!;
  const remarque=ok(M.modifierChantierFeuille(epingle.modele,id,{type:"remarque",fenetre:w.id,sommet,texte:"Revue dans la même Planche"}));
  const pv=ok(M.modifierChantierFeuille(remarque.modele,id,{type:"pv",reserves:[reserve.id]}));
  const bb=ok(M.modifierFeuille(pv.modele,id,{indice:"B"}));
  const vB=await sauvegarder(bb.modele,vA);
  const lb=await relire(), fb=lb.annotations!.feuilles![id]!;
  assert.deepEqual(fb.cartouche,fa.cartouche);
  assert.equal(fb.symboles?.[0]?.id,fa.symboles?.[0]?.id);
  assert.equal(fb.chantier?.remarques[0]?.sommet,sommet);
  assert.deepEqual(fb.chantier?.pv,[reserve.id]);
  const rb=await edition("B",vB);assert.equal(rb.status(),201,await rb.text());const B=await rb.json();
  assert.equal(B.courant,A.courant);assert.notEqual(B.sha256,A.sha256);
  assert.equal(M.relirePdf(await (await client.get(info(B.jeton))).body())?.pages.length,2);
  assert.deepEqual(await (await client.get(info(A.jeton))).body(),pdfA);
  assert.equal((await autre.get(info(A.jeton))).status(),404);
  assert.equal((await autre.get(info(B.jeton))).status(),404);
  const env=await client.get(base+`/sandbox/planches/editions-courantes/${A.courant}`);
  assert.equal((await env.json()).jeton,B.jeton);
  const perdue=ok(M.supprimerReserve(lb,reserve.id));
  const cc=ok(M.modifierFeuille(perdue.modele,id,{indice:"C"}));
  const vC=await sauvegarder(cc.modele,vB);
  const rc=await edition("C",vC);assert.equal(rc.status(),422,await rc.text());
  assert.deepEqual(await rc.json(),{error:"pv_source_indisponible"});
  const encore=await client.get(base+`/sandbox/planches/editions-courantes/${A.courant}`);
  assert.equal((await encore.json()).jeton,B.jeton);
  console.log("C2 D5–D8 sur une même Planche : contrôle PC2, cartouche et symbole préservés, A une page immuable, B deux pages et courant, C rejeté sans changement du courant, second compte refusé.");
} finally {await Promise.all([client.dispose(),autre.dispose()]);}
