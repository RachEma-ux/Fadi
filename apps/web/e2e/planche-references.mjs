/**
 * Recette des références verrouillées et des raccourcis en deux temps (cas 4, lot C4, étape 3 : D10-F14-024,
 * D10-F23a-011 ; maquette `analyses/catalogue-extensions/cas-4/maquettes/c4-etape-3-reference.png` ; décision du
 * 27 novembre 2026 : raccourcis en deux temps) :
 * - Ctrl+Maj+Espace ouvre l'encadré des secondes touches, Échap l'annule ; Ctrl+Maj+Espace puis R ouvre le panneau ;
 * - Charger (…, C) : OBJ en centimètres archivé en base, référence verrouillée, jamais fusionnée au dessin ;
 * - verrouillée, placement refusé ; Déverrouiller (…, L), placement modifié ; Masquer (…, M) ;
 * - Contrôle de récolement (…, K) avec tolérance déclarée : sommets hors tolérance comptés exactement ;
 * - Recharger (…, Maj+C) : version 2, placement gardé ; Supprimer (…, S) puis Annuler ; aucune erreur JS.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-references node apps/web/e2e/planche-references.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-references";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

/** OBJ d'un parallélépipède (centimètres) de 0 à l × p × h. */
function obj(l, p, h) {
  const v = [[0, 0, 0], [l, 0, 0], [l, p, 0], [0, p, 0], [0, 0, h], [l, 0, h], [l, p, h], [0, p, h]];
  const f = [[1, 3, 2], [1, 4, 3], [5, 6, 7], [5, 7, 8], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 4, 8], [3, 8, 7], [4, 1, 5], [4, 5, 8]];
  return Buffer.from(`# relevé de récolement\n${v.map((x) => `v ${x.join(" ")}`).join("\n")}\n${f.map((x) => `f ${x.join(" ")}`).join("\n")}\n`);
}

const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
const page = await context.newPage();
// Interception du sélecteur de fichier active dès la création de la page : sans cet écouteur, Playwright ne l'active
// qu'à l'appel de waitForEvent, et sous charge le raccourci part avant (sélecteur jamais reçu, planche-fonds sur main 5713a28).
page.on("filechooser", () => {});
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `references-${Date.now()}@example.com`, "planche-references-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const references = async () => Object.values((await modele()).annotations?.references ?? {});
const vue = page.locator("[data-planche-vue]");
const deuxTemps = async (touche) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.locator("[data-planche-deux-temps]").waitFor();
  await page.keyboard.press(touche);
};
const ecran = async (p) => {
  const b = await page.locator("[data-planche-vue] canvas").first().boundingBox();
  const e = await page.evaluate((q) => window.fadiPlanche.versEcran(q), p);
  return { x: b.x + e.x, y: b.y + e.y };
};

// --- Raccourcis en deux temps -----------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
const encadre = page.locator("[data-planche-deux-temps]");
await encadre.waitFor();
check("Ctrl+Maj+Espace ouvre l'encadré des secondes touches (7 commandes des références au moins)", (await encadre.locator("[data-planche-deux-temps-commande]").count()) >= 7 && ((await encadre.textContent()) ?? "").includes("Ctrl+Maj+Espace"));
await page.screenshot({ path: `${OUT}/deux-temps.png` });
await page.keyboard.press("Escape");
await encadre.waitFor({ state: "detached" });
check("Échap annule, rien n'est ouvert", (await page.evaluate(() => window.fadiPlanche.panneau())) !== "references");
await deuxTemps("r");
await page.locator("[data-planche-references]").waitFor();
check("Ctrl+Maj+Espace puis R ouvre le panneau Références", (await page.evaluate(() => window.fadiPlanche.panneau())) === "references" && (await page.locator("[data-planche-references-vide]").count()) === 1);

