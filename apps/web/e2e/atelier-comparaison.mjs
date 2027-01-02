/**
 * Comparaison de deux révisions de l'Atelier : une différence qui ne touche aucun objet (calques, définitions, ontologies…) est
 * comptée et nommée, jamais dite « identique » ; vingt noms au plus puis « Tout voir » ; « Non évalué » pour une donnée absente
 * d'une version ancienne ; restaurer ramène aussi les ontologies ; 390 / 1280, français et anglais, axe-core.
 *
 *   PASSAGES=1280-fr,390-en BASE_URL=http://localhost:3001 node apps/web/e2e/atelier-comparaison.mjs
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "docs/atelier/captures";
const PASSAGES = (process.env.PASSAGES ?? "1280-fr,390-fr,1280-en,390-en").split(",");
const AXE_SCRIPT = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
mkdirSync(OUT, { recursive: true });
let echecs = 0, passage = "";
const check = (nom, ok, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${passage} · ${nom}${!ok && detail ? ` — ${detail}` : ""}`); if (!ok) echecs += 1; };

const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
const compte = await browser.newContext();
const accueil = await compte.newPage();
await inscrireDansLaPage(accueil, `comparaison-${Date.now()}-${process.pid}@example.com`, "modifier-pass-123", BASE);
await accueil.waitForURL(/\/(projets|accueil)/);
const session = await compte.storageState();
const post = async (c, data) => { const r = await compte.request.post(`${BASE}${c}`, { data, headers: { origin: BASE } }); if (!r.ok()) throw new Error(`${c} : ${r.status()} ${(await r.text()).slice(0, 200)}`); return r.json(); };
const lire = async (c) => (await compte.request.get(`${BASE}${c}`)).json();
const ref = (await post("/examples/p118-exemple-complet/import")).id;

for (passage of PASSAGES) {
  const [largeur, langue] = passage.split("-");
  const mobile = largeur === "390", en = langue === "en", T = (fr, anglais) => (en ? anglais : fr);
  const pid = (await post(`/projects/${ref}/copies`, { name: `Comparaison ${passage}` })).id;
  const modele = () => lire(`/projects/${pid}/atelier/model`);
  const commandes = async (requestId, commands) => post(`/projects/${pid}/atelier/commands`, { requestId: `${requestId}-${pid}`, baseRevision: (await modele()).revision, contract: "atelier-commands/1", label: requestId, commands });
  await post(`/projects/${pid}/atelier/versions`, { nom: "Avant travaux" });
  // Aucun objet touché : 25 calques, une ontologie.
  await commandes("calques", Array.from({ length: 25 }, (_, i) => ({ type: "calque.creer", params: { id: `cmp-${i}`, nom: `Mur ${i + 1}` } })));
  await commandes("ontologie", [{ type: "ontologie.activer", params: { nom: "timber" } }]);

  const ctx = await browser.newContext({ storageState: session, viewport: { width: Number(largeur), height: mobile ? 844 : 900 }, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: 2 });
  if (en) await ctx.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
  const page = await ctx.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("dialog", (d) => void d.accept());
  await page.goto(`${BASE}/projets/${pid}?module=atelier`);
  await page.locator(".plan2d .plan-objets [data-objet]").first().waitFor({ timeout: 30000 });
  const affiches = await page.locator(".plan2d .plan-objets [data-objet]").evaluateAll((l) => l.map((x) => x.dataset.objet));
  if (mobile) await page.locator(".atelier-n-onglets button").last().click();
  const version = page.locator(".ver-liste [data-version]").first();
  const comparer = () => version.getByRole("button", { name: T("Comparer", "Compare") }).click();
  const diff = page.locator(".versions .ver-diff").first();
  const texte = async () => (await diff.innerText()).replace(/\s+/g, " ");

  await comparer();
  await diff.waitFor();
  const t = await texte();
  check("une différence sans objet n'est plus « identique »", (await diff.getAttribute("data-diff")) === "differences" && t.includes(T("Depuis « Avant travaux » : objets inchangés.", "Since “Avant travaux”: objects unchanged.")), t);
  check("aucun symbole de texte à la place d'une flèche", !/[\u2190-\u21FF]/.test(t), t);
  const lignes = await diff.locator("[data-genre]").evaluateAll((els) => els.map((d) => [d, d.querySelector("summary")]).map(([d, e]) => [d.dataset.genre, e.innerText.replace(/\s+/g, " ").trim(), Math.round(e.getBoundingClientRect().height)]));
  const resume = Object.fromEntries(lignes.map(([g, s]) => [g, s]));
  check("une ligne par genre qui diffère, avec son compte", lignes.length === 2 && resume.calques === T("Calques 25 ajouts", "Layers 25 additions") && / 1 (ajout|addition)$/.test(resume.ontologies), JSON.stringify(resume));
  check(`lignes de ${mobile ? 44 : 32} px au moins`, lignes.every(([, , h]) => h >= (mobile ? 44 : 32)), JSON.stringify(lignes));

  const calques = diff.locator('[data-genre="calques"]');
  await calques.locator("summary").click();
  const noms = calques.locator("li[translate=no]");
  check("vingt noms, puis le nombre restant", (await noms.count()) === 20 && (await calques.locator(".ver-tout-voir").innerText()) === T("et 5 de plus · Tout voir", "and 5 more · Show all"), `${await noms.count()} ${await calques.innerText()}`);
  check("noms saisis tels quels, dans l'ordre des nombres", (await noms.allInnerTexts()).slice(0, 3).join() === "Mur 1,Mur 2,Mur 3", (await noms.allInnerTexts()).slice(0, 3).join());
  await page.screenshot({ path: `${OUT}/comparaison-${passage}.png` });
  await calques.locator(".ver-tout-voir").click();
  check("« Tout voir » montre les vingt-cinq", (await noms.count()) === 25 && (await calques.locator(".ver-tout-voir").count()) === 0);

  await page.addScriptTag({ path: AXE_SCRIPT });
  const axe = await page.evaluate(async () => (await window.axe.run(document.querySelector(".versions"), { resultTypes: ["violations"] })).violations.filter((v) => ["critical", "serious"].includes(v.impact)).map((v) => `${v.id} ${v.nodes[0]?.target}`));
  check("axe : aucune violation critique ou sérieuse", axe.length === 0, axe.join(" ; "));
  const deborde = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check("aucun défilement horizontal", deborde <= 1, String(deborde));
  if (mobile) {
    const fin = await page.locator(".atelier-n-droite").evaluate((panneau) => {
      let d = panneau; while (d && !(d.scrollHeight > d.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(d).overflowY))) d = d.parentElement;
      d = d ?? document.scrollingElement; d.scrollTop = d.scrollHeight;
      const visibles = [...panneau.querySelectorAll("button, summary, input, select, p, li")].filter((e) => e.checkVisibility());
      return { bas: Math.max(...visibles.map((e) => e.getBoundingClientRect().bottom)), barre: document.querySelector("[data-barre-actions]").getBoundingClientRect().top };
    });
    check("panneau défilé à fond : la dernière ligne est au-dessus de la barre flottante", fin.bas <= fin.barre, JSON.stringify(fin));
    await page.screenshot({ path: `${OUT}/comparaison-fin-${passage}.png` });
  }

  // Version ancienne sans ses groupes, et 1 200 murs modifiés : la réponse du serveur est rejouée avec ces deux données.
  await page.route("**/atelier/comparer?**", async (route) => { const r = await route.fetch(); const c = await r.json(); await route.fulfill({ response: r, json: { ...c, difference: { ...c.difference, nonEvalues: ["groupes"], modifies: Array.from({ length: 1200 }, (_, i) => ({ id: `mur-${i}`, ...(i ? {} : { nom: "Façade sud" }), classe: "mur", niveauId: null, champs: i ? ["hauteur"] : ["calqueId", "epaisseur", "niveauHautId"] })) } } }); });
  await comparer();
  const inconnu = diff.locator('[data-genre-non-evalue="groupes"]');
  await inconnu.waitFor();
  check("donnée absente d'une version ancienne : « Non évalué »", (await inconnu.innerText()).replace(/\s+/g, " ").trim() === T("Groupes Non évalué", "Groups Not evaluated"), await inconnu.innerText());
  const longue = diff.locator("details:not([data-genre])").first();
  await longue.locator("summary").click();
  const premiere = (await longue.locator("li").first().innerText()).replace(/\s+/g, " ").trim();
  check("un objet modifié : sa classe et ses champs en clair", premiere === T("Façade sud mur-0 Mur · Calque, Épaisseur, Niveau haut", "Façade sud mur-0 Wall · Layer, Thickness, Top level"), premiere);
  await longue.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/objets-modifies-${passage}.png` });
  const vus = [];
  for (let clic = 0; clic < 3; clic++) {
    vus.push(await longue.locator("li:not(:has(.ver-tout-voir))").count(), await longue.locator(".ver-tout-voir").innerText());
    await longue.locator(".ver-tout-voir").click();
  }
  vus.push(await longue.locator("li").count(), await longue.locator(".ver-tout-voir").count());
  const suite = T("Voir les 500 suivants", "Show the next 500");
  check("liste longue : cinq cents lignes de plus par clic, jamais tout d'un coup", JSON.stringify(vus) === JSON.stringify([20, T(`et 1180 de plus · ${suite}`, `and 1180 more · ${suite}`), 520, T(`et 680 de plus · ${suite}`, `and 680 more · ${suite}`), 1020, T("et 180 de plus · Tout voir", "and 180 more · Show all"), 1200, 0]), JSON.stringify(vus));
  await page.unroute("**/atelier/comparer?**");

  await version.getByRole("button", { name: T("Restaurer", "Restore") }).click();
  await page.locator(".versions > .ver-info").waitFor();
  const apres = (await modele()).modele;
  check("restaurer ramène les calques et les ontologies", !Object.keys(apres.calques).some((id) => id.startsWith("cmp-")) && !(apres.ontologies ?? []).includes("timber"), JSON.stringify(apres.ontologies));
  await comparer();
  await page.locator('.versions .ver-diff[data-diff="identique"]').waitFor();
  check("après restauration : identique", (await texte()).trim() === T("« Avant travaux » : identique à l'état courant.", "“Avant travaux”: identical to the current state."), await texte());

  // Conflit repris champ par champ : hors ligne, l'épaisseur d'un mur change ici ; un autre membre la change aussi,
  // puis verrouille le mur : la modification locale ne s'applique plus et attend une décision.
  const commun = (await modele()).modele;
  const mur = affiches.map((id) => commun.objets[id]).find((o) => o?.classe === "mur" && !o.verrouille && !commun.calques[o.calqueId]?.verrouille);
  const onglet = async (nom) => { if (mobile) await page.locator(".atelier-n-onglets button").filter({ hasText: nom }).click(); };
  await onglet(T("Projet", "Project"));
  await page.locator(".nav-filtre").fill(mur.id);
  await page.locator(".nav-objets button").getByText(mur.params.nom || mur.id, { exact: true }).first().click();
  await onglet(T("Inspecteur", "Inspector"));
  const titre = mur.params.nom ? `${mur.params.nom} ${mur.id}` : mur.id;
  const epaisseur = page.locator(`#${mur.id}-epaisseur`);
  await epaisseur.waitFor();
  await ctx.setOffline(true);
  await epaisseur.fill("0,42");
  await epaisseur.press("Enter");
  await commandes("autre-membre", [{ type: "objet.modifier", params: { id: mur.id, params: { epaisseur: { value: 0.37, unit: "m" } } } }, { type: "objet.verrouiller", params: { ids: [mur.id], verrouille: true } }]);
  await ctx.setOffline(false);
  await onglet(T("Modifications", "Changes"));
  const reprise = page.locator("[data-resolution-champs]");
  await reprise.waitFor({ timeout: 40000 });
  await reprise.locator("summary").click();
  const ligne = (await reprise.locator("[data-champ-conflit]").first().innerText()).replace(/\s+/g, " ").trim();
  check("conflit : le champ et les deux valeurs en clair", ligne.includes(T(`${titre} · Épaisseur : le mien 0,42 m, actuel 0,37 m`, `${titre} · Thickness: mine 0.42 m, current 0.37 m`)), ligne);
  const refus = (await page.locator(".lot-detail").first().innerText()).replace(/\s+/g, " ").trim();
  check("conflit : le motif du refus sans adresse technique", !refus.includes("commands[") && refus.startsWith(`${titre}${T(" :", ":")} ${T("objet verrouillé", "locked object")}`), refus);
  check("bandeau : le motif du refus sans adresse technique", !(await page.locator('[data-kind="modele"]').first().innerText()).includes("commands["));
  await reprise.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/conflit-champs-${passage}.png` });
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
  await ctx.close();
}
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette comparaison : tout est vert");
process.exit(echecs ? 1 : 0);
