/**
 * Q07-b — référence protégée intacte et vraie copie de travail autorisée.
 * BASE_URL=http://127.0.0.1:3001 node apps/web/e2e/atelier-bcf-p118-q07b.mjs
 * Le lanceur appelle node simplement ; les deux modules TS sont chargés par tsImport.
 * L’IFC relu vient du téléchargement HTTP de la copie en r1, pas de l’index BCF.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { ouvrirExports } from "./lib-barre.mjs";

const { appliquerLot, atelierIfcAncragesBcf, exporterBcf, exporterIfc, guidStable, importerBcf, lireZip, zipStocke } =
  await tsImport("../../../packages/atelier-model/src/index.ts", import.meta.url);
const { lireStep } = await tsImport("../../../packages/atelier-model/src/studio/import-ifc/step.ts", import.meta.url);
if (!process.env.BASE_URL || !["localhost", "127.0.0.1", "[::1]"].includes(new URL(process.env.BASE_URL).hostname)) {
  throw new Error("Q07-b exige une instance locale jetable ; aucune écriture sur une instance distante.");
}
const base = new URL(process.env.BASE_URL).origin;
const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const fichierNatif = new URL("../../api/src/data/examples/p118-native-model.json", import.meta.url);
const empreinteSource = sha256(await readFile(fichierNatif));
assert.equal(empreinteSource, "160c85667780b7dd67034b46d46293d47766e1d1270f9678f54547cde80c3ef7");
const historique = process.env.Q07B_IFC_HISTORIQUE;
const shaHistorique = "df62dd88d37ff6a1ddccd87f26219055f60eff1326c456d048ce2cdb2cb444ce";
async function verifierIfcHistorique() {
  if (!historique) return;
  const octets = await readFile(historique);
  assert.equal(octets.length, 3496961, "taille de l’archive IFC historique");
  assert.equal(sha256(octets), shaHistorique, "empreinte de l’archive IFC historique, en lecture seule");
}
await verifierIfcHistorique();
if (!historique) console.log("Q07-b : empreinte IFC historique non évaluée ici (archive non fournie). L’export HTTP du projet et la copie sont contrôlés séparément.");
const mur = "EX118-rdc-W-009";
const camera = { position: { x: 2, y: -3, z: 4 }, cible: { x: 0, y: 0, z: 1 } };
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined,
  args: (process.env.FADI_CHROMIUM_ARGS ?? "").split(/\s+/).filter(Boolean) });
try {
  const ctx = await navigateur.newContext({ viewport: { width: 1280, height: 900 }, locale: "fr-FR", acceptDownloads: true });
  await ctx.addInitScript(() => localStorage.setItem("fadi.langue", "fr"));
  const page = await ctx.newPage();
  await inscrireDansLaPage(page, `q07b-${Date.now()}@example.com`, "atelier-p118-pass-123", base);
  await page.waitForURL(/\/(projets|accueil)/);
  const reference = await page.request.post(`${base}/examples/p118-exemple-complet/import`, { timeout: 120000 });
  assert.equal(reference.status(), 201);
  const originale = await reference.json();
  assert.equal(originale.exampleMode, "reference");
  const copie = await page.request.post(`${base}/projects/${originale.id}/copies`, { data: { name: "Q07-b copie de travail autorisée" }, timeout: 120000 });
  assert.equal(copie.status(), 201);
  const creation = await copie.json();
  assert.ok(creation.id);
  const lecture = await page.request.get(`${base}/projects/${creation.id}`);
  assert.equal(lecture.status(), 200);
  const projet = await lecture.json();
  assert.equal(projet.id, creation.id);
  assert.notEqual(projet.id, originale.id);
  assert.equal(projet.exampleMode, "editable");
  const api = `${base}/projects/${projet.id}/atelier`;
  const originalApi = `${base}/projects/${originale.id}/atelier/model`;
  const referenceAvant = await (await page.request.get(originalApi)).json();
  // La route de téléchargement IFC journalise la production d'un document.
  // Sur la référence protégée : dérivation locale et pure du modèle lu, jamais ce téléchargement.
  const exportReference = (instantane) => sha256(exporterIfc(instantane.modele, {
    projet: { id: originale.id, code: originale.code, nom: originale.name },
    revision: instantane.revision, horodatage: new Date(0).toISOString(),
  }).contenu);
  const shaReference = exportReference(referenceAvant);
  const fige = await page.request.get(`${api}/model?revision=1`);
  assert.equal(fige.status(), 200);
  const { modele, nativeId, revision } = await fige.json();
  assert.equal(revision, 1);
  assert.ok(nativeId);
  assert.deepEqual(modele.objets, referenceAvant.modele.objets);
  const source = { flux: "atelier", projet: projet.id, modele: nativeId, revision };
  const horodatage = new Date(0).toISOString();
  const contexte = { id: projet.id, code: projet.code, nom: projet.name };
  const preuve = { source, ...atelierIfcAncragesBcf(modele, { projet: contexte, revision, horodatage }) };
  assert.equal(preuve.refus.find(r => r.objet === "EX118-rdc-EXT-0")?.motif, "mur-importe-non-qualifie");

  const fichierIfc = await page.request.get(`${base}/projects/${projet.id}/documents/atelier/modele.ifc`, { timeout: 120000 });
  assert.equal(fichierIfc.status(), 200);
  assert.equal(fichierIfc.headers()["x-model-revision"], String(revision));
  const octetsIfc = await fichierIfc.body();
  const step = lireStep(octetsIfc.toString("utf8"));
  const guid = preuve.produits.get(mur);
  assert.match(guid, /^[0-3][0-9A-Za-z_$]{21}$/);
  const produit = [...step.entites.values()].filter(e => e.attrs[0]?.t === "str" && e.attrs[0].v === guid);
  assert.equal(produit.length, 1);
  assert.equal(produit[0].type, "IFCWALL");
  const ref = (v) => v?.t === "ref" ? v.n : null;
  const refs = (v) => v?.t === "list" ? v.v.flatMap(x => x.t === "ref" ? [x.n] : []) : [];
  const proprietes = [...step.entites.values()].filter(e => e.type === "IFCRELDEFINESBYPROPERTIES" && refs(e.attrs[4]).includes(produit[0].n))
    .map(e => step.entites.get(ref(e.attrs[5]))).filter(e => e?.attrs[2]?.v === "Fadi_Identite");
  assert.equal(proprietes.length, 1);
  const identifiant = refs(proprietes[0].attrs[4]).map(n => step.entites.get(n)).find(e => e?.attrs[0]?.v === "Identifiant")?.attrs[2];
  assert.equal(identifiant?.v[0]?.v, mur);

  // La vue de travail est préparée au-dessus des octets archivés de r1, sans saisir une mutation avant le réimport.
  // Ainsi r1 est encore la révision active quand l'app doit vérifier la provenance.
  const idVue = "q07b-revision-p118";
  const etat = appliquerLot(modele, { requestId: "q07b-local-fixture", baseRevision: revision,
    contract: "atelier-commands/3", label: "Revue P.118", commands: [{ type: "vue3d.enregistrer", params: {
      id: idVue, nom: "Revue P.118 Q07-b", camera, liaisonBcf: { source, objets: [mur] },
    } }],
  }).etat;
  const archive = zipStocke(exporterBcf(etat, { projet: contexte, horodatage, auteur: "Recette Q07-b",
    champDeVision: 45, preuves: [preuve] }).fichiers);
  await page.goto(`${base}/projets/${projet.id}?module=atelier`);
  const attenteEnregistree = (n) => page.locator('.barre-sync[data-etat="enregistre"]').filter({
    hasText: new RegExp("^Enregistré\\s*·\\s*r" + n + "$"),
  }).waitFor({ state: "visible", timeout: 120000 });
  await attenteEnregistree(revision);
  await page.getByRole("button", { name: "3D", exact: true }).click();
  const details = page.locator("[data-vues-3d]");
  await details.locator("summary").click();
  const input = page.locator("[data-import-bcf]");
  const relire = () => input.setInputFiles({ name: "p118-q07b.bcfzip", mimeType: "application/octet-stream", buffer: Buffer.from(archive) });
  await relire();
  await details.getByRole("option", { name: "Revue P.118 Q07-b", exact: true }).waitFor({ state: "attached", timeout: 120000 });
  await attenteEnregistree(revision + 1);
  const persiste = await page.request.get(`${api}/model`);
  assert.equal(persiste.status(), 200);
  assert.equal((await persiste.json()).revision, revision + 1);
  await page.reload();
  await attenteEnregistree(revision + 1);
  if (!(await details.count())) await page.getByRole("button", { name: "3D", exact: true }).click();
  if ((await details.getAttribute("open")) === null) await details.locator("summary").click();
  await details.getByRole("option", { name: "Revue P.118 Q07-b", exact: true }).waitFor({ state: "attached" });
  let commandesRejeu = 0;
  const routeCommandes = new URL(`${api}/commands`).pathname;
  page.on("request", requete => {
    if (requete.method() === "POST" && new URL(requete.url()).pathname === routeCommandes) commandesRejeu++;
  });
  await relire();
  await page.getByText(/BCF : aucun sujet repris/).waitFor();
  await attenteEnregistree(revision + 1);
  const revisionApres = await (await page.request.get(`${api}/model`)).json();
  assert.equal(revisionApres.revision, revision + 1, "rejouer le sujet ne doit pas écrire une nouvelle révision");
  const figeApres = await (await page.request.get(`${api}/model?revision=${revision}`)).json();
  assert.deepEqual(figeApres.modele, modele);
  const referenceApres = await (await page.request.get(originalApi)).json();
  assert.deepEqual(referenceApres, referenceAvant);
  assert.equal(exportReference(referenceApres), shaReference);
  await verifierIfcHistorique();
  assert.equal(sha256(await readFile(fichierNatif)), empreinteSource);
  await ouvrirExports(page);
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator('[data-export="bcf"]').click()]);
  const bcfServi = await readFile(await download.path());
  const reprise = importerBcf(await lireZip(bcfServi), 10, [preuve]);
  const sujet = guidStable(`vue3d|${projet.id}|${idVue}`);
  const vue = guidStable(`point-de-vue|${projet.id}|${idVue}`);
  assert.equal(reprise.vues.length, 1);
  assert.deepEqual(reprise.vues[0].camera, camera);
  assert.deepEqual(reprise.vues[0].liaisonBcf.objets, [mur]);
  assert.deepEqual(reprise.vues[0].liaisonBcf.source, source);
  assert.equal(reprise.vues[0].liaisonBcf.importee.sujet, sujet);
  assert.equal(reprise.vues[0].liaisonBcf.importee.vue.guid, vue);
  assert.deepEqual(reprise.vues[0].liaisonBcf.importee.vue.composants, [guid]);
  if (process.env.Q07B_PREUVES) {
    const dossier = resolve(process.env.Q07B_PREUVES);
    await mkdir(dossier, { recursive: true });
    await writeFile(resolve(dossier, "copie-p118-revision.ifc"), octetsIfc);
    await writeFile(resolve(dossier, "copie-p118-revision.bcfzip"), bcfServi);
    await writeFile(resolve(dossier, "recette.json"), JSON.stringify({ revision, source, sujet, vue, guid, empreinteSource, ifc: sha256(octetsIfc) }, null, 2));
  }
  assert.equal(commandesRejeu, 0, "le rejeu BCF ne déclenche aucune requête POST de commande");
  console.log(`Q07-b : copie r${revision}, sujet et vue exacts, mur ${guid} relu dans l’IFC HTTP ; référence, natif et r${revision} intacts.`);
} finally {
  await navigateur.close();
}
