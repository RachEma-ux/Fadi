/**
 * Recette DC-0 : un composant dynamique se recalcule à sa nouvelle longueur au lieu d'être étiré.
 * - outil Échelle × 3 sur une étagère de 2 m : 6,00 m, tablettes recalculées, échelle 1, un seul pas ; l'autre ne bouge pas ;
 * - les deux tailles font deux lignes de nomenclature (« Étagère », « Étagère 6,00 m ») ; Annuler rétablit tout ;
 * - axe sans option : l'objet est étiré et l'outil nomme l'axe ;
 * - dessin d'avant le lot : rien ne change à l'ouverture, le panneau l'annonce, la modification suivante reprend la
 *   taille affichée, le dit, et s'annule avec elle ;
 * - le dessin est relu tel quel depuis le serveur ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-dynamique-longueur LARGEUR=1280 LANGUE=fr-CH node apps/web/e2e/planche-dynamique-longueur.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-dynamique-longueur";
const LARGEUR = Number(process.env.LARGEUR ?? 1280);
const LANGUE = process.env.LANGUE ?? "fr-CH";
const EN = LANGUE.startsWith("en");
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: LARGEUR, height: LARGEUR < 800 ? 844 : 800 }, deviceScaleFactor: 1, locale: LANGUE, ...(LARGEUR < 800 ? { hasTouch: true, isMobile: true } : {}) }));
if (EN) await context.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
const page = await context.newPage();
page.setDefaultTimeout(30_000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `dc0-${Date.now()}@example.com`, "planche-dc0-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
const ouvrir = async () => {
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60_000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
};
await ouvrir();
await page.locator("[data-planche-menu-ouvrir]").click();
await page.locator('[data-planche-menu-item="extensions"]').click();
await page.locator('[data-planche-extension-interrupteur="dynamiques"]').click();
await page.waitForFunction(() => document.querySelector('[data-planche-extension-interrupteur="dynamiques"]')?.getAttribute("aria-checked") !== "false");
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");

/** L'étagère du jeu d'essai, réduite à une tablette répétée selon LenX, posée deux fois. */
const graine = (echelle) => {
  const g = JSON.parse(readFileSync(new URL("./donnees/sandbox-etagere-dynamique.json", import.meta.url), "utf8"));
  const [o] = Object.values(g.modele.racine.occurrences);
  const d = g.modele.definitions[o.definition];
  const objet = d.dynamique.regles.find((r) => r.attribut === "Copies")?.objet ?? Object.keys(d.contenu.occurrences)[0];
  for (const id of Object.values(d.dynamique.copies ?? {}).flat()) delete d.contenu.occurrences[id];
  const ids = Array.from({ length: 4 }, (_, k) => `o80${k}`);
  d.contenu.occurrences = { [objet]: { ...d.contenu.occurrences[objet], transformation: [0.05, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } };
  ids.forEach((id, k) => { d.contenu.occurrences[id] = { ...d.contenu.occurrences[objet], id, transformation: [0.05, 0, 0, (k + 1) * 0.5, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }; });
  d.dynamique = { parametres: [{ nom: "LenX", valeur: "2 m", option: { libelle: "Largeur" } }, { nom: "Repere", valeur: "A", option: { libelle: "Repère" } }], copies: { [objet]: ids },
    regles: [{ objet, attribut: "Copies", formule: "=CEILING(LenX/0.5,1)" }, { objet, attribut: "X", formule: "=Copy*LenX/CEILING(LenX/0.5,1)" }] };
  g.modele.racine.occurrences = { [o.id]: { ...o, transformation: [echelle, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, o901: { ...o, id: "o901", transformation: [1, 0, 0, 0, 0, 1, 0, 2, 0, 0, 1, 0, 0, 0, 0, 1] } };
  g.modele.prochainId = Math.max(g.modele.prochainId, 1000);
  return { texte: JSON.stringify(g), id: o.id, definition: o.definition };
};
const semer = async (g) => {
  await attendreSynchroAuRepos(page, { envoiAccepte: true });
  await page.evaluate((valeur) => new Promise((ok, ko) => {
    const q = indexedDB.open("fadi-local");
    q.onerror = () => ko(q.error);
    q.onsuccess = () => {
      const tx = q.result.transaction("keyValue", "readwrite");
      tx.objectStore("keyValue").put({ key: "sandbox-planche-brouillon", value: valeur, updatedAt: new Date().toISOString() });
      tx.oncomplete = () => { q.result.close(); ok(null); };
      tx.onerror = () => ko(tx.error);
    };
  }), g.texte);
  await page.reload();
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60_000 });
  await page.waitForFunction((id) => !!window.fadiPlanche?.modele().racine.occurrences[id], g.id);
};
const etat = (id) => page.evaluate((i) => {
  const m = window.fadiPlanche.modele();
  const o = m.racine.occurrences[i];
  const d = m.definitions[o.definition];
  return { echelle: Number(o.transformation[0].toFixed(4)), z: Number(o.transformation[10].toFixed(4)), objets: Object.keys(d.contenu.occurrences).length, nom: d.nom, longueur: d.dynamique.parametres[0].valeur, definition: o.definition, pas: window.fadiPlanche.pas() };
}, id);
/** Poignée du milieu de la face haute d'un axe de la boîte de l'objet, puis facteur saisi. */
const agrandir = async (id, axe, facteur) => {
  await page.evaluate((i) => window.fadiPlanche.choisir([i]), id);
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.locator("[data-planche-cadrer]").first().click();
  await page.keyboard.press("s");
  await page.waitForFunction(() => window.fadiPlanche.outil() === "echelle");
  const p = await page.evaluate(([i, a]) => {
    const m = window.fadiPlanche.modele();
    const mul = (M, q) => ({ x: M[0] * q.x + M[1] * q.y + M[2] * q.z + M[3], y: M[4] * q.x + M[5] * q.y + M[6] * q.z + M[7], z: M[8] * q.x + M[9] * q.y + M[10] * q.z + M[11] });
    const pts = [];
    const lire = (c, f) => {
      for (const s of Object.values(c.sommets)) pts.push(f(s.position));
      for (const o of Object.values(c.occurrences)) lire(m.definitions[o.definition].contenu, (q) => f(mul(o.transformation, q)));
    };
    const o = m.racine.occurrences[i];
    lire(m.definitions[o.definition].contenu, (q) => mul(o.transformation, q));
    const b = (k) => [Math.min(...pts.map((q) => q[k])), Math.max(...pts.map((q) => q[k]))];
    const c = {};
    for (const k of ["x", "y", "z"]) { const [u, v] = b(k); c[k] = k === a ? v : (u + v) / 2; }
    return window.fadiPlanche.versEcran(c);
  }, [id, axe]);
  const cadre = await page.locator("[data-planche-vue] canvas").first().boundingBox();
  await page.mouse.move(cadre.x + p.x, cadre.y + p.y);
  await page.mouse.click(cadre.x + p.x, cadre.y + p.y);
  await page.waitForFunction(() => window.fadiPlanche.etatOutil()?.etape === 2);
  await page.keyboard.type(String(facteur));
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.fadiPlanche.etatOutil()?.etape === 1);
};

const g = graine(1);
await semer(g);
const autre = await etat(g.id);
if (LARGEUR >= 800) {
  // L'outil Échelle demande une poignée précise : contrôlé à l'écran large, la même machine sert au téléphone.
  const avant = await etat("o901");
  await agrandir("o901", "x", 3);
  const e = await etat("o901");
  check("Échelle × 3 : 6 m, 13 objets, échelle 1, un seul pas", e.longueur === "6 m" && e.objets === 13 && e.echelle === 1 && e.pas === avant.pas + 1, JSON.stringify(e));
  check("la copie agrandie garde le nom d'origine suivi de sa dimension", e.nom === "Étagère 6,00 m", e.nom);
  check("l'autre copie ne bouge pas", JSON.stringify({ ...(await etat(g.id)), pas: 0 }) === JSON.stringify({ ...autre, pas: 0 }));
  await page.screenshot({ path: `${OUT}/echelle-${LARGEUR}.png` });
  await page.keyboard.press("Control+z");
  check("Annuler rétablit la copie et sa définition", (await etat("o901")).definition === avant.definition && (await etat("o901")).echelle === 1);
  await page.keyboard.press("Control+y");
  await agrandir("o901", "z", 2);
  const y = await page.evaluate(() => window.fadiPlanche.etatOutil().erreur);
  check("axe sans option : étiré, et l'outil nomme l'axe", (await etat("o901")).z === 2 && /LenZ/.test(y ?? ""), y);
  const texte = await page.locator("body").innerText();
  check("le message de l'outil est affiché dans la langue", (EN ? /stretched along LenZ, not recalculated/ : /étiré sur LenZ, pas recalculé/).test(texte));
  await page.screenshot({ path: `${OUT}/axe-sans-option-${LARGEUR}.png` });
  // Relu du serveur dans un navigateur sans brouillon.
  await attendreSynchroAuRepos(page, { envoiAccepte: true });
  const attendu = await page.evaluate(() => JSON.stringify(window.fadiPlanche.modele().definitions[window.fadiPlanche.modele().racine.occurrences.o901.definition].dynamique.nomme));
  await page.reload();
  await page.waitForFunction(() => !!window.fadiPlanche?.modele().racine.occurrences.o901);
  check("dessin relu à l'identique", (await page.evaluate(() => JSON.stringify(window.fadiPlanche.modele().definitions[window.fadiPlanche.modele().racine.occurrences.o901.definition].dynamique.nomme))) === attendu, attendu);
}

// Dessin d'avant le lot : une étagère étirée × 3.
await ouvrir();
await semer(graine(3));
check("ancien dessin : rien ne change à l'ouverture", (await etat(g.id)).echelle === 3 && (await etat(g.id)).objets === 5);
if (LARGEUR < 800) await page.evaluate(() => window.fadiPlanche.choisir([]));
await page.evaluate((id) => window.fadiPlanche.choisir([id]), g.id);
const icone = page.locator('[data-planche-panneau-icone="dynamique"]');
await icone.scrollIntoViewIfNeeded();
await icone.click();
const panneau = page.locator('[data-planche-dynamique="dynamique"]');
await panneau.waitFor();
const annonce = await panneau.locator("[data-planche-dynamique-avis]").innerText();
check("le panneau annonce la reprise", (EN ? /stretched to 6[.,]00 m/ : /étiré à 6,00 m/).test(annonce), annonce.replace(/\s+/g, " "));
check("ce n'est pas une erreur à corriger", (await panneau.locator("[data-planche-dynamique-erreurs]").count()) === 0);
await panneau.locator("[data-planche-dynamique-avis]").scrollIntoViewIfNeeded();
const boite = await panneau.locator("[data-planche-dynamique-avis]").evaluate((e) => e.scrollWidth - e.clientWidth);
check("l'avis tient dans la largeur du panneau", boite <= 1, String(boite));
await page.screenshot({ path: `${OUT}/ancien-dessin-${LARGEUR}.png` });
const champ = panneau.locator('[data-planche-dynamique-option="Repere"]');
await champ.fill("B");
await champ.press("Enter");
await page.waitForFunction((id) => window.fadiPlanche.modele().racine.occurrences[id].transformation[0] === 1, g.id);
const repris = await etat(g.id);
check("la modification suivante reprend 6 m et recalcule", repris.longueur === "6 m" && repris.objets === 13 && repris.nom === "Étagère 6,00 m", JSON.stringify(repris));
await page.waitForFunction((re) => new RegExp(re).test(document.body.innerText), EN ? "Displayed size applied: 6[.,]00 m" : "Taille affichée reprise : 6,00 m");
check("un message dit la taille reprise", true);
await page.screenshot({ path: `${OUT}/taille-reprise-${LARGEUR}.png` });
await page.evaluate(() => document.activeElement?.blur?.());
await page.keyboard.press("Control+z");
await page.waitForFunction((id) => window.fadiPlanche.modele().racine.occurrences[id].transformation[0] === 3, g.id);
check("la reprise s'annule avec la modification", (await etat(g.id)).longueur === "2 m");
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette DC-0 : tout est conforme.");
process.exit(echecs ? 1 : 0);
