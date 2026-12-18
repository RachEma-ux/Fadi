import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { empriseServieVue, observerRelectureVue } from "./lib-geodata-p3-4.mjs";

const VUE_INITIALE = { zoom: "10.00", emprise: [-2, -2, 2, 2] };
const EMPRISE_ELARGIE = [-4, -3.997565, 4, 3.997565];

function reponse(emprise, { couche = "synthetique", methode = "GET", statut = 200 } = {}) {
  const requete = {
    url: () => `https://fadi.test/geodata/api/couches/${couche}/vue?bbox=${emprise.join(",")}`,
    method: () => methode,
    timing: () => assert.fail("L’attribution de la vue ne consulte pas l’heure de la requête."),
  };
  return { request: () => requete, status: () => statut };
}

function pageTemoin() {
  const page = new EventEmitter();
  const attente = Promise.withResolvers();
  let correspond = null;
  page.waitForResponse = (predicat) => {
    correspond = predicat;
    return attente.promise;
  };
  return {
    page,
    async recevoir(r, nouvelleRequete = true) {
      if (nouvelleRequete) page.emit("request", r.request());
      if (!await correspond(r)) return false;
      attente.resolve(r);
      return true;
    },
    terminerSansReponse() {
      attente.reject(Object.assign(new Error("Aucune réponse pour le zoom atteint"), { name: "TimeoutError" }));
    },
  };
}

test("une réponse de la vue cible arrivée avant le relevé du zoom reste attribuée", async () => {
  const temoin = pageTemoin();
  const zoomObserve = Promise.withResolvers();
  const observation = observerRelectureVue(temoin.page, "synthetique", VUE_INITIALE, () => zoomObserve.promise);
  const cible = reponse(EMPRISE_ELARGIE);
  const arriveeAvantObservation = temoin.recevoir(cible);

  zoomObserve.resolve("9.00");
  assert.equal(await arriveeAvantObservation, true);
  assert.equal(await observation, cible);
  assert.equal(temoin.page.listenerCount("request"), 0);
});

test("une ancienne requête, une emprise intermédiaire et les autres couches restent exclues", async () => {
  const temoin = pageTemoin();
  const observation = observerRelectureVue(temoin.page, "synthetique", VUE_INITIALE, async () => "9.00");
  const candidats = [
    [reponse(EMPRISE_ELARGIE), false],
    [reponse([-2, -2, 2, 2]), true],
    [reponse([-3, -3, 3, 3]), true],
    [reponse([-3.99, -3.99, 3.99, 3.99]), true],
    [reponse([-5, -3.997565, 3, 3.997565]), true],
    [reponse([-4, -2.001, 4, 80]), true],
    [reponse(EMPRISE_ELARGIE, { couche: "autre" }), true],
    [reponse(EMPRISE_ELARGIE, { methode: "POST" }), true],
  ];
  for (const [candidat, nouveau] of candidats) assert.equal(await temoin.recevoir(candidat, nouveau), false);

  temoin.terminerSansReponse();
  assert.equal(await observation, null);
  assert.equal(temoin.page.listenerCount("request"), 0);
});

test("un échec HTTP sur la vue cible reste observable", async () => {
  const temoin = pageTemoin();
  const observation = observerRelectureVue(temoin.page, "synthetique", VUE_INITIALE, async () => "9.00");
  const echec = reponse(EMPRISE_ELARGIE, { statut: 500 });
  assert.equal(await temoin.recevoir(echec), true);
  assert.equal((await observation).status(), 500);
});

test("l’emprise servie est l’emprise demandée bornée au monde Web Mercator, comme l’API", () => {
  assert.deepEqual(empriseServieVue([-2, -2, 2, 2]), [-2, -2, 2, 2]);
  assert.deepEqual(empriseServieVue([-200.5, -86, 190, 87.2]), [-180, -85.05, 180, 85.05]);
  assert.equal(empriseServieVue([181, 0, 190, 1]), null);
  assert.equal(empriseServieVue(null), null);
});
