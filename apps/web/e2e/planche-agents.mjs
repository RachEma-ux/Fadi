/**
 * Recette « Agents » de la Planche (famille F23 « IA et assistants », lot 1 ; maquettes
 * `analyses/familles/F23-IA/maquettes/f23-lot-1a` à `1f`, points 44 et 47 accordés par le maître d'ouvrage le 29.11.2026) :
 * - le bouton « Agents » est dans le coin bas droit de la vue, à gauche de la colonne des panneaux et au-dessus de la
 *   barre d'état ; un clic ouvre la boîte « Agents » au-dessus de lui, un second clic la ferme, Échap aussi ;
 * - Ctrl+Maj+Espace, Maj+L, A ouvre la même boîte (raccourci gardé, règle d'or) ;
 * - créer un jeton : mot de passe faux refusé ; bon mot de passe : jeton montré une fois (fadi_pl_…), portée « cette
 *   Planche », 30 jours ; il apparaît dans la liste ;
 * - l'assistant, avec ce jeton, lit par /mcp/planche la version de la Planche enregistrée sur le serveur ; une autre
 *   Planche du compte est introuvable pour lui ; le journal de la boîte le montre ;
 * - révoquer : le jeton n'ouvre plus rien ;
 * - sections pliées à l'ouverture, chacune avec son résumé ; boutons, champs et résumés d'au moins 44 px de haut ;
 * - au téléphone : bouton rond sans texte, boîte en plein écran ; aucune erreur JavaScript.
 *
 * Lit les courriels d'inscription (lib-inscription → lib-invitations : MAILPIT_URL ou API_LOG) : recette de CI, pas de préproduction.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-agents node apps/web/e2e/planche-agents.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendu } from "./lib-attente.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-agents";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" }));
/** Boutons, champs et résumés visibles de la boîte sous 44 px ; un bouton rond se choisit par sa ligne entière. */
const tropPetits = (pg) => pg.locator("[data-planche-agents] .planche-agents-corps").evaluate((corps) => [...corps.querySelectorAll("button, summary, select, input:not([type=radio], [type=checkbox]), label:has(> input[type=radio])")]
  .map((e) => ({ e, r: e.getBoundingClientRect() })).filter(({ r }) => r.width > 0 && r.height > 0 && r.height < 43.9).map(({ e, r }) => `${e.textContent?.trim().slice(0, 30) || Object.keys(e.dataset)[0] || e.className || e.type} : ${r.height}`));
const page = await context.newPage();
page.setDefaultTimeout(30000);
page.on("pageerror", (e) => erreurs.push(e.message));
const MDP = `planche-agents-ci-${Date.now()}`;
await inscrireDansLaPage(page, `planche-agents-${Date.now()}@example.com`, MDP, BASE);
await page.waitForURL(/\/(accueil|projets)$/);

await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);
const panneau = () => page.evaluate(() => window.fadiPlanche.panneau());
const appel = async (method, path, data, entetes = {}) => {
  const r = await context.request.fetch(`${BASE}${path}`, { method, headers: { origin: BASE, ...entetes }, data });
  return { status: r.status(), body: await r.json().catch(() => null) };
};

// --- Le bouton du coin bas droit ------------------------------------------------------------------------------------
const bouton = page.locator("[data-planche-bouton-agents]");
await bouton.waitFor();
const b = await bouton.boundingBox();
const colonne = await page.locator(".planche-colonne").boundingBox();
const pied = await page.locator("[data-planche-pied]").boundingBox();
const vue = await page.locator("[data-planche-vue]").boundingBox();
check("bouton « Agents » à gauche de la colonne des panneaux", !!b && !!colonne && b.x + b.width <= colonne.x + 1, JSON.stringify({ b, colonne }));
check("bouton « Agents » au-dessus de la barre d'état, dans le quart bas droit de la vue", !!b && !!pied && !!vue && b.y + b.height <= pied.y + 1 && b.x > vue.x + vue.width / 2 && b.y > vue.y + vue.height / 2, JSON.stringify({ b, pied }));
check("bouton « Agents » avec son texte", (await bouton.innerText()).trim() === "Agents");
await page.screenshot({ path: `${OUT}/1d-bouton-bureau.png` });

await bouton.click();
await page.locator("[data-planche-agents]").waitFor();
check("un clic ouvre la boîte « Agents »", (await panneau()) === "agents");
const p = await page.locator("[data-planche-agents]").boundingBox();
const b2 = await bouton.boundingBox();
check("la boîte s'ancre au-dessus du bouton", !!p && !!b2 && p.y + p.height <= b2.y + 1 && p.x + p.width >= b2.x + b2.width - 2, JSON.stringify({ p, b2 }));
check("adresse du serveur à copier", (await page.locator("[data-planche-agents-adresse]").innerText()) === `${BASE}/mcp/planche`);
await page.screenshot({ path: `${OUT}/1e-bouton-ouvert.png` });
await bouton.click();
await page.waitForFunction(() => window.fadiPlanche.panneau() !== "agents");
check("un second clic la ferme", (await panneau()) !== "agents");

