/**
 * Recette du repli WebGL2 sans adaptateur GPU (voie A, lot A4 ; revue de Dot sur #754). Chromium sans GPU expose
 * `navigator.gpu` mais `requestAdapter()` rend null : en cochant « WebGPU » dans la vue 3D de l'Atelier, le moteur doit
 * replier sur WebGL2, le déclarer, garder un contexte vivant et dessiner le P.118 (triangles et appels > 0), sans erreur.
 *
 *   BASE_URL=http://localhost:3001 node apps/web/e2e/moteur-3d-sans-gpu.mjs
 */
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
/**
 * Référence de P.118 dans la vue 3D, bâtiment entier sans ombres (critère 4 du moteur 3D) : 65 019 triangles du modèle
 * (`reference-p118.test.ts`), plus les 2 605 des vitrages et des volumes translucides, que three.js dessine deux fois.
 * Une valeur ne se corrige qu'avec son explication dans `docs/workstreams/moteur-3d/CRITERES-ACCEPTATION.md`.
 */
const REFERENCE = { triangles: 67624, appels: 303 };
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs += 1;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
// Panne simulée du moteur : tant que `__refuserWebGl` est vrai, aucun canevas de la vue 3D n'obtient de contexte.
await ctx.addInitScript(() => {
  const obtenir = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (genre, ...reste) {
    return window.__refuserWebGl && /webgl/.test(genre) && this.classList.contains("vue3d-canevas") ? null : obtenir.call(this, genre, ...reste);
  };
});
const page = await ctx.newPage();
const erreursPage = [];
page.on("pageerror", (e) => erreursPage.push(e.message));
page.on("console", (m) => { if (process.env.DIAG) console.log("console", m.type(), m.text().slice(0, 300)); if (m.type() === "error" && /context|WebGL|WebGPU/i.test(m.text())) erreursPage.push(m.text()); });

/**
 * Action qui recrée la scène 3D (case WebGPU) : attend un **nouvel** objet de mesures (nouvelle génération) et une image de
 * cette génération qui dessine le P.118 ; vérifie que la génération a son propre canevas (l'ancien est retiré du document).
 */
async function nouvelleGeneration(action, nom) {
  await page.evaluate(() => {
    window.__mesuresAvant = window.fadiMesures3D;
    window.__canevasAvant = document.querySelector("canvas.vue3d-canevas");
  });
  await action();
  await page.waitForFunction(
    () => window.fadiMesures3D && window.fadiMesures3D !== window.__mesuresAvant && window.fadiMesures3D.rendus.length > 0 && window.fadiMesures3D.triangles > 1000,
    null, { timeout: 30000 },
  );
  const canevas = await page.evaluate(() => ({ neuf: document.querySelector("canvas.vue3d-canevas") !== window.__canevasAvant, ancienRetire: !window.__canevasAvant?.isConnected }));
  check(`${nom} : nouvelle génération, canevas neuf, ancien retiré`, canevas.neuf && canevas.ancienRetire, JSON.stringify(canevas));
}

