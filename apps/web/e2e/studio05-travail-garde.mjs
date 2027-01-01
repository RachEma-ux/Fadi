// Recette « travail gardé » (Studio 05, demande STU-435), sur l'application réelle et sa base.
// 1. Aller à l'Accueil puis revenir rend tout le travail non enregistré, sans question.
// 2. Recharger la page ou changer de langue rend les textes de « Cadrer », sans question : une copie attend sur l'appareil.
// 3. Ce que cette copie ne porte pas (ici une couleur) : le navigateur prévient avant de recharger.
// 4. Étude enregistrée, texte modifié puis page rechargée : l'étude se rouvre avec ce texte ; enregistrée, il ne reste rien.
// 5. Deux onglets : le second n'efface pas le texte gardé par le premier.
// 6. Se déconnecter prévient, puis efface tout ; le compte suivant ne trouve rien.
// 7. Deux études modifiées : chacune garde son texte, même si l'une ne se lit plus.
// Passages : FR 1280, EN 390. CAPTURES=<dossier> enregistre les vues. Aucune attente fixe.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const CAPTURES = process.env.CAPTURES ?? process.env.OUT ?? "";
if (CAPTURES) mkdirSync(CAPTURES, { recursive: true });
const CADRER = `${BASE}/studio/analyse-sites?onglet=cadrer`;
const TEXTES = {
  fr: { nom: "Nom de l’étude", territoire: "Territoire", question: "Question", enregistrer: "Enregistrer", modifiee: "modifications non enregistrées", prevenu: "n’est pas encore enregistrée" },
  en: { nom: "Study name", territoire: "Territory", question: "Question", enregistrer: "Save", modifiee: "unsaved changes", prevenu: "not saved to your account yet" },
};

async function devient(lire, attendu, message) {
  const fin = performance.now() + 15_000;
  let v;
  do {
    v = await lire();
    if (typeof attendu === "function" ? attendu(v) : v === attendu) return;
    await new Promise((r) => setTimeout(r, 50));
  } while (performance.now() < fin);
  assert.fail(`${message} (dernière valeur : ${JSON.stringify(v)})`);
}
/** Copies de saisies gardées sur l'appareil. */
const copies = (page) => page.evaluate(() => new Promise((ok, ko) => {
  const o = indexedDB.open("fadi-local");
  o.onerror = () => ko(o.error);
  o.onsuccess = () => {
    const q = o.result.transaction("keyValue").objectStore("keyValue").getAll();
    q.onsuccess = () => { o.result.close(); ok(q.result.filter((l) => l.key.startsWith("saisie-gardee:")).map((l) => JSON.parse(l.value).valeur)); };
    q.onerror = () => ko(q.error);
  };
}));

/** L'écran sait sa copie écrite : quitter la page ne demanderait rien. */
const sansPerte = (page) => page.evaluate(() => window.dispatchEvent(new Event("beforeunload", { cancelable: true })));