// --- Le raccourci, gardé ------------------------------------------------------------------------------------------------
await page.locator("[data-planche-vue]").focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+L");
await page.locator("[data-planche-deux-temps-commande='agents']").waitFor();
await page.keyboard.press("a");
await page.locator("[data-planche-agents]").waitFor();
check("Ctrl+Maj+Espace, Maj+L, A ouvre la même boîte", (await panneau()) === "agents");
await page.locator("[data-planche-agents-nom]").focus();
await page.keyboard.press("Escape");
await page.waitForFunction(() => window.fadiPlanche.panneau() !== "agents");
check("Échap la ferme", (await panneau()) !== "agents");

// --- Créer un jeton ------------------------------------------------------------------------------------------------------
await bouton.click();
await page.locator("[data-planche-agents]").waitFor();
await page.fill("[data-planche-agents-nom]", "Claude bureau");
await page.fill("[data-planche-agents-mot-de-passe]", "pas-le-bon");
await page.click("[data-planche-agents-creer]");
await page.locator("[data-planche-agents-erreur]").waitFor();
check("mot de passe faux : refusé, aucun jeton", (await page.locator("[data-planche-agents-erreur]").innerText()).includes("Mot de passe incorrect") && (await page.locator("[data-planche-agents-jeton]").count()) === 0);
await page.fill("[data-planche-agents-mot-de-passe]", MDP);
check("validité par défaut : 30 jours", (await page.locator("[data-planche-agents-jours]").inputValue()) === "30");
check("portée par défaut : cette Planche", await page.locator("[data-planche-agents-portee='une']").isChecked());
await page.click("[data-planche-agents-creer]");
await page.locator("[data-planche-agents-jeton]").waitFor();
const jeton = (await page.locator("[data-planche-agents-jeton]").innerText()).trim();
check("jeton montré une fois (fadi_pl_…)", jeton.startsWith("fadi_pl_"), jeton.slice(0, 12));
check("avertissement : il ne peut rien écrire sans vous", (await page.locator("[data-planche-agents-cree]").innerText()).includes("Il ne peut rien écrire sans vous"));
const lignes = page.locator("[data-planche-agents-ligne]");
// La liste se recharge après la création : attendre la ligne (état observable) avant de la lire.
await attendu(lignes.first().waitFor({ timeout: 5000 }), "jeton d'agent dans la liste");
check("le jeton est dans la liste, portée « cette Planche », jamais utilisé", (await lignes.count()) === 1 && (await lignes.first().innerText()).includes("jamais"));
check("la liste ne montre pas le jeton", !(await page.locator(".planche-agents-table").innerText()).includes(jeton));
await page.screenshot({ path: `${OUT}/1b-jeton-cree.png` });

// --- La Planche enregistrée sur le serveur, et une autre ---------------------------------------------------------------
// La portée « cette Planche » du jeton nomme la Planche ouverte : elle est enregistrée sur le serveur sous cet identifiant.
const id = (await appel("GET", "/sandbox/agents/jetons")).body?.jetons?.[0]?.plancheId;
check("le jeton vise la Planche ouverte", typeof id === "string" && id.length > 0, String(id));
const modele = await page.evaluate(() => JSON.parse(JSON.stringify(window.fadiPlanche.modele())));
const fiche = await appel("GET", `/sandbox/planches/${id}`);
const versionBase = fiche.status === 200 ? fiche.body.version : 0;
check("Planche ouverte enregistrée sur le serveur", (await appel("PUT", `/sandbox/planches/${id}`, { nom: "Maison Morel", modele, versionBase, operations: [] })).status === 200);
check("une autre Planche du compte", (await appel("PUT", "/sandbox/planches/autre-planche", { nom: "Garage", modele, versionBase: 0, operations: [] })).status === 200);

// --- L'assistant lit par /mcp/planche --------------------------------------------------------------------------------------
const mcp = async (method, params) => {
  const r = await context.request.fetch(`${BASE}/mcp/planche`, { method: "POST", headers: { Authorization: `Bearer ${jeton}`, "Content-Type": "application/json" }, data: { jsonrpc: "2.0", id: 1, method, ...(params ? { params } : {}) } });
  return { status: r.status(), body: await r.json().catch(() => null) };
};
const init = await mcp("initialize", { protocolVersion: "2025-06-18" });
check("l'assistant se branche (initialize)", init.status === 200 && init.body?.result?.serverInfo?.name === "fadi-planche");
const lu = await mcp("tools/call", { name: "planche_lire", arguments: { plancheId: id } });
check("il lit la version enregistrée de la Planche", lu.body?.result?.isError === false && lu.body.result.structuredContent?.id === id && lu.body.result.structuredContent?.unite === "m");
const hors = await mcp("tools/call", { name: "planche_lire", arguments: { plancheId: "autre-planche" } });
check("une autre Planche est hors de sa portée", hors.body?.result?.isError === true && hors.body.result.structuredContent?.error === "not_found");
const liste = await mcp("tools/call", { name: "planche_lister", arguments: {} });
check("il ne liste que la Planche de sa portée", JSON.stringify(liste.body?.result?.structuredContent?.planches?.map((x) => x.id)) === JSON.stringify([id]));