// --- Dessin : un rectangle au sol (sommets à contrôler) -----------------------------------------------------------------
await page.locator("[data-planche-panneau='references'] .canevas-fermer").evaluate((b) => b.click());
await vue.focus();
await page.keyboard.press("r");
const boite = await page.locator("[data-planche-vue] canvas").first().boundingBox();
const p1 = { x: boite.x + boite.width / 2, y: boite.y + boite.height / 2 };
await page.mouse.move(p1.x, p1.y, { steps: 4 });
await page.mouse.click(p1.x, p1.y);
await page.mouse.move(p1.x + 60, p1.y - 30, { steps: 4 });
await page.keyboard.type("3;2");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length > 0);
await page.keyboard.press("Space");
const faces0 = Object.keys((await modele()).racine.faces).length;

// --- Charger une référence (OBJ en centimètres) -------------------------------------------------------------------------
await deuxTemps("r");
await page.locator("[data-planche-reference-unite]").selectOption("cm");
const OBJ1 = obj(1000, 1000, 300);
const choix = page.waitForEvent("filechooser");
await deuxTemps("c");
await (await choix).setFiles({ name: "releve-recolement.obj", mimeType: "text/plain", buffer: OBJ1 });
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.references ?? {}).length === 1);
let [r] = await references();
check("Charger (Ctrl+Maj+Espace, C) : référence verrouillée, v1, 12 triangles, unité cm", r.verrouille && r.visible && r.version === 1 && r.triangles === 12 && r.echelle === 0.01 && r.format === "obj", JSON.stringify(r));
check("jamais fusionnée : le dessin garde ses faces", Object.keys((await modele()).racine.faces).length === faces0);
const lu = await page.evaluate(async (id) => { const x = await fetch(`/sandbox/references/${id}`, { credentials: "include" }); return { statut: x.status, octets: [...new Uint8Array(await x.arrayBuffer())] }; }, r.fichier.id);
check("le fichier est archivé en base et relu à l'identique", lu.statut === 200 && Buffer.from(lu.octets).equals(OBJ1) && r.fichier.taille === OBJ1.length);
await page.locator(`[data-planche-reference='${r.id}'][data-etat='chargee']`).waitFor();
check("la liste montre la référence relue", true);

// --- Verrou et placement -----------------------------------------------------------------------------------------------
check("verrouillée : placement non modifiable", await page.locator("[data-planche-reference-placement='x']").isDisabled());
await deuxTemps("l");
await page.waitForFunction(() => !Object.values(window.fadiPlanche.modele().annotations.references)[0].verrouille);
await page.locator("[data-planche-reference-placement='x']").fill("1");
await page.locator("[data-planche-reference-placement='x']").press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.references)[0].placement.x === 1);
check("Déverrouiller (…, L) puis X = 1 m : placement modifié", true);
await deuxTemps("l");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.references)[0].verrouille);
await page.screenshot({ path: `${OUT}/reference.png` });

// --- Récolement --------------------------------------------------------------------------------------------------------
await page.locator("[data-planche-reference-tolerance]").fill("2");
await page.locator("[data-planche-reference-tolerance]").press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.references)[0].tolerance === 0.02);
await deuxTemps("k");
const res = page.locator("[data-planche-recolement]");
await res.waitFor();
// Attendu : distance de chaque sommet du dessin à la boîte [1 ; 11] × [0 ; 10] × [0 ; 3] (sommets au sol : écart horizontal).
const m = await modele();
const sommets = Object.values(m.racine.sommets).map((s) => s.position);
const dist = (p) => Math.hypot(Math.max(0, 1 - p.x, p.x - 11), Math.max(0, 0 - p.y, p.y - 10), Math.max(0, 0 - p.z, p.z - 3));
const attendu = sommets.filter((p) => dist(p) > 0.02).length;
check("Contrôler (…, K) : sommets hors tolérance comptés exactement", attendu > 0 && (await res.getAttribute("data-planche-recolement")) === String(attendu), `${await res.getAttribute("data-planche-recolement")} / ${attendu} · ${await res.textContent()}`);
await page.screenshot({ path: `${OUT}/recolement.png` });
await page.locator("[data-planche-reference-tolerance]").fill("3");
await page.locator("[data-planche-reference-tolerance]").press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.references)[0].tolerance === 0.03);
check("tolérance changée après le contrôle : résultat périmé retiré", (await res.count()) === 0);

