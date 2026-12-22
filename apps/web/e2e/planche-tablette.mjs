/**
 * Planche sur tablette, au doigt : de 760 à 1100 px de large, aucune commande du bandeau ne sort de l'écran (celles qui ne
 * tiennent pas sont dans « Plus »), le message et le panneau des étages éclatés se voient sans défiler, le champ des
 * mesures se touche. Debout et couchée, en français et en anglais ; fichier .planche de synthèse, sans donnée de projet.
 */
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const out = process.env.OUT ?? "atelier-captures/planche-tablette";
mkdirSync(out, { recursive: true });
const langues = (process.env.LANGUES ?? "fr,en").split(",");
const { ajouterNiveau, modeleVide, mursDuModele, poserMurs, rattacherAuNiveau } = await tsImport("../../../packages/sandbox-planche-model/src/index.ts", import.meta.url);
const ok = (r) => { assert(r.ok, JSON.stringify(r)); return r; };
const check = (nom, vrai, detail = "") => { console.log(`${vrai ? "OK" : "ÉCHEC"} ${nom}${vrai || !detail ? "" : ` — ${detail}`}`); assert(vrai, `${nom} ${detail}`); };

/** Deux étages de 3 m, quatre murs chacun. */
const modele = (() => {
  let m = modeleVide();
  for (const [i, nom] of ["RDC", "R+1"].entries()) {
    const n = ok(ajouterNiveau(m, { nom, altitude: 3 * i, hauteur: 3 }));
    const r = ok(poserMurs(n.modele, [[[0, 0], [10, 0], [10, 6], [0, 6], [0, 0]].map(([x, y]) => ({ x, y, z: 3 * i }))], { epaisseur: 0.2, hauteur: 2.8, reference: "axe" }));
    const lie = rattacherAuNiveau(r.modele, mursDuModele(r.modele).filter((w) => r.ids.includes(w.id)).map((w) => w.occurrence), n.id);
    assert(lie.modele);
    m = lie.modele;
  }
  return m;
})();
const fichier = (() => {
  const horodatage = new Date().toISOString();
  const brouillon = JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: horodatage, modele });
  return { name: "tablette.planche", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ format: "fadi-planche/1", nom: "Recette tablette", exporteLe: horodatage, empreinte: createHash("sha256").update(brouillon).digest("hex"), modele: brouillon })) };
})();

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
/** Ce qui sort de la Planche ou se recouvre dans le bandeau, commandes affichées et repliées. */
const bandeau = (page) => page.evaluate(() => {
  const cadre = document.querySelector("[data-planche-bandeau]").getBoundingClientRect();
  const boutons = [...document.querySelectorAll("[data-planche-bandeau] button")].map((e) => ({ nom: e.getAttribute("aria-label") ?? e.textContent.trim(), r: e.getBoundingClientRect(), e })).filter((b) => b.r.width > 0);
  const droite = Math.min(cadre.right, innerWidth) + 0.5;
  return {
    hors: boutons.filter((b) => b.r.right > droite || b.r.left < cadre.left - 0.5).map((b) => b.nom),
    couverts: boutons.filter((b) => { const d = document.elementFromPoint(b.r.x + b.r.width / 2, b.r.y + b.r.height / 2); return !(d === b.e || b.e.contains(d)); }).map((b) => b.nom),
    actions: [...document.querySelectorAll("[data-planche-bandeau-actions] button")].length + Number(document.querySelector("[data-planche-bandeau-repliees]").dataset.plancheBandeauRepliees),
    repliees: Number(document.querySelector("[data-planche-bandeau-repliees]").dataset.plancheBandeauRepliees),
    plus: !!document.querySelector("[data-planche-menu-bandeau=plus]"),
    detacher: !!document.querySelector("[data-planche-bandeau-droite] button"),
  };
});
/** L'élément entier est à l'écran, sans défiler. */
const alEcran = (l) => l.evaluate((e) => {
  const r = e.getBoundingClientRect();
  return r.width > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;
});
const enHaut = (page) => page.evaluate(() => window.scrollTo(0, 0));

