/** F10.3 — BASE_URL=http://localhost:3001 node apps/web/e2e/planche-faces-coupe.mjs */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const contexte = await browser.newContext({ viewport: { width: 1440, height: 1200 }, locale: "fr-CH" });
  const page = await contexte.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `faces-coupe-f10-${Date.now()}@example.com`, "planche-faces-coupe-123", base);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(base + "/sandbox");
  const vue = page.locator("[data-planche-vue]");
  const canvas = vue.locator("canvas").first();
  await canvas.waitFor();
  await page.waitForFunction(() => !!window.fadiPlanche);
  const modele = () => page.evaluate(() => window.fadiPlanche.modele());
  const saisir = async (v) => {
    await page.keyboard.type(v);
    await page.keyboard.press("Enter");
  };
  const cliquer = async (p) => {
    const b = await canvas.boundingBox();
    const q = await page.evaluate((x) => window.fadiPlanche.versEcran(x), p);
    await page.mouse.move(b.x + q.x, b.y + q.y, { steps: 4 });
    await page.mouse.click(b.x + q.x, b.y + q.y);
  };
  await vue.focus();
  await page.keyboard.press("r");
  const box = await canvas.boundingBox();
  await page.mouse.click(box.x + box.width * 0.35, box.y + box.height * 0.55);
  await page.mouse.move(box.x + box.width * 0.35 + 60, box.y + box.height * 0.55 + 30, { steps: 4 });
  await saisir("4;3");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
  const pts = Object.values((await modele()).racine.sommets).map((x) => x.position);
  const milieu = (k) => (Math.min(...pts.map((x) => x[k])) + Math.max(...pts.map((x) => x[k]))) / 2;
  const centre = { x: milieu("x"), y: milieu("y") };
  await page.keyboard.press("p");
  await cliquer({ ...centre, z: 0 });
  await saisir("3");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 6);
  await page.keyboard.press("Shift+K");
  await cliquer({ ...centre, z: 3 });
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.plansDeCoupe ?? {}).length === 1);

  const panneau = page.locator("[data-planche-panneau='info-entite']");
  if (!(await panneau.count())) await page.locator("[data-planche-panneau-icone='info-entite']").click();
  const distance = panneau.locator("[data-planche-coupe-distance]");
  await distance.waitFor();
  const changer = async (h) => {
    await distance.fill(String(h));
    await distance.press("Enter");
    await page.waitForFunction((v) => Math.abs(Object.values(window.fadiPlanche.modele().annotations.plansDeCoupe)[0].origine.z - v) < 1e-6, h);
  };
  const creer = panneau.locator("[data-planche-commande='creer-faces-coupe']");
  const actualiser = panneau.locator("[data-planche-commande='actualiser-faces-coupe']");
  const groupe = async () => {
    const m = await modele();
    const os = Object.values(m.racine.occurrences).filter((o) => o.donnees?.["f10-faces-coupe"]);
    assert.equal(os.length, 1);
    const o = os[0];
    return { id: o.id, zs: Object.values(m.definitions[o.definition].contenu.sommets).map((x) => x.position.z) };
  };
  await changer(1);
  assert.equal(await actualiser.isDisabled(), true);
  await creer.click();
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().racine.occurrences).some((o) => o.donnees?.["f10-faces-coupe"]));
  const a = await groupe();
  assert.ok(a.zs.length > 0 && a.zs.every((z) => Math.abs(z - 1) < 1e-6));
  assert.equal(await creer.isDisabled(), true);
  const lireNiveaux = async () => {
    const m = await modele();
    const o = m.racine.occurrences[a.id];
    return (o.donnees?.["f10-grille-niveaux"]?.cotes ?? []).map(({ cote }) => m.annotations.cotes[cote]);
  };
  await panneau.locator("[data-planche-commande='grille-niveaux-faces-coupe']").click();
  await page.waitForFunction((id) => !!window.fadiPlanche.modele().racine.occurrences[id].donnees["f10-grille-niveaux"], a.id);
  const premiereGrille = await lireNiveaux();
  assert.equal(premiereGrille.length, 12);
  assert.ok(premiereGrille.every((c) => c.genre === "niveau" && c.reference === "projet" && Math.abs(c.point.z - 1) < 1e-6));

  await changer(2);
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+s");
  await page.keyboard.press("a");
  await page.waitForFunction((id) => {
    const m = window.fadiPlanche.modele();
    const o = m.racine.occurrences[id];
    return !!o && Object.values(m.definitions[o.definition].contenu.sommets).every((x) => Math.abs(x.position.z - 2) < 1e-6);
  }, a.id);
  assert.equal((await groupe()).id, a.id);
  const mAJ = await lireNiveaux();
  assert.equal(mAJ.length, 12);
  assert.ok(mAJ.every((c) => Math.abs(c.point.z - 2) < 1e-6));
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((id) => {
    const m = window.fadiPlanche.modele();
    return Object.values(m.definitions[m.racine.occurrences[id].definition].contenu.sommets).every((x) => Math.abs(x.position.z - 1) < 1e-6);
  }, a.id);
  assert.equal((await groupe()).id, a.id);
  assert.deepEqual(erreurs, []);
  console.log("F10.3 : face liée au plan, actualisation par raccourci, identité et annulation ; F10.4 : grille de niveaux actualisée avec ses faces");
} finally { await browser.close(); }
