/**
 * B12 — Atelier mécanique : référence unique d'une pièce (refus nommé, révision, origine, pièces identiques qui changent
 * ensemble) et numéros d'assemblages à plusieurs niveaux (1, 1.1, 1.1.1) ; un assemblage ne se contient pas, déplacer
 * l'assemblage emporte ses sous-assemblages en une seule annulation ; 390 / 1280, français et anglais, axe-core.
 *
 *   PASSAGES=1280-fr,390-en BASE_URL=http://localhost:3001 node apps/web/e2e/atelier-references-pieces.mjs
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

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const compte = await browser.newContext();
const accueil = await compte.newPage();
await inscrireDansLaPage(accueil, `references-${Date.now()}-${process.pid}@example.com`, "modifier-pass-123", BASE);
await accueil.waitForURL(/\/(projets|accueil)/);
const session = await compte.storageState();
const post = async (c, data) => { const r = await compte.request.post(`${BASE}${c}`, { data, headers: { origin: BASE } }); if (!r.ok()) throw new Error(`${c} : ${r.status()} ${(await r.text()).slice(0, 200)}`); return r.json(); };
const lire = async (c) => (await compte.request.get(`${BASE}${c}`)).json();

const net = (s) => (s ?? "").replace(/[\u00a0\u202f]/g, " ").replace(/\s+/g, " ").trim();
const pt = (x, y) => ({ x, y, frame: "local", unit: "m" });
const boite = (dx, dy, dz) => ({ type: "extrusion", extrusion: { profil: [{ x: 0, y: 0 }, { x: dx, y: 0 }, { x: dx, y: dy }, { x: 0, y: dy }], z0: 0, hauteur: dz } });
const solide = (id, nom, entrees) => ({ type: "solideExact.creer", params: { id, niveauId: "n1", nom, operation: { type: "extrusion", sources: [], libelle: nom, entrees } } });
const piece = (id, sourceId, assemblageId, x, y) => ({ type: "pieceMecanique.creer", params: { id, sourceId, assemblageId, pose: { x, y, z: 0 } } });
const assemblage = (id, nom, numero, x) => ({ type: "assemblage.creer", params: { id, niveauId: "n1", nom, numero, position: pt(x, 4) } });
const modele = async (pid) => (await lire(`/projects/${pid}/atelier/model`));
const attendre = async (pid, ok) => { let e; for (let i = 0; i < 60; i += 1) { e = (await modele(pid)).modele; if (ok(e)) return e; await new Promise((r) => setTimeout(r, 200)); } return e; };

for (passage of PASSAGES) {
  const [l, langue] = passage.split("-");
  const mobile = Number(l) < 500, T = (fr, en) => (langue === "en" ? en : fr);
  const pid = (await post("/projects", { name: `Centrale ${passage}`, code: `C${l}${langue}` })).id;
  await post(`/projects/${pid}/atelier/commands`, { requestId: `b12-${pid}`, baseRevision: (await modele(pid)).revision, contract: "atelier-commands/3", label: "Machine", commands: [
    { type: "niveau.creer", params: { id: "n1", nom: "RDC", elevation: 0, hauteur: 3 } }, { type: "ontologie.activer", params: { nom: "mechanical" } },
    { type: "catalogue.importer", params: { id: "cat", nom: "Boulonnerie", csv: "designation;source;edition;page\nBoulon M12;Fiche fournisseur;2024;3" } },
    solide("s1", "Socle", boite(2.6, 1.8, 0.2)), solide("s2", "Ventilateur", boite(0.6, 0.6, 0.3)), solide("s3", "Boulon", boite(0.1, 0.1, 0.1)),
    assemblage("a1", "Centrale", "CTA", 0), assemblage("a2", "Ventilation", "VEN", 4), assemblage("a3", "Moteur", "MOT", 6),
    piece("p1", "s1", "a1", 0, 0), piece("p2", "s2", "a2", 0, 0), piece("p3", "s3", "a2", 1, 0), piece("p4", "s3", "a2", 1, 1),
    { type: "assemblage.numeroter", params: { id: "a1" } }, { type: "assemblage.numeroter", params: { id: "a2" } },
  ] });
  const ctx = await browser.newContext({ storageState: session, viewport: { width: Number(l), height: mobile ? 844 : 900 }, ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  await ctx.addInitScript((v) => localStorage.setItem("fadi.langue", v), langue);
  const page = await ctx.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.goto(`${BASE}/projets/${pid}?module=atelier`);
  await page.locator(".atelier-n").waitFor();
  const onglet = async (nom) => { if (mobile) await page.locator(".atelier-n-onglets button").filter({ hasText: nom }).click(); };
  const choisir = async (id, nom, rang = 0) => {
    await onglet(T("Projet", "Project"));
    await page.locator(".nav-filtre").fill(nom);
    await page.locator(".nav-objets button").getByText(nom, { exact: true }).nth(rang).click();
    await page.locator(".nav-filtre").fill("");
    await onglet(T("Inspecteur", "Inspector"));
    await page.locator(`#${id}`).waitFor();
  };
  const axe = async (sel) => {
    await page.addScriptTag({ path: AXE_SCRIPT });
    const v = await page.evaluate(async (s) => (await window.axe.run(s, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })).violations.map((x) => `${x.id} ${x.nodes.map((n) => n.html.slice(0, 90)).join(" / ")}`), sel);
    check(`axe-core ${sel}`, v.length === 0, v.join(" | "));
  };
  const tient = async (sel) => check(`rien ne déborde de ${sel}`, await page.locator(sel).evaluate((f) => { const c = f.getBoundingClientRect(); return [...f.querySelectorAll("input, select, button")].every((x) => { const r = x.getBoundingClientRect(); return r.left >= c.left - 1 && r.right <= c.right + 1; }); }));

  // 1. Référence : refus nommé, puis référence libre, révision et origine ; la pièce identique suit.
  await choisir("ref-p4", "Boulon", 1);
  const fiche = page.locator("[data-fiche-piece]"), saisie = fiche.locator("[data-piece-reference-saisie]"), enregistrer = fiche.locator("[data-piece-reference-enregistrer]");
  check("la fiche montre la référence et le numéro à plusieurs niveaux", (await saisie.inputValue()) === "VEN-03" && net(await fiche.locator("[data-piece-numero]").innerText()) === "2.3", net(await fiche.locator("[data-piece-numero]").innerText()));
  await saisie.fill("ven-01");
  const refus = fiche.locator("[data-piece-reference-refus]");
  check("référence déjà prise : la pièce est nommée, rien ne s'enregistre", net(await refus.innerText()) === T("VEN-01 est déjà la référence de « Ventilateur » (Ventilation). Choisissez une autre référence.", "VEN-01 is already the reference of « Ventilateur » (Ventilation). Choose another reference.") && (await enregistrer.isDisabled()), net(await refus.innerText()));
  await tient("[data-reference-piece]");
  // Sans aucun défilement de la recette : le champ et toute la raison sont à l'écran, rien ne les couvre.
  const lisible = (loc) => loc.evaluate((x) => { const r = x.getBoundingClientRect(); return [[0.05, 0.1], [0.5, 0.5], [0.95, 0.9]].every(([u, v]) => { const t = document.elementFromPoint(r.left + r.width * u, r.top + r.height * v); return !!t && x.contains(t); }); });
  check("la raison du refus vient à l'écran avec le champ", (await lisible(refus)) && (await lisible(saisie)));
  await page.screenshot({ path: `${OUT}/reference-refusee-${passage}.png` });
  // X-405 : ni nom technique, ni écriture d'objet, dans la liste comme dans les fiches.
  const listeEnClair = async (quoi) => {
    const lignes = await page.locator(".inspecteur .champ").evaluateAll((l) => l.map((x) => [x.querySelector("dt")?.textContent.trim() ?? "", x.querySelector("dd")?.textContent.trim() ?? ""]));
    const bruts = lignes.filter(([n, v]) => /^[a-z]+[A-Z]|^[a-z]{1,3}$|^(reference|revision|provenance|diagnostic|materiau|volume|moteur|brep|numero|pose)$/.test(n) || /^[[{]/.test(v));
    check(`${quoi} : chaque ligne porte un nom clair et une valeur lisible`, lignes.length > 5 && bruts.length === 0, JSON.stringify(bruts));
    return lignes.map(([n, v]) => `${n}=${net(v)}`);
  };
  const lignes = await listeEnClair("pièce");
  check("nom et unité en clair", lignes.some((x) => x.startsWith(T("Empreinte de la géométrie exacte=", "Exact geometry fingerprint="))) && lignes.some((x) => x.startsWith(T("Volume=", "Volume=")) && x.endsWith("m³")), lignes.join(" | "));
  await page.locator(".inspecteur-champs").first().scrollIntoViewIfNeeded();
  await page.locator(".inspecteur-champs").first().evaluate((x) => x.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: `${OUT}/noms-clairs-${passage}.png` });
  await axe("[data-reference-piece]");
  await saisie.fill("");
  check("référence vide : rien ne s'enregistre", await enregistrer.isDisabled());
  await saisie.fill("VEN-02");
  check("la référence d'une pièce identique est admise", (await refus.count()) === 0 && (await enregistrer.isEnabled()));
  await fiche.locator("[data-piece-revision]").fill("B");
  await fiche.locator("[data-piece-origine]").selectOption("catalogue");
  await fiche.locator("[data-piece-designation]").fill("Boulon M12");
  await enregistrer.click();
  let e = await attendre(pid, (m) => m.objets.p4.params.revision === "B");
  const lue = (o) => JSON.stringify([o.params.reference, o.params.revision, o.params.provenance?.type, o.params.provenance?.catalogueId, o.params.provenance?.designation]);
  check("référence, révision et origine enregistrées ; la pièce identique change avec elle", lue(e.objets.p4) === '["VEN-02","B","catalogue","cat","Boulon M12"]' && lue(e.objets.p3) === lue(e.objets.p4), `${lue(e.objets.p3)} ${lue(e.objets.p4)}`);
  await fiche.locator("[data-piece-identiques] span").nth(1).waitFor();
  check("la fiche dit que deux pièces portent la référence", net(await fiche.locator("[data-piece-identiques]").innerText()) === T("Une référence désigne une seule pièce dans le projet. 2 pièces identiques portent celle-ci : elles changent ensemble.", "A reference identifies a single part in the project. 2 identical parts carry this one: they change together."), net(await fiche.locator("[data-piece-identiques]").innerText()));
  await tient("[data-reference-piece]");
  await fiche.locator("[data-reference-piece]").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/reference-piece-${passage}.png` });

  // 2. Arbre : Ventilation dans Centrale, Moteur dans Ventilation ; une seule suite avec les pièces.
  const numero = page.locator("[data-assemblage-numero]"), parent = page.locator("[data-assemblage-parent]");
  await choisir("dans-a2", "Ventilation");
  check("avant : numéro 2, premier niveau", net(await numero.innerText()) === "2" && (await parent.inputValue()) === "");
  await parent.selectOption("a1");
  await attendre(pid, (m) => m.objets.a2.params.parentId === "a1");
  await choisir("dans-a3", "Moteur");
  await parent.selectOption("a2");
  e = await attendre(pid, (m) => m.objets.a3.params.parentId === "a2");
  // Centrale : une pièce (1.1) puis Ventilation (1.2) ; Ventilation : trois pièces (1.2.1 à 1.2.3) puis Moteur (1.2.4).
  check("Moteur : 1.2.4, à la suite des trois pièces de Ventilation", net(await numero.innerText()) === "1.2.4", net(await numero.innerText()));
  await choisir("dans-a2", "Ventilation");
  await listeEnClair("assemblage");
  check("Ventilation : 1.2, et son sous-assemblage est nommé", net(await numero.innerText()) === "1.2" && net(await page.locator("[data-assemblage-sous]").innerText()) === "1.2.4 · Moteur", net(await page.locator("[data-assemblage-sous]").innerText()));
  await tient("[data-fiche-assemblage]");
  await numero.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/assemblage-${passage}.png` });
  await axe("[data-fiche-assemblage]");
  await choisir("dans-a1", "Centrale");
  check("un assemblage ne peut pas être rangé dans ce qu'il contient", (await parent.locator("option").count()) === 1, (await parent.locator("option").allInnerTexts()).join(" | "));

  // 3. Déplacer l'assemblage emporte ses sous-assemblages ; une seule annulation les ramène.
  await onglet(T("Plan", "Plan"));
  await page.evaluate(() => document.activeElement?.blur());
  const x = (m) => [m.objets.a1, m.objets.a2, m.objets.a3].map((o) => Math.round(o.params.position.x * 1e6) / 1e6);
  const avant = x(e);
  await page.locator("[data-palette-bouton]").click();
  await page.locator(".palette-champ").fill(T("Déplacer", "Move"));
  await page.locator("#palette-deplacer .palette-texte").click();
  const plan = await page.locator("svg.plan2d, .plan2d svg").first().boundingBox();
  for (const fx of [0.3, 0.6]) await page.mouse.click(plan.x + plan.width * fx, plan.y + plan.height * 0.25);
  e = await attendre(pid, (m) => x(m)[0] !== avant[0]);
  const pas = x(e).map((v, i) => Math.round((v - avant[i]) * 1e6) / 1e6);
  check("les trois assemblages se déplacent de la même distance", pas[0] !== 0 && pas.every((v) => v === pas[0]), pas.join(" "));
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("Control+z");
  check("une seule annulation ramène les trois", JSON.stringify(x(await attendre(pid, (m) => x(m)[0] === avant[0]))) === JSON.stringify(avant));
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
  await ctx.close();
}
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette références de pièces et arbre des assemblages : tout est vert");
process.exit(echecs ? 1 : 0);
