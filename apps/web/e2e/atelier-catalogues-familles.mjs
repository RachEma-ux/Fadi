/**
 * Recette O60 / O61 (22.12.2026) : « Importer un catalogue sourcé » et « Famille de pièces » dans l'inspecteur de
 * l'Atelier, ouverts par la palette (aucun raccourci). Modèle vide sans valeur ; fichier refusé (toutes les lignes
 * fautives, 20 au plus à l'écran, le total à part, aucune écriture) ; fichier valable → aperçu des vraies valeurs, une
 * commande, annulable ; famille : paramètres, tailles, valeurs calculées avec leur unité, taille active enregistrée avec
 * la famille, motif en clair. Fichiers de recette fictifs (« Document de recette »), aucune valeur de Fadi.
 * Suite (25.12.2026) : poser une pièce de cette famille depuis un poteau, aperçu ligne par ligne, changement de taille
 * confirmé (« Plus tard » laisse le problème, « Mettre à jour » suit), nombre annoncé = pièces mises à jour.
 * FR et EN, 1280 et 390 ; cibles de 44 px ; captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 node apps/web/e2e/atelier-catalogues-familles.mjs
 */
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "docs/atelier/captures";
let echecs = 0;
const check = (nom, ok, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`); if (!ok) echecs++; };

const ENTETE = "designation;forme;hauteur_mm;largeur_mm;epaisseur_ame_mm;epaisseur_aile_mm;masse_kg_m;source;edition;page";
const fautif = [ENTETE, ...Array.from({ length: 23 }, (_, i) => `RECETTE ${i + 1};I;${100 + i};50;;;;Document de recette (fictif);;p. ${i + 1}`), "RECETTE X;I;abc;50;;;;Document de recette (fictif);2026;p. 30"].join("\n");
const valable = [ENTETE, "RECETTE A;I;120;60;;;;Document de recette (fictif);édition 2026;p. 1", "RECETTE B;I;140;70;;;;Document de recette (fictif);édition 2026;p. 2", "RECETTE C;H;160;160;;;;Document de recette (fictif);édition 2026;p. 3"].join("\n");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreursPage = [];

async function petitesCibles(page, sel) {
  return page.$$eval(`${sel} button, ${sel} select, ${sel} input:not([type=radio]):not([type=file]), ${sel} summary, ${sel} .dp-bouton, ${sel} .dp-radio`, (l) =>
    l.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 43.5 || r.width < 43.5); }).map((e) => `${e.tagName}.${e.className}:${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
}

for (const langue of ["fr", "en"]) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => erreursPage.push(e.message));
  const api = async (m, chemin, data) => { const r = await page.request[m](`${BASE}${chemin}`, data === undefined ? undefined : { data }); return { status: r.status(), body: await r.json().catch(() => null) }; };
  if (langue === "en") { await page.goto(`${BASE}/inscription`); await page.locator("[data-choix-langue]").selectOption("en"); await page.waitForFunction(() => document.documentElement.lang === "en"); }
  await inscrireDansLaPage(page, `o60-${langue}-${Date.now()}@example.com`, "catalogues-recette-123", BASE);
  await page.waitForURL(/\/(projets|accueil)/);
  const reference = (await api("post", "/examples/p118-exemple-complet/import")).body.id;
  const pid = (await api("post", `/projects/${reference}/copies`, { name: `O60 ${langue}` })).body.id;
  const modele = async () => (await api("get", `/projects/${pid}/atelier/model`)).body.modele;
  await page.goto(`${BASE}/projets/${pid}?module=atelier`);
  await page.waitForSelector(".plan2d .plan-objets [data-objet]", { timeout: 30000 });
  const outil = async (terme, cible) => {
    for (let essai = 0; essai < 3; essai++) {
      await page.keyboard.press("Escape").catch(() => {});
      await page.locator(".plan2d").first().click({ position: { x: 5, y: 5 } }).catch(() => {});
      await page.keyboard.press("Control+k");
      if (!(await page.locator(".palette-champ").waitFor({ timeout: 5000 }).then(() => true, () => false))) continue;
      await page.locator(".palette-champ").fill(terme);
      await page.waitForTimeout(300);
      await page.keyboard.press("Enter");
      if (await page.locator(cible).waitFor({ state: "attached", timeout: 5000 }).then(() => true, () => false)) return;
    }
  };

  // ——— O60 ———
  await outil(langue === "fr" ? "importer un catalogue" : "catalogue", "[data-outil-catalogue-source]");
  const cat = page.locator("[data-outil-catalogue-source]");
  await cat.waitFor({ timeout: 15000 });
  check(`${langue} · O60 : l'outil s'ouvre par la palette, sans raccourci`, await cat.isVisible());
  const [dl] = await Promise.all([page.waitForEvent("download"), cat.locator("[data-catalogue-modele]").click()]);
  const modeleTexte = readFileSync(await dl.path(), "utf8");
  check(`${langue} · modèle vide : l'en-tête seul, aucune valeur`, modeleTexte.trim() === ENTETE && dl.suggestedFilename() === "profils-acier.csv", JSON.stringify(modeleTexte));
  check(`${langue} · consigne des colonnes en gris (pas d'alerte)`, (await cat.locator("[data-catalogue-consigne]").evaluate((e) => getComputedStyle(e).color)) !== "rgb(154, 52, 18)");
  const rev0 = (await api("get", `/projects/${pid}/atelier/model`)).body.revision;
  await cat.locator("[data-catalogue-fichier]").setInputFiles({ name: "recette-fautif.csv", mimeType: "text/csv", buffer: Buffer.from(fautif) });
  await page.locator("[data-catalogue-refus]").waitFor();
  check(`${langue} · refus : le total des lignes fautives (24)`, (await page.locator("[data-catalogue-refus]").getAttribute("data-catalogue-refus")) === "24");
  check(`${langue} · refus : 20 lignes au plus à l'écran`, (await page.locator("[data-catalogue-refus-ligne]").count()) === 20);
  check(`${langue} · refus : vraies valeurs du fichier citées`, /RECETTE 1 ; I ; 100/.test(await page.locator("[data-catalogue-refus-ligne]").first().textContent()));
  check(`${langue} · refus : Importer reste inactif, rien n'est écrit`, (await cat.locator("[data-catalogue-importer]").isDisabled()) && (await api("get", `/projects/${pid}/atelier/model`)).body.revision === rev0);
  if (langue === "en") check("en · refus : motif en anglais, sans nom de colonne technique", /Edition \(date\) empty/.test(await page.locator("[data-catalogue-refus-ligne]").first().textContent()), await page.locator("[data-catalogue-refus-ligne]").first().textContent());
  await page.locator("[data-catalogue-refus]").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/O60-${langue}-1280-refus.png` });
  await cat.locator("[data-catalogue-fichier]").setInputFiles({ name: "recette-valable.csv", mimeType: "text/csv", buffer: Buffer.from(valable) });
  await page.locator("[data-catalogue-apercu]").waitFor();
  check(`${langue} · aperçu : vraies valeurs du fichier`, /RECETTE A/.test(await page.locator("[data-catalogue-apercu]").textContent()));
  await cat.locator("[data-catalogue-nom]").fill("Catalogue de recette");
  await page.screenshot({ path: `${OUT}/O60-${langue}-1280-apercu.png` });
  await cat.locator("[data-catalogue-importer]").click();
  await page.waitForFunction(async () => true);
  await page.locator("[data-catalogue-importe]").waitFor();
  await page.waitForTimeout(1500);
  const cats = Object.values((await modele()).definitions).filter((d) => d.classe === "catalogue");
  check(`${langue} · import : une définition, 3 lignes sourcées, domaine Structure`, cats.length === 1 && cats[0].params.lignes.length === 3 && cats[0].params.ontologie === "structure" && cats[0].params.lignes.every((l) => l.source.edition === "édition 2026"));
  check(`${langue} · petites cibles (catalogue, 1280)`, (await petitesCibles(page, "[data-outil-catalogue-source]")).length === 0, (await petitesCibles(page, "[data-outil-catalogue-source]")).join(" ; "));

  // ——— O61 ———
  await outil(langue === "fr" ? "famille de pièces" : "part family", "[data-outil-famille-pieces]");
  const fam = page.locator("[data-outil-famille-pieces]");
  await fam.waitFor({ timeout: 15000 });
  await fam.locator("[data-famille-nom]").fill("Équerre de recette");
  await fam.locator("[data-famille-parametre-nom]").first().fill("a");
  await fam.locator("[data-famille-parametre-formule]").first().fill("10");
  await fam.locator("[data-famille-parametre-unite]").first().fill("mm");
  await fam.locator("[data-famille-parametre-ajouter]").click();
  await fam.locator("[data-famille-parametre-nom]").nth(1).fill("b");
  await fam.locator("[data-famille-parametre-formule]").nth(1).fill("c * 2");
  await fam.locator("[data-famille-parametre-unite]").nth(1).fill("mm");
  await page.locator("[data-famille-motif='inconnu']").waitFor();
  check(`${langue} · famille : formule qui cite un paramètre absent → motif en clair, Enregistrer inactif`, await fam.locator("[data-famille-enregistrer]").isDisabled());
  await fam.locator("[data-famille-parametre-formule]").nth(1).fill("a * 2");
  for (const [t, a] of [["M6", "6"], ["M8", "8"]]) {
    await fam.locator("[data-famille-taille-ajouter]").click();
    await fam.locator("[data-famille-taille-nom]").last().fill(t);
    await fam.locator("[data-famille-taille]").last().locator("[data-famille-valeur='a']").fill(a);
  }
  await fam.locator("[data-famille-taille='M8'] [data-famille-taille-active]").check();
  const calc = (await fam.locator("[data-famille-taille='M8'] [data-famille-calcule='b']").textContent()).trim();
  check(`${langue} · valeur calculée avec son unité (b de M8)`, /^= 16 mm$/.test(calc), calc);
  await fam.locator("[data-famille-enregistrer]").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/O61-${langue}-1280.png` });
  await fam.locator("[data-famille-enregistrer]").click();
  await page.locator("[data-famille-enregistree]").waitFor();
  await page.waitForTimeout(1500);
  const f = Object.values((await modele()).definitions).find((d) => d.classe === "famille");
  check(`${langue} · un seul bouton enregistre la famille et sa taille active`, f?.params.active === "M8" && f.params.configurations.M6.a === 6 && f.params.parametres.b.expression === "a * 2" && f.params.parametres.b.unite === "mm");
  check(`${langue} · petites cibles (famille, 1280)`, (await petitesCibles(page, "[data-outil-famille-pieces]")).length === 0, (await petitesCibles(page, "[data-outil-famille-pieces]")).join(" ; "));

  // ——— Suite d'O61 : poser une pièce de cette famille depuis un poteau (25.12.2026) ———
  const m = (value) => ({ value, unit: "m" });
  const avant = await modele();
  const niveauId = Object.values(avant.niveaux).sort((x, y) => x.ordre - y.ordre)[0].id;
  const commandes = async (label, cmds) => { const r0 = (await api("get", `/projects/${pid}/atelier/model`)).body.revision; return api("post", `/projects/${pid}/atelier/commands`, { requestId: `pf-${langue}-${Date.now()}`, baseRevision: r0, contract: "atelier-commands/3", label, commands: cmds }); };
  const rPose = await commandes("Recette pose famille", [
    { type: "ontologie.activer", params: { nom: "mechanical" } },
    { type: "poteau.creer", params: { niveauId, point: { x: 2, y: 1, frame: "local", unit: "m" }, formeId: "rectangle", largeur: m(0.2), profondeur: m(0.3), hauteur: m(1), angle: { value: 0, unit: "deg" } } },
  ]);
  check(`${langue} · pose : ontologie mécanique et poteau de recette`, rPose.status === 200, JSON.stringify(rPose.body).slice(0, 200));
  const poteauId = Object.keys((await modele()).objets).find((id) => !avant.objets[id] && (avant.objets[id] === undefined));
  await page.reload();
  await page.waitForSelector(".plan2d .plan-objets [data-objet]", { timeout: 30000 });
  const sectionPieces = async () => { const d = fam.locator("[data-famille-pieces-posees]"); if (!(await d.evaluate((e) => e.open))) await d.locator("summary").click(); return d; };
  // Aucun poteau sélectionné : le bouton reste visible et dit ce qui manque.
  await outil(langue === "fr" ? "famille de pièces" : "part family", "[data-outil-famille-pieces]");
  await fam.locator("[data-famille-choix]").selectOption({ label: "Équerre de recette" });
  const sec = await sectionPieces();
  check(`${langue} · pose : sans poteau, le bouton reste visible et dit ce qui manque`, (await sec.locator("[data-famille-poser]").isVisible()) && (await sec.locator("[data-famille-pose-manque]").isVisible()) && (await sec.locator("[data-famille-poser]").getAttribute("aria-disabled")) === "true");
  await sec.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/O61-pose-${langue}-1280-manque.png` });
  // Poteau sélectionné (navigateur), outil rouvert par la palette en gardant la sélection.
  await page.keyboard.press("Escape");
  await page.locator(".nav-filtre").fill(poteauId);
  await page.locator(`.nav-objets button[data-objet="${poteauId}"]`).first().click();
  await page.locator(".nav-filtre").fill("");
  await page.locator(".nav-filtre").evaluate((el) => el.blur());
  await page.locator("[data-palette-bouton]").click();
  await page.locator(".palette-champ").fill(langue === "fr" ? "famille de pièces" : "part family");
  await page.waitForTimeout(300);
  await page.keyboard.press("Enter");
  await fam.waitFor();
  await fam.locator("[data-famille-choix]").selectOption({ label: "Équerre de recette" });
  const sec2 = await sectionPieces();
  await sec2.locator("[data-famille-lien='largeur']").selectOption("a");
  await sec2.locator("[data-famille-lien='profondeur']").selectOption("b");
  const source = async (d) => sec2.locator(`[data-apercu-dimension='${d}']`).getAttribute("data-apercu-source");
  check(`${langue} · aperçu ligne par ligne : largeur et profondeur de la famille, hauteur gardée du poteau`, (await source("largeur")) === "famille" && (await source("profondeur")) === "famille" && (await source("hauteur")) === "poteau");
  await sec2.locator("[data-famille-apercu]").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/O61-pose-${langue}-1280-apercu.png` });
  check(`${langue} · petites cibles (pose, 1280)`, (await petitesCibles(page, "[data-famille-pieces-posees]")).length === 0, (await petitesCibles(page, "[data-famille-pieces-posees]")).join(" ; "));
  await sec2.locator("[data-famille-poser]").click();
  await page.locator("[data-famille-posee]").waitFor();
  const pieceDe = async () => Object.values((await modele()).objets).find((o) => o.classe === "piece-mecanique" && o.params.famille);
  let piece = null;
  for (let i = 0; i < 20 && !piece; i++) { await page.waitForTimeout(500); piece = await pieceDe(); }
  check(`${langue} · pose : une pièce liée à la famille, taille M8 (8 mm, 16 mm), hauteur du poteau`, piece?.params.famille?.taille === "M8" && piece.params.famille.valeurs.largeur === 0.008 && piece.params.famille.valeurs.profondeur === 0.016 && piece.params.sourceId === poteauId, JSON.stringify(piece?.params.famille));
  // Changer la taille active : la confirmation annonce la pièce ; « Plus tard » laisse le problème.
  await fam.locator("[data-famille-taille='M6'] [data-famille-taille-active]").check();
  await fam.locator("[data-famille-enregistrer]").click();
  await page.locator("[data-famille-confirmation]").waitFor();
  check(`${langue} · confirmation : « Cette taille change 1 pièce posée », une seule phrase quand toutes suivent`, (await page.locator("[data-famille-confirmation]").getAttribute("data-famille-confirmation")) === "1" && (await page.locator("[data-famille-suivront]").count()) === 0);
  await page.locator("[data-famille-confirmation]").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/O61-pose-${langue}-1280-confirmation.png` });
  await page.locator("[data-famille-plus-tard]").click();
  await page.locator("[data-famille-enregistree]").waitFor();
  let retard = false;
  for (let i = 0; i < 20 && !retard; i++) { await page.waitForTimeout(500); const md = await modele(); retard = md.definitions[Object.keys(md.definitions).find((k) => md.definitions[k].classe === "famille")].params.active === "M6" && Object.values(md.problemes ?? {}).some((x) => x.type === "famille" && x.objetId === piece.id); }
  check(`${langue} · « Plus tard » : famille enregistrée (M6), pièce gardée en M8 et signalée en retard`, retard && (await pieceDe()).params.famille.valeurs.largeur === 0.008);
  const sec3 = await sectionPieces();
  await sec3.locator("[data-famille-suivre='1']").waitFor();
  check(`${langue} · la section dit la pièce en retard`, (await sec3.locator(`[data-famille-piece='${piece.id}']`).getAttribute("data-etat")) === "en-retard");
  await sec3.locator("[data-famille-suivre='1']").click();
  let suivie = null;
  for (let i = 0; i < 20 && !suivie; i++) { await page.waitForTimeout(500); const p2 = await pieceDe(); if (p2?.params.famille.valeurs.largeur === 0.006) suivie = p2; }
  const md2 = await modele();
  check(`${langue} · mise à jour : la pièce suit M6 (6 mm, 12 mm), problème levé`, suivie?.params.famille.taille === "M6" && suivie.params.famille.valeurs.profondeur === 0.012 && !Object.values(md2.problemes ?? {}).some((x) => x.type === "famille"), JSON.stringify(suivie?.params.famille));

  // ——— Relecture du 25.12 : poteau déplacé depuis la pose → déplacement annoncé avant la mise à jour ———
  const centreX = (o) => { const xs = o.params.maillage.positions.filter((_, i) => i % 3 === 0); return (Math.min(...xs) + Math.max(...xs)) / 2; };
  const xAvant = centreX(await pieceDe());
  const rDep = await commandes("Recette déplacer le poteau", [{ type: "objet.modifier", params: { id: poteauId, params: { point: { x: 12, y: 1, frame: "local", unit: "m" } } } }]);
  check(`${langue} · poteau déplacé de 10 m, la pièce reste à sa place et à jour`, rDep.status === 200 && Math.abs(centreX(await pieceDe()) - xAvant) < 1e-6, JSON.stringify(rDep.body).slice(0, 200));
  await page.reload();
  await page.waitForSelector(".plan2d .plan-objets [data-objet]", { timeout: 30000 });
  await outil(langue === "fr" ? "famille de pièces" : "part family", "[data-outil-famille-pieces]");
  await fam.locator("[data-famille-choix]").selectOption({ label: "Équerre de recette" });
  await fam.locator("[data-famille-taille='M8'] [data-famille-taille-active]").check();
  await fam.locator("[data-famille-enregistrer]").click();
  await page.locator("[data-famille-confirmation] [data-famille-deplacees]").waitFor();
  const dep = page.locator("[data-famille-confirmation] [data-famille-deplacees]");
  check(`${langue} · enregistrer la taille : la confirmation annonce 1 pièce déplacée de 10 m`, (await dep.getAttribute("data-famille-deplacees")) === "1" && Math.abs(Number(await dep.getAttribute("data-famille-distance")) - 10) < 1e-3, await dep.textContent());
  await page.locator("[data-famille-plus-tard]").click();
  await page.locator("[data-famille-enregistree]").waitFor();
  const sec4 = await sectionPieces();
  await sec4.locator("[data-famille-suivre='1']").waitFor();
  await sec4.locator("[data-famille-suivre='1']").click();
  await sec4.locator("[data-famille-confirmer-suivi] [data-famille-deplacees='1']").waitFor();
  const txt = await sec4.locator("[data-famille-confirmer-suivi] [data-famille-deplacees]").textContent();
  check(`${langue} · « Mettre à jour les pièces en retard » annonce d'abord le déplacement (1 pièce, 10 m)`, (langue === "fr" ? /1\s*pièce se déplacerait de\s*10\s*m/ : /1\s*piece would move by\s*10\s*m/).test(txt.replace(/\u00a0/g, " ")), txt);
  await sec4.locator("[data-famille-confirmer-suivi]").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/O61-deplacement-${langue}-1280.png` });
  check(`${langue} · petites cibles (annonce du déplacement, 1280)`, (await petitesCibles(page, "[data-famille-confirmer-suivi]")).length === 0, (await petitesCibles(page, "[data-famille-confirmer-suivi]")).join(" ; "));
  // Attendre que « Plus tard » soit enregistré côté serveur (famille en M8) avant de relever la révision.
  for (let i = 0; i < 20; i++) { const md = await modele(); if (Object.values(md.definitions).some((d) => d.classe === "famille" && d.params.active === "M8")) break; await page.waitForTimeout(500); }
  await page.waitForTimeout(800);
  const revAvant = (await api("get", `/projects/${pid}/atelier/model`)).body.revision;
  await sec4.locator("[data-famille-suivi-annuler]").click();
  await page.waitForTimeout(1200);
  const pRefus = await pieceDe();
  check(`${langue} · « Annuler » de l'annonce : rien n'est envoyé, la pièce reste en M6 à sa place`, (await api("get", `/projects/${pid}/atelier/model`)).body.revision === revAvant && pRefus.params.famille.taille === "M6" && Math.abs(centreX(pRefus) - xAvant) < 1e-6 && (await sec4.locator("[data-famille-suivre='1']").isVisible()));
  const instantane = JSON.stringify(pRefus);
  await sec4.locator("[data-famille-suivre='1']").click();
  await sec4.locator("[data-famille-suivi-confirmer]").click();
  let deplacee = null;
  for (let i = 0; i < 20 && !deplacee; i++) { await page.waitForTimeout(500); const p3 = await pieceDe(); if (p3?.params.famille.taille === "M8") deplacee = p3; }
  check(`${langue} · confirmer : la pièce suit M8 et se déplace de la distance annoncée`, !!deplacee && Math.abs(centreX(deplacee) - xAvant - 10) < 1e-3, deplacee && String(centreX(deplacee)));
  await page.locator("[data-barre-actions] [data-action='annuler']").click();
  let rendue = false;
  for (let i = 0; i < 20 && !rendue; i++) { await page.waitForTimeout(500); rendue = JSON.stringify(await pieceDe()) === instantane; }
  check(`${langue} · « Annuler » après confirmation rend exactement la pièce d'avant`, rendue);
  // Retour à M6 pour la suite (pièce à jour : aucune confirmation).
  await fam.locator("[data-famille-taille='M6'] [data-famille-taille-active]").check();
  await fam.locator("[data-famille-enregistrer]").click();
  await page.locator("[data-famille-enregistree]").waitFor();
  await page.waitForTimeout(1200);

  // ——— 390 ———
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  const onglet = page.locator(".atelier-n-onglets button").filter({ hasText: langue === "fr" ? "Inspecteur" : "Inspector" });
  if (await onglet.count()) await onglet.first().click();
  check(`${langue} · 390 : pas de défilement horizontal de la page`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await fam.locator("[data-famille-choix]").selectOption({ label: "Équerre de recette" });
  await fam.locator("[data-famille-taille='M8'] [data-famille-taille-active]").check();
  await page.locator("[data-famille-effets]").waitFor();
  check(`${langue} · changer de taille active prévient (pièces posées qui changent : 1)`, (await page.locator("[data-famille-effets]").getAttribute("data-famille-effets")) === "1");
  await fam.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/O61-${langue}-390.png`, fullPage: false });
  check(`${langue} · petites cibles (famille, 390)`, (await petitesCibles(page, "[data-outil-famille-pieces]")).length === 0, (await petitesCibles(page, "[data-outil-famille-pieces]")).join(" ; "));
  await fam.locator("[data-famille-enregistrer]").click();
  await page.locator("[data-famille-confirmation]").waitFor();
  await page.locator("[data-famille-confirmation]").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/O61-pose-${langue}-390-confirmation.png`, fullPage: false });
  check(`${langue} · petites cibles (confirmation, 390)`, (await petitesCibles(page, "[data-famille-confirmation]")).length === 0, (await petitesCibles(page, "[data-famille-confirmation]")).join(" ; "));
  await page.locator("[data-famille-mettre-a-jour]").click();
  await page.locator("[data-famille-mises-a-jour]").waitFor();
  check(`${langue} · « Mettre à jour » : nombre annoncé = pièces réellement mises à jour (1)`, (await page.locator("[data-famille-mises-a-jour]").getAttribute("data-famille-mises-a-jour")) === "1");
  let m8 = false;
  for (let i = 0; i < 20 && !m8; i++) { await page.waitForTimeout(500); m8 = Object.values((await modele()).objets).some((o) => o.classe === "piece-mecanique" && o.params.famille?.taille === "M8" && o.params.famille.valeurs.largeur === 0.008); }
  check(`${langue} · la pièce suit M8 après confirmation`, m8);
  const sec390 = await sectionPieces();
  await sec390.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/O61-pose-${langue}-390-pieces.png`, fullPage: false });
  check(`${langue} · petites cibles (pose, 390)`, (await petitesCibles(page, "[data-famille-pieces-posees]")).length === 0, (await petitesCibles(page, "[data-famille-pieces-posees]")).join(" ; "));
  await outil(langue === "fr" ? "importer un catalogue" : "catalogue", "[data-outil-catalogue-source]");
  if (await onglet.count()) await onglet.first().click();
  await cat.waitFor();
  await cat.locator("[data-catalogue-fichier]").setInputFiles({ name: "recette-fautif.csv", mimeType: "text/csv", buffer: Buffer.from(fautif) });
  await page.locator("[data-catalogue-refus]").waitFor();
  await cat.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/O60-${langue}-390.png`, fullPage: false });
  check(`${langue} · petites cibles (catalogue, 390)`, (await petitesCibles(page, "[data-outil-catalogue-source]")).length === 0, (await petitesCibles(page, "[data-outil-catalogue-source]")).join(" ; "));
  await ctx.close();
}
check("aucune erreur de page", erreursPage.length === 0, erreursPage.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette O60 / O61 : tout est vert.");
process.exit(echecs ? 1 : 0);
