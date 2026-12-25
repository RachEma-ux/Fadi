/**
 * Deux panneaux de l'Atelier. Noyau d'ascenseur (PL2-013) : un niveau traversé sans trémie dit pourquoi, et un sommet répété se
 * retire d'un geste, la trémie apparaissant aussitôt. Miroir par un plan (X-071) : altitude saisie ou prise sur une face, trois
 * points cliqués, objets qui ne peuvent pas suivre nommés, copie ou déplacement, borne des coordonnées. 390 / 1280, français et
 * anglais, axe-core. L'exemple P.118 livré n'est pas modifié : la recette travaille sur des copies.
 *
 *   PASSAGES=1280-fr,390-en BASE_URL=http://localhost:3001 node apps/web/e2e/atelier-miroir-noyau.mjs
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "docs/atelier/captures";
const PASSAGES = (process.env.PASSAGES ?? "1280-fr,390-fr,1280-en,390-en").split(",");
const AXE_SCRIPT = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
mkdirSync(OUT, { recursive: true });
let echecs = 0, passage = "";
const check = (nom, ok, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${passage} · ${nom}${!ok && detail ? ` — ${detail}` : ""}`); if (!ok) echecs += 1; };
const net = (t) => t.replace(/\s+/g, " ").trim();
const p2 = (x, y) => ({ x, y, frame: "local", unit: "m" });
const m = (value) => ({ value, unit: "m" });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const compte = await browser.newContext();
const accueil = await compte.newPage();
await inscrireDansLaPage(accueil, `miroir-noyau-${Date.now()}-${process.pid}@example.com`, "modifier-pass-123", BASE);
await accueil.waitForURL(/\/(projets|accueil)/);
const session = await compte.storageState();
const post = async (c, data) => { const r = await compte.request.post(`${BASE}${c}`, { data, headers: { origin: BASE } }); if (!r.ok()) throw new Error(`${c} : ${r.status()} ${(await r.text()).slice(0, 200)}`); return r.json(); };
const lire = async (c) => (await compte.request.get(`${BASE}${c}`)).json();
const modele = async (pid) => (await lire(`/projects/${pid}/atelier/model`)).modele;
const commandes = async (pid, label, commands) => post(`/projects/${pid}/atelier/commands`, { requestId: `${label}-${pid}`, baseRevision: (await lire(`/projects/${pid}/atelier/model`)).revision, contract: "atelier-commands/3", label, commands });
/** Attend que le serveur ait reçu ce que l'écran a écrit. */
const attendre = async (pid, vrai) => { for (let i = 0; i < 60; i++) { const e = await modele(pid); if (vrai(e)) return e; await new Promise((r) => setTimeout(r, 250)); } return modele(pid); };
const ref = (await post("/examples/p118-exemple-complet/import")).id;
const MEZZANINE = "EX118-mezz-SLAB-0";
const TREMIE = 1;