// --- Masquer, recharger, supprimer ------------------------------------------------------------------------------------
await deuxTemps("m");
await page.waitForFunction(() => !Object.values(window.fadiPlanche.modele().annotations.references)[0].visible);
check("Masquer (…, M)", true);
await deuxTemps("m");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.references)[0].visible);
const choix2 = page.waitForEvent("filechooser");
await deuxTemps("Shift+C");
await (await choix2).setFiles({ name: "releve-recolement-v2.obj", mimeType: "text/plain", buffer: obj(1000, 1000, 320) });
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.references)[0].version === 2);
[r] = await references();
check("Recharger (…, Maj+C) : version 2, placement gardé, nouveau fichier", r.placement.x === 1 && r.nom === "releve-recolement-v2.obj" && r.verrouille, JSON.stringify(r));
const pas0 = await pas();
await deuxTemps("s");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.references ?? {}).length === 0);
check("Supprimer (…, S) : un pas", (await pas()) === pas0 + 1);
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.references ?? {}).length === 1);
check("Annuler la rend", true);

// Lecteur de compatibilité (retour d'image, revue F15.7) : une Planche écrite par une version plus récente (formats USDZ et E57, inconnus ici) reste
// lisible ici ; ses fiches sont gardées intactes, signalées « non pris en charge » et non dessinées.
{
  const m = await modele();
  const [base] = Object.values(m.annotations.references);
  // Revue #771 (Codex B) : chaque témoin a son propre fichier (identifiant et empreinte distincts de la fiche de base),
  // pour qu'aucune lecture réseau, aucun dessin ni aucun nuage ne puisse venir d'elles sans être vu.
  const fichierTemoin = (n) => ({ id: `sbxref_00000000-0000-4000-8000-00000000090${n}`, empreinte: `${n}`.repeat(64), taille: 4096 + n });
  const fbx = { ...base, id: "u901", nom: "maquette-recente.usdz", format: "usdz", fichier: fichierTemoin(1) };
  const laz = { ...base, id: "u902", nom: "releve-recent.e57", format: "e57", nuage: { points: 1200 }, fichier: fichierTemoin(2), triangles: 0 };
  const lectures = [];
  const surRequete = (q) => { if (/\/sandbox\/references\/sbxref_00000000-0000-4000-8000-00000000090[12]/.test(q.url())) lectures.push(q.url()); };
  page.on("request", surRequete);
  const doc = { ...m, annotations: { ...m.annotations, references: { [base.id]: base, u901: fbx, u902: laz } } };
  const pose = await page.context().request.put(`${BASE}/sandbox/planches/recette-compat-formats`, { data: { nom: "Recette compatibilité", modele: doc, versionBase: 0, operations: [] } });
  check("le serveur accepte une Planche portant des fiches USDZ et E57", pose.status() === 200, `${pose.status()} ${await pose.text()}`);
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator("[data-planche-menu-item='ouvrir']").click();
  await page.locator("[data-planche-ouvrir-compte='recette-compat-formats']").or(page.locator("[data-planche-ouvrir='recette-compat-formats']")).first().click();
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.references ?? {}).length === 3);
  const lues = (await modele()).annotations.references;
  // Comparaison structurelle : un tableau reste un tableau (ordre gardé), seules les clés d'objet sont triées.
  const canon = (o) => (Array.isArray(o) ? o.map(canon) : o && typeof o === "object" ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, canon(o[k])])) : o);
  const trie = (o) => JSON.stringify(canon(o));
  check("Planche ouverte, fiches USDZ et E57 gardées intactes", trie(lues.u901) === trie(fbx) && trie(lues.u902) === trie(laz), `${JSON.stringify(lues.u901)} / ${JSON.stringify(fbx)}`);
  if ((await page.evaluate(() => window.fadiPlanche.panneau())) !== "references") await deuxTemps("r");
  await page.locator("[data-planche-references]").waitFor();
  check("les deux fiches sont signalées « format non pris en charge par cette version »", (await page.locator("[data-planche-reference-non-prise-en-charge]").count()) === 2);
  // La fiche de base (OBJ) est relue et dessinée : les témoins ont eu le temps d'être lus s'ils devaient l'être.
  await page.locator(`[data-planche-reference='${base.id}'][data-etat='chargee']`).waitFor();
  await page.waitForFunction((id) => window.fadiPlanche.referencesDessinees().includes(id), base.id);
  await page.waitForTimeout(500);
  const dessinees = await page.evaluate(() => window.fadiPlanche.referencesDessinees());
  check("aucune lecture du fichier des fiches non prises en charge", lectures.length === 0, lectures.join(" "));
  check("aucune n'est dessinée (la fiche OBJ l'est)", !dessinees.includes("u901") && !dessinees.includes("u902"), JSON.stringify(dessinees));
  check("aucun nuage posé dans la vue", (await page.evaluate(() => window.fadiPlanche.nuageDessine())) === false);
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.locator("[data-planche-deux-temps]").waitFor();
  await page.keyboard.press("Shift+I");
  await page.waitForTimeout(60);
  await page.keyboard.press("n");
  const panNuage = page.locator("[data-planche-nuage]");
  await panNuage.waitFor();
  check("le panneau Nuage ne reprend pas la fiche E57 (aucun nuage)", (await panNuage.locator("[data-planche-nuage-vide]").count()) === 1 && (await panNuage.locator("[data-planche-nuage-fiche]").count()) === 0);
  // Rechargement explicite : la fiche E57 (nuage) ne devient pas un maillage OBJ (refus « fichier », fiche intacte) ;
  // la fiche USDZ (maillage) prend un OBJ lu par cette version : version 2, relue et dessinée.
  await deuxTemps("r");
  await page.locator("[data-planche-references]").waitFor();
  const recharger = async (id, nom) => {
    await page.locator(`[data-planche-reference='${id}'] > button`).first().click();
    const ch = page.waitForEvent("filechooser");
    await deuxTemps("Shift+C");
    await (await ch).setFiles({ name: nom, mimeType: "text/plain", buffer: obj(200, 200, 200) });
  };
  const pasLaz = await pas();
  await recharger("u902", "remplace-nuage.obj");
  await page.waitForTimeout(1500);
  const apresLaz = (await modele()).annotations.references.u902;
  check("recharger la fiche E57 avec un OBJ : refusé, fiche intacte, aucun pas", trie(apresLaz) === trie(laz) && (await pas()) === pasLaz, JSON.stringify(apresLaz));
  await recharger("u901", "maquette-v2.obj");
  await page.waitForFunction((v) => window.fadiPlanche.modele().annotations.references.u901.version === v, fbx.version + 1);
  const apresFbx = (await modele()).annotations.references.u901;
  await page.waitForFunction(() => window.fadiPlanche.referencesDessinees().includes("u901"));
  check("recharger la fiche USDZ avec un OBJ : format OBJ, version suivante, relue et dessinée", apresFbx.format === "obj" && apresFbx.version === fbx.version + 1 && (await page.locator("[data-planche-reference-non-prise-en-charge]").count()) === 1, JSON.stringify(apresFbx));
  check("toujours aucune lecture des fichiers des témoins", lectures.length === 0, lectures.join(" "));
  page.off("request", surRequete);
}

