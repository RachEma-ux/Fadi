/**
 * F08.10 : assemblages bois dans la Planche, à 1280 et 390 px, en français et en anglais.
 * - Maj+B, 9 ouvre l'outil ; sections pliées, valeurs vides, Confirmer inactif ; deux pièces, cotes, un seul pas ;
 * - aucun débordement, cibles de 44 px, la fin de chaque section défile au-dessus de Confirmer, icône d'alerte sur la
 *   ligne de son texte ; en anglais, décimales au point dans les textes et dans les champs ;
 * - liste de débit : assemblages pliés, CSV, modifier, retirer ; une pièce supprimée retire l'assemblage avec un message.
 * Graine : `donnees/planche-assemblages-bois.json` (montant et traverse, longeron et entretoise croisés ; cotes d'essai).
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-assemblages-bois node apps/web/e2e/planche-assemblages-bois.mjs
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(BASE).hostname)) throw Error("Serveur de recette local requis.");
const OUT = process.env.OUT ?? "atelier-captures/planche-assemblages-bois";
mkdirSync(OUT, { recursive: true });
const modele = JSON.parse(readFileSync(new URL("./donnees/planche-assemblages-bois.json", import.meta.url), "utf8"));
const graine = JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: "2026-12-22T00:00:00.000Z", modele });
const TEXTES = {
  fr: { titre: "Assemblage bois", consigne: "Saisissez les cotes", mince: "Il ne resterait que 0,05 mm de bois à côté de l'usinage", jeu: "0,2 mm par face", resistance: "Non évalué", cotes: "12 × 48 × 40 mm", debit: "640 mm au lieu de 600 mm", retire: /Assemblage A1 retiré/ },
  en: { titre: "Wood joint", consigne: "Enter the dimensions", mince: "Only 0.05 mm of wood would remain beside the machining", jeu: "0.2 mm per face", resistance: "Not evaluated", cotes: "12 × 48 × 40 mm", debit: "640 mm instead of 600 mm", retire: /Joint A1 removed/ },
};
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

/** Mesures d'une carte : débordement, cibles trop petites, icône d'alerte hors de la ligne de son texte. */
const mesurer = (page, selecteur) => page.locator(selecteur).evaluate((r) => {
  const visible = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
  const boite = r.getBoundingClientRect();
  return {
    deborde: r.scrollWidth > r.clientWidth + 1 || boite.left < -1 || boite.right > innerWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1,
    petites: [...r.querySelectorAll("button, input, summary")].filter(visible).filter((e) => { const b = e.getBoundingClientRect(); return b.height < 43.5 || (b.width < 43.5); }).map((e) => `${e.tagName} ${e.textContent.slice(0, 20)} ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`),
    icones: [...r.querySelectorAll(".planche-section-resume.est-alerte")].filter(visible).filter((e) => {
      const i = e.querySelector("svg").getBoundingClientRect(), g = document.createRange();
      g.selectNodeContents(e.querySelector("span"));
      const l = g.getClientRects()[0], y = (i.top + i.bottom) / 2;
      return y < l.top || y > l.bottom || i.right > l.left + 1;
    }).map((e) => e.textContent),
    coupes: [...r.querySelectorAll("dt, dd, label > span, p, button > span, header b")].filter((e) => visible(e) && (e.closest("summary") || !e.closest("details:not([open])"))).filter((e) => e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0).map((e) => e.textContent),
    texte: r.innerText,
  };
});

