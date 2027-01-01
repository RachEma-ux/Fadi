/**
 * Recette « Coter le rayon d'un arc » (PL1-192), en français à 1 280 px puis en anglais à 390 px, au toucher :
 * - outil Cotation : un clic sur un arc de 1,20 m prépare une cote de rayon ; la barre montre Linéaire, Rayon et
 *   Diamètre ; Alt passe de l'un à l'autre au clavier, les boutons suffisent au doigt ;
 * - au téléphone, le clic attiré par un sommet de l'arc propose quand même Rayon et Diamètre ;
 * - un trait qui croise l'arc coté ne change pas la cote ;
 * - la cote posée dit « R 1,20 » ; Info entité la passe en diamètre et la remet en rayon ;
 * - l'arc effacé : la cote est orpheline et dit « non évalué » ; annuler la rend ; elle est gardée au rechargement ;
 * - export DXF du modèle par « Échanges DXF » : une vraie cote de rayon, avec le même texte.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-cote-rayon node apps/web/e2e/planche-cote-rayon.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-cote-rayon";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
const CAS = [
  { langue: "fr", largeur: 1280, hauteur: 860, rayon: "R 1,20", diametre: "⌀ 2,40", non: "non évalué", boutons: ["Linéaire", "Rayon", "Diamètre"], titre: "Cote de rayon", suit: "Suit la courbe" },
  { langue: "en", largeur: 390, hauteur: 844, rayon: "R 1.20", diametre: "⌀ 2.40", non: "not evaluated", boutons: ["Linear", "Radius", "Diameter"], titre: "Radius dimension", suit: "Follows the curve" },
];

// La CI coupe le dépôt automatique des extensions (EXTENSIONS_DEPOT_AUTO=non) : la recette dépose « Échanges DXF » en base.
const dbUrl = process.env.DATABASE_URL ?? "";
if (dbUrl === "" || !["localhost", "127.0.0.1"].includes(new URL(dbUrl).hostname)) {
  console.log("✗ DATABASE_URL local requis : la recette dépose « Échanges DXF » en base");
  process.exit(1);
}
const pg = (await import("pg")).default;
const sql = new pg.Client({ connectionString: dbUrl });
await sql.connect();
const paquet = JSON.parse(readFileSync(new URL("../extensions/echanges-dxf/echanges-dxf.fadi-addon.json", import.meta.url), "utf8"));
await sql.query(
  "INSERT INTO addon_packages (addon_id, version, package, state, default_active) VALUES ($1, $2, $3::jsonb, 'disponible', false) ON CONFLICT (addon_id) DO UPDATE SET version = EXCLUDED.version, package = EXCLUDED.package, state = 'disponible', default_active = false",
  ["echanges-dxf", paquet.fiche.version, JSON.stringify(paquet)],
);
await sql.end();

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
for (const T of CAS) {
  const etroit = T.largeur < 760;
  const context = await browser.newContext({ viewport: { width: T.largeur, height: T.hauteur }, deviceScaleFactor: 2, locale: T.langue === "fr" ? "fr-CH" : "en-GB", hasTouch: etroit, isMobile: etroit });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  const dit = (quoi, ok, detail) => check(`${T.langue} ${T.largeur} : ${quoi}`, ok, detail);
  await inscrireDansLaPage(page, `cote-rayon-${T.langue}-${Date.now()}@example.com`, "planche-cote-rayon-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.evaluate((l) => localStorage.setItem("fadi.langue", l), T.langue);
  const ouvrir = async () => {
    await page.goto(`${BASE}/sandbox`);
    await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
    await page.waitForFunction(() => !!window.fadiPlanche);
  };
  await ouvrir();
  const outil = async (id) => {
    await page.locator("[data-planche-plus]").click();
    await page.locator(`[data-planche-grille] [data-planche-outil="${id}"]`).click();
    await page.waitForFunction((x) => window.fadiPlanche.outil() === x, id);
  };
  const viser = async (p) => {
    const e = await pointVisiblePlanche(page, p);
    await page.mouse.move(e.x, e.y, { steps: 4 });
    return e;
  };
  const cliquer = async (p) => {
    const e = await viser(p);
    await page.mouse.click(e.x, e.y);
  };
  const saisir = async (texte) => {
    await page.keyboard.type(texte);
    await page.keyboard.press("Enter");
  };
  const cotes = () => page.evaluate(() => Object.values(window.fadiPlanche.modele().annotations?.cotes ?? {}));
  const bouton = (id) => page.locator(`[data-planche-option-valeur='mesure:${id}']`);
  const etiquette = page.locator(".planche-etiquette-cote").first();
  const ditEtiquette = async (quoi, texte) => {
    await attendu(page.waitForFunction((x) => document.querySelector(".planche-etiquette-cote")?.textContent?.trim() === x, texte, { timeout: 5000 }), quoi);
    const lu = ((await etiquette.textContent()) ?? "").trim();
    dit(quoi, lu === texte, lu);
  };

  // --- Un demi-cercle de 1,20 m de rayon (Arc 2 points : corde 2,40 m, flèche 1,20 m) --------------------------------------
  const nombre = (x) => (T.langue === "fr" ? x : x.replace(",", "."));
  const etape = (n) => page.waitForFunction((x) => window.fadiPlanche.etatOutil()?.etape === x, n);
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("a");
  await cliquer({ x: 0, y: 0, z: 0 });
  await etape(2);
  await viser({ x: 0.8, y: 0, z: 0 });
  await saisir(nombre("2,4"));
  await etape(3);
  await viser({ x: 1.2, y: 0.7, z: 0 });
  await saisir(nombre("1,2"));
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().racine.courbes).length === 1);
  await page.keyboard.press("Space");
  const arc = await page.evaluate(() => {
    const m = window.fadiPlanche.modele();
    const k = Object.values(m.racine.courbes)[0];
    const [a, b] = [m.racine.aretes[k.aretes[4]].a, m.racine.aretes[k.aretes[4]].b].map((s) => m.racine.sommets[s].position);
    // Sur le petit segment, à un cinquième de sa longueur : ni sommet, ni milieu.
    return { rayon: k.rayon, centre: k.centre, sommet: a, vise: { x: a.x + (b.x - a.x) * 0.24, y: a.y + (b.y - a.y) * 0.24, z: a.z } };
  });
  dit("un arc de rayon 1,20 m est dessiné", Math.abs(arc.rayon - 1.2) < 1e-6, String(arc.rayon));

  // L'arc remplit la vue : chaque petit segment se vise loin de ses extrémités.
  const plein = await viser(arc.centre);
  const cote1m = () => page.evaluate((c) => {
    const [a, b] = [window.fadiPlanche.versEcran(c), window.fadiPlanche.versEcran({ ...c, x: c.x + 1 })];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }, arc.centre);
  await page.mouse.move(plein.x, plein.y);
  for (let i = 0; i < 12 && (await cote1m()) < (etroit ? 95 : 190); i++) {
    const avant = await cote1m();
    await page.mouse.wheel(0, -200);
    await page.waitForFunction(([c, v]) => { const [a, b] = [window.fadiPlanche.versEcran(c), window.fadiPlanche.versEcran({ ...c, x: c.x + 1 })]; return Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - v) > 0.5; }, [arc.centre, avant]);
  }

  // --- Cotation --------------------------------------------------------------------------------------------------------------
  await outil("cotation");
  dit("avant tout clic, « Linéaire » est actif et la mesure n'est pas proposée", (await page.locator("[data-planche-option-valeur='genre:lineaire']").getAttribute("aria-pressed")) === "true" && (await bouton("rayon").count()) === 0);
  if (etroit) {
    // Petit arc au téléphone : le clic est attiré par un sommet. Linéaire garde ce premier point, Rayon reste à un doigt.
    await cliquer(arc.sommet);
    await bouton("lineaire").waitFor();
    dit("un clic attiré par un sommet de l'arc : « Linéaire » actif, Rayon proposé", (await bouton("lineaire").getAttribute("aria-pressed")) === "true");
    await bouton("rayon").tap();
  } else await cliquer(arc.vise);
  await page.waitForFunction(() => window.fadiPlanche.etatOutil()?.diametre?.mesure === "rayon");
  dit("l'arc est visé : Linéaire, Rayon, Diamètre, « Rayon » actif", (await bouton("rayon").getAttribute("aria-pressed")) === "true" && (await Promise.all(["lineaire", "rayon", "diametre"].map((x) => bouton(x).innerText()))).map((x) => x.trim()).join() === T.boutons.join(), (await Promise.all(["lineaire", "rayon", "diametre"].map((x) => bouton(x).innerText()))).join(" · "));
  dit("Rayon et Diamètre ont chacun leur icône", (await bouton("rayon").locator("svg").count()) === 1 && (await bouton("diametre").locator("svg").count()) === 1);
  if (etroit) await bouton("diametre").tap();
  else {
    await page.locator("[data-planche-vue]").focus();
    await page.keyboard.press("Alt");
  }
  await page.waitForFunction(() => window.fadiPlanche.etatOutil()?.diametre?.mesure === "diametre");
  dit(etroit ? "au doigt, le bouton choisit le diamètre" : "Alt passe au diamètre", (await bouton("diametre").getAttribute("aria-pressed")) === "true");
  await bouton("rayon").click();
  const place = { x: arc.centre.x + 1.35, y: arc.centre.y + 1.1, z: 0 };
  await viser(place);
  await page.screenshot({ path: `${OUT}/pose-${T.langue}-${T.largeur}.png` });
  await cliquer(place);
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.cotes ?? {}).length === 1);
  await page.keyboard.press("Space");
  await ditEtiquette("la cote posée dit le rayon", T.rayon);
  await page.screenshot({ path: `${OUT}/cote-${T.langue}-${T.largeur}.png` });

  // --- Info entité ----------------------------------------------------------------------------------------------------------
  const [cote] = await cotes();
  await page.evaluate((id) => window.fadiPlanche.choisir([id]), cote.id);
  await page.locator("[data-planche-panneau-icone='info-entite']").click();
  const info = page.locator("[data-planche-info-cote='diametre']");
  await info.waitFor();
  const texteInfo = await info.innerText();
  dit("Info entité : titre et suivi de la courbe", texteInfo.includes(T.titre) && texteInfo.includes(T.suit));
  await info.screenshot({ path: `${OUT}/info-${T.langue}-${T.largeur}.png` });
  await page.screenshot({ path: `${OUT}/info-page-${T.langue}-${T.largeur}.png` });
  const mesure = page.locator("[data-planche-info-cote-mesure]");
  await mesure.selectOption("diametre");
  await ditEtiquette("Info entité passe la même cote en diamètre", T.diametre);
  await mesure.selectOption("rayon");
  await ditEtiquette("puis la remet en rayon", T.rayon);
  dit("toujours une seule cote", (await cotes()).length === 1);

  // --- Un trait croise l'arc --------------------------------------------------------------------------------------------------
  await page.locator("[data-planche-panneau='info-entite'] .canevas-fermer").evaluate((b) => b.click());
  // Au téléphone, chaque clic s'accroche à un sommet de ce petit arc : le croisement se joue à l'ordinateur.
  if (!etroit) {
    const segments = () => page.evaluate(() => Object.values(window.fadiPlanche.modele().racine.courbes)[0].aretes.length);
    const avantTrait = await segments();
    const vers = (f) => ({ x: arc.centre.x + (arc.vise.x - arc.centre.x) * f, y: arc.centre.y + (arc.vise.y - arc.centre.y) * f, z: 0 });
    await page.locator("[data-planche-vue]").focus();
    await page.keyboard.press("l");
    await page.waitForFunction(() => window.fadiPlanche.outil() === "ligne");
    await cliquer(vers(0.8));
    await etape(2);
    await viser(vers(1.12));
    await saisir(nombre("0,6"));
    await page.waitForFunction((n) => Object.values(window.fadiPlanche.modele().racine.courbes)[0].aretes.length === n + 1, avantTrait);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Space");
    await ditEtiquette("un trait croise l'arc : la cote garde son rayon", T.rayon);
    await page.screenshot({ path: `${OUT}/croise-${T.langue}-${T.largeur}.png` });
  }

  // --- Arc effacé, puis rendu ----------------------------------------------------------------------------------------------
  await page.evaluate(() => window.fadiPlanche.choisir([Object.values(window.fadiPlanche.modele().racine.courbes)[0].aretes[0]]));
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Delete");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.courbes).length === 0);
  await ditEtiquette("arc effacé : aucun rayon inventé", T.non);
  dit("la cote est marquée orpheline", await etiquette.evaluate((e) => e.classList.contains("est-orpheline")));
  await page.screenshot({ path: `${OUT}/efface-${T.langue}-${T.largeur}.png` });
  await page.keyboard.press("Control+z");
  await ditEtiquette("annuler rend l'arc et sa cote", T.rayon);

  await page.locator('[data-planche-brouillon][data-sauvegarde="enregistre"][data-serveur="enregistre"]').waitFor({ state: "attached" });
  await ouvrir();
  await etiquette.waitFor();
  await ditEtiquette("après rechargement : la même cote", T.rayon);

  // --- Export DXF du modèle par l'extension « Échanges DXF », dans son espace isolé ------------------------------------------
  await page.goto(`${BASE}/extensions`);
  await page.locator('[data-extensions-option="disponibles"]').click();
  await page.locator('[data-extension="echanges-dxf"] [data-extension-installer]').click();
  await page.locator('[data-extension="echanges-dxf"] [data-extension-installer]').waitFor({ state: "detached" });
  await ouvrir();
  await etiquette.waitFor();
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator('[data-planche-menu-item="exporter"]').click();
  await page.locator('[data-planche-exporter="dxf-exporter"]').click();
  const saisieDxf = page.locator("[data-planche-saisie-extension]");
  await saisieDxf.waitFor();
  await saisieDxf.locator('button[type="submit"]').click();
  await page.locator('[data-planche-fichier-extension="enregistrer"]').waitFor();
  const [fichier] = await Promise.all([page.waitForEvent("download"), page.locator("[data-planche-fichier-valider]").click()]);
  const chemin = `${OUT}/modele-${T.langue}.dxf`;
  await fichier.saveAs(chemin);
  const l = readFileSync(chemin, "utf8").split(/\r?\n/).map((x) => x.trim());
  const paires = l.flatMap((x, i) => (i % 2 === 0 ? [[x, l[i + 1]]] : []));
  const debut = paires.findIndex(([c, v]) => c === "0" && v === "DIMENSION");
  const fin = paires.findIndex(([c], i) => i > debut && c === "0");
  const cotesDxf = paires.filter(([c, v]) => c === "0" && v === "DIMENSION").length;
  const d = Object.fromEntries(paires.slice(debut + 1, fin));
  const rayonDxf = Math.hypot(d["15"] - d["10"], d["25"] - d["20"]);
  // Fichier en millimètres (unité proposée d'office) : 1,20 m = 1200.
  dit("DXF du modèle : une vraie cote de rayon, même texte qu'à l'écran", cotesDxf === 1 && d["70"] === "4" && d["1"] === T.rayon && Math.abs(rayonDxf - 1200) < 1e-3, JSON.stringify({ cotesDxf, genre: d["70"], texte: d["1"], rayonDxf }));
  dit("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
  await context.close();
}
await browser.close();
if (echecs) {
  console.error(`Recette de la cote de rayon : ${echecs} contrôle(s) en échec.`);
  process.exit(1);
}
console.log("Recette de la cote de rayon : tous les contrôles passent.");