// Le journal, relu à la réouverture.
await bouton.click();
await page.waitForFunction(() => window.fadiPlanche.panneau() !== "agents");
await bouton.click();
await page.locator("[data-planche-agents-journal]").waitFor();
const journal = await page.locator("[data-planche-agents-journal]").innerText();
check("le journal montre ce que l'agent a lu", journal.includes("Claude bureau : a lu la Planche") && journal.includes("a listé vos Planches"), journal);
await attendu(page.waitForFunction(() => document.querySelector("[data-planche-agents-ligne]")?.textContent?.includes("aujourd’hui"), null, { timeout: 5000 }), "dernier usage du jeton affiché");
check("dernier usage noté", (await lignes.first().innerText()).includes("aujourd’hui"));
await page.screenshot({ path: `${OUT}/1a-agents.png` });
{ const petits = await tropPetits(page); check("ordinateur : boutons, champs et résumés d'au moins 44 px", petits.length === 0, petits.join(" | ")); }

// --- Révoquer ------------------------------------------------------------------------------------------------------------
await page.locator("[data-planche-agents-revoquer]").first().click();
await page.waitForFunction(() => document.querySelectorAll("[data-planche-agents-revoquer]").length === 0);
check("révoqué : la ligne le dit", (await lignes.first().innerText()).includes("révoqué le"));
check("révoqué : le jeton n'ouvre plus rien", (await mcp("ping")).status === 401);

// --- Téléphone -----------------------------------------------------------------------------------------------------------
// Un autre compte : la Planche du premier a été réécrite sur le serveur par la recette (le conflit d'enregistrement serait
// alors proposé, à juste titre, à l'ouverture).
const tel = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: "fr-CH" });
const pt = await tel.newPage();
pt.setDefaultTimeout(30000);
pt.on("pageerror", (e) => erreurs.push(`téléphone : ${e.message}`));
await inscrireDansLaPage(pt, `planche-agents-tel-${Date.now()}@example.com`, MDP, BASE);
await pt.waitForURL(/\/(accueil|projets)$/);
await pt.goto(`${BASE}/sandbox`);
await pt.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await pt.waitForFunction(() => !!window.fadiPlanche);
await pt.waitForTimeout(800);
const bt = pt.locator("[data-planche-bouton-agents]");
const bb = await bt.boundingBox();
const vp = pt.viewportSize();
check("téléphone : bouton rond sans texte, dans le coin bas droit", !!bb && Math.abs(bb.width - bb.height) < 2 && bb.x > vp.width / 2 && bb.y > vp.height / 2 && !(await bt.locator(".planche-bouton-agents-texte").isVisible() && (await bt.locator(".planche-bouton-agents-texte").boundingBox())?.width > 2), JSON.stringify(bb));
await pt.screenshot({ path: `${OUT}/1f-bouton-telephone.png` });
await bt.click();
await pt.locator("[data-planche-agents]").waitFor();
const pp = await pt.locator("[data-planche-agents]").boundingBox();
const cadre = await pt.locator(".planche").boundingBox();
check("téléphone : la boîte en plein écran", !!pp && !!cadre && Math.abs(pp.width - cadre.width) < 2 && Math.abs(pp.height - cadre.height) < 2, JSON.stringify({ pp, cadre }));
const sections = pt.locator("[data-planche-agents] details[data-section-pliable]");
check("téléphone : six sections de même forme, toutes pliées à l'ouverture", (await sections.count()) === 6 && (await pt.locator("[data-planche-agents] .planche-agents-corps details:not([data-section-pliable])").count()) === 0 && (await sections.evaluateAll((l) => l.every((d) => !d.open))));
await pt.locator('[data-section-pliable="agents-jetons"] .planche-section-resume').getByText("Aucun jeton.", { exact: true }).waitFor();
check("téléphone : résumé de « Créer un jeton »", (await pt.locator('[data-section-pliable="agents-creer"] .planche-section-resume').innerText()) === "30 jours, cette Planche seulement");
await pt.screenshot({ path: `${OUT}/1c-telephone.png` });
for (let i = 0; i < 6; i++) await sections.nth(i).locator("summary").first().tap();
await pt.locator("[data-planche-agents-jours]").fill("0");
check("téléphone : une validité à corriger se lit dans le résumé", (await pt.locator('[data-section-pliable="agents-creer"] .planche-section-resume').innerText()) === "Validité à corriger");
{ const petits = await tropPetits(pt); check("téléphone : boutons, champs et résumés d'au moins 44 px", petits.length === 0, petits.join(" | ")); }
await pt.screenshot({ path: `${OUT}/1c-telephone-ouvertes.png` });

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette « Agents » de la Planche : tout est conforme.");
