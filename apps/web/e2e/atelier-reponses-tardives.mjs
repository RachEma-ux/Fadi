/**
 * Réponses tardives dans l'Atelier. Solide exact (G3-001) : une opération changée ou un outil fermé pendant le calcul ne crée
 * rien. Vue 3D (G1-010) : l'erreur d'un moteur disparaît quand un autre prend sa place, et un geste en cours est abandonné avec
 * son canevas. Annuler (R1-054) : deux clics proches annulent deux lots. Français et anglais.
 *
 *   PASSAGES=1280-fr,1280-en BASE_URL=http://localhost:3001 node apps/web/e2e/atelier-reponses-tardives.mjs
 */
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const PASSAGES = (process.env.PASSAGES ?? "1280-fr,1280-en").split(",");
let echecs = 0, passage = "";
const check = (nom, ok, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${passage} · ${nom}${!ok && detail ? ` — ${detail}` : ""}`); if (!ok) echecs += 1; };
const p2 = (x, y) => ({ x, y, frame: "local", unit: "m" });
const m = (value) => ({ value, unit: "m" });

const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
const compte = await browser.newContext();
const accueil = await compte.newPage();
await inscrireDansLaPage(accueil, `tardives-${Date.now()}-${process.pid}@example.com`, "modifier-pass-123", BASE);
await accueil.waitForURL(/\/(projets|accueil)/);
const session = await compte.storageState();
const post = async (c, data) => { const r = await compte.request.post(`${BASE}${c}`, { data, headers: { origin: BASE } }); if (!r.ok()) throw new Error(`${c} : ${r.status()} ${(await r.text()).slice(0, 200)}`); return r.json(); };
const lire = async (c) => (await compte.request.get(`${BASE}${c}`)).json();
const objets = async (pid) => (await lire(`/projects/${pid}/atelier/model`)).modele.objets;
let n = 0;
const lot = async (pid, ...commands) => post(`/projects/${pid}/atelier/commands`, { requestId: `lot-${++n}-${pid}`, baseRevision: (await lire(`/projects/${pid}/atelier/model`)).revision, contract: "atelier-commands/3", label: `Lot ${n}`, commands });
const attendre = async (vrai) => { for (let i = 0; i < 80; i++) { if (await vrai()) return true; await new Promise((r) => setTimeout(r, 250)); } return false; };

for (passage of PASSAGES) {
  const [largeur, langue] = passage.split("-");
  const T = (fr, en) => (langue === "en" ? en : fr);
  const ctx = await browser.newContext({ storageState: session, viewport: { width: Number(largeur), height: 900 } });
  if (langue === "en") await ctx.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
  // Deux doubles : le noyau exact répond quand la recette le permet ; un canevas 3D peut refuser son contexte.
  await ctx.addInitScript(() => {
    const Fil = window.Worker;
    window.__retenues = [];
    window.Worker = class extends Fil {
      postMessage(message, transfert) {
        if (window.__retenir && message?.nature === "operation") window.__retenues.push(() => super.postMessage(message, transfert));
        else super.postMessage(message, transfert);
      }
    };
    const contexte = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (...a) { return window.__sansContexte && this.classList.contains("vue3d-canevas") ? null : contexte.apply(this, a); };
  });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  // Clic sur l'outil voulu : la palette choisit aussi la ligne qui passe sous le pointeur, « Entrée » prendrait parfois sa voisine.
  const palette = async (texte, id) => {
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press("Control+k");
    await page.locator(".palette-champ").fill(texte);
    await page.locator(`#palette-${id} .palette-texte`).click();
  };

  // --- Solide exact --------------------------------------------------------------------------------------------------
  const exact = (await post("/projects", { name: `Exact ${passage}`, code: "EXA" })).id;
  await lot(exact, { type: "niveau.creer", params: { id: "n1", nom: "RDC", elevation: 0, hauteur: 3 } },
    { type: "esquisse.rectangle", params: { id: "profil", niveauId: "n1", points: [p2(1, 0), p2(1.2, 1)] } },
    { type: "esquisse.ligne", params: { id: "axe", niveauId: "n1", points: [p2(0, 0), p2(0, 1)] } });
  const solides = async () => Object.values(await objets(exact)).filter((o) => o.classe === "solide-exact").length;
  await page.goto(`${BASE}/projets/${exact}?module=atelier`);
  await page.locator(".plan2d [data-objet=profil]").waitFor({ timeout: 30000 });
  await page.keyboard.press("Control+a");
  await palette("revolve", "solide-exact");
  await page.locator('[data-noyau-exact="ok"]').waitFor({ timeout: 90000 });
  await page.locator("#outil-operationExacte").selectOption("revolution");
  const angle = page.locator("#outil-angleRevolution"), creer = page.locator("[data-exact-creer]");
  const retenir = async () => { await page.evaluate(() => { window.__retenir = true; }); await creer.click(); await page.waitForFunction(() => window.__retenues.length === 1); };
  const relacher = () => page.evaluate(() => { window.__retenir = false; for (const f of window.__retenues.splice(0)) f(); });
  await angle.fill("360");
  await retenir();
  await angle.fill("180");
  await relacher();
  const avis = page.locator("[data-exact-erreur]");
  await avis.waitFor();
  check("opération changée pendant le calcul : dit, et rien n'est créé", (await avis.innerText()) === T("L'opération a changé pendant le calcul : aucun solide n'a été créé.", "The operation changed during the calculation: no solid was created.") && (await page.locator("[data-exact-resultat]").count()) === 0, await avis.innerText());
  await retenir();
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("Escape");
  await page.locator("[data-outil-solide-exact]").waitFor({ state: "detached" });
  await relacher();
  await page.waitForTimeout(1500); // le calcul finit sans que l'outil soit là pour le dire
  check("outil fermé pendant le calcul : rien n'est créé", (await solides()) === 0, String(await solides()));
  await page.keyboard.press("Control+a");
  await palette("revolve", "solide-exact");
  await page.locator("#outil-operationExacte").selectOption("revolution");
  await angle.fill("180");
  await creer.click();
  check("rien ne change : le solide est créé, une fois", (await attendre(async () => (await solides()) === 1)) && (await solides()) === 1);

  // --- Annuler deux fois de suite --------------------------------------------------------------------------------------
  const annule = (await post("/projects", { name: `Annuler ${passage}`, code: "ANN" })).id;
  await lot(annule, { type: "niveau.creer", params: { id: "n1", nom: "RDC", elevation: 0, hauteur: 3 } });
  const dalle = (id, x) => ({ type: "dalle.creer", params: { id, niveauId: "n1", nom: id, contour: [p2(x, 0), p2(x + 3, 0), p2(x + 3, 3), p2(x, 3)], epaisseur: m(0.3) } });
  await lot(annule, dalle("a", 0)); await lot(annule, dalle("b", 4)); await lot(annule, dalle("c", 8));
  await page.goto(`${BASE}/projets/${annule}?module=atelier`);
  await page.locator(".plan2d [data-objet=c]").waitFor({ timeout: 30000 });
  await page.route("**/atelier/commands/annuler", async (route) => { await new Promise((r) => setTimeout(r, 400)); await route.continue(); });
  await page.locator("[data-barre-actions]").getByRole("button", { name: T("Annuler", "Undo"), exact: true }).dblclick();
  const reste = async () => Object.keys(await objets(annule)).sort().join();
  await attendre(async () => (await reste()) === "a");
  check("double clic sur Annuler : les deux derniers lots sont annulés", (await reste()) === "a", await reste());
  await page.locator(".plan2d [data-objet=b]").waitFor({ state: "detached" });

  // --- Vue 3D ------------------------------------------------------------------------------------------------------------
  await page.locator(".atelier-n-barre").getByRole("button", { name: "3D", exact: true }).click();
  const prete = () => page.waitForFunction(() => (window.fadiMesures3D?.triangles ?? 0) > 0 && !!window.fadiMesures3D.versEcran);
  await prete();
  const vue = async () => (await page.locator(".vue3d").innerText());
  const casier = page.getByRole("checkbox", { name: "WebGPU", exact: true });
  const indisponible = T("Rendu 3D indisponible", "3D rendering unavailable");
  await page.evaluate(() => { window.__sansContexte = true; });
  await casier.check();
  await page.waitForFunction((t) => document.querySelector(".vue3d").innerText.includes(t), indisponible);
  check("un moteur qui ne s'ouvre pas est dit", (await vue()).includes(indisponible));
  await page.evaluate(() => { window.__sansContexte = false; });
  await casier.uncheck();
  await prete();
  check("un autre moteur prend sa place : l'erreur disparaît", !(await vue()).includes(indisponible) && (await vue()).includes("WebGL2"), await vue());

  await palette("push pull", "pousser");
  await page.locator(".vue3d-canevas.outil-pousser").waitFor();
  const q = await page.evaluate(() => { const r = document.querySelector(".vue3d-canevas").getBoundingClientRect(); const e = window.fadiMesures3D.versEcran({ x: 1.5, y: 1.5, z: 0.3 }); return { x: r.x + e.x, y: r.y + e.y }; });
  await page.mouse.move(q.x, q.y);
  await page.mouse.down();
  await page.mouse.move(q.x, q.y - 30, { steps: 4 });
  const enGeste = T("Épaisseur :", "Thickness :");
  check("pousser la dalle : le geste est en cours", (await vue()).includes(enGeste), await vue());
  await casier.evaluate((c) => c.click());
  await prete();
  await page.mouse.move(q.x, q.y - 40);
  await page.mouse.up();
  await page.waitForTimeout(800);
  check("canevas remplacé pendant le geste : geste abandonné, dalle inchangée", !(await vue()).includes(enGeste) && (await objets(annule)).a.params.epaisseur.value === 0.3, JSON.stringify((await objets(annule)).a.params.epaisseur));
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
  await ctx.close();
}
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette des réponses tardives : tout est vert");
process.exit(echecs ? 1 : 0);