// B20 (G1-008) : à l'ouverture d'une Planche portant six références, au plus deux fichiers sont relus à la fois ;
// quitter la Planche annule les relectures en cours et aucune autre ne part.
{
  const m = await modele();
  const [base] = Object.values(m.annotations.references).filter((x) => x.format === "obj");
  const MOTIF = /\/sandbox\/references\/sbxref_00000000-0000-4000-8000-00000000091\d/;
  const fiches = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`u91${i}`, { ...base, id: `u91${i}`, nom: `releve-${i}.obj`,
    fichier: { id: `sbxref_00000000-0000-4000-8000-00000000091${i}`, empreinte: `${"abcdef"[i]}`.repeat(64), taille: 5000 + i } }]));
  const tenues = [];
  let enVol = 0;
  let pic = 0;
  const annulees = [];
  await page.route(MOTIF, (route) => { tenues.push(route); enVol += 1; pic = Math.max(pic, enVol); });
  const surEchec = (q) => { if (MOTIF.test(q.url())) { annulees.push(q.url()); enVol -= 1; } };
  page.on("requestfailed", surEchec);
  const doc = { ...m, annotations: { ...m.annotations, references: fiches } };
  const pose = await page.context().request.put(`${BASE}/sandbox/planches/recette-relectures-bornees`, { data: { nom: "Recette relectures bornées", modele: doc, versionBase: 0, operations: [] } });
  check("B20 : Planche à six références posée", pose.status() === 200, `${pose.status()} ${await pose.text()}`);
  const ouvrir = async (id) => {
    await page.locator("[data-planche-menu-ouvrir]").click();
    await page.locator("[data-planche-menu-item='ouvrir']").click();
    await page.locator(`[data-planche-ouvrir-compte='${id}']`).or(page.locator(`[data-planche-ouvrir='${id}']`)).first().click();
  };
  await ouvrir("recette-relectures-bornees");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.references ?? {}).length === 6);
  await page.waitForTimeout(1500);
  check("B20 : à l'ouverture, deux relectures à la fois au plus (six références)", tenues.length === 2 && pic === 2, `parties ${tenues.length}, pic ${pic}`);
  await ouvrir("recette-compat-formats");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.references ?? {}).length === 3);
  await page.waitForTimeout(1500);
  check("B20 : quitter la Planche annule les relectures en cours ; aucune autre ne part", annulees.length === 2 && tenues.length === 2, `annulées ${annulees.length}, parties ${tenues.length}`);
  page.off("requestfailed", surEchec);
  await page.unroute(MOTIF);
  for (const r of tenues) await r.abort().catch(() => {});
}

