/** Recette HTTP F11.4 : API locale et base jetable seulement. */
import assert from "node:assert/strict";
import { request } from "playwright";
import * as M from "@parcours/sandbox-planche-model";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
const base = (process.env.BASE_URL ?? "").replace(/\/$/,"");
const url = new URL(base);
assert.equal(url.protocol,"http:");
assert.ok(["127.0.0.1","localhost","[::1]"].includes(url.hostname));
const client = await request.newContext(), autre = await request.newContext();
const href = base + "/sandbox/planches/pf114";
const headers = { origin:base };
async function enregistrer(modele:M.Modele,versionBase:number) {
  const rep = await client.put(href,{headers,data:{nom:"Métré classé de recette",modele,versionBase,operations:[]}});
  assert.ok(rep.ok(),await rep.text());
  return (await rep.json()).version as number;
}
async function relire() {
  const rep = await client.get(href);
  assert.ok(rep.ok(),await rep.text());
  const r = M.lireModelePlanche((await rep.json()).modele);
  assert.ok(r);
  return r;
}
try {
  for(const [i,c] of [client,autre].entries()){
    const r=await inscrireAvecContexte(c,base,{email:`f114-http-${i}-${Date.now()}@example.com`,password:"recette-f114-locale-123"});
    assert.equal(r.status,201);
  }
  const initial = M.executerScript('planche.grouper(planche.boite([0,0,0],2,3,1.25),"Bloc témoin");',M.modeleVide()).modele;
  const portee = {portee:{portee:"tout"}} as const;
  const id = M.inventaireMetreClasse(initial,portee).objets[0]!.cle;
  const config:M.ConfigurationMetreClasse = {
    categories:[{id:"a",lot:"L01",code:"B",libelle:"Béton",unite:"m³",couleur:"#a35533"},
      {id:"b",lot:"L01",code:"C",libelle:"Comptage",unite:"u",couleur:"#336399"}],
    regles:[{id:"rab",champ:"genre",valeur:"objet",categorie:"b"}],
    affectations:[{objet:id,categorie:"a"}],
  };
  const candidat = M.enregistrerMetreClasse(initial,config);
  assert.ok(candidat);
  const version=await enregistrer(candidat.modele,0);
  const premier=await relire();
  assert.deepEqual(M.configMetreClasse(premier),config);
  const t=M.tableauMetreClasse(premier,portee);
  assert.equal(t.lignes[0]!.categorie.id,"a");
  assert.equal(t.lignes[0]!.quantite,7.5);
  assert.match(M.csvMetreClasse(t) ?? "", /"m³";"7,5"/);
  const retire=M.enregistrerMetreClasse(premier,{...config,affectations:[]});
  assert.ok(retire);
  assert.ok(await enregistrer(retire.modele,version)>version);
  const deuxieme=await relire();
  assert.deepEqual(M.configMetreClasse(deuxieme).affectations,[]);
  const t2=M.tableauMetreClasse(deuxieme,portee);
  assert.equal(t2.lignes[0]!.categorie.id,"b");
  assert.equal(t2.lignes[0]!.quantite,1);
  assert.deepEqual(deuxieme.racine,premier.racine);
  assert.equal((await autre.get(href)).status(),404);
  console.log("F11.4 HTTP/PostGIS : enregistrement et relecture, priorité manuelle, retour à la règle, CSV 7,5, géométrie intacte et droits du second compte.");
} finally {
  await Promise.all([client.dispose(),autre.dispose()]);
}