async function langue(l) {
  const c = await browser.newContext({ locale: l === "en" ? "en-GB" : "fr-CH", viewport: { width: 924, height: 1366 }, hasTouch: true, isMobile: true });
  await c.addInitScript((x) => localStorage.setItem("fadi.langue", x), l);
  const page = await c.newPage();
  page.setDefaultTimeout(30000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `tablette-${randomUUID()}@example.com`, randomBytes(18).toString("base64url"), base);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${base}/sandbox`);
  await page.locator("[data-planche-vue] canvas").waitFor({ timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);

  // Bandeau : toutes les largeurs, dans les deux sens (le repli se défait quand la place revient).
  const largeurs = [];
  for (let x = 761; x <= 1100; x += 9) largeurs.push(x);
  let total = null;
  const fautes = [];
  const replis = new Map();
  for (const x of [...largeurs, 924, ...largeurs.toReversed()]) {
    await page.setViewportSize({ width: x, height: 1180 });
    await page.evaluate(() => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))));
    const b = await bandeau(page);
    total ??= b.actions;
    if (b.hors.length || b.couverts.length || b.actions !== total || b.plus !== b.repliees > 0 || !b.detacher) fautes.push({ x, ...b });
    if (replis.has(x) && replis.get(x) !== b.repliees) fautes.push({ x, aller: replis.get(x), retour: b.repliees });
    replis.set(x, b.repliees);
  }
  check(`${l} : de 761 à 1100 px, toutes les commandes du bandeau sont à l'écran ou dans « Plus »`, fautes.length === 0 && total >= 5, JSON.stringify(fautes.slice(0, 4)));
  check(`${l} : le bandeau replie quand la place manque et déplie quand elle revient`, Math.max(...replis.values()) > 0 && replis.get(largeurs.at(-1)) === 0, JSON.stringify([...replis]));

  // « Plus » : au doigt, la liste entière et chaque commande qui marche.
  const etroite = [924, ...largeurs].find((x) => replis.get(x) > 0);
  await page.setViewportSize({ width: etroite, height: 1180 });
  const plus = page.locator("[data-planche-menu-bandeau=plus]");
  await plus.tap();
  const liste = page.locator("[data-planche-menu-bandeau-liste=plus]");
  check(`${l} : la liste « Plus » est entière à l'écran`, await alEcran(liste));
  await page.screenshot({ path: `${out}/plus-${etroite}-${l}.png` });
  await page.locator("[data-planche-menu-bandeau-entree=plus-zoom]").tap();
  check(`${l} : Zoom pris depuis « Plus »`, (await page.locator("[data-planche][data-outil-actif=zoom]").count()) === 1 && (await liste.count()) === 0);
  await page.keyboard.press("Escape");

  for (const [w, h] of [[768, 1024], [800, 1280], [924, 1366], [1024, 1366], [1280, 800], [1366, 924]]) {
    const n = `${l} ${w} × ${h}`;
    await page.setViewportSize({ width: w, height: h });
    await page.goto(`${base}/sandbox`);
    await page.waitForFunction(() => !!window.fadiPlanche);
    const champ = await page.locator("#planche-mesures").boundingBox();
    check(`${n} : champ des mesures de 44 px au moins`, champ.height >= 44, String(champ.height));
    await enHaut(page);
    // Aucun étage : le message et son bouton.
    const eclater = async () => {
      await page.locator("[data-planche-menu-bandeau=vues]").tap();
      await page.locator("[data-planche-menu-bandeau-entree=eclater-axonometrie]").tap();
    };
    if ((await page.evaluate(() => Object.keys(window.fadiPlanche.modele().annotations?.niveaux ?? {}).length)) > 0) {
      await page.locator("[data-planche-natif-fichier]").setInputFiles({ ...fichier, buffer: vide });
      await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.niveaux ?? {}).length === 0);
      for (const x of await page.locator("section.planche-panneau .canevas-fermer").all()) await x.click().catch(() => undefined);
      await enHaut(page);
    }
    await eclater();
    const avis = page.locator("[data-planche-etages-non-evalues]");
    await avis.waitFor();
    check(`${n} : « non évalué » et « Ouvrir Niveaux » visibles sans défiler`, (await alEcran(avis)) && (await alEcran(page.locator("[data-etages-niveaux]"))));
    const large = await avis.boundingBox();
    check(`${n} : le message ne s'étire pas en colonne`, large.height <= 150, String(large.height));
    await page.screenshot({ path: `${out}/non-evalue-${w}x${h}-${l}.png` });
    await page.locator("[data-etages-fermer]").tap();
    // Deux étages : le bandeau et ses détails.
    await page.locator("[data-planche-natif-fichier]").setInputFiles(fichier);
    await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.niveaux ?? {}).length === 2);
    for (const x of await page.locator("section.planche-panneau .canevas-fermer").all()) await x.click().catch(() => undefined);
    await enHaut(page);
    await eclater();
    await page.locator("[data-etage-pastille]").first().waitFor();
    const etages = page.locator("[data-planche-etages-bandeau]");
    const couvertes = await page.locator("[data-etage-pastille]").evaluateAll((l) => l.filter((e) => { const r = e.getBoundingClientRect(), d = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return r.bottom < innerHeight && !(d === e || e.contains(d)); }).length);
    check(`${n} : aucune étiquette d'étage sous le bandeau`, couvertes === 0, String(couvertes));
    await etages.locator(".planche-etages-barre button[aria-expanded]").tap();
    await page.locator("[data-etages-section=etages]").tap();
    check(`${n} : panneau des étages éclatés entier à l'écran, détails ouverts`, (await alEcran(etages)) && (await alEcran(page.locator("[data-etages-rassembler]"))), JSON.stringify(await etages.boundingBox()));
    await page.screenshot({ path: `${out}/etages-${w}x${h}-${l}.png` });
    await page.locator("[data-etages-rassembler]").tap();
  }
  check(`${l} : aucune erreur JavaScript`, erreurs.length === 0, erreurs.join(" | "));
  await c.close();
}
const vide = (() => {
  const horodatage = new Date().toISOString();
  const brouillon = JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: horodatage, modele: modeleVide() });
  return Buffer.from(JSON.stringify({ format: "fadi-planche/1", nom: "Recette tablette vide", exporteLe: horodatage, empreinte: createHash("sha256").update(brouillon).digest("hex"), modele: brouillon }));
})();
for (const l of langues) await langue(l);
await browser.close();
console.log("Recette Planche sur tablette : tout est vert.");
