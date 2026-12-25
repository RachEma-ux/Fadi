/**
 * Console de Studio : rail d'icônes des panneaux et recherche d'outil (`/studio/console/outil`).
 * - ordinateur : Propriétés ouvert au premier usage, un seul panneau à la fois, choix gardé au rechargement, même fermé ;
 * - Ctrl+Maj+1 à 9 lus sur la touche physique (le caractère d'un clavier suisse n'y change rien) ;
 * - une sélection marque l'icône Propriétés sans ouvrir de panneau ;
 * - la loupe ouvre la recherche, titre au-dessus du champ, et la commande choisie se lance ;
 * - téléphone : rien d'ouvert au départ, le panneau monte du bas, la barre d'outils reste au-dessus de la barre du bas ;
 * - français et anglais, aucune erreur JavaScript. Aucun projet, aucune donnée.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/studio-console-rail";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const TEXTES = {
  fr: { proprietes: "Propriétés", elements: "Éléments", recherche: "Rechercher un outil ou une commande", ligne: "ligne", indisponible: "Indisponible dans la Console" },
  en: { proprietes: "Properties", elements: "Elements", recherche: "Search for a tool or command", ligne: "line", indisponible: "Not available in the Console" },
};

async function jouer(largeur, langue) {
  const tel = largeur < 541, T = TEXTES[langue], la = `${largeur} px, ${langue}`;
  const c = await browser.newContext({ viewport: { width: largeur, height: tel ? 844 : 900 }, locale: "fr-CH", hasTouch: tel, isMobile: tel, deviceScaleFactor: 2 });
  const page = await c.newPage();
  page.setDefaultTimeout(30000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `console-rail-${largeur}-${langue}-${Date.now()}@example.com`, "console-rail-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.evaluate((l) => localStorage.setItem("fadi.langue", l), langue);
  const rail = page.locator("[data-studio-rail]"), bouton = (id) => rail.locator(`[data-studio-rail-panneau="${id}"]`);
  const aller = async (domaine) => { await page.goto(`${BASE}/studio/console/outil?domaine=${domaine}`); await rail.waitFor(); };
  const ouverts = () => page.locator("[data-studio-panneau]").evaluateAll((l) => l.filter((e) => e.offsetParent !== null).map((e) => e.dataset.studioPanneau));
  const attendre = (ids) => page.waitForFunction((a) => JSON.stringify([...document.querySelectorAll("[data-studio-panneau]")].filter((e) => e.offsetParent !== null).map((e) => e.dataset.studioPanneau)) === a, JSON.stringify(ids));
  const photo = (nom) => page.screenshot({ path: `${OUT}/${nom}-${largeur}-${langue}.png` });

  await aller("dessin");
  assert.deepEqual(await ouverts(), tel ? [] : ["proprietes"], `${la} : premier usage`);
  assert.deepEqual(await rail.locator("button").evaluateAll((l) => l.map((b) => b.dataset.studioRailPanneau)), ["proprietes", "elements"], `${la} : un bouton par panneau`);
  await page.waitForFunction((t) => document.querySelector("[data-studio-rail-panneau=proprietes]").innerText.includes(t), T.proprietes);
  assert.equal(await page.locator('[data-studio-actions-espace] [data-studio-commande="palette"]').count(), 0, `${la} : un seul bouton de recherche`);
  const vide = await page.locator("[data-studio-canevas]").evaluate((e) => e.getBoundingClientRect().bottom - e.querySelector(".studio-sheet svg").getBoundingClientRect().bottom);
  assert.ok(vide <= 2, `${la} : la feuille va jusqu'en bas (${vide} px vides)`);

  // Un message long, posé dans la zone d'avis hors tracé, se lit en entier : il recouvre la feuille et ne défile pas.
  for (const l of [...new Set([largeur, 700])]) {
    await page.setViewportSize({ width: l, height: 844 });
    const zone = await page.evaluate((texte) => {
      const avis = document.querySelector(".studio-canevas-avis[data-studio-avis-hors-trace]"), p = document.createElement("p");
      p.className = "studio-info"; p.textContent = texte;
      const garde = [...avis.childNodes];
      avis.replaceChildren(p);
      const z = avis.getBoundingClientRect(), t = p.getBoundingClientRect();
      const mesure = { dedans: t.top >= z.top - 1 && t.bottom <= z.bottom + 1, hauteur: t.height, cache: avis.scrollHeight - avis.clientHeight };
      avis.replaceChildren(...garde);
      return mesure;
    }, "Message long de la recette. ".repeat(6).trim());
    assert.ok(zone.dedans && zone.cache <= 1 && zone.hauteur > 20, `${la} : message long entier à ${l} px (${JSON.stringify(zone)})`);
  }
  await page.setViewportSize({ width: largeur, height: tel ? 844 : 900 });

  if (tel) {
    await photo("1-ferme");
    const [barre, bas] = await page.evaluate(() => [document.querySelector("[data-studio-palette-outils]").getBoundingClientRect().bottom, innerHeight - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--fd-barre-bas-reelle")) || 0)]);
    assert.ok(barre <= bas, `${la} : barre d'outils au-dessus de la barre du bas (${barre} ≤ ${bas})`);
    const tailles = await page.locator("[data-studio-rail] button, [data-studio-recherche-outil]").evaluateAll((l) => l.map((b) => Math.min(b.offsetWidth, b.offsetHeight)));
    assert.ok(tailles.every((t) => t >= 44), `${la} : cibles de 44 px (${tailles})`);
    await bouton("proprietes").tap();
    await attendre(["proprietes"]);
    await photo("2-proprietes");
    await bouton("elements").tap();
    await attendre(["elements"]);
    await page.locator('[data-studio-panneau-fermer="elements"]').tap();
    await attendre([]);
    await page.reload();
    await rail.waitFor();
    assert.deepEqual(await ouverts(), [], `${la} : fermé au rechargement`);
  } else {
    await photo("2-proprietes");
    const large = () => page.locator("[data-studio-canevas]").evaluate((e) => e.clientWidth);
    const avant = await large();
    await bouton("elements").click();
    await attendre(["elements"]);
    await bouton("elements").click();
    await attendre([]);
    assert.ok((await large()) > avant + 300, `${la} : le dessin prend la place`);
    await page.reload();
    await rail.waitFor();
    assert.deepEqual(await ouverts(), [], `${la} : panneau fermé gardé au rechargement`);
    // Clavier suisse : Ctrl+Maj+2 donne le caractère « " » ; la touche physique compte.
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "\"", code: "Digit2", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })));
    await attendre(["elements"]);
    await page.locator('[data-studio-panneau-fermer="elements"]').click();
    await attendre([]);
    assert.equal(await bouton("elements").evaluate((b) => b === document.activeElement), true, `${la} : le focus revient à l'icône`);
    await page.keyboard.press("ArrowUp");
    assert.equal(await bouton("proprietes").evaluate((b) => b === document.activeElement), true, `${la} : flèches sur le rail`);
    await photo("1-ferme");

    // Un objet dessiné puis choisi : l'icône est marquée, aucun panneau ne s'ouvre.
    const feuille = () => page.locator("[data-studio-canevas] svg").first().boundingBox();
    const libre = await feuille();
    await page.mouse.click(libre.x + libre.width / 2, libre.y + libre.height / 2);
    await page.keyboard.press("l");
    await page.locator(".studio-canevas-avis:not([data-studio-avis-hors-trace])").waitFor({ state: "attached" });
    const vue = await feuille();
    await page.mouse.click(vue.x + vue.width * 0.4, vue.y + vue.height * 0.4);
    await page.locator(".studio-canevas-avis .studio-mesures").waitFor();
    assert.deepEqual(await feuille(), vue, `${la} : la feuille ne bouge pas entre deux clics`);
    await page.mouse.click(vue.x + vue.width * 0.6, vue.y + vue.height * 0.6);
    await page.keyboard.press("Control+a");
    await page.waitForFunction(() => document.querySelector("[data-studio-rail-panneau=proprietes]").hasAttribute("data-studio-rail-selection"));
    assert.deepEqual(await ouverts(), [], `${la} : la sélection n'ouvre pas de panneau`);
    await bouton("proprietes").hover();
    await photo("4-selection");
  }

  // Recherche d'outil : titre au-dessus du champ, puis lancement.
  await page.locator("[data-studio-recherche-outil]").click();
  const dialogue = page.locator(".studio-dialogue.studio-palette"), champ = page.locator("[data-studio-recherche-palette]");
  await champ.waitFor();
  await page.waitForFunction((t) => document.querySelector("#studio-palette-titre").innerText === t, T.recherche);
  const [titre, saisie] = [await dialogue.locator("h2").boundingBox(), await champ.boundingBox()];
  assert.ok(titre.y + titre.height <= saisie.y && saisie.width > 0.7 * (await dialogue.boundingBox()).width, `${la} : titre au-dessus d'un champ large`);
  await champ.fill(T.ligne);
  await photo("3-recherche");
  const touches = (await dialogue.locator("kbd").allInnerTexts()).map((t) => t.trim());
  assert.ok(touches.includes(la.endsWith("en") ? "Enter" : "Entrée"), `${la} : touche Entrée dans la langue de l'écran (${touches.join(", ")})`);
  assert.equal(/[↵▾]/u.test(await page.locator("[data-studio]").innerText()), false, `${la} : des icônes, pas de caractères`);
  await champ.press("Enter");
  await dialogue.waitFor({ state: "detached" });

  // Domaine dont le panneau lit une étude : jamais ouvert d'office, et il le dit.
  await aller("bim");
  assert.deepEqual(await ouverts(), [], `${la} : panneau indisponible fermé`);
  await page.waitForFunction((t) => document.querySelector("[data-studio-rail-panneau=exigences]").innerText.includes(t), T.indisponible);
  await bouton("exigences").click();
  await attendre(["exigences"]);
  await page.locator('[data-studio-console-indisponible="exigences"]').waitFor();
  assert.deepEqual(erreurs, [], `${la} : aucune erreur JavaScript`);
  await c.close();
  console.log(`✓ ${la}`);
}

await Promise.all([[1280, "fr"], [1280, "en"], [390, "fr"], [390, "en"]].map((a) => jouer(...a)));
await browser.close();
console.log("Rail et recherche de la Console : tous les contrôles passent.");