// B20, relecture : une lecture bloquée ne fait pas attendre sans fin. Horloge simulée : au bout de 3 minutes sans
// réponse, la relecture est arrêtée, la référence le dit avec « Réessayer », et la suivante de la file part.
{
  const MOTIF = /\/sandbox\/references\/sbxref_00000000-0000-4000-8000-00000000091\d/;
  const tenues = [];
  await page.route(MOTIF, (route) => { tenues.push(route); });
  await page.clock.install();
  await vue.focus();
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator("[data-planche-menu-item='ouvrir']").click();
  await page.locator("[data-planche-ouvrir-compte='recette-relectures-bornees']").or(page.locator("[data-planche-ouvrir='recette-relectures-bornees']")).first().click();
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.references ?? {}).length === 6);
  await page.waitForTimeout(1500);
  const avant = tenues.length;
  await page.clock.fastForward("02:50");
  await page.waitForTimeout(300);
  check("B20 : avant 3 minutes, rien n'est arrêté", tenues.length === avant && (await page.locator("[data-planche-reference-delai]").count()) === 0, `parties ${tenues.length}`);
  await page.clock.fastForward("00:15");
  await page.waitForTimeout(800);
  if ((await page.evaluate(() => window.fadiPlanche.panneau())) !== "references") await deuxTemps("r");
  await page.locator("[data-planche-reference-delai]").first().waitFor();
  const avis = await page.locator("[data-planche-reference-delai]").count();
  const reessayer = await page.locator("[data-planche-reference-reessayer]").count();
  check("B20 : au délai, les deux lectures bloquées sont arrêtées et dites, avec « Réessayer » ; les deux suivantes partent",
    avis === 2 && reessayer >= 2 && tenues.length === avant + 2, `avis ${avis}, réessayer ${reessayer}, parties ${avant} → ${tenues.length}`);
  check("B20 : texte de l'avis", /pas de réponse en 3 minutes/.test(await page.locator("[data-planche-reference-delai]").first().textContent()));
  await page.screenshot({ path: `${OUT}/b20-delai.png` });
  await page.unroute(MOTIF);
  for (const r of tenues) await r.abort().catch(() => {});
}

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`Recette des références : ${echecs} contrôle(s) en échec.`);
  process.exit(1);
}
console.log("Recette des références : tous les contrôles passent.");