async function parcours(langue, largeur) {
  const T = TEXTES[langue], nom = `${largeur}-${langue}`;
  const contexte = await browser.newContext({ locale: langue === "en" ? "en-GB" : "fr-CH", viewport: { width: largeur, height: largeur < 500 ? 844 : 900 }, hasTouch: largeur < 500 });
  await contexte.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
  const page = await contexte.newPage();
  page.setDefaultTimeout(25000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(String(e)));
  const capture = (x) => page.screenshot({ path: `${OUT}/${nom}-${x}.png` });
  try {
    await inscrireDansLaPage(page, `assemblages-${randomUUID()}@example.com`, randomUUID(), BASE);
    await page.waitForURL(/\/(accueil|projets)$/);
    await page.goto(`${BASE}/sandbox`);
    await page.locator("[data-planche-vue] canvas").waitFor({ timeout: 60000 });
    await page.waitForFunction(() => !!window.fadiPlanche);
    await attendreSynchroAuRepos(page, { envoiAccepte: true });
    await page.evaluate((v) => new Promise((ok, ko) => {
      const r = indexedDB.open("fadi-local");
      r.onerror = () => ko(r.error);
      r.onsuccess = () => {
        const tx = r.result.transaction("keyValue", "readwrite");
        tx.objectStore("keyValue").put({ key: "sandbox-planche-brouillon", value: v, updatedAt: new Date().toISOString() });
        tx.oncomplete = () => (r.result.close(), ok(null));
      };
    }), graine);
    await page.reload();
    await page.locator("[data-planche-vue] canvas").waitFor({ timeout: 60000 });
    await page.waitForFunction(() => Object.keys(window.fadiPlanche?.modele().racine.occurrences ?? {}).length === 4);

    const vue = page.locator("[data-planche-vue]"), panneau = page.locator("[data-planche-assemblage-bois]");
    const pas = () => page.evaluate(() => window.fadiPlanche.pas());
    const assembles = () => page.evaluate(() => Object.values(window.fadiPlanche.modele().definitions).filter((d) => d.donnees?.["bois-assemblages"]).length);
    const attendreAssembles = (n) => page.waitForFunction((n) => Object.values(window.fadiPlanche.modele().definitions).filter((d) => d.donnees?.["bois-assemblages"]).length === n, n);
    const occurrence = (designation) => page.evaluate((x) => { const m = window.fadiPlanche.modele(); return Object.values(m.racine.occurrences).find((o) => m.definitions[o.definition].piece?.designation === x)?.id; }, designation);
    const cliquer = async (q) => { const e = await pointVisiblePlanche(page, q); await page.mouse.move(e.x - 2, e.y - 2, { steps: 2 }); await page.mouse.click(e.x, e.y); };
    const ouvrir = async (racine, section) => { const d = racine.locator(`[data-section-pliable="${section}"]`); if (!(await d.evaluate((e) => e.open))) await d.locator("summary").click(); };
    const remplir = async (valeurs) => { for (const [k, v] of Object.entries(valeurs)) await panneau.locator(`[data-assemblage-champ="${k}"]`).fill(v); };
    const confirmer = panneau.locator("[data-assemblage-confirmer]");
    const saine = (m, ou) => {
      assert.equal(m.deborde, false, `${nom} ${ou} : débordement`);
      assert.deepEqual(m.petites, [], `${nom} ${ou} : cibles de moins de 44 px`);
      assert.deepEqual(m.coupes, [], `${nom} ${ou} : textes coupés`);
      assert.deepEqual(m.icones, [], `${nom} ${ou} : icône d'alerte séparée de son texte`);
      if (langue === "en") assert.doesNotMatch(m.texte, /\d,\d/, `${nom} ${ou} : décimale à la virgule en anglais`);
    };

    await vue.focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("Shift+B");
    await page.locator('[data-planche-deux-temps-commande="outil:assemblage-bois"]').waitFor();
    await page.keyboard.press("9");
    await panneau.waitFor();
    assert.equal(await panneau.locator("details[open]").count(), 0, "sections pliées par défaut");
    assert.ok(await confirmer.isDisabled());
    saine(await mesurer(page, "[data-planche-assemblage-bois]"), "ouverture");
    const titre = await panneau.locator("header b").evaluate((b) => {
      const g = document.createRange();
      g.selectNodeContents(b.querySelector("span"));
      return { lignes: new Set([...g.getClientRects()].map((r) => Math.round(r.top))).size, infobulle: b.title, entete: b.parentElement.innerText };
    });
    assert.equal(titre.lignes, 1, `${nom} : titre sur une seule ligne`);
    const infobulle = /^(.+) \((.+, 9)\)$/.exec(titre.infobulle);
    assert.equal(infobulle?.[1], T.titre, `${nom} : nom de l'outil, puis raccourci, dans l'infobulle « ${titre.infobulle} »`);
    assert.ok(!titre.entete.includes(infobulle[2]), `${nom} : raccourci absent de l'en-tête`);
    await capture("1-ouverture");

    // Traverse puis montant ; valeurs saisies à la virgule dans les deux langues.
    await cliquer({ x: 0.4, y: -0.02, z: 0.45 });
    await cliquer({ x: 0, y: -0.03, z: 0.75 });
    await ouvrir(panneau, "cotes");
    assert.equal(await panneau.locator('[data-assemblage-champ="epaisseur"]').inputValue(), "", "aucune valeur proposée");
    await remplir({ epaisseur: "12", largeur: "48", longueur: "40", decalage: "0" });
    await ouvrir(panneau, "jeu");
    await remplir({ jeu: "0,2", fond: "1" });
    assert.equal(await panneau.locator('[data-assemblage-champ="jeu"]').inputValue(), langue === "en" ? "0.2" : "0,2");
    for (const s of ["pieces", "debit", "controles"]) await ouvrir(panneau, s);
    await page.waitForFunction(() => !document.querySelector("[data-assemblage-confirmer]").disabled);
    const m = await mesurer(page, "[data-planche-assemblage-bois]");
    saine(m, "saisie");
    for (const x of [T.jeu, T.cotes, T.debit, T.resistance]) assert.ok(m.texte.includes(x), `${nom} : « ${x} » attendu dans ${m.texte}`);
    // La dernière ligne de chaque section ouverte défile jusqu'au-dessus de Confirmer.
    const caches = await panneau.evaluate((r) => {
      const corps = r.querySelector("[data-assemblage-corps]"), haut = r.querySelector("footer").getBoundingClientRect().top;
      return [...corps.querySelectorAll("details")].filter((d) => { corps.scrollTop += d.getBoundingClientRect().bottom - corps.getBoundingClientRect().bottom + 4; return d.lastElementChild.getBoundingClientRect().bottom > haut + 0.5; }).map((d) => d.dataset.sectionPliable);
    });
    assert.deepEqual(caches, [], `${nom} : sections cachées par Confirmer`);
    await capture("2-saisie-fin");
    await panneau.locator("[data-assemblage-corps]").evaluate((e) => { e.scrollTop = 0; });
    await capture("2-saisie-haut");
    // Trop peu de bois à côté du tenon : refusé avant de confirmer, avec la mesure.
    await remplir({ largeur: "59,9" });
    await page.waitForFunction((x) => document.querySelector("[data-assemblage-controles]")?.textContent.includes(x), T.mince);
    assert.ok(await confirmer.isDisabled(), `${nom} : Confirmer inactif`);
    await panneau.locator('[data-section-pliable="controles"] > summary').scrollIntoViewIfNeeded();
    // Le refus se lit dans Contrôles ; la barre du bas garde la consigne, que la fenêtre ne recouvre pas.
    const bas = await page.evaluate(() => {
      const c = document.querySelector(".planche-bas .planche-consigne"), b = c.getBoundingClientRect();
      return { texte: document.querySelector(".planche-bas").innerText, haut: b.top, hauteur: b.height, fenetre: document.querySelector("[data-planche-assemblage-bois]").getBoundingClientRect().bottom };
    });
    assert.ok(bas.hauteur > 0 && !bas.texte.includes(T.mince) && bas.texte.includes(T.consigne), `${nom} : consigne attendue en bas : ${JSON.stringify(bas)}`);
    assert.ok(bas.fenetre <= bas.haut + 0.5, `${nom} : la fenêtre recouvre la consigne : ${JSON.stringify(bas)}`);
    await capture("2-refus-mesure");
    await remplir({ largeur: "48" });
    await page.waitForFunction(() => !document.querySelector("[data-assemblage-confirmer]").disabled);
    const avant = await pas();
    await confirmer.click();
    await attendreAssembles(2);
    assert.equal(await pas(), avant + 1, "un seul pas d'annulation");

    // Second type, sur les deux pièces croisées.
    await panneau.locator('[data-assemblage-type="mi-bois"]').click();
    await cliquer({ x: 0.45, y: -0.8, z: 0.04 });
    await cliquer({ x: 0.1, y: -1.1, z: 0.04 });
    await remplir({ profondeur: "20", jeu: "0,2" });
    await page.waitForFunction(() => !document.querySelector("[data-assemblage-confirmer]").disabled);
    await confirmer.click();
    await attendreAssembles(4);
    await panneau.locator("[data-assemblage-fermer]").click();
    await panneau.waitFor({ state: "detached" });
    await capture("3-assemble");

    // Annuler, puis rétablir.
    await vue.focus();
    await page.keyboard.press("Control+z");
    await attendreAssembles(2);
    await page.keyboard.press("Control+y");
    await attendreAssembles(4);

    // Liste de débit : assemblages pliés, CSV.
    await page.keyboard.press("Alt+Shift+T");
    await page.locator('[data-planche-debit-onglet="assemblages"]').click();
    const liste = page.locator("[data-planche-debit-assemblages]");
    await liste.waitFor();
    assert.equal(await liste.locator("details").count(), 2);
    assert.equal(await liste.locator("details[open]").count(), 0, "assemblages pliés, A1 compris");
    const cote = await page.locator("[data-planche-debit]").evaluate((r) => { const l = []; for (let e = r; e && !e.matches(".planche"); e = e.parentElement) if (e.scrollWidth > e.clientWidth + 1 || e.scrollLeft) l.push(`${e.className} ${e.scrollWidth}/${e.clientWidth}`); return l; });
    assert.deepEqual(cote, [], `${nom} : le débit défile de côté`);
    await capture("4-debit");
    const a1 = liste.locator("details").first(), id = await a1.getAttribute("data-section-pliable");
    await a1.locator("summary").click();
    saine(await mesurer(page, "[data-planche-debit-assemblages]"), "débit");
    await a1.locator("[data-assemblage-retirer]").scrollIntoViewIfNeeded();
    await capture("5-debit-ouvert");
    const [csv] = await Promise.all([page.waitForEvent("download"), page.locator('[data-planche-debit] [data-planche-commande="exporter-debit"]').click()]);
    assert.equal(csv.suggestedFilename(), "assemblages-bois.csv");
    const lignes = readFileSync(await csv.path(), "utf8").trim().split(/\r?\n/);
    assert.ok(lignes.some((l) => l.includes("A1")) && lignes.some((l) => l.includes("A2")), lignes.join("\n"));

    // Modifier : la longueur du tenon change, le même assemblage reste.
    await a1.locator("[data-assemblage-modifier]").click();
    await panneau.waitFor();
    assert.equal(await panneau.locator('[data-assemblage-type="mi-bois"]').isDisabled(), true);
    await ouvrir(panneau, "jeu");
    assert.equal(await panneau.locator('[data-assemblage-champ="jeu"]').inputValue(), langue === "en" ? "0.2" : "0,2");
    await ouvrir(panneau, "cotes");
    await remplir({ longueur: "30" });
    await page.waitForFunction(() => !document.querySelector("[data-assemblage-confirmer]").disabled);
    await capture("6-modifier");
    await confirmer.click();
    await panneau.waitFor({ state: "detached" });
    assert.equal(await page.evaluate((id) => Object.values(window.fadiPlanche.modele().definitions).some((d) => JSON.stringify(d.donnees?.["bois-assemblages"] ?? "").includes(id) && JSON.stringify(d.donnees["bois-assemblages"]).includes("0.03")), id), true);

    // Supprimer le montant : l'assemblage quitte la traverse, avec un message ; Annuler rend les deux.
    const montant = await occurrence("Montant");
    await page.evaluate((x) => window.fadiPlanche.choisir([x]), montant);
    await vue.focus();
    await page.keyboard.press("Delete");
    await attendreAssembles(2);
    const avis = page.locator("[data-planche-assemblage-avis]");
    await avis.waitFor();
    const lu = await mesurer(page, "[data-planche-assemblage-avis]");
    saine(lu, "message");
    assert.match(lu.texte, T.retire);
    await capture("7-piece-supprimee");
    await vue.focus();
    await page.keyboard.press("Control+z");
    await attendreAssembles(4);
    await avis.waitFor({ state: "detached" });

    // Retirer depuis la liste.
    await page.keyboard.press("Alt+Shift+T");
    await page.locator('[data-planche-debit-onglet="assemblages"]').click();
    await liste.locator("details").first().locator("summary").click();
    await liste.locator("[data-assemblage-retirer]").first().click();
    await attendreAssembles(2);
    assert.equal(await assembles(), 2);
    assert.deepEqual(erreurs, [], `${nom} : erreurs JavaScript`);
    console.log(`✓ ${nom}`);
  } catch (e) {
    await capture("echec").catch(() => {});
    throw new Error(`${nom} : ${e.message}`, { cause: e });
  } finally {
    await contexte.close();
  }
}

try {
  for (const largeur of [1280, 390]) await Promise.all(["fr", "en"].map((l) => parcours(l, largeur)));
  console.log("F08.10 : assemblages bois à 1280 et 390 px, français et anglais.");
} finally {
  await browser.close();
}
