import assert from "node:assert/strict";
import test from "node:test";
import { essayerConnecteur } from "./essayer-connecteur.mjs";

const sources = [{ id: "GL-FICTIF", jeu_ou_service: "Jeu fictif" }];
const base = { sources, id: "GL-FICTIF", adresse: "https://exemple.test/index.txt", maintenant: () => new Date("2026-01-02T03:04:05Z") };

test("une source joignable donne un résultat daté, borné, sans rien qualifier", async () => {
  let demande;
  const r = await essayerConnecteur({ ...base, requete: async (_, o) => { demande = o; return new Response("x".repeat(5000), { status: 200, headers: { "content-type": "text/plain" } }); } });
  assert.equal(demande.headers.Range, "bytes=0-1023");
  assert.equal(demande.redirect, "manual");
  assert.deepEqual([r.resultat, r.essayeLe, r.statutHttp, r.octetsLus, r.type], ["joignable", "2026-01-02T03:04:05.000Z", 200, 1024, "text/plain"]);
  assert.deepEqual(r.nonEvalue, ["licence", "couverture", "qualite"]);
});

test("refus, réponse vide et panne sont dits, jamais présentés comme joignables", async () => {
  const jouer = (requete) => essayerConnecteur({ ...base, requete });
  assert.equal((await jouer(async () => new Response("non", { status: 403 }))).resultat, "refuse");
  assert.equal((await jouer(async () => new Response("", { status: 200 }))).resultat, "refuse");
  assert.equal((await jouer(async () => new Response("x", { status: 302 }))).resultat, "refuse");
  const panne = await jouer(async () => { throw Object.assign(new TypeError("échec"), { cause: { code: "ENOTFOUND" } }); });
  assert.deepEqual([panne.resultat, panne.motif, panne.essayeLe], ["injoignable", "ENOTFOUND", "2026-01-02T03:04:05.000Z"]);
});

test("source hors registre, adresse non https ou avec une clé : refusées avant tout appel", async () => {
  const requete = async () => assert.fail("aucun appel attendu");
  await assert.rejects(essayerConnecteur({ ...base, requete, id: "ABSENTE" }), /absente du registre/);
  for (const adresse of ["http://exemple.test/", "https://a:b@exemple.test/", "https://exemple.test/?key=x"]) {
    await assert.rejects(essayerConnecteur({ ...base, requete, adresse }), /https attendue/);
  }
});
