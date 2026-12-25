/**
 * F07.4-suite : plans et coupes F10 des formes natives V2 et contrôle d'un obstacle désigné, dans la vraie carte
 * Escaliers, en français et en anglais, à 1 280 et 390 px. Le modèle est écrit et relu par la vraie API ; aucune
 * commande de ce parcours n'écrit dans le dessin. OUT=<dossier> garde les captures.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { ajouterNiveau, modeleVide, modifierAnnotations, modifierSolFini, poserDalle, poserMurs, poserObjetEscalierV2, v3 } from "@parcours/sandbox-planche-model";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { avecPaquetLivré } from "./planche-escaliers-v2-raccord.mjs";
import { teteExtension } from "./lib-extensions-liste.mjs";

const base = (process.env.BASE_URL ?? "http://127.0.0.1:3001").replace(/\/$/, "");
assert(new Set(["localhost", "127.0.0.1", "[::1]"]).has(new URL(base).hostname));
const sortie = process.env.OUT;
if (sortie) mkdirSync(sortie, { recursive: true });
const ok = (r) => { assert(r.ok, JSON.stringify(r)); return r; };

// Modèle synthétique : un L, un hélicoïdal, une dalle au-dessus du L, un mur au contact et un mur à l'écart.
const bas = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3.2 }));
const haut = ok(ajouterNiveau(bas.modele, { nom: "R+1", altitude: 3.2, hauteur: 3 }));
let m = ok(modifierSolFini(ok(modifierSolFini(haut.modele, bas.id, 0)).modele, haut.id, 0)).modele;
const commun = { hauteurM: 3.2, contremarches: 16, gironM: 0.3, largeurM: 1, epaisseurM: 0.1, materiau: "bois", contexte: "interieur" };
const pose = (xM, yM) => ({ depart: bas.id, arrivee: haut.id, xM, yM, angleRad: 0 });
const angle = ok(poserObjetEscalierV2(m, { ...commun, type: "l", sens: "gauche" }, pose(0, 0), 2));
const vis = ok(poserObjetEscalierV2(angle.modele, { ...commun, type: "helicoidal", gironM: 0.25, rayonInterieurM: 0.35, sens: "droite", degagementEntreToursM: 2 }, pose(9, 0), 2));
const dalle = ok(poserDalle(vis.modele, [v3(-1, -1.5, 3), v3(1.5, -1.5, 3), v3(1.5, 1.5, 3), v3(-1, 1.5, 3)], [], { epaisseur: 0.2, decalage: 0, usage: null }, null));
const murs = ok(poserMurs(dalle.modele, [[v3(-0.5, -0.6, 0), v3(2.5, -0.6, 0)], [v3(-0.5, -3, 0), v3(2.5, -3, 0)], [v3(1, -0.4, 0), v3(1, 0.4, 0)]], { reference: "axe", epaisseur: 0.2, hauteur: 3 }));
m = modifierAnnotations(murs.modele, (an) => {
  const vertical = { normale: v3(0, -1, 0), u: v3(1, 0, 0), w: v3(0, 0, 1), demiU: 6, demiW: 4, actif: false, inverse: false };
  an.plansDeCoupe.c1 = { id: "c1", nom: "Coupe AA", origine: v3(0, 0, 1.5), ...vertical };
  an.plansDeCoupe.c2 = { id: "c2", nom: "Coupe BB", origine: v3(0, -8, 1.5), ...vertical };
}).modele;
const occ = (table, id) => m.annotations[table][id].occurrence;
const CONTACT = occ("murs", murs.ids[0]), ECART = occ("murs", murs.ids[1]), TRAVERSE = occ("murs", murs.ids[2]), DALLE = occ("dalles", dalle.id);

const TEXTES = {
  fr: { traversee: "Traversée", contact: "Contact", separation: "Séparation", non: "Non évaluée", vide: "coupe vide", foulee: "distance de foulée non déclarée",
    plan: "Ligne de foulée tracée", choix: "Aucun plan de coupe choisi", aucun: "Aucun objet contrôlé", mesuree: /^Dalle, échappée 2,40 m$/, traverse: /, Traversée$/,
    forme: "hélicoïdal, 16 contremarches", planVis: "Ligne de foulée non évaluée",
    radiale: "coupe des formes courbe et hélicoïdale non qualifiée", couper: "Calculer la coupe", controler: "Contrôler l’obstacle",
    volee: "Contrôler toute la volée", sansControle: "Aucun contrôle", minimum: /^Minimum 1,80 m, 1 traversée$/, endroit: "Marche 5", objets: "3 objets à l’aplomb",
    lignes: [/^Mur, marches 3 à 4 Traversée$/, /^Mur, marches 1 à 8 Contact$/, /^Dalle, marche 5 1,80 m$/], portee: "Contrôle des objets visibles, sans variante active.",
    rien: "Rien au-dessus", aucunObjet: "Aucun objet à l’aplomb", entreElles: /^Aucune volée de cet escalier ne passe au-dessus/ },
  en: { traversee: "Crossing", contact: "Contact", separation: "Clear", non: "Not evaluated", vide: "empty section", foulee: "walking-line offset not declared",
    plan: "Walking line drawn", choix: "No section plane chosen", aucun: "No object checked", mesuree: /^Dalle, headroom 2\.40 m$/, traverse: /, Crossing$/,
    forme: "helical, 16 risers", planVis: "Walking line not evaluated",
    radiale: "section of curved and helical shapes not qualified", couper: "Compute section", controler: "Check obstacle",
    volee: "Check the whole flight", sansControle: "Not checked", minimum: /^Minimum 1\.80 m, 1 crossing$/, endroit: "Tread 5", objets: "3 objects within the footprint",
    lignes: [/^Mur, treads 3 to 4 Crossing$/, /^Mur, treads 1 to 8 Contact$/, /^Dalle, tread 5 1\.80 m$/], portee: "Visible objects checked, no active variant.",
    rien: "Nothing above", aucunObjet: "No object within the footprint", entreElles: /^No flight of this stair passes above/ },
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ["--renderer-process-limit=1"] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "fr-CH", deviceScaleFactor: 2 });
  const page = await ctx.newPage(), erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.setDefaultTimeout(20000);
  await inscrireDansLaPage(page, `f074-doc-${Date.now()}@example.com`, "planche-f074-ci-123", base);
  await page.waitForURL(/\/(accueil|projets)$/);
  const url = `${base}/sandbox/planches/recette-f074-doc`;
  const ecrit = await ctx.request.put(url, { data: { nom: "Escaliers F07.4 documents (fixture)", modele: m, versionBase: 0, operations: [] } });
  assert(ecrit.ok(), `fixture rejetée : ${ecrit.status()}`);
  const serveur = async () => { const r = await ctx.request.get(url); assert(r.ok()); return r.json(); };
  const depart = await serveur();

  await avecPaquetLivré(base, page, async () => {
    for (const langue of (process.env.LANGUES ?? "fr,en").split(",")) {
      const T = TEXTES[langue];
      await page.setViewportSize({ width: 1280, height: 860 });
      await page.goto(`${base}/sandbox`);
      await page.evaluate((l) => localStorage.setItem("fadi.langue", l), langue);
      await page.goto(`${base}/sandbox`);
      await page.waitForFunction(() => Boolean(window.fadiPlanche), null, { timeout: 45000 });
      await page.locator("[data-planche-menu-ouvrir]").click();
      await page.locator("[data-planche-menu-item='ouvrir']").click();
      // Déjà ouverte une fois, la Planche passe de « Dans le compte » à « Dans ce navigateur ».
      await page.locator("[data-planche-ouvrir-compte='recette-f074-doc'], [data-planche-ouvrir='recette-f074-doc']").first().click();
      await page.waitForFunction((id) => Boolean(window.fadiPlanche?.modele().racine.occurrences[id]), angle.occurrence, { timeout: 30000 });
      const etat = () => page.evaluate(() => ({ modele: JSON.stringify(window.fadiPlanche.modele()), pas: window.fadiPlanche.pas() }));
      const avant = await etat();
      await page.locator("[data-planche-recherche]").first().click();
      const tete = await teteExtension(page, "escaliers");
      if ((await tete.getAttribute("aria-expanded")) !== "true") await tete.click();
      await page.locator('[data-outils-commande="extension:escaliers:ouvrir-panneau"]').click();

      for (const largeur of [1280, 390]) {
        await page.setViewportSize({ width: largeur, height: largeur === 390 ? 844 : 860 });
        await page.evaluate((id) => window.fadiPlanche.choisir([id]), angle.occurrence);
        const carte = page.locator(`[data-carte-escalier-bim-natif="${angle.occurrence}"][data-escalier-bim-moteur-plan="ok"]`);
        await carte.waitFor();
        const capture = async (nom, cible = carte) => {
          if (!sortie) return;
          await page.setViewportSize({ width: largeur, height: 1900 });
          await page.mouse.move(1, 1); // aucun bouton survolé dans la capture
          await cible.screenshot({ path: `${sortie}/${nom}-${langue}-${largeur}.png` });
          await page.setViewportSize({ width: largeur, height: largeur === 390 ? 844 : 860 });
        };
        const sansDebord = async () => assert(await carte.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), "la carte ne déborde pas");

        // Sections pliables : état ouvert, résumé sur une ligne, bascule au clavier (Entrée sur l'en-tête).
        const section = (nom, dans = carte) => dans.locator(`[data-section-pliable="${nom}"]`);
        const verifier = async (nom, ouverte, resume, dans = carte) => {
          const s = section(nom, dans), ligne = s.locator(".planche-section-resume");
          await s.and(page.locator(ouverte ? "[open]" : ":not([open])")).waitFor();
          await ligne.filter({ hasText: resume }).waitFor();
          const m = await ligne.evaluate((e) => ({ contenu: e.scrollWidth, cadre: e.clientWidth, hauteur: e.getBoundingClientRect().height, police: parseFloat(getComputedStyle(e).fontSize) }));
          assert(m.contenu <= m.cadre + 1 && m.hauteur < 2 * m.police, `résumé « ${nom} » entier sur une ligne : ${JSON.stringify(m)}`);
        };
        const basculer = async (nom, dans = carte) => { await section(nom, dans).locator("summary").focus(); await page.keyboard.press("Enter"); };

        // Nom du bouton tel qu'il est annoncé : la touche affichée (`<kbd>`) est décorative.
        const nomDuBouton = (bouton) => bouton.evaluate((e) => [...e.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE || n.getAttribute("aria-hidden") !== "true").map((n) => n.textContent).join("").trim());

        // Plans et coupes : plan, foulée et repères ; la coupe attend un plan choisi.
        await carte.locator('[data-commande-bim="plans-coupes"]').click();
        const f10 = carte.locator("[data-escalier-bim-f10]");
        await f10.locator("[data-escalier-bim-foulee]").waitFor();
        assert.equal(await f10.locator("[data-escalier-bim-repere]").count(), 2);
        await verifier("plan", true, T.plan);
        await verifier("coupe", false, T.choix);
        await basculer("coupe");
        await verifier("coupe", true, T.choix);
        const couper = f10.locator("[data-escalier-bim-couper]");
        assert.equal(await nomDuBouton(couper), T.couper);
        assert.equal(await couper.isDisabled(), true, "aucun plan de coupe choisi d'avance");
        await f10.locator("[data-escalier-bim-choix-coupe]").selectOption("c2");
        await couper.click();
        await f10.locator('[data-escalier-bim-coupe="non-evaluee"]').getByText(T.vide, { exact: true }).waitFor();
        await verifier("coupe", true, T.non);
        await basculer("plan"); // une section repliée le reste quand une autre est calculée
        await f10.locator("[data-escalier-bim-choix-coupe]").selectOption("c1");
        await couper.click();
        await f10.locator('[data-escalier-bim-coupe="c1"] svg').waitFor();
        await verifier("plan", false, T.plan);
        await verifier("coupe", true, "Coupe AA");
        await basculer("plan");
        await verifier("plan", true, T.plan);
        await sansDebord();
        await capture("plans-coupes");
        await basculer("plan");
        await basculer("coupe");
        await verifier("coupe", false, "Coupe AA");
        await sansDebord();
        await capture("plans-coupes-pliees");

        // Contrôles : trois rapports distincts, échappée locale sur la foulée.
        await carte.locator('[data-commande-bim="controles"]').click();
        // Hauteur libre : tous les objets à l'aplomb, en un seul contrôle, puis une ligne montrée dans la vue.
        const volee = carte.locator("[data-escalier-bim-volee]");
        await verifier("hauteur-libre", false, T.sansControle);
        await basculer("hauteur-libre");
        const toute = volee.locator("[data-escalier-bim-controler-volee]");
        assert.equal(await nomDuBouton(toute), T.volee);
        await sansDebord();
        await capture("hauteur-libre-avant");
        if (largeur === 1280) { await carte.focus(); await page.keyboard.press("v"); } else await toute.click();
        await volee.getByText(T.objets, { exact: true }).waitFor();
        await verifier("hauteur-libre", true, T.minimum);
        assert.match(await volee.locator("[data-escalier-bim-hauteur-minimale]").textContent(), /^1[.,]80 m$/, "sous-face 2,80 m, marche 5 à 1,00 m");
        await volee.locator("dd").getByText(T.endroit, { exact: true }).waitFor();
        await volee.getByText(T.portee, { exact: true }).waitFor();
        await volee.getByText(T.entreElles).waitFor();
        const lignes = volee.locator("[data-escalier-bim-volee-ligne]");
        assert.deepEqual(await lignes.evaluateAll((l) => l.map((e) => e.dataset.escalierBimVoleeLigne)), [TRAVERSE, CONTACT, DALLE]);
        for (const [i, motif] of T.lignes.entries()) assert.match((await lignes.nth(i).innerText()).replace(/\s+/g, " ").trim(), motif);
        const montrer = lignes.nth(2).locator("button");
        await montrer.click();
        assert.equal(await montrer.getAttribute("aria-pressed"), "true");
        assert.deepEqual(await page.evaluate(() => [...window.fadiPlanche.selection()]), [angle.occurrence], "montrer un objet ne change pas la sélection");
        await sansDebord();
        await capture("hauteur-libre");
        if (sortie) await page.screenshot({ path: `${sortie}/hauteur-libre-vue-${langue}-${largeur}.png` });
        await montrer.click();
        assert.equal(await montrer.getAttribute("aria-pressed"), "false");
        await basculer("hauteur-libre");
        await verifier("hauteur-libre", false, T.minimum);

        const bloc = carte.locator("[data-escalier-bim-obstacle]");
        await verifier("obstacle", false, T.aucun);
        await basculer("obstacle");
        const controler = bloc.locator("[data-escalier-bim-controler-obstacle]");
        assert.equal(await nomDuBouton(controler), T.controler);
        assert.equal(await controler.isDisabled(), true, "aucun objet choisi d'avance");
        const essai = async (id, rang, rapport, texte) => {
          await bloc.locator("[data-escalier-bim-choix-obstacle]").selectOption(id);
          await bloc.locator("[data-escalier-bim-choix-marche]").selectOption(rang);
          await controler.click();
          await bloc.locator(`[data-escalier-bim-diagnostic="${rapport}"]`).getByText(texte, { exact: true }).waitFor();
          return bloc.locator("[data-escalier-bim-echappee]");
        };
        assert.equal(await (await essai(ECART, "", "separes", T.separation)).getAttribute("data-escalier-bim-echappee"), "non-demandee");
        await essai(CONTACT, "", "contact", T.contact);
        await essai(TRAVERSE, "", "collision", T.traversee);
        await verifier("obstacle", true, T.traverse);
        const mesure = await essai(DALLE, "2", "separes", T.separation);
        assert.equal(await mesure.getAttribute("data-escalier-bim-echappee"), "mesuree");
        assert.match(await mesure.textContent(), /^2[.,]40 m$/, "sous-face 2,80 m, marche 2 à 0,40 m");
        await verifier("obstacle", true, T.mesuree);
        await sansDebord();
        await capture("controles");
        await basculer("obstacle");
        await verifier("obstacle", false, T.mesuree);
        await sansDebord();
        await capture("controles-pliees");

        // Hélicoïdal : plan dessiné, coupe non évaluée avec son motif.
        await page.evaluate((id) => window.fadiPlanche.choisir([id]), vis.occurrence);
        const radiale = page.locator(`[data-carte-escalier-bim-natif="${vis.occurrence}"][data-escalier-bim-moteur-plan="ok"]`);
        await verifier("forme", false, T.forme, radiale);
        await radiale.locator('[data-commande-bim="plans-coupes"]').click();
        await verifier("plan", true, T.planVis, radiale);
        await verifier("coupe", false, T.non, radiale);
        await basculer("plan", radiale);
        await verifier("plan", false, T.planVis, radiale);
        await capture("helicoidal-pliees", radiale);
        for (const nom of ["forme", "plan", "coupe"]) await basculer(nom, radiale);
        await verifier("coupe", true, T.non, radiale);
        await radiale.locator('[data-escalier-bim-coupe="non-evaluee"]').getByText(T.radiale, { exact: true }).waitFor();
        await radiale.getByText(T.foulee, { exact: true }).waitFor();
        assert.equal(await radiale.locator("[data-escalier-bim-foulee]").count(), 0, "aucune foulée tracée sans distance déclarée");
        assert.deepEqual(await radiale.locator("[data-escalier-bim-forme] dt").evaluateAll((dts) => dts.filter((dt) => {
          const texte = dt.firstChild;
          return [...texte.data.matchAll(/\S+/g)].some(({ index, 0: mot }) => {
            const r = document.createRange(); r.setStart(texte, index); r.setEnd(texte, index + mot.length);
            return r.getClientRects().length > 1;
          });
        }).map((dt) => dt.textContent)), [], "aucun libellé coupé au milieu d'un mot");
        assert.equal(await radiale.locator("[data-escalier-bim-couper]").count(), 0, "aucune coupe proposée pour une forme radiale");
        await capture("helicoidal", radiale);

        // Aucun objet à l'aplomb de l'hélicoïdal : c'est dit, avec ce qui a été contrôlé.
        await radiale.locator('[data-commande-bim="controles"]').click();
        await basculer("hauteur-libre", radiale);
        await radiale.locator("[data-escalier-bim-controler-volee]").click();
        await radiale.getByText(T.aucunObjet, { exact: true }).waitFor();
        await radiale.getByText(T.portee, { exact: true }).waitFor();
        await capture("hauteur-libre-helicoidal", radiale);
      }
      assert.deepEqual(await etat(), avant, "plans, coupes et contrôles ne changent ni le modèle ni l'historique");
      console.log(`✓ F07.4-suite ${langue} : plan, coupe choisie, coupe vide et radiale non évaluées, hauteur libre de toute la volée, trois rapports d'obstacle, échappée sur la foulée, sections pliables au clavier.`);
    }
  });
  const fin = await serveur();
  assert.equal(fin.version, depart.version, "aucune écriture serveur");
  assert.deepEqual(fin.modele, depart.modele);
  assert.deepEqual(erreurs, []);
  console.log("✓ F07.4-suite : document serveur relu inchangé, aucune erreur de page.");
} finally { await browser.close(); }
