/**
 * Recette « Ouvrir un fichier SVG avec ses groupes » (F15 Import/export, lot 1 ; maquettes
 * `analyses/familles/F15-Import-export/lot-1-svg/maquette-f15-1a-menu-importer.png` et `…-1b-ouvrir-svg.png`, point 32
 * validé par Roch le 29 novembre 2026) :
 * - Planche > Importer porte « Importer un fichier SVG… » (titre « Importer en IFC, OBJ, STL, SVG ») ;
 * - le fichier choisi ouvre « Ouvrir un fichier SVG » : fichier, groupes (3, dont 1 imbriqué), tracés, refusés par genre,
 *   case « Garder les groupes du fichier » et arbre des groupes ; unité absente demandée, Poser indisponible sans elle ;
 * - Poser : un groupe « logo-agence » qui contient Symbole (et Feuille) et Lettres, faces sur les contours fermés,
 *   couleurs de remplissage ignorées et comptées dans le message ; Annuler retire tout en un pas ;
 * - Ctrl+Maj+Espace, Maj+I, S ouvre le choix du fichier ; case décochée : tout dans le groupe du fichier, sans sous-groupe ;
 * - un SVG collé avec des groupes : même case, groupes posés au premier niveau, sans groupe englobant ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-svg-fichier node apps/web/e2e/planche-svg-fichier.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-svg-fichier";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

/** Logo d'essai, sans unité déclarée : Symbole (2 tracés, dont un remplissage hérité) contient Feuille (1 tracé) ;
 * Lettres (4 rectangles, un remplissage déclaré) ; un groupe qui ne porte qu'un texte (refusé, groupe écarté). */
const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" viewBox="0 0 200 100">
  <g id="Symbole" fill="#1d5c4f">
    <rect x="0" y="0" width="40" height="40"/>
    <circle cx="20" cy="20" r="10" fill="none"/>
    <g inkscape:label="Feuille" transform="translate(5,5)"><path d="M0 0 L10 0 L10 10 Z"/></g>
  </g>
  <g data-name="Lettres">
    <rect x="50" y="0" width="10" height="40" style="fill:#000"/>
    <rect x="70" y="0" width="10" height="40"/>
    <rect x="90" y="0" width="10" height="40"/>
    <rect x="110" y="0" width="10" height="40"/>
  </g>
  <g><text x="0" y="90">Agence</text></g>
