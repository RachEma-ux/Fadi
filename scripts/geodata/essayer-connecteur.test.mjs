import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import test from "node:test";
import { essayerConnecteur } from "./essayer-connecteur.mjs";
import { preparerTransport, proxyDemande, requeteVerifiee } from "./transport-essai.mjs";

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

const publique = async () => [
  { address: "2001:4860::8888", family: 6 },
  { address: "203.0.113.7", family: 4 },
];

function transportSimule(pair) {
  const socket = new EventEmitter();
  socket.remoteAddress = pair;
  const req = new EventEmitter();
  const capture = { envois: 0 };
  const demander = (url, options, recevoir) => {
    Object.assign(capture, { url, options });
    req.end = () => {
      capture.envois++;
      recevoir(Object.assign(Readable.from([Buffer.from("ok")]), {
        statusCode: 206,
        headers: { "content-type": "text/plain" },
      }));
    };
    req.destroy = (erreur) => { req.emit("error", erreur); };
    return req;
  };
  return { demander, req, socket, capture };
}

test("le transport garde l'URL et n'émet qu'après vérification du pair TLS", async () => {
  const { demander, req, socket, capture } = transportSimule("::ffff:cb00:7107");
  let resolutions = 0;
  const lire = await preparerTransport(base.adresse, { demander, resoudre: async (nom) => {
    assert.equal(nom, "exemple.test");
    resolutions++;
    return publique();
  } });
  const enCours = lire(base.adresse, { headers: { Range: "bytes=0-1023" } });
  assert.equal(capture.url.href, base.adresse);
  assert.equal(capture.options.agent, false);
  assert.equal(capture.options.rejectUnauthorized, true);
  assert.equal(capture.options.headers.Range, "bytes=0-1023");
  capture.options.lookup("exemple.test", { all: true }, (erreur, ip) => {
    assert.ifError(erreur);
    assert.deepEqual(ip, [{ address: "2001:4860::8888", family: 6 }, { address: "203.0.113.7", family: 4 }]);
  });
  req.emit("socket", socket);
  assert.equal(capture.envois, 0);
  socket.emit("secureConnect");
  const reponse = await enCours;
  assert.equal(capture.envois, 1);
  assert.equal(resolutions, 1);
  assert.equal(reponse.status, 206);
  assert.equal(reponse.headers.get("content-type"), "text/plain");
  await reponse.body.cancel();
});

test("un pair hors de la liste validée interrompt la lecture avant l'envoi", async () => {
  const { demander, req, socket, capture } = transportSimule("203.0.113.8");
  const lire = await preparerTransport(base.adresse, { demander, resoudre: publique });
  const enCours = lire(base.adresse, { headers: {} });
  req.emit("socket", socket);
  socket.emit("secureConnect");
  await assert.rejects(enCours, { code: "DESTINATION_PAIR_DIFFERENT" });
  assert.equal(capture.envois, 0);
});

test("le connecteur produit un résultat non vérifié si la résolution ne donne aucune adresse vérifiable", async () => {
  const demander = () => assert.fail("aucun transport");
  for (const resoudre of [
    async () => { throw Error("résolution indisponible"); },
    async () => [],
    async () => [{ address: "pas-une-ip", family: 4 }],
  ]) {
    const requete = (adresse, options) => requeteVerifiee(adresse, { ...options, resoudre, demander });
    const resultat = await essayerConnecteur({ ...base, requete });
    assert.equal(resultat.resultat, "non-verifiee");
    assert.match(resultat.motif, /Adresse non résolue/);
  }
});

test("une résolution arrivée après l'échéance ne prépare aucune lecture", async () => {
  const controle = new AbortController();
  let terminer;
  const preparation = preparerTransport(base.adresse, {
    signal: controle.signal,
    resoudre: () => new Promise((resolve) => { terminer = resolve; }),
    demander: () => assert.fail("aucun transport"),
  });
  await Promise.resolve();
  controle.abort();
  await assert.rejects(preparation, { code: "DESTINATION_NON_RESOLUE" });
  terminer(await publique());
});

test("un proxy demandé ne permet pas de vérifier la destination finale", async () => {
  assert.equal(proxyDemande({ HTTPS_PROXY: "http://proxy.exemple.test", NODE_USE_ENV_PROXY: "1" }, []), true);
  assert.equal(proxyDemande({ HTTPS_PROXY: "http://proxy.exemple.test" }, []), false);
  await assert.rejects(preparerTransport(base.adresse, { proxy: true, resoudre: () => assert.fail("aucune résolution") }), { code: "DESTINATION_PROXY" });
});
