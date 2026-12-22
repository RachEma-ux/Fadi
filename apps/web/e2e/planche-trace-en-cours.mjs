/**
 * Recette « Un tracé en cours n'est jamais perdu en changeant d'outil » (22.12.2026) :
 * - murs commencés, orbite choisie, vue tournée, outil Mur repris : le tracé continue au même point ;
 * - un autre outil de dessin (ou la Sélection) garde les segments posés, en un seul pas d'annulation ;
 * - orbite puis un autre outil : même chose ; Échap annule toujours le tracé en cours ;
 * - ligne, dalle et arc commencés survivent aussi à l'orbite ;
 * - au doigt (tablette debout 820 px, téléphone 390 px) : bouton « Terminer » de 44 px, entier et non recouvert ; absent
 *   à la souris ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-trace-en-cours node apps/web/e2e/planche-trace-en-cours.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-trace-en-cours";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];

const ouvrir = async (nom, options) => {
  const contexte = await browser.newContext({ locale: "fr-CH", ...options });
  const page = await contexte.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(`${nom} : ${e.message}`));
  await inscrireDansLaPage(page, `trace-${nom}-${Date.now()}@example.com`, "planche-trace-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(800);
  const q = {
    page,
    vue: page.locator("[data-planche-vue]"),
    murs: () => page.evaluate(() => Object.values(window.fadiPlanche.modele().annotations?.murs ?? {})),
    pas: () => page.evaluate(() => window.fadiPlanche.pas()),
    outil: async (raccourci, id) => {
      await q.vue.focus();
      await page.keyboard.press(raccourci);
      await page.waitForFunction((x) => window.fadiPlanche.outil() === x, id);
    },
    /** Clic (ou toucher) au point donné en fraction du canevas. */
    pointer: async (fx, fy) => {
      const b = await page.locator("[data-planche-vue] canvas").first().boundingBox();
      const [x, y] = [b.x + b.width * fx, b.y + b.height * fy];
      if (options.hasTouch) await page.touchscreen.tap(x, y);
      else {
        await page.mouse.move(x, y, { steps: 4 });
        await page.mouse.click(x, y);
      }
      await page.waitForTimeout(500);
    },
    tourner: async () => {
      const b = await page.locator("[data-planche-vue] canvas").first().boundingBox();
      const avant = await page.evaluate(() => JSON.stringify(window.fadiPlanche.versEcran({ x: 1, y: 2, z: 0 })));
      await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.5);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width * 0.5 + 60, b.y + b.height * 0.5 + 20, { steps: 6 });
      await page.mouse.up();
      await page.waitForTimeout(400);
      return avant !== (await page.evaluate(() => JSON.stringify(window.fadiPlanche.versEcran({ x: 1, y: 2, z: 0 }))));
    },
    reglerMur: async () => {
      await page.locator("[data-planche-mur-champ='epaisseur']").fill("0,20");
      await page.locator("[data-planche-mur-champ='hauteur']").fill("2,50");
    },
  };
  return q;
};
const MUR = "Control+Shift+M";
const sommets = (mur) => (mur?.axe ?? mur?.points ?? []).length;