</svg>`;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
const page = await context.newPage();
page.setDefaultTimeout(30000);
// Sélecteurs de fichier écoutés dès la création de la page (consigne de la veille, #606) : un écouteur posé juste avant
// le clic peut manquer l'événement.
const selecteurs = [];
page.on("filechooser", (c) => selecteurs.push(c));
async function choixFichier(action) {
  const avant = selecteurs.length;
  await action();
  const fin = Date.now() + 15000;
  while (selecteurs.length === avant && Date.now() < fin) await page.waitForTimeout(50);
  return selecteurs[avant];
}
const erreurs = [];
// Archivage du fichier SVG avant la pose (D-GD-29) : formats annoncés à /sandbox/references.
const archives = [];
page.on("request", (r) => {
  if (r.method() === "POST" && new URL(r.url()).pathname.endsWith("/sandbox/references")) archives.push(r.headers()["x-fadi-format"]);
});
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `svg-fichier-${Date.now()}@example.com`, "planche-svg-fichier-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");
const panneau = racine.locator("[data-planche-panneau='coller-trace']");
const message = () => page.locator("[data-planche-message], .planche-message").first().textContent().catch(() => "");
const fichier = { name: "logo-agence.svg", mimeType: "image/svg+xml", buffer: Buffer.from(LOGO, "utf8") };
const occ = (m, def) => Object.values(def ? m.definitions[def].contenu.occurrences : m.racine.occurrences);
const nom = (m, o) => m.definitions[o.definition].nom;
const troisTemps = async (porte, touche) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.locator("[data-planche-deux-temps]").waitFor();
  await page.keyboard.press(porte);
  await page.waitForTimeout(60);
  await page.keyboard.press(touche);
};

// --- Menu Planche > Importer (maquette 1a) -----------------------------------------------------------------------------
await racine.locator("[data-planche-menu-ouvrir]").click();
await racine.locator('[data-planche-menu-item="importer"]').click();
const titreImporter = (await racine.locator('[data-planche-menu-item="importer"]').textContent()) ?? "";
check("menu : « Importer en IFC, OBJ, STL, SVG »", titreImporter.includes("Importer en IFC, OBJ, STL, SVG"), titreImporter);
const ligneSvg = racine.locator('[data-planche-importer="svg"]');
check("menu : « Importer un fichier SVG… » après STL", ((await ligneSvg.textContent()) ?? "").trim() === "Importer un fichier SVG…" && (await racine.locator("[data-planche-importer]").evaluateAll((l) => l.map((x) => x.getAttribute("data-planche-importer")))).join(",").startsWith("ifc,obj,stl,svg"));
await page.screenshot({ path: `${OUT}/1-menu-importer.png` });
const choix = await choixFichier(() => ligneSvg.click());
await choix.setFiles(fichier);
await panneau.waitFor();

// --- Panneau « Ouvrir un fichier SVG » (maquette 1b) -------------------------------------------------------------------
const titre = (await panneau.locator("h3").textContent()) ?? "";
check("titre « Ouvrir un fichier SVG »", titre.includes("Ouvrir un fichier SVG"), titre);
const lu = async (attr) => ((await panneau.locator(`[${attr}]`).textContent()) ?? "").trim();
check("fichier, type, groupes « 3, dont 1 imbriqué », 7 tracés, refusés « 1 (texte) »",
  (await lu("data-planche-coller-nom-fichier")) === "logo-agence.svg" && (await lu("data-planche-coller-type")) === "SVG" && (await lu("data-planche-coller-groupes")) === "3, dont 1 imbriqué" && (await lu("data-planche-coller-traces")) === "7" && (await lu("data-planche-coller-refuses")) === "1 (texte)",
  [await lu("data-planche-coller-groupes"), await lu("data-planche-coller-traces"), await lu("data-planche-coller-refuses")].join(" / "));
const arbre = await panneau.locator("[data-planche-coller-groupe]").evaluateAll((l) => l.map((x) => x.getAttribute("data-planche-coller-groupe")));
check("case « Garder les groupes du fichier » cochée ; arbre : Symbole, Feuille, Lettres sous le groupe du fichier",
  (await panneau.locator("[data-planche-coller-garder-groupes]").isChecked()) && (await panneau.locator("[data-planche-coller-groupe-fichier]").count()) === 1 && arbre.join(",") === "Symbole,Feuille,Lettres", arbre.join(","));
check("unité absente du fichier : demandée, Poser indisponible tant qu'elle manque",
  ((await lu("data-planche-coller-unite-absente")) ?? "").includes("Unité absente du fichier") && (await panneau.locator("[data-planche-coller-valider]").isDisabled()));
await panneau.locator("[data-planche-coller-unite]").selectOption("mm");
await page.screenshot({ path: `${OUT}/2-ouvrir-svg.png` });
check("bouton « Poser »", ((await panneau.locator("[data-planche-coller-valider]").textContent()) ?? "").trim() === "Poser");
await panneau.locator("[data-planche-coller-valider]").click();
await panneau.waitFor({ state: "detached" });
check("fichier SVG archivé tel quel en base avant la pose", archives.filter((f) => f === "svg").length === 1, archives.join(","));

// --- Pose : groupes imbriqués dans le groupe du fichier ------------------------------------------------------------------
let m = await modele();
const tete = occ(m);
check("un seul objet à la racine : le groupe « logo-agence »", tete.length === 1 && nom(m, tete[0]) === "logo-agence", tete.map((o) => nom(m, o)).join(","));
const sous = tete.length ? occ(m, tete[0].definition) : [];
check("dans « logo-agence » : Symbole et Lettres", sous.map((o) => nom(m, o)).join(",") === "Symbole,Lettres", sous.map((o) => nom(m, o)).join(","));
const symbole = sous.find((o) => nom(m, o) === "Symbole");
check("dans Symbole : Feuille", !!symbole && occ(m, symbole.definition).map((o) => nom(m, o)).join(",") === "Feuille");
const lettres = sous.find((o) => nom(m, o) === "Lettres");
check("Lettres : 4 faces (contours fermés), prêtes pour Pousser/Tirer", !!lettres && Object.keys(m.definitions[lettres.definition].contenu.faces).length === 4);
const texte = (await message()) ?? "";
check("message : fichier posé, 3 groupes, 3 couleurs de remplissage ignorées", texte.includes("logo-agence") && texte.includes("3 groupe(s)") && texte.includes("3 couleur(s) de remplissage ignorée(s)"), texte);
await page.screenshot({ path: `${OUT}/3-pose.png` });
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForTimeout(200);
m = await modele();
check("Annuler : tout est retiré en un pas", occ(m).length === 0 && Object.keys(m.racine.aretes).length === 0);

// --- Ctrl+Maj+Espace, Maj+I, S ; case décochée -----------------------------------------------------------------------------
const choix2 = await choixFichier(() => troisTemps("Shift+I", "s"));
check("Ctrl+Maj+Espace, Maj+I, S ouvre le choix du fichier SVG", !!choix2);
await choix2.setFiles(fichier);
await panneau.waitFor();
await panneau.locator("[data-planche-coller-garder-groupes]").uncheck();
check("case décochée : l'arbre disparaît", (await panneau.locator("[data-planche-coller-arbre]").count()) === 0);
await panneau.locator("[data-planche-coller-unite]").selectOption("mm");
await panneau.locator("[data-planche-coller-valider]").click();
await panneau.waitFor({ state: "detached" });
m = await modele();
check("case décochée : tout dans « logo-agence », sans sous-groupe", occ(m).length === 1 && occ(m, occ(m)[0].definition).length === 0 && Object.keys(m.definitions[occ(m)[0].definition].contenu.faces).length >= 5);
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForTimeout(200);

// --- Collage d'un SVG avec groupes ----------------------------------------------------------------------------------------
await page.evaluate((txt) => {
  const dt = new DataTransfer();
  dt.setData("text/plain", txt);
  document.querySelector("[data-planche-vue]").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
}, LOGO);
await panneau.waitFor();
check("collage : titre « Coller un tracé », même case, arbre sans groupe du fichier",
  ((await panneau.locator("h3").textContent()) ?? "").includes("Coller un tracé") && (await panneau.locator("[data-planche-coller-garder-groupes]").isChecked()) && (await panneau.locator("[data-planche-coller-groupe-fichier]").count()) === 0);
await panneau.locator("[data-planche-coller-unite]").selectOption("mm");
await panneau.locator("[data-planche-coller-valider]").click();
await panneau.waitFor({ state: "detached" });
m = await modele();
check("collage : Symbole et Lettres au premier niveau, sans groupe englobant", occ(m).map((o) => nom(m, o)).join(",") === "Symbole,Lettres", occ(m).map((o) => nom(m, o)).join(","));

check("collage : rien n'est archivé (pas de fichier)", archives.filter((f) => f === "svg").length === 2, archives.join(","));
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette « Ouvrir un fichier SVG » : tout est conforme.");