try {
  await inscrireDansLaPage(page, `sans-gpu-${Date.now()}@example.com`, "sans-gpu-pass-123", BASE);
  await page.waitForURL(/\/(projets|accueil)/);
  await page.goto(`${BASE}/projets`);
  await page.locator('.example-card button:has-text("Importer")').first().click();
  await page.waitForURL(/\/projets\/proj_/, { timeout: 60000 });
  await page.goto(`${page.url().split("?")[0]}?module=atelier`);
  await page.waitForSelector(".plan2d .plan-objets [data-objet]", { timeout: 30000 });
  const banc = await page.evaluate(async () => ({ gpu: "gpu" in navigator, adaptateur: navigator.gpu ? (await navigator.gpu.requestAdapter()) !== null : false }));
  check("banc sans GPU : navigator.gpu exposé, aucun adaptateur", banc.gpu && !banc.adaptateur, JSON.stringify(banc));

  await page.locator('.barre-mode button:has-text("3D")').click({ timeout: 60000 });
  await page.waitForFunction(() => (window.fadiMesures3D?.rendus?.length ?? 0) > 0 && window.fadiMesures3D.triangles > 0, null, { timeout: 30000 });
  check("WebGL2 par défaut : P.118 dessiné", await page.evaluate(() => window.fadiMesures3D.moteur === "webgl2" && window.fadiMesures3D.triangles > 1000));
  const conforme = ({ triangles, appels }) => triangles === REFERENCE.triangles && appels === REFERENCE.appels;
  const lu = await page.evaluate(() => ({ triangles: window.fadiMesures3D.triangles, appels: window.fadiMesures3D.appels }));
  check(`référence de P.118 : ${REFERENCE.triangles} triangles en ${REFERENCE.appels} dessins`, conforme(lu), JSON.stringify(lu));

  const caseWebGpu = page.getByRole("checkbox", { name: "WebGPU", exact: true });
  check("case WebGPU active (navigator.gpu exposé)", await caseWebGpu.isEnabled());
  await nouvelleGeneration(() => caseWebGpu.check(), "case WebGPU cochée");
  const etat = await page.evaluate(() => {
    const c = document.querySelector(".vue3d-canevas canvas, canvas.vue3d-canevas, .vue3d canvas");
    const gl = c?.getContext("webgl2");
    return {
      moteur: window.fadiMesures3D?.moteur,
      triangles: window.fadiMesures3D?.triangles ?? 0,
      appels: window.fadiMesures3D?.appels ?? 0,
      contextePerdu: gl ? gl.isContextLost() : null,
      texte: [...document.querySelectorAll(".vue3d *")].map((e) => e.childNodes.length === 1 && e.firstChild.nodeType === 3 ? e.textContent : "").find((t) => /WebGL2|WebGPU|Rendu 3D indisponible/.test(t ?? "")) ?? "",
    };
  });
  check("repli déclaré : moteur WebGL2 annoncé « repli »", etat.moteur === "webgl2" && /repli/.test(etat.texte) && !/indisponible :/.test(etat.texte), etat.texte);
  check("contexte WebGL2 vivant (isContextLost faux)", etat.contextePerdu === false, String(etat.contextePerdu));
  check("P.118 dessiné après repli (triangles et appels > 0)", etat.triangles > 1000 && etat.appels > 0, `${etat.triangles} triangles, ${etat.appels} appels`);
  check("référence de P.118 tenue après repli", conforme(etat));
  // Une orbite après repli rend encore des images.
  const r0 = await page.evaluate(() => window.fadiMesures3D.rendus.length);
  const boite = await page.locator(".vue3d-canevas").boundingBox();
  await page.mouse.move(boite.x + boite.width / 2, boite.y + boite.height / 2);
  await page.mouse.down();
  for (let k = 0; k < 10; k++) { await page.mouse.move(boite.x + boite.width / 2 + k * 6, boite.y + boite.height / 2); await page.waitForTimeout(16); }
  await page.mouse.up();
  await page.waitForTimeout(300);
  const r1 = await page.evaluate(() => window.fadiMesures3D.rendus.length);
  check("orbite après repli : nouvelles images rendues", r1 > r0, `${r1 - r0} images`);
  await nouvelleGeneration(() => caseWebGpu.uncheck(), "retour WebGL2");
  check("retour WebGL2 : P.118 dessiné par la nouvelle génération", await page.evaluate(() => window.fadiMesures3D.moteur === "webgl2" && window.fadiMesures3D.triangles > 1000));
  // Essai WebGPU abandonné aussitôt (revue de Codex A) : cocher puis décocher sans attendre ; la scène active doit garder
  // un contexte vivant et dessiner, quel que soit le moment où l'essai abandonné se termine.
  await nouvelleGeneration(async () => { await caseWebGpu.check(); await caseWebGpu.uncheck(); }, "essai WebGPU abandonné");
  await page.waitForTimeout(1000); // laisse finir l'essai abandonné, s'il devait finir tard
  const apres = await page.evaluate(() => {
    const c = document.querySelector("canvas.vue3d-canevas");
    return { moteur: window.fadiMesures3D?.moteur, triangles: window.fadiMesures3D?.triangles ?? 0, perdu: c?.getContext("webgl2")?.isContextLost() ?? null, canevas: document.querySelectorAll("canvas.vue3d-canevas").length };
  });
  check("essai abandonné : scène active en WebGL2, contexte vivant, P.118 dessiné, un seul canevas", apres.moteur === "webgl2" && apres.perdu === false && apres.triangles > 1000 && apres.canevas === 1, JSON.stringify(apres));
  // Geste en cours au changement de moteur (E05) : l'étirement d'un mur est abandonné, rien n'est enregistré.
  const etatVue = () => page.locator(".vue3d-etat").innerText();
  await page.locator('.vue3d-commandes select[aria-label="Présentation"]').selectOption({ label: "Niveau actif" });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.activeElement?.blur()); // la case WebGPU garde le clavier
  await page.keyboard.press("u");
  const cible = await page.evaluate(() => {
    const m = window.fadiMesures3D;
    const murs = [...document.querySelectorAll(".nav-objets details")].filter((d) => /^Murs?\b/.test(d.querySelector("summary")?.textContent ?? ""));
    for (const b of murs.flatMap((d) => [...d.querySelectorAll("button[data-objet]")])) {
      const p = m.localiser(b.dataset.objet);
      if (p && m.sonder(p.x, p.y) === b.dataset.objet) return { id: b.dataset.objet, ...p };
    }
    return null;
  });
  check("un mur du niveau actif est visible en 3D", !!cible, JSON.stringify(cible));
  const envois = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/atelier\/commands$/.test(r.url())) envois.push(r.url()); });
  const cadre = await page.locator(".vue3d-canevas").boundingBox();
  await page.mouse.move(cadre.x + cible.x, cadre.y + cible.y);
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(cadre.x + cible.x, cadre.y + cible.y - k * 6);
  await page.waitForFunction(() => /^(Hauteur|Face)/.test(document.querySelector(".vue3d-etat")?.textContent ?? ""), null, { timeout: 5000 });
  await nouvelleGeneration(() => caseWebGpu.evaluate((c) => c.click()), "moteur changé pendant un geste");
  const apresGeste = await etatVue();
  await page.mouse.move(cadre.x + cible.x, cadre.y + cible.y - 80);
  await page.mouse.up();
  await page.waitForTimeout(400);
  check("moteur changé pendant un geste : geste abandonné, aucune commande envoyée", /^Web/.test(apresGeste) && /^Web/.test(await etatVue()) && envois.length === 0, `${apresGeste} ; ${envois.length} envoi(s)`);
  // Moteur en panne puis moteur rétabli (E05) : l'erreur du premier ne reste pas sur le rendu du second.
  const erreursAvant = erreursPage.length;
  await page.evaluate(() => { window.__refuserWebGl = true; });
  await caseWebGpu.uncheck();
  await page.waitForFunction(() => /Rendu 3D indisponible/.test(document.querySelector(".vue3d-etat")?.textContent ?? ""), null, { timeout: 15000 });
  check("moteur en panne : la vue le dit", true, await etatVue());
  await page.evaluate(() => { window.__refuserWebGl = false; });
  await nouvelleGeneration(() => caseWebGpu.check(), "moteur rétabli après une panne");
  check("moteur rétabli : l'erreur du moteur abandonné ne reste pas affichée", /^Web/.test(await etatVue()), await etatVue());
  erreursPage.splice(erreursAvant); // les erreurs de la panne simulée sont attendues
  // Commandes de la vue 3D : 44 px au doigt (tablette et téléphone), 32 px à la souris pour ne pas couvrir le modèle.
  const cdp = await ctx.newCDPSession(page);
  for (const [largeur, hauteur, doigt] of [[1280, 800, false], [1280, 800, true], [390, 844, true]]) {
    await page.setViewportSize({ width: largeur, height: hauteur }); // la capture reprend cette taille
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: doigt });
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: largeur, height: hauteur, deviceScaleFactor: 1, mobile: doigt });
    await page.waitForTimeout(300);
    check(`${largeur} px : pointeur ${doigt ? "au doigt" : "à la souris"}`, (await page.evaluate(() => matchMedia("(pointer: coarse)").matches)) === doigt);
    const mini = doigt ? 44 : 32;
    const petits = await page.evaluate((min) => [...document.querySelectorAll(".vue3d-commandes button, .vue3d-commandes select, .vue3d-commandes summary, .vue3d-commandes .vue3d-case, .vue3d-commandes .vue3d-curseur")]
      .map((e) => ({ nom: (e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 30), r: e.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && (r.height < min - 0.5 || r.width < min - 0.5)).map(({ nom, r }) => `${nom} ${Math.round(r.width)} × ${Math.round(r.height)}`), mini);
    check(`commandes de la vue 3D d'au moins ${mini} px à ${largeur} px`, petits.length === 0, petits.join(" ; "));
    if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/e05-${largeur}${doigt ? "-doigt" : ""}.png` });
  }
  // Inspecteur, ligne « Type » : la liste montre le nom entier, « Gérer le type » passe dessous sur toute la largeur.
  await cdp.send("Emulation.clearDeviceMetricsOverride");
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await page.setViewportSize({ width: 1280, height: 800 });
  const typee = page.locator(".champ-type:has(.inspecteur-gerer-type)");
  for (const classe of await page.locator(".nav-objets details:has(button[data-objet])").all()) {
    await classe.evaluate((d) => { d.open = true; d.querySelector("button[data-objet]").click(); });
    await page.waitForTimeout(150);
    if (await typee.count()) break;
  }
  await typee.scrollIntoViewIfNeeded();
  const type = await typee.evaluate((e) => {
    const r = (x) => x.getBoundingClientRect(), liste = r(e.querySelector("select")), gerer = r(e.querySelector("summary")), ligne = r(e);
    return { ligne: ligne.width, liste: liste.width, dessous: gerer.top >= liste.bottom, gerer: gerer.width, haut: gerer.height };
  });
  check("inspecteur : liste des types sur la largeur, « Gérer le type » dessous", type.liste >= type.ligne * 0.75 && type.dessous && type.gerer >= type.ligne * 0.95, JSON.stringify(type));
  if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/e05-type-1280.png` });
  check("aucune erreur de page ni de contexte", erreursPage.length === 0, erreursPage.slice(0, 3).join(" ; "));
} catch (e) {
  check("recette menée à son terme", false, e instanceof Error ? e.message : String(e));
} finally {
  await browser.close();
}
console.log(echecs === 0 ? "\nRecette moteur 3D sans GPU : OK" : `\n${echecs} échec(s)`);
process.exit(echecs === 0 ? 0 : 1);
