#!/usr/bin/env node
/**
 * QA-29 sur la vraie API, aucune réponse simulée : une mesure publiée par Studio 05 est envoyée à une étude économique de
 * Studio 06, reprise dans un poste, puis mise à jour. Vérifie le reçu rejoué, le contenu envoyé, les refus (autre projet,
 * étude d'un autre compte, valeur fausse, unité différente) et la source retirée.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/studio05-vers-06 node apps/web/e2e/studio05-vers-06.mjs
 */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { appelant, creerEconomique, documentEconomique, etudeDeSitePubliee, NOMS_PRIVES } from "./lib-envoi-mesures.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const marque = Date.now().toString(36);
  const compte = async (nom) => {
    const page = await (await navigateur.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" })).newPage();
    await inscrireDansLaPage(page, `${nom}-${marque}@example.test`, randomBytes(18).toString("hex"), BASE);
    await page.waitForURL(/\/(accueil|projets)/);
    return appelant(page, BASE);
  };
  const api = await compte("envoi-auteur");
  const autre = await compte("envoi-autre");

  const site = await etudeDeSitePubliee(api, "QA29-A");
  const p1 = await site.publier(0);
  const envois = `${site.chemin}/publications/${p1.id}/envois`;
  const document = documentEconomique(site.projet.id);
  const etude = await creerEconomique(api, document);
  const autreProjet = await api("POST", "/projects", { code: "QA29-B", name: "Autre projet fictif" }, 201);
  const ailleurs = await creerEconomique(api, documentEconomique(autreProjet.id));
  const autonome = await creerEconomique(api, documentEconomique(null));
  const etrangere = await creerEconomique(autre, documentEconomique(null));

  // --- Avant l'envoi : ce qui partirait, exactement, et les seules études du même projet.
  const avant = await api("GET", envois);
  assert.deepEqual([avant.envois, avant.motif, avant.export, avant.couchePersonnelle], [[], null, true, true], "couche personnelle, export permis, partage refusé");
  assert.deepEqual(avant.destinations.map((d) => d.id), [etude]);
  assert.deepEqual(avant.contenu.mesures.map((m) => m.rang), [1]);
  const parti = JSON.stringify(avant.contenu);
  for (const nom of [...NOMS_PRIVES, "SECRET", "gdver_", "gdzone_", "carte-mesure", "-27.99", "30.00"]) assert.ok(!parti.includes(nom), `« ${nom} » ne part pas`);

  // --- Refus : autre projet, étude autonome, étude d'un autre compte, valeur ajoutée par le navigateur, compte étranger.
  for (const cible of [ailleurs, autonome, etrangere, "999999"]) {
    const r = await api("POST", envois, { requestId: randomUUID(), etude: cible }, 422);
    assert.equal(r.error, "destination_not_accessible");
  }
  await api("POST", envois, { requestId: randomUUID(), etude, valeur: 1 }, 400);
  await autre("GET", envois, undefined, 404);
  await autre("POST", envois, { requestId: randomUUID(), etude: etrangere }, 404);

  // --- Envoi, puis rejeu : le même reçu, avec la même demande ou une nouvelle.
  const requestId = randomUUID();
  const recu = await api("POST", envois, { requestId, etude }, 201);
  assert.deepEqual([recu.publication, recu.etude, recu.mesures], [p1.id, etude, 1]);
  assert.deepEqual(await api("POST", envois, { requestId, etude }), recu);
  assert.deepEqual(await api("POST", envois, { requestId: randomUUID(), etude }), recu);
  assert.deepEqual((await api("GET", envois)).envois, [recu]);

  // --- Réception : rien n'est entré dans l'étude ; elle est introuvable pour un autre compte.
  const reception = `/studio06/api/etudes/${etude}/mesures-recues`;
  await autre("GET", reception, undefined, 404);
  const [recue] = (await api("GET", reception)).recues;
  assert.deepEqual(recue.resultat, avant.contenu);
  assert.equal((await api("GET", `/studio06/api/etudes/${etude}`)).revision, 1);
  assert.deepEqual((await api("GET", `/studio06/api/etudes/${ailleurs}/mesures-recues`)).recues, []);

  // --- Reprise : la valeur, l'unité et le lien sont relus dans la publication.
  const reprise = (resultat, extra = {}) => {
    const [m] = resultat.mesures;
    const v = m.valeurs.find((x) => x.grandeur === "numerateur");
    return {
      mesure: { origine: "studio05.publication", publication: resultat.publication, mesure: { cle: m.cle, rang: m.rang }, grandeur: "numerateur" },
      quantite: { etat: "calculee", valeur: v.valeur, unite: v.unite, methode: `studio05.${m.methode.id}/${m.methode.revision}`, ...extra },
    };
  };
  const avec = (id, { mesure, quantite }, base = document) => ({ ...base, scenarios: base.scenarios.map((s) => ({ ...s, revision: s.revision + 1,
    postes: s.postes.map((p) => (p.id === id ? { ...p, mesure, valorisation: p.valorisation.mode === "forfait" ? p.valorisation : { ...p.valorisation, quantite } } : p)) })) });
  const enregistrer = (cible, revision, corps, statut = 200) =>
    api("PUT", `/studio06/api/etudes/${cible}`, { requestId: randomUUID(), expectedRevision: revision, etude: corps }, statut);
  const bonne = reprise(recue.resultat);
  const code = async (promesse) => (await promesse).error;
  assert.equal(await code(enregistrer(etude, 1, avec("p1", reprise(recue.resultat, { valeur: 99999 })), 422)), "measure_value_mismatch");
  assert.equal(await code(enregistrer(etude, 1, avec("p2", bonne), 422)), "measure_unit_mismatch");
  assert.equal(await code(enregistrer(etude, 1, avec("p3", bonne), 422)), "measure_link_invalid");
  assert.equal(await code(enregistrer(etude, 1, avec("p1", { ...bonne, quantite: { ...bonne.quantite, etat: "hypothese", methode: undefined, justification: "x", auteur: "x" } }), 422)), "measure_link_invalid");
  const faux = { ...bonne, mesure: { ...bonne.mesure, publication: { ...bonne.mesure.publication, empreinte: "0".repeat(64) } } };
  assert.equal(await code(enregistrer(etude, 1, avec("p1", faux), 422)), "measure_not_received");
  // Une étude qui n'a rien reçu ne cite pas la mesure, à la création non plus.
  const versAilleurs = { ...documentEconomique(autreProjet.id) };
  assert.equal(await code(enregistrer(ailleurs, 1, avec("p1", bonne, versAilleurs), 422)), "measure_not_received");
  assert.equal(await code(api("POST", "/studio06/api/etudes", { creationId: randomUUID(), etude: avec("p1", bonne) }, 422)), "measure_not_received");
  // Une étude déjà enregistrée en « m² » reçoit la mesure en « m2 » : une même unité sous deux écritures, rien n'est réécrit.
  const prixPar = (par, base) => ({ ...base, scenarios: base.scenarios.map((s) => ({ ...s, postes: s.postes.map((p) => (p.id === "p1"
    ? { ...p, valorisation: { ...p.valorisation, prixUnitaire: { ...p.valorisation.prixUnitaire, unite: `${p.valorisation.prixUnitaire.unite.split("/")[0]}/${par}` } } } : p)) })) });
  const adopte = prixPar("m²", avec("p1", bonne));
  assert.equal((await enregistrer(etude, 1, adopte)).revision, 2);
  // Une reprise ne vaut que pour son poste, et l'unité se contrôle à chaque enregistrement : rien n'est converti.
  assert.equal(await code(enregistrer(etude, 2, avec("p2", bonne, adopte), 422)), "measure_unit_mismatch");
  assert.equal(await code(enregistrer(etude, 2, prixPar("m³", adopte), 422)), "measure_unit_mismatch");
  const posteLu = (await api("GET", `/studio06/api/etudes/${etude}`)).etude.scenarios[0].postes[0];
  assert.equal(posteLu.valorisation.quantite.valeur, p1.emprise, "valeur de la mesure, sans arrondi");
  assert.equal(posteLu.valorisation.prixUnitaire.valeur, 3, "prix inchangé");
  assert.deepEqual([posteLu.valorisation.quantite.unite, posteLu.valorisation.prixUnitaire.unite.split("/")[1]], ["m2", "m²"], "aucune donnée réécrite");

  // --- Nouvelle révision du site : la publication reçue n'écrase rien ; l'adoption est un enregistrement ordinaire.
  const p2 = await site.publier(1);
  assert.ok(p2.emprise > p1.emprise);
  await api("POST", `${site.chemin}/publications/${p2.id}/envois`, { requestId: randomUUID(), etude }, 201);
  const { recues } = await api("GET", reception);
  assert.deepEqual(recues.map((r) => r.publication.id), [p2.id, p1.id]);
  assert.equal(recues[0].resultat.mesures[0].cle, recues[1].resultat.mesures[0].cle, "même mesure d'une révision à l'autre");
  assert.equal((await api("GET", `/studio06/api/etudes/${etude}`)).etude.scenarios[0].postes[0].valorisation.quantite.valeur, p1.emprise);
  const adopte2 = avec("p1", reprise(recues[0].resultat), adopte);
  assert.equal((await enregistrer(etude, 2, adopte2)).revision, 3);

  // --- Étude de site archivée : source retirée. Le poste garde sa valeur et l'étude s'enregistre encore ; rien de neuf n'en sort.
  await api("POST", `${site.chemin}/archive`, { expectedRevision: p2.revision }, 204);
  assert.deepEqual((await api("GET", reception)).recues.map((r) => [r.resultat, r.archivee]), [[null, true], [null, true]]);
  await api("GET", envois, undefined, 404);
  await api("POST", envois, { requestId: randomUUID(), etude }, 404);
  assert.equal((await enregistrer(etude, 3, { ...adopte2, question: "Étude économique fictive, suite" })).revision, 4);
  assert.equal(await code(enregistrer(etude, 4, avec("p1", bonne, adopte2), 422)), "measure_not_received");
  const copie = { ...adopte2, scenarios: adopte2.scenarios.map((s) => ({ ...s, postes: [...s.postes, { ...s.postes.find((p) => p.id === "p1"), id: "p9", libelle: "Copie" }] })) };
  assert.equal(await code(enregistrer(etude, 4, copie, 422)), "measure_not_received");
  // Repartir d'une révision passée garde la reprise vérifiée alors.
  const reprisDe2 = await api("POST", `/studio06/api/etudes/${etude}/versions/2/repartir`, { requestId: randomUUID(), expectedRevision: 4 });
  assert.equal(reprisDe2.revision, 5);
  console.log(`Studio 05 vers Studio 06 : ${Math.round(p1.emprise)} m² envoyés, repris, mis à jour à ${Math.round(p2.emprise)} m² ; rejeu, refus et source retirée vérifiés.`);
} finally {
  await navigateur.close();
}