const navigateur = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }));
try {
  for (const [langue, largeur] of [["fr", 1280], ["en", 390]]) {
    let t = TEXTES[langue];
    const ctx = await navigateur.newContext({ viewport: { width: largeur, height: 900 }, serviceWorkers: "block" });
    const page = await ctx.newPage();
    page.setDefaultTimeout(15_000);
    const erreurs = [], questions = [];
    let accepter = true;
    const ecouter = (p) => { p.on("pageerror", (e) => erreurs.push(e.message)); p.on("dialog", (d) => { questions.push([d.type(), d.message()]); void (accepter ? d.accept() : d.dismiss()); }); };
    ecouter(page);
    const compte = { email: `garde-${largeur}-${Date.now()}@example.com`, password: "travail-garde-ci-123" };
    const suivant = { email: `garde-b-${largeur}-${Date.now()}@example.com`, password: "travail-garde-ci-456" };
    const autre = await navigateur.newContext();
    await inscrireAvecContexte(autre.request, BASE, suivant);
    await autre.close();
    await inscrireAvecContexte(ctx.request, BASE, compte);
    await page.goto(`${BASE}/connexion`);
    await page.evaluate((l) => localStorage.setItem("fadi.langue", l), langue);
    // Le texte d'une zone de saisie entre dans le nom de son étiquette : la question se trouve par sa zone.
    const champ = (p, nom) => { const f = p.locator('.as-page[data-onglet="cadrer"] form'); return nom === t.question ? f.locator("textarea") : f.getByLabel(nom, { exact: true }); };
    const valeurs = async (p = page) => [await champ(p, t.nom).inputValue(), await champ(p, t.territoire).inputValue(), await champ(p, t.question).inputValue()];
    const vue = async (nom) => { if (CAPTURES) await page.screenshot({ path: `${CAPTURES}/${nom}-${langue}-${largeur}.png` }); };
    const versAccueil = async () => {
      await page.locator('a[href="/accueil"]').filter({ visible: true }).first().click();
      await page.waitForURL(/\/accueil$/);
    };

    // 1. Accueil puis retour : textes et couleur.
    await page.goto(CADRER);
    await champ(page, t.nom).fill("Cour haute");
    await champ(page, t.territoire).fill("Rive nord");
    await champ(page, t.question).fill("Où bâtir ?");
    await devient(async () => (await copies(page))[0]?.at(-1)?.formulaire?.question, "Où bâtir ?", "la copie suit la saisie");
    await devient(() => sansPerte(page), true, "la copie est confirmée");
    await versAccueil();
    await page.goBack();
    await devient(valeurs, (v) => v.join("|") === "Cour haute|Rive nord|Où bâtir ?", `${langue} : l'Accueil garde la saisie`);
    assert.deepEqual(questions, [], "changer d'écran ne demande rien");

    // 2. Rechargement, puis changement de langue depuis les Paramètres et retour.
    await page.reload();
    await devient(valeurs, (v) => v.join("|") === "Cour haute|Rive nord|Où bâtir ?", `${langue} : le rechargement garde les textes de Cadrer`);
    await vue("1-apres-rechargement");
    const langue2 = langue === "fr" ? "en" : "fr";
    await page.goto(`${BASE}/parametres`);
    await page.locator("select[data-choix-langue]").filter({ visible: true }).first().selectOption(langue2);
    await page.waitForFunction((l) => document.documentElement.lang === l, langue2);
    await page.goto(CADRER);
    t = TEXTES[langue2];
    await devient(valeurs, (v) => v.join("|") === "Cour haute|Rive nord|Où bâtir ?", `${langue} : le changement de langue garde les textes de Cadrer`);
    await vue("2-apres-langue");
    await page.goto(`${BASE}/parametres`);
    await page.locator("select[data-choix-langue]").filter({ visible: true }).first().selectOption(langue);
    await page.waitForFunction((l) => document.documentElement.lang === l, langue);
    await page.goto(CADRER);
    t = TEXTES[langue];
    assert.deepEqual(questions, [], "les textes copiés ne demandent rien");

    // 5. Un second onglet lit la copie ; ce qu'il écrit ensuite n'est jamais effacé par le premier.
    const onglet2 = await ctx.newPage();
    ecouter(onglet2);
    await onglet2.goto(CADRER);
    await devient(() => valeurs(onglet2), (v) => v[0] === "Cour haute", "le second onglet lit la copie");
    await champ(onglet2, t.nom).fill("Cour basse");
    await devient(async () => (await copies(onglet2))[0]?.at(-1)?.formulaire?.nom, "Cour basse", "le second onglet garde sa saisie");
    await champ(page, t.nom).fill("Cour du milieu");
    await devient(async () => (await valeurs())[0], "Cour du milieu", "le premier onglet continue");
    accepter = false;
    await page.reload({ timeout: 2_000 }).catch(() => undefined);
    await devient(async () => questions.length, 1, "le premier onglet, dont la saisie n'est pas copiée, prévient");
    assert.equal((await valeurs())[0], "Cour du milieu");
    assert.equal((await copies(page))[0].at(-1).formulaire.nom, "Cour basse", "la copie du second onglet reste");
    accepter = true;
    questions.length = 0;
    await onglet2.close();
    await page.reload();
    questions.length = 0;
    await devient(async () => (await valeurs())[0], "Cour basse", "après accord, la copie gardée revient");

    // 3. Une couleur n'a pas de copie : recharger prévient ; l'Accueil la garde.
    await page.goto(`${BASE}/studio/analyse-sites?onglet=presenter`);
    const couleur = page.locator('.as-colorgram-role input[type="color"]:enabled').first();
    const colorgram = () => page.getByRole("tab", { name: "Colorgram", exact: true }).click();
    await colorgram();
    await couleur.waitFor();
    const avant = await couleur.inputValue();
    await couleur.fill("#123456");
    await devient(() => couleur.inputValue(), "#123456", "la couleur est choisie");
    assert.notEqual(avant, "#123456");
    await versAccueil();
    await page.goBack();
    await colorgram();
    await devient(() => couleur.inputValue(), "#123456", "l'Accueil garde la couleur");
    accepter = false;
    await page.reload({ timeout: 2_000 }).catch(() => undefined);
    await devient(async () => questions.map(([type]) => type).join(), "beforeunload", "recharger prévient de la perte");
    assert.equal(await couleur.inputValue(), "#123456");
    accepter = true;
    questions.length = 0;

    // 4. Enregistrée : plus rien n'attend. Modifiée puis rechargée : l'étude se rouvre avec le texte.
    await page.locator('.analyse-sites > nav a[href$="onglet=cadrer"]').click();
    const etudes = page.locator("details[data-etudes-section]");
    const deplier = async () => { if (!(await etudes.evaluate((d) => d.open))) await etudes.locator(":scope > summary").click(); };
    await deplier();
    await etudes.getByRole("button", { name: t.enregistrer, exact: true }).click();
    await devient(async () => (await copies(page)).length, 0, "l'étude enregistrée, la copie est retirée");
    await page.reload();
    assert.deepEqual(await valeurs(), ["", "", ""], "une étude enregistrée et intacte n'attend pas");
    await deplier();
    const choix = etudes.getByRole("combobox").first();
    await devient(() => choix.locator("option").count(), 2, "l'étude est dans la liste");
    await choix.selectOption({ index: 1 });
    await etudes.getByRole("button", { name: langue === "fr" ? "Ouvrir" : "Open", exact: true }).first().click();
    await devient(async () => (await valeurs())[0], "Cour basse", "l'étude enregistrée s'ouvre");
    await champ(page, t.question).fill("Où ne pas bâtir ?");
    await devient(async () => (await copies(page))[0]?.at(-1)?.formulaire?.question, "Où ne pas bâtir ?", "la copie porte l'étude modifiée");
    await devient(() => sansPerte(page), true, "la copie est confirmée");
    await page.goto(`${BASE}/studio/analyse-sites?onglet=livrer`);
    await devient(valeurs, (v) => v.join("|") === "Cour basse|Rive nord|Où ne pas bâtir ?", "l'étude se rouvre avec le texte pas encore enregistré");
    await devient(() => page.locator("[data-etat-etude]").innerText(), (v) => v.includes(t.modifiee), "l'en-tête dit la modification");
    await vue("3-etude-rouverte");
    assert.deepEqual(questions, []);

    // 7. Une autre étude ouverte et modifiée : chacune garde son texte, par l'adresse comme par « Ouvrir ».
    const idY = (await copies(page))[0].at(-1).etude;
    const creee = await page.evaluate(async (y) => {
      const lue = await (await fetch("/studio05/api/studies/" + y)).json();
      const configuration = { ...lue.configuration, cadre: { ...lue.configuration.cadre, nom: "Étude X" } };
      delete configuration.formulaire;
      const r = await fetch("/studio05/api/studies", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creationId: crypto.randomUUID(), configuration, sources: [] }) });
      return { statut: r.status, corps: await r.json() };
    }, idY);
    assert.equal(creee.statut, 201, JSON.stringify(creee.corps));
    const idX = creee.corps.id;
    // La copie se lit sur l'appareil un instant avant que l'écran la sache écrite : partir dans cet intervalle demande
    // confirmation, à raison. Rien n'étant à perdre ici, chaque départ attend que l'écran le sache.
    const copieConfirmee = () => devient(() => sansPerte(page), true, "l'écran sait sa copie écrite");
    const parAdresse = async (id) => { await copieConfirmee(); await page.goto(`${CADRER}&etude=${id}`); };
    const textes = async () => Object.fromEntries(((await copies(page))[0] ?? []).map((c) => [c.etude, c.formulaire.question]));
    await parAdresse(idX);
    await devient(async () => (await valeurs())[0], "Étude X", "l'adresse ouvre l'étude qu'elle nomme");
    await champ(page, t.question).fill("Texte de X");
    await devient(textes, (v) => v[idX] === "Texte de X" && v[idY] === "Où ne pas bâtir ?", "l'appareil garde les deux textes");
    await devient(() => sansPerte(page), true, "les deux copies sont confirmées");
    await page.reload();
    await devient(async () => (await valeurs())[2], "Texte de X", "la dernière étude écrite se rouvre");
    await deplier();
    await etudes.getByRole("combobox").first().selectOption(idY);
    await etudes.getByRole("button", { name: langue === "fr" ? "Ouvrir" : "Open", exact: true }).first().click();
    await devient(async () => (await valeurs())[2], "Où ne pas bâtir ?", "l'autre étude rend son texte");
    await devient(textes, (v) => v[idX] === "Texte de X" && v[idY] === "Où ne pas bâtir ?", "« Ouvrir » garde le texte de l'étude quittée");
    // Étude devenue illisible : son texte attend, et l'écran le dit ; écrire ailleurs ne l'efface pas.
    const illisible = (u) => u.pathname === "/studio05/api/studies/" + idX;
    await page.route(illisible, (r) => r.fulfill({ status: 404, json: { error: "not_found" } }));
    await parAdresse(idX);
    await etudes.getByRole("status").filter({ hasText: langue === "fr" ? "Votre texte non enregistré reste gardé sur cet appareil." : "Your unsaved text is still kept on this device." }).waitFor();
    await etudes.scrollIntoViewIfNeeded();
    await vue("4-etude-illisible");
    await champ(page, t.nom).fill("Autre chose");
    await devient(async () => (await copies(page))[0].length, 3, "trois textes gardés");
    assert.equal((await textes())[idX], "Texte de X");
    await page.unroute(illisible);
    await parAdresse(idX);
    await devient(async () => (await valeurs())[2], "Texte de X", "relisible, l'étude rend son texte");
    assert.deepEqual(questions, [], "rien n'était perdu, rien n'est demandé");

    // 6. Se déconnecter depuis un autre écran : prévenu, puis tout part.
    await copieConfirmee();
    await page.goto(`${BASE}/parametres`);
    await page.locator("button").filter({ hasText: langue === "fr" ? "Se déconnecter" : "Sign out" }).filter({ visible: true }).first().click();
    await page.waitForURL(/\/connexion/);
    assert.equal(questions.length, 1);
    assert.ok(questions[0][1].includes(t.prevenu), questions[0][1]);
    await devient(async () => (await copies(page)).length, 0, "la déconnexion efface la copie");
    await page.locator('input[type="email"]').fill(suivant.email);
    await page.locator('input[type="password"]').fill(suivant.password);
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith("/connexion"));
    await page.goto(CADRER);
    assert.deepEqual(await valeurs(), ["", "", ""], "le compte suivant ne trouve rien");
    assert.deepEqual(erreurs, []);
    await ctx.close();
    console.log(`${langue} ${largeur} : travail gardé`);
  }
  console.log("Studio 05 : travail gardé à l'Accueil, au rechargement et au changement de langue ; prévenu sinon ; effacé avec le compte.");
} finally { await navigateur.close(); }
