/**
 * F07.4 : touches de la carte « Objet Escalier BIM » (Maj+B, Maj+6, puis une touche par commande) et valeurs de foulée
 * laissées vides à l'export IFC, en français et en anglais, à 1 280 et 390 px, puis sur écran tactile. Aucune touche de ce
 * parcours n'écrit dans le dessin. OUT=<dossier> garde les captures.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { ajouterNiveau, modeleVide, modifierAnnotations, modifierSolFini, poserDalle, poserMurs, poserObjetEscalierV2, v3 } from "@parcours/sandbox-planche-model";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { avecPaquetLivré } from "./planche-escaliers-v2-raccord.mjs";
import { teteExtension } from "./lib-extensions-liste.mjs";

const base = (process.env.BASE_URL ?? "http://127.0.0.1:3001").replace(/\/$/, "");
assert(new Set(["localhost", "127.0.0.1", "[::1]"]).has(new URL(base).hostname));
const sortie = process.env.OUT;
if (sortie) mkdirSync(sortie, { recursive: true });
const ok = (r) => { assert(r.ok, JSON.stringify(r)); return r; };

// Modèle synthétique : un L, une hélice et un balancé à volée déclarée, une dalle au-dessus du L et deux plans de coupe.
const bas = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3.2 }));
const haut = ok(ajouterNiveau(bas.modele, { nom: "R+1", altitude: 3.2, hauteur: 3 }));
let m = ok(modifierSolFini(ok(modifierSolFini(haut.modele, bas.id, 0)).modele, haut.id, 0)).modele;
const commun = { hauteurM: 3.2, contremarches: 16, gironM: 0.3, largeurM: 1, epaisseurM: 0.1, materiau: "bois", contexte: "interieur" };
const pose = (xM, yM) => ({ depart: bas.id, arrivee: haut.id, xM, yM, angleRad: 0 });
const angle = ok(poserObjetEscalierV2(m, { ...commun, type: "l", sens: "gauche" }, pose(0, 0), 2));
const vis = ok(poserObjetEscalierV2(angle.modele, { ...commun, type: "helicoidal", gironM: 0.25, rayonInterieurM: 0.35, sens: "droite", degagementEntreToursM: 2 }, pose(9, 0), 2));
const declaration = { repere: "local-escalier-m", source: { document: "recette", version: "v1", groupe: "A", depart: "B", arrivee: "H", volees: [{ id: "V", revision: "r1", contremarches: 16 }] },
  volees: [{ id: "unique", source: "V", rangs: Array.from({ length: 15 }, (_, i) => i + 1) }],
  supports: [{ id: "appui", role: "appui", profilM: [v3(1.2, 0, 0), v3(1.4, 0, 0), v3(1.4, 0.2, 0), v3(1.2, 0.2, 0)], extrusionM: v3(0, 0, 1.4), cible: { volee: "unique" } }] };
const balance = ok(poserObjetEscalierV2(vis.modele, { ...commun, type: "balance", sens: "gauche", contremarchesAvantPalier: 6 }, pose(0, 9), 2, undefined, declaration));
const dalle = ok(poserDalle(balance.modele, [v3(-1, -1.5, 3), v3(1.5, -1.5, 3), v3(1.5, 1.5, 3), v3(-1, 1.5, 3)], [], { epaisseur: 0.2, decalage: 0, usage: null }, null));
m = modifierAnnotations(dalle.modele, (an) => {
  an.plansDeCoupe.c1 = { id: "c1", nom: "Coupe AA", origine: v3(0, 0, 1.5), normale: v3(0, -1, 0), u: v3(1, 0, 0), w: v3(0, 0, 1), demiU: 6, demiW: 4, actif: false, inverse: false };
}).modele;

const TEXTES = {
  fr: { exporter: /^Exporter\s*JSON/, aide: "Carte active : une touche lance la commande, Échap rend la main au dessin.", choisir: "Choisissez d'abord un seul escalier de la Planche.",
    vides: /^Valeurs de foulée laissées vides\s*1 volée$/, volee: "Volée «\u00a0V\u00a0» : giron vide, il varie le long de la foulée." },
  en: { exporter: /^Export\s*JSON/, aide: "Card active: one key runs the command, Esc returns to the drawing.", choisir: "Select a single stair of the Planche first.",
    vides: /^Walking line values left empty\s*1 flight$/, volee: "Flight “V”: going empty, it varies along the walking line." },
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ["--renderer-process-limit=1"] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "fr-CH", deviceScaleFactor: 2 });
  const page = await ctx.newPage(), erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.setDefaultTimeout(20000);
  await inscrireDansLaPage(page, `f074-touches-${Date.now()}@example.com`, "planche-f074-ci-123", base);
  await page.waitForURL(/\/(accueil|projets)$/);
  const url = `${base}/sandbox/planches/recette-f074-touches`;
  const ecrit = await ctx.request.put(url, { data: { nom: "Escaliers F07.4 touches (fixture)", modele: m, versionBase: 0, operations: [] } });
  assert(ecrit.ok(), `fixture rejetée : ${ecrit.status()}`);
  const serveur = async () => { const r = await ctx.request.get(url); assert(r.ok()); return r.json(); };
  const depart = await serveur();

  await avecPaquetLivré(base, page, async () => {
    // Playwright tape en clavier américain : une touche AZERTY passe par le protocole du navigateur (code physique et caractère).
    const clavier = await ctx.newCDPSession(page);
    const presser = async (touche) => {
      await clavier.send("Input.dispatchKeyEvent", { type: "keyDown", ...touche });
      await clavier.send("Input.dispatchKeyEvent", { type: "keyUp", ...touche });
    };
    for (const langue of (process.env.LANGUES ?? "fr,en").split(",")) {
      const T = TEXTES[langue];
      await page.setViewportSize({ width: 1280, height: 860 });
      await page.goto(`${base}/sandbox`);
      await page.evaluate((l) => localStorage.setItem("fadi.langue", l), langue);
      await page.goto(`${base}/sandbox`);
      await page.waitForFunction(() => Boolean(window.fadiPlanche), null, { timeout: 45000 });
      await page.locator("[data-planche-menu-ouvrir]").click();
      await page.locator("[data-planche-menu-item='ouvrir']").click();
      // Déjà ouverte une fois, la Planche passe de « Dans le compte » à « Dans ce navigateur ».
      await page.locator("[data-planche-ouvrir-compte='recette-f074-touches'], [data-planche-ouvrir='recette-f074-touches']").first().click();
      await page.waitForFunction((id) => Boolean(window.fadiPlanche?.modele().racine.occurrences[id]), angle.occurrence, { timeout: 30000 });
      const vue = page.locator(".planche-vue").first();
      const etat = () => page.evaluate(() => ({ modele: JSON.stringify(window.fadiPlanche.modele()), pas: window.fadiPlanche.pas() }));
      const avant = await etat();
      const carteDe = (id) => page.locator(`[data-carte-escalier-bim-natif="${id}"][data-escalier-bim-moteur-plan="ok"]`);
      const active = (carte) => carte.evaluate((e) => e === document.activeElement);
      const activer = async () => { await vue.focus(); for (const t of ["Control+Shift+Space", "Shift+B", "Shift+Digit6"]) await page.keyboard.press(t); };

      // Sans escalier choisi : la raison est dite, rien ne s'ouvre.
      await page.evaluate(() => window.fadiPlanche.choisir([]));
      await activer();
      await page.getByText(T.choisir, { exact: true }).first().waitFor();
      assert.equal(await page.locator("[data-carte-escalier-bim-natif]").count(), 0);

      for (const largeur of [1280, 390]) {
        await page.setViewportSize({ width: largeur, height: 860 });
        const capture = async (nom, cible) => {
          if (!sortie) return;
          await page.setViewportSize({ width: largeur, height: 1900 });
          await page.mouse.move(1, 1);
          await cible.screenshot({ path: `${sortie}/${nom}-${langue}-${largeur}.png` });
          await page.setViewportSize({ width: largeur, height: 860 });
        };
        await page.evaluate((id) => window.fadiPlanche.choisir([id]), angle.occurrence);
        const carte = carteDe(angle.occurrence);
        await activer();
        await carte.waitFor();
        await page.waitForFunction((id) => document.activeElement?.getAttribute("data-carte-escalier-bim-natif") === id, angle.occurrence);
        assert.equal(await carte.locator(".planche-carte-escalier-aide").evaluate((e) => getComputedStyle(e).visibility), "visible");
        await carte.getByText(T.aide, { exact: true }).waitFor();
        assert.match((await carte.locator('[data-commande-bim="ifc-json"]').innerText()).trim(), T.exporter);

        // Une touche par commande ; un modificateur ne lance rien.
        await page.keyboard.press("Alt+Digit3");
        assert.equal(await carte.locator("[data-escalier-bim-quantites]").count(), 0);
        for (const [touche, attendu] of [["Digit3", "[data-escalier-bim-quantites]"], ["Digit4", "[data-escalier-bim-tremie]"], ["Digit6", "[data-escalier-bim-controles]"], ["Digit5", "[data-escalier-bim-export]"], ["Digit2", "[data-escalier-bim-f10]"]]) {
          await page.keyboard.press(touche);
          await carte.locator(attendu).first().waitFor();
          assert(await active(carte), `la carte garde le clavier après ${touche}`);
        }
        // Clavier AZERTY : Maj+3 écrit « 3 », Maj+4 écrit « 4 » ; la commande part et « Mesures » reste vide.
        const mesures = () => page.locator("[data-planche-mesures]").first().evaluate((e) => ("value" in e ? e.value : e.textContent) ?? "");
        const mesuresAvant = await mesures();
        for (const [chiffre, code, vk, attendu] of [["3", "Digit3", 51, "[data-escalier-bim-quantites]"], ["4", "Digit4", 52, "[data-escalier-bim-tremie]"], ["6", "Numpad6", 102, "[data-escalier-bim-controles]"]]) {
          await presser({ key: chiffre, code, text: chiffre, windowsVirtualKeyCode: vk, modifiers: 8 });
          await carte.locator(attendu).first().waitFor();
          assert(await active(carte), `la carte garde le clavier après Maj+${chiffre}`);
          assert.equal(await mesures(), mesuresAvant, "le chiffre n'ouvre pas de saisie dans « Mesures »");
        }
        // Suppr, Retour arrière et un chiffre sans commande n'atteignent pas le dessin.
        for (const t of ["Delete", "Backspace", "Digit8"]) await page.keyboard.press(t);
        assert.equal(await mesures(), mesuresAvant);
        assert(await page.evaluate((id) => Boolean(window.fadiPlanche.modele().racine.occurrences[id]), angle.occurrence), "l'escalier est toujours là");
        assert(await active(carte), "la carte garde le clavier");
        // Même retour du clavier après un clic : Suppr laisse l'escalier, un signe n'ouvre pas de saisie.
        for (const [commande, attendu] of [["quantitatifs", "[data-escalier-bim-quantites]"], ["controles", "[data-escalier-bim-controles]"]]) {
          await carte.locator(`[data-commande-bim="${commande}"]`).click();
          await carte.locator(attendu).first().waitFor();
          await page.waitForFunction((c) => document.activeElement?.getAttribute("data-commande-bim") === c, commande);
          for (const t of ["Delete", "Backspace", "NumpadSubtract"]) await page.keyboard.press(t);
          assert(await page.evaluate((id) => Boolean(window.fadiPlanche.modele().racine.occurrences[id]), angle.occurrence), "l'escalier est toujours là après un clic puis Suppr");
          assert.equal(await mesures(), mesuresAvant);
        }
        // Entrée sur un bouton : le focus y revient après le calcul, la tabulation continue de là.
        await carte.locator('[data-commande-bim="controles"]').focus();
        await page.keyboard.press("Enter");
        await page.waitForFunction(() => document.activeElement?.getAttribute("data-commande-bim") === "controles");
        await page.keyboard.press("Tab");
        assert(await carte.evaluate((e) => {
          const bouton = e.querySelector('[data-commande-bim="controles"]'), suite = document.activeElement;
          return Boolean(suite && suite !== bouton && bouton.compareDocumentPosition(suite) & Node.DOCUMENT_POSITION_FOLLOWING);
        }), "la tabulation continue après le bouton utilisé");
        await carte.focus();
        await page.keyboard.press("Digit2");
        await carte.locator("[data-escalier-bim-f10]").first().waitFor();
        // C : sans effet tant que la coupe est repliée ou sans plan, puis calcule ; jamais depuis la liste de choix.
        const f10 = carte.locator("[data-escalier-bim-f10]"), choix = f10.locator("[data-escalier-bim-choix-coupe]");
        await page.keyboard.press("c");
        assert.equal(await f10.locator('[data-escalier-bim-coupe="c1"]').count(), 0);
        await f10.locator('[data-section-pliable="coupe"] summary').click();
        await choix.selectOption("c1");
        await choix.focus();
        await page.keyboard.press("Digit3");
        assert.equal(await carte.locator("[data-escalier-bim-quantites]").count(), 0, "une touche dans un champ ne lance rien");
        await carte.focus();
        await page.keyboard.press("c");
        await f10.locator('[data-escalier-bim-coupe="c1"] svg').waitFor();
        assert(await carte.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), "la carte ne déborde pas");
        assert.deepEqual(await carte.locator("button").evaluateAll((bs) => bs.filter((b) => {
          const textes = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
          for (let t; (t = textes.nextNode());) for (const { index, 0: mot } of t.data.matchAll(/\S+/g)) {
            const r = document.createRange(); r.setStart(t, index); r.setEnd(t, index + mot.length);
            if (r.getClientRects().length > 1) return true;
          }
          return false;
        }).map((b) => b.textContent)), [], "aucun mot de bouton coupé en deux");
        await capture("coupe", carte);
        await page.keyboard.press("Digit5");
        await carte.locator("[data-escalier-bim-export]").first().waitFor();
        await capture("exporter", carte);
        // Une séquence en trois temps traverse la carte : Maj+4 ouvre Chiffrage, pas la commande 4.
        for (const t of ["Control+Shift+Space", "Shift+B", "Shift+Digit4"]) await page.keyboard.press(t);
        await page.waitForFunction(() => window.fadiPlanche.panneau() === "chiffrage");
        assert.equal(await page.locator("[data-planche-deux-temps]").count(), 0, "la séquence est finie");
        // Pousser/Tirer change de mode sur « Maj » frappé seul (témoin) ; Maj+3 gardé par la carte n'en est pas un.
        const outil = () => page.evaluate(() => JSON.stringify(window.fadiPlanche.etatOutil()));
        await vue.focus();
        await page.keyboard.press("p");
        await page.evaluate((id) => window.fadiPlanche.choisir([id]), angle.occurrence);
        const mode = await outil();
        await page.keyboard.press("Shift");
        await page.waitForFunction((m) => JSON.stringify(window.fadiPlanche.etatOutil()) !== m, mode);
        await page.keyboard.press("Shift");
        await page.waitForFunction((m) => JSON.stringify(window.fadiPlanche.etatOutil()) === m, mode);
        await activer();
        await page.waitForFunction((id) => document.activeElement?.getAttribute("data-carte-escalier-bim-natif") === id, angle.occurrence);
        assert.equal(await outil(), mode, "Pousser/Tirer reste actif sous la carte");
        await page.keyboard.press("Shift+Digit3");
        await carte.locator("[data-escalier-bim-quantites]").first().waitFor();
        await page.keyboard.press("Shift+Delete");
        assert.equal(await outil(), mode, "Maj avec une touche de la carte ne change pas le mode de l'outil");
        await vue.focus();
        await page.keyboard.press("Space");
        await page.evaluate((id) => window.fadiPlanche.choisir([id]), angle.occurrence);
        await activer();
        await page.waitForFunction((id) => document.activeElement?.getAttribute("data-carte-escalier-bim-natif") === id, angle.occurrence);
        // Échap rend la main au dessin ; les touches n'agissent plus sur la carte.
        await page.keyboard.press("Escape");
        assert(await vue.evaluate((e) => e === document.activeElement), "Échap rend la main au dessin");
        assert.equal(await carte.locator(".planche-carte-escalier-aide").evaluate((e) => getComputedStyle(e).visibility), "hidden");

        // Forme hélicoïdale : 7 ouvre la réédition native.
        await page.evaluate((id) => window.fadiPlanche.choisir([id]), vis.occurrence);
        const ronde = carteDe(vis.occurrence);
        await activer();
        await page.waitForFunction((id) => document.activeElement?.getAttribute("data-carte-escalier-bim-natif") === id, vis.occurrence);
        await capture("modifier-forme", ronde);
        await page.keyboard.press("Digit7");
        const dialogue = page.locator("[data-extension-saisie], dialog[open], [role=dialog]").first();
        await dialogue.waitFor();
        await page.keyboard.press("Escape");
        await dialogue.waitFor({ state: "hidden" });

        // Valeurs de foulée vides du balancé : annoncées pliées au contrôle avant export IFC, sans alerte.
        await vue.focus();
        for (const t of ["Control+Shift+Space", "u"]) await page.keyboard.press(t);
        const ifc = page.locator("[data-planche-ifc]");
        await ifc.waitFor();
        await ifc.locator("[data-planche-commande='controler-ifc']").click();
        const vides = ifc.locator('[data-section-pliable="foulees-vides"]');
        await vides.and(page.locator(":not([open])")).waitFor();
        assert.match((await vides.locator("summary").innerText()).trim(), T.vides);
        assert.equal(await vides.locator(".est-alerte").count(), 0);
        await capture("foulee-vide-pliee", ifc.locator("[data-planche-ifc-constats]"));
        await vides.locator("summary").click();
        await vides.getByText(T.volee, { exact: true }).waitFor();
        await capture("foulee-vide-ouverte", ifc.locator("[data-planche-ifc-constats]"));
      }
      assert.deepEqual(await etat(), avant, "aucune touche de ce parcours n'écrit dans le dessin");
    }

    // Écran tactile : ni touches, ni rappel du raccourci, ni aide.
    const session = await ctx.newCDPSession(page);
    await session.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
    await session.send("Emulation.setEmitTouchEventsForMouse", { enabled: true, configuration: "mobile" });
    await session.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 1900, deviceScaleFactor: 2, mobile: true });
    await page.waitForFunction(() => matchMedia("(pointer: coarse)").matches);
    await page.evaluate((id) => window.fadiPlanche.choisir([id]), angle.occurrence);
    await page.locator(".planche-vue").first().focus();
    for (const t of ["Control+Shift+Space", "Shift+B", "Shift+Digit6"]) await page.keyboard.press(t);
    const tactile = page.locator(`[data-carte-escalier-bim-natif="${angle.occurrence}"][data-escalier-bim-moteur-plan="ok"]`);
    await tactile.waitFor();
    for (const e of [...await tactile.locator("kbd").all(), tactile.locator(".planche-carte-escalier-aide")]) assert.equal(await e.isVisible(), false);
    if (sortie) await tactile.screenshot({ path: `${sortie}/tactile-390.png` });
  });
  const fin = await serveur();
  assert.deepEqual(fin.modele, depart.modele, "le modèle du compte est inchangé");
  assert.deepEqual(erreurs, []);
  console.log("Touches de la carte Escaliers : tout est vert.");
} finally { await browser.close(); }