for (passage of PASSAGES) {
  const [largeur, langue] = passage.split("-");
  const mobile = Number(largeur) < 600, en = langue === "en";
  const T = (fr, anglais) => (en ? anglais : fr);
  const ctx = await browser.newContext({ storageState: session, viewport: { width: Number(largeur), height: mobile ? 844 : 900 }, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: 2 });
  if (en) await ctx.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
  const page = await ctx.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  const inspecteur = async () => { if (mobile) await page.locator(".atelier-n-onglets button").nth(2).click(); };
  const travail = async () => { if (mobile) await page.locator(".atelier-n-onglets button").first().click(); };
  const axe = async (cible) => {
    if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ path: AXE_SCRIPT });
    const v = await page.evaluate(async (c) => (await window.axe.run(document.querySelector(c), { resultTypes: ["violations"] })).violations.filter((x) => ["critical", "serious"].includes(x.impact)).map((x) => `${x.id} ${x.nodes[0]?.target}`), cible);
    check(`axe : aucune violation critique ou sérieuse (${cible})`, v.length === 0, v.join(" ; "));
    const deborde = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check("aucun défilement horizontal", deborde <= 1, String(deborde));
  };
  /** Défile le panneau à fond : l'élément doit pouvoir être entier au-dessus de la barre flottante. */
  const degage = async (nom, cible) => {
    if (!mobile) return;
    const r = await cible.evaluate((el) => {
      let d = el; while (d && !(d.scrollHeight > d.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(d).overflowY))) d = d.parentElement;
      if (d) d.scrollTop = d.scrollHeight;
      return { bas: el.getBoundingClientRect().bottom, barre: document.querySelector("[data-barre-actions]").getBoundingClientRect().top };
    });
    check(`${nom} : rien ne reste sous la barre flottante`, r.bas <= r.barre, JSON.stringify(r));
  };

  // --- Noyau d'ascenseur ---------------------------------------------------------------------------------------------
  const copie = (await post(`/projects/${ref}/copies`, { name: `Noyau ${passage}` })).id;
  const depart = await modele(copie);
  const gaine = depart.objets["EX118-rdc-SLAB-0"].params.trous[TREMIE];
  await commandes(copie, "gaine", [{ type: "objet.creer", params: { id: "gaine-asc", classe: "espace", niveauId: "ss", params: { nom: "Ascenseur", niveauHautId: "r3", polygones: [{ contour: gaine, trous: [] }] } } }]);
  await page.goto(`${BASE}/projets/${copie}?module=atelier`);
  await page.locator(".atelier-n").waitFor({ timeout: 30000 });
  await inspecteur();
  await page.getByRole("button", { name: T("Définir un noyau d’ascenseur", "Define a lift core") }).click();
  const noyau = page.locator("[data-noyau-ascenseur]");
  await noyau.locator("select").first().selectOption("gaine-asc");
  const sans = noyau.locator("[data-noyau-sans-tremie]");
  await sans.first().waitFor();
  const cases = noyau.locator("fieldset").nth(2).locator("input[type=checkbox]");
  const texte = net(await sans.first().innerText());
  check("un seul niveau traversé sans trémie, la mezzanine", (await sans.count()) === 1 && (await sans.first().getAttribute("data-noyau-sans-tremie")) === "mezz", String(await sans.count()));
  check("la raison et l'effet du geste sont dits", texte.includes(T("aucune trémie lisible", "no readable slab opening")) && texte.includes(T("Le contour de la dalle répète un sommet.", "The slab outline repeats a vertex.")) && texte.includes(T("La forme et la surface de la dalle ne changent pas.", "The shape and area of the slab do not change.")), texte);
  check("trois trémies proposées avant le geste", (await cases.count()) === 3, String(await cases.count()));
  await sans.first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/noyau-sans-tremie-${passage}.png` });
  await axe("[data-noyau-ascenseur]");
  const retirer = sans.getByRole("button", { name: T("Retirer le sommet répété", "Remove the repeated vertex") });
  check("bouton de 32 px au moins", (await retirer.boundingBox()).height >= 32);
  await retirer.click();
  await sans.first().waitFor({ state: "detached" });
  check("la trémie de la mezzanine apparaît aussitôt, sans rouvrir le panneau", (await cases.count()) === 4 && (await noyau.locator("select").first().inputValue()) === "gaine-asc", String(await cases.count()));
  await page.screenshot({ path: `${OUT}/noyau-tremie-lisible-${passage}.png` });
  const avantN = depart.objets[MEZZANINE].params.contour.length;
  const corrige = await attendre(copie, (e) => e.objets[MEZZANINE].params.contour.length === avantN - 1);
  check("un seul sommet retiré, trous inchangés", corrige.objets[MEZZANINE].params.contour.length === avantN - 1 && JSON.stringify(corrige.objets[MEZZANINE].params.trous) === JSON.stringify(depart.objets[MEZZANINE].params.trous));
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("Control+z");
  await sans.first().waitFor();
  const rendu = await attendre(copie, (e) => e.objets[MEZZANINE].params.contour.length === avantN);
  check("annuler une fois rétablit le contour", JSON.stringify(rendu.objets[MEZZANINE].params.contour) === JSON.stringify(depart.objets[MEZZANINE].params.contour));

  // --- Miroir par un plan --------------------------------------------------------------------------------------------
  const pid = (await post("/projects", { name: `Miroir ${passage}`, code: "MIR" })).id;
  await commandes(pid, "objets", [
    { type: "niveau.creer", params: { id: "n1", nom: "RDC", elevation: 0.5, hauteur: 3 } },
    { type: "dalle.creer", params: { id: "socle", niveauId: "n1", nom: "Socle", contour: [p2(0, 0), p2(5, 0), p2(5, 4), p2(0, 4)], epaisseur: m(0.2) } },
    { type: "surfaceLibre.creer", params: { id: "verriere", niveauId: "n1", nom: "Verrière", niveaux: 0, ferme: true, sommets: [[1, 1, 1], [3, 1, 1], [3, 3, 1], [1, 3, 1], [2.5, 2, 2.4]].map(([x, y, z]) => ({ x, y, z })), faces: [[3, 2, 1, 0], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]] } },
    { type: "poteau.creer", params: { id: "p3", niveauId: "n1", nom: "P3", point: p2(4.5, 0.5), formeId: "rectangle", largeur: m(0.2), profondeur: m(0.2), hauteur: m(1) } },
  ]);
  await page.goto(`${BASE}/projets/${pid}?module=atelier`);
  await page.locator(".atelier-n").waitFor();
  const enVue3D = async () => {
    await page.locator(".atelier-n-barre").getByRole("button", { name: "3D", exact: true }).click();
    await page.waitForFunction(() => (window.fadiMesures3D?.rendus.length ?? 0) > 0 && !!window.fadiMesures3D.versEcran);
    await page.waitForTimeout(500);
  };
  await enVue3D();
  const choisir = async () => {
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Control+k");
    await page.locator(".palette-champ").fill(T("miroir", "mirror"));
    await page.locator("#palette-miroir .palette-texte").click();
    await inspecteur();
    await page.locator("[data-miroir-plan]").waitFor();
  };
  const panneau = page.locator("[data-miroir-plan]");
  const appliquer = panneau.locator("button.est-principal");
  const altitude = panneau.locator("#miroir-altitude");
  const cliquer = async (x, y, z) => {
    await travail();
    // Au téléphone, la vue 3D reprend sa taille en revenant à son onglet : viser quand le point ne bouge plus à l'écran.
    const viser = () => page.evaluate((v) => { const r = document.querySelector(".vue3d-canevas").getBoundingClientRect(); const e = window.fadiMesures3D.versEcran(v); return { x: r.x + e.x, y: r.y + e.y, l: r.width }; }, { x, y, z });
    let q = null, avant = "";
    for (let i = 0; i < 50 && !(q && q.x > 20 && JSON.stringify(q) === avant); i++) { avant = JSON.stringify(q); await page.waitForTimeout(150); q = await viser(); }
    await page.mouse.click(q.x, q.y);
    await inspecteur();
  };
  await choisir();
  check("le champ d'altitude est vide et rien ne s'applique", (await altitude.inputValue()) === "" && (await appliquer.isDisabled()));
  check("trois objets sélectionnés", net(await panneau.innerText()).includes(T("3 objets sélectionnés", "3 objects selected")), net(await panneau.innerText()));
  await cliquer(2.5, 0.4, 0.7);
  check("une face horizontale cliquée donne son altitude, dans le projet", (await altitude.inputValue()) === T("0,7", "0.7"), await altitude.inputValue());
  await altitude.fill(T("1,2", "1.2"));
  const refus = panneau.locator("[data-miroir-refus]");
  await refus.waitFor();
  check("le poteau est nommé avec sa raison", net(await refus.innerText()) === T("1 objet ne peut pas suivre Poteau « P3 ». Un poteau reste debout sur son niveau. Il ne change pas.", "1 object cannot follow Column “P3”. A column stays upright on its level. It does not change."), net(await refus.innerText()));
  check("le bouton dit combien d'objets suivent", net(await appliquer.innerText()) === T("Symétriser 2 objets", "Mirror 2 objects"), net(await appliquer.innerText()));
  await degage("l'alerte et le bouton", appliquer);
  await page.screenshot({ path: `${OUT}/miroir-plan-${passage}.png` });
  await axe("[data-miroir-plan]");
  if (mobile) { await travail(); await page.waitForTimeout(400); await page.screenshot({ path: `${OUT}/miroir-plan-vue-${passage}.png` }); await inspecteur(); }

  await altitude.fill("9999999");
  check("borne des coordonnées : tous refusés, bouton désactivé, raison lisible", (await appliquer.isDisabled()) && net(await refus.innerText()).includes(T("Son image serait hors borne", "Its image would be out of range")) && net(await appliquer.innerText()) === T("Symétriser 0 objet", "Mirror 0 objects"), `${net(await appliquer.innerText())} ${net(await refus.innerText())}`);
  await altitude.fill("abc");
  check("saisie non comprise : dite, rien ne s'applique", (await appliquer.isDisabled()) && (await panneau.locator(".modif-refus").count()) === 1);
  await altitude.fill(T("1,2", "1.2"));
  await appliquer.click();
  const avec = await attendre(pid, (e) => Object.keys(e.objets).length === 5);
  const base = await modele(pid);
  const copies = Object.values(avec.objets).filter((o) => !["socle", "verriere", "p3"].includes(o.id));
  const dalle = copies.find((o) => o.classe === "dalle"), surface = copies.find((o) => o.classe === "surface-libre");
  // Altitude 1,2 dans le projet, niveau à 0,5 : dans le niveau, z devient 1,4 − z.
  check("deux copies symétriques, à la bonne altitude", copies.length === 2 && Math.abs(dalle?.params.decalageBase.value - 1.2) < 1e-9 && Math.abs(surface?.params.sommets[4].z + 1) < 1e-9, JSON.stringify([copies.length, dalle?.params.decalageBase, surface?.params.sommets?.[4]]));
  check("les originaux ne bougent pas", base.objets.socle.params.decalageBase.value === 0 && base.objets.verriere.params.sommets[4].z === 2.4);
  check("l'outil se referme", (await panneau.count()) === 0);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("Control+z");
  check("annuler une fois retire les deux copies", Object.keys((await attendre(pid, (e) => Object.keys(e.objets).length === 3)).objets).length === 3);

  await choisir();
  await panneau.getByRole("radio").nth(1).check();
  // Points choisis hors de la barre flottante, qui couvre le bas de la vue au téléphone.
  for (const q of [[0.05, 3.95, 0.7], [4.95, 0.05, 0.7], [1.05, 1.05, 1.56]]) await cliquer(...q);
  const points = await panneau.locator("[data-miroir-points] li").allInnerTexts();
  check("trois points accrochés aux sommets", net(points.join(" | ")) === T("0 ; 4 ; 0,7 m | 5 ; 0 ; 0,7 m | 1 ; 1 ; 1,5 m", "0 ; 4 ; 0.7 m | 5 ; 0 ; 0.7 m | 1 ; 1 ; 1.5 m"), points.join(" | "));
  check("plan incliné : seule la surface libre suit", net(await appliquer.innerText()) === T("Symétriser 1 objet", "Mirror 1 object") && net(await refus.innerText()).includes(T("Cet objet ne suit qu'un plan horizontal.", "This object only follows a horizontal plane.")), net(await refus.innerText()));
  await degage("le bouton", appliquer);
  await page.screenshot({ path: `${OUT}/miroir-incline-${passage}.png` });
  if (mobile) { await travail(); await page.waitForTimeout(400); await page.screenshot({ path: `${OUT}/miroir-incline-vue-${passage}.png` }); await inspecteur(); }
  await panneau.getByRole("checkbox").uncheck();
  await appliquer.click();
  const bouge = await attendre(pid, (e) => e.objets.verriere.params.sommets[4].z !== 2.4);
  // Le sommet est dans le plan : il ne bouge pas ; les autres, si. Aucun objet ne naît.
  check("sans garder l'original : l'objet se déplace, un sommet du plan reste en place", Object.keys(bouge.objets).length === 3 && Math.abs(bouge.objets.verriere.params.sommets[0].z - 1) < 1e-3 && Math.abs(bouge.objets.verriere.params.sommets[4].z - 2.4) > 0.01, JSON.stringify(bouge.objets.verriere.params.sommets));

  await choisir();
  await panneau.locator('button[data-contexte="formulaire"]').click(); // « Annuler » se lit « Cancel » avec la PR anglaise
  check("Annuler referme sans rien écrire", (await panneau.count()) === 0);
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
  await ctx.close();
}
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette miroir par un plan et noyau : tout est vert");
process.exit(echecs ? 1 : 0);