try {
  const bureau = await ouvrir("bureau", { viewport: { width: 1440, height: 900 } });
  const { page } = bureau;
  const consigne = () => page.locator(".planche-consigne").first().textContent();

  // --- Orbite pendant une suite de murs, puis reprise au même point
  const choisirMur = () => bureau.outil(MUR, "mur");
  await choisirMur();
  await bureau.reglerMur();
  const p0 = await bureau.pas();
  await bureau.pointer(0.3, 0.6);
  await bureau.pointer(0.45, 0.6);
  await bureau.pointer(0.56, 0.5);
  await bureau.outil("o", "orbite");
  check("Orbite pendant les murs : rien n'est posé ni perdu, la consigne le dit", (await bureau.pas()) === p0 && (await consigne()).includes("Tracé en attente"), await consigne());
  check("La vue tourne", await bureau.tourner());
  await page.screenshot({ path: `${OUT}/bureau-orbite.png` });
  await choisirMur();
  await bureau.pointer(0.7, 0.62);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  let murs = await bureau.murs();
  check("Mur repris : le tracé continue au même point, un seul mur à quatre points", murs.length === 1 && sommets(murs[0]) === 4 && (await bureau.pas()) === p0 + 1, JSON.stringify(murs.map(sommets)));

  // --- Autre outil : segments gardés, un seul pas
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(300);
  check("Annuler retire le mur d'un coup", (await bureau.murs()).length === 0 && (await bureau.pas()) === p0);
  await choisirMur();
  await bureau.pointer(0.3, 0.6);
  await bureau.pointer(0.45, 0.6);
  await bureau.pointer(0.56, 0.5);
  await bureau.outil("r", "rectangle");
  murs = await bureau.murs();
  check("Rectangle choisi pendant les murs : les deux segments restent, en un pas", murs.length === 1 && sommets(murs[0]) === 3 && (await bureau.pas()) === p0 + 1, JSON.stringify(murs.map(sommets)));
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(300);
  check("Annuler rend le dessin d'avant", (await bureau.murs()).length === 0 && (await bureau.pas()) === p0);

  // --- Orbite puis autre outil
  await choisirMur();
  await bureau.pointer(0.3, 0.6);
  await bureau.pointer(0.45, 0.6);
  await bureau.outil("o", "orbite");
  await bureau.outil("Space", "selection");
  murs = await bureau.murs();
  check("Orbite puis Sélection : le segment reste", murs.length === 1 && sommets(murs[0]) === 2, JSON.stringify(murs.map(sommets)));

  // --- Échap
  const p1 = await bureau.pas();
  await choisirMur();
  await bureau.pointer(0.6, 0.65);
  await bureau.pointer(0.7, 0.65);
  await page.keyboard.press("Escape");
  await bureau.outil("Space", "selection");
  check("Échap annule toujours le tracé en cours", (await bureau.pas()) === p1 && (await bureau.murs()).length === 1);

  // --- Annuler pendant l'attente : l'aperçu périmé ne revient pas
  await choisirMur();
  await bureau.pointer(0.6, 0.65);
  await bureau.pointer(0.7, 0.65);
  await bureau.outil("o", "orbite");
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(300);
  await choisirMur();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  check("Annuler pendant l'attente abandonne le tracé, comme avant", (await bureau.murs()).length === 0);

  // --- Autres outils
  await bureau.outil("l", "ligne");
  await bureau.pointer(0.3, 0.7);
  await bureau.outil("o", "orbite");
  await bureau.outil("l", "ligne");
  const aretes = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.aretes).length);
  const a0 = await aretes();
  await bureau.pointer(0.4, 0.7);
  check("Ligne reprise après l'orbite : le segment part du point posé avant", (await aretes()) === a0 + 1);

  // --- Autre Planche : un tracé commencé ailleurs ne s'y pose pas, et l'écran le dit
  const nouvelle = async (nom) => {
    await page.locator("[data-planche-menu-ouvrir]").click();
    await page.locator("[data-planche-menu-item='nouvelle']").click();
    await page.locator("[data-planche-volet-nom]").fill(nom);
    await page.locator("[data-planche-volet-valider]").click();
    await page.waitForFunction((n) => document.querySelector("[data-sandbox-fil-planche]")?.textContent?.includes(n), nom);
    await page.waitForTimeout(800);
  };
  const etat = async () => ((await page.locator("[data-planche-etat]").textContent()) ?? "").trim();
  for (const [nom, orbite] of [["Planche B", false], ["Planche C", true]]) {
    await choisirMur();
    await bureau.pointer(0.3, 0.6);
    await bureau.pointer(0.45, 0.6);
    await bureau.pointer(0.56, 0.5);
    if (orbite) await bureau.outil("o", "orbite");
    await nouvelle(nom);
    const dit = await etat();
    check(`${orbite ? "Tracé en attente" : "Mur commencé"}, puis nouvelle Planche : l'abandon est dit, plus rien n'est en attente`, dit.includes("Tracé Mur abandonné : il avait commencé ailleurs") && !dit.includes("Tracé en attente"), dit);
    const p = await bureau.pas();
    await bureau.outil("r", "rectangle");
    check(`${nom} : choisir un autre outil n'y pose aucun mur`, (await bureau.murs()).length === 0 && (await bureau.pas()) === p);
  }

  // --- Échap ne crée rien, même après deux outils de vue
  await choisirMur();
  await bureau.pointer(0.3, 0.6);
  await bureau.pointer(0.45, 0.6);
  await bureau.outil("Shift+W", "zoom-fenetre");
  await bureau.outil("o", "orbite");
  const pe = await bureau.pas();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  const revenu = await page.evaluate(() => ({ outil: window.fadiPlanche.outil(), points: window.fadiPlanche.etatOutil()?.points?.length }));
  check("Zoom fenêtre, orbite, Échap : retour au mur et à ses points, rien n'est posé", revenu.outil === "mur" && revenu.points === 2 && (await bureau.pas()) === pe && (await bureau.murs()).length === 0, JSON.stringify(revenu));
  await page.keyboard.press("Escape");
  await bureau.outil("Space", "selection");
  check("Échap encore : le tracé est annulé, rien n'est posé", (await bureau.pas()) === pe && (await bureau.murs()).length === 0);

  // --- Étage : le mur commencé au RDC reste au RDC
  const niveaux = page.locator("[data-planche-niveaux]");
  await page.locator("[data-planche-panneau-icone='niveaux']").click();
  await niveaux.waitFor();
  for (const [champ, valeur] of [["nom", "RDC"], ["altitude", "0"], ["hauteur", "2,85"]]) await niveaux.locator(`[data-planche-niveau-champ='${champ}']`).fill(valeur);
  await niveaux.locator("[data-planche-commande='ajouter-niveau']").click();
  await niveaux.locator("[data-planche-niveau]").first().waitFor();
  await niveaux.locator("[data-planche-commande='ajouter-niveau']").click();
  await page.waitForFunction(() => document.querySelectorAll("[data-planche-niveau]").length === 2);
  const liste = await page.evaluate(() => Object.values(window.fadiPlanche.modele().annotations.niveaux));
  const rdc = liste.find((n) => n.nom === "RDC").id, r1 = liste.find((n) => n.nom !== "RDC").id;
  const travailler = async (id) => {
    await niveaux.locator(`[data-planche-niveau='${id}']`).click();
    await niveaux.locator("[data-planche-commande='travailler-niveau']").click();
    await page.waitForTimeout(400);
  };
  for (const [cas, orbite] of [["en attente", true], ["l'outil encore actif", false]]) {
    await travailler(rdc);
    const avant = await page.evaluate(() => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}));
    const p = await bureau.pas();
    const dy = orbite ? 0 : 0.12;
    await choisirMur();
    await bureau.pointer(0.35, 0.6 + dy);
    await bureau.pointer(0.45, 0.6 + dy);
    await bureau.pointer(0.52, 0.5 + dy);
    if (orbite) await bureau.outil("o", "orbite");
    await travailler(r1);
    const dit = await etat();
    await bureau.outil("Space", "selection");
    const pose = await page.evaluate((a) => {
      const m = window.fadiPlanche.modele();
      return Object.entries(m.annotations?.murs ?? {}).filter(([id]) => !a.includes(id)).map(([, x]) => ({ niveau: m.racine.occurrences[x.occurrence]?.niveau, z: (x.axe ?? x.points)[0].z, points: (x.axe ?? x.points).length }));
    }, avant);
    check(`Étage changé, tracé ${cas} : le mur est posé au RDC, en un pas, et l'écran le dit`, pose.length === 1 && pose[0].niveau === rdc && Math.abs(pose[0].z) < 1e-9 && pose[0].points === 3 && (await bureau.pas()) === p + 1 && dit.includes("posé à l'étage où il avait commencé"), JSON.stringify({ pose, dit }));
  }
  check("À la souris, pas de bouton « Terminer »", (await page.locator("[data-planche-terminer]").count()) === 0);
  await page.context().close();

  // --- Au doigt
  for (const [nom, largeur, hauteur] of [["tablette", 820, 1180], ["tablette-couchee", 1180, 820], ["telephone", 390, 844]]) {
    const q = await ouvrir(nom, { viewport: { width: largeur, height: hauteur }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const bouton = q.page.locator("[data-planche-terminer]");
    await q.outil(MUR, "mur");
    await q.reglerMur();
    await q.vue.focus();
    await q.pointer(0.35, 0.3);
    check(`${nom} : pas de « Terminer » avant un premier segment`, (await bouton.count()) === 0);
    await q.pointer(0.55, 0.35);
    await q.pointer(0.68, 0.31);
    await bouton.waitFor();
    const vu = await bouton.evaluate((e) => {
      const r = e.getBoundingClientRect();
      const libre = [0.1, 0.5, 0.9].every((x) => [0.15, 0.5, 0.85].every((y) => e.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y))));
      return { l: Math.round(r.width), h: Math.round(r.height), dedans: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, libre };
    });
    check(`${nom} : « Terminer » entier, 44 px, non recouvert`, vu.h >= 44 && vu.l >= 44 && vu.dedans && vu.libre, JSON.stringify(vu));
    await q.page.screenshot({ path: `${OUT}/${nom}-terminer.png` });
    await q.outil("o", "orbite");
    const pied = await q.page.locator("[data-planche-pied]").evaluate((e) => {
      const visible = (x) => x.getClientRects().length > 0;
      const dessus = (x) => { const r = x.getBoundingClientRect(); return [0.1, 0.5, 0.9].every((k) => x.contains(document.elementFromPoint(r.left + r.width * k, r.top + r.height / 2))); };
      const etat = e.querySelector("[data-planche-etat]");
      const gestes = [...e.querySelectorAll(".planche-bas .planche-choix-icone, .planche-bas .lien, .planche-saisie button, .planche-saisie input")].filter(visible);
      return { texte: etat.textContent.trim(), entier: etat.scrollWidth <= etat.clientWidth + 1 && etat.scrollHeight <= etat.clientHeight + 1, lisible: dessus(etat), nombre: gestes.length, caches: gestes.filter((x) => !dessus(x)).map((x) => x.className || x.textContent) };
    });
    check(`${nom} : « Tracé en attente » se lit en entier, aucune touche ne recouvre le pied`, pied.texte.startsWith("Tracé en attente : reprenez l'outil Mur.") && pied.entier && pied.lisible && pied.nombre >= 5 && pied.caches.length === 0, JSON.stringify(pied));
    await q.page.screenshot({ path: `${OUT}/${nom}-orbite.png` });
    await q.outil(MUR, "mur");
    await bouton.tap();
    await q.page.waitForTimeout(500);
    const m = await q.murs();
    check(`${nom} : « Terminer » pose les deux segments, en un pas, et disparaît`, m.length === 1 && sommets(m[0]) === 3 && (await bouton.count()) === 0, JSON.stringify(m.map(sommets)));
    await q.page.screenshot({ path: `${OUT}/${nom}-termine.png` });
    await q.page.context().close();
  }
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} catch (e) {
  check("déroulé", false, e instanceof Error ? e.message : String(e));
} finally {
  await browser.close();
}
console.log(echecs ? `${echecs} contrôle(s) en échec` : "Recette du tracé en cours : tout passe.");
process.exit(echecs ? 1 : 0);
