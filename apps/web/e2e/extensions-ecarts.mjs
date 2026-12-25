/**
 * Recette des écarts 2 à 5 de l'audit des extensions (maquettes validées par le maître d'ouvrage le 28 novembre 2026,
 * `analyses/conformite-extensions/maquettes/`) :
 *   2. Maj+S trouve les commandes des extensions ajoutées ; une ligne d'extension désactivée porte « Activer
 *      l'extension », qui l'active et lance l'outil (extension livrée « Interagir », extension ajoutée « Escaliers ») ;
 *   3. « Échanges DXF » active : ses formats dans le menu ☰ Exporter / Importer ; désactivée, ils disparaissent ;
 *   4. page Extensions : « Actives / Disponibles », « Activer / Désactiver », effet immédiat dans une Planche ouverte
 *      dans un autre onglet ;
 *   5. Ombres : nord vrai lu et modifié, même valeur que l'Emplacement, une annulation ; Emplacement désactivée, la
 *      ligne disparaît.
 *
 *   DATABASE_URL=… BASE_URL=http://localhost:3001 OUT=atelier-captures/extensions-ecarts node apps/web/e2e/extensions-ecarts.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { tenirPaquets } from "./lib-paquet-partage.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";
import { attendu } from "./lib-attente.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/extensions-ecarts";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

// Deux extensions du dépôt, proposées sans être activées d'origine (comme après le dépôt automatique).
const dbUrl = process.env.DATABASE_URL ?? "";
if (dbUrl === "" || !["localhost", "127.0.0.1"].includes(new URL(dbUrl).hostname)) {
  console.log("✗ DATABASE_URL local requis : la recette dépose deux extensions du dépôt en base");
  process.exit(1);
}
const pg = (await import("pg")).default;
const sql = new pg.Client({ connectionString: dbUrl });
await sql.connect();
// Les recettes d'escaliers retirent « escaliers » à leur fin : le verrou, donc la connexion, est tenu jusqu'au bout.
await tenirPaquets(sql, ["escaliers"]);
for (const id of ["escaliers", "echanges-dxf"]) {
  const paquet = JSON.parse(readFileSync(new URL(`../extensions/${id}/${id}.fadi-addon.json`, import.meta.url), "utf8"));
  await sql.query(
    "INSERT INTO addon_packages (addon_id, version, package, state, default_active) VALUES ($1, $2, $3::jsonb, 'disponible', false) ON CONFLICT (addon_id) DO UPDATE SET version = EXCLUDED.version, package = EXCLUDED.package, state = 'disponible', default_active = false",
    [id, paquet.fiche.version, JSON.stringify(paquet)],
  );
}
console.log("· Escaliers et Échanges DXF proposées en base, non activées d'origine");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }));
const erreurs = [];
const page = await context.newPage();
page.setDefaultTimeout(30000);
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `ecarts-${Date.now()}@example.com`, "extensions-ecarts-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");
const outil = () => page.evaluate(() => window.fadiPlanche.outil());
const rechercher = async (texte) => {
  await vue.focus();
  await page.keyboard.press("Shift+S");
  await page.locator("[data-planche-recherche-dialogue]").waitFor();
  await page.keyboard.type(texte);
};

// ——— 2. Maj+S : extension livrée désactivée (« Interagir », Composants dynamiques).
await rechercher("interagir");
const ligneInteragir = page.locator('[data-planche-recherche-ligne="interagir"]');
await ligneInteragir.waitFor();
check("Maj+S : « Interagir » marqué « Composants dynamiques · désactivée »", (await ligneInteragir.getAttribute("data-planche-recherche-desactivee")) === "dynamiques" && /désactivée/.test(await ligneInteragir.innerText()), await ligneInteragir.innerText());
check("Maj+S : « Activer l'extension » sur la ligne", (await ligneInteragir.locator('[data-planche-recherche-activer="dynamiques"]').count()) === 1);
await ligneInteragir.locator("[data-planche-recherche-activer]").click();
await attendu(page.waitForFunction(() => window.fadiPlanche.outil() === "interagir", null, { timeout: 10000 }), "outil Interagir lancé");
check("Activer l'extension : l'outil « Interagir » est lancé", (await outil()) === "interagir", await outil());
check("Activer l'extension : son panneau est rendu à la colonne", (await racine.locator('[data-planche-panneau-icone="dynamique"]').count()) === 1);
await page.keyboard.press("Escape");

// ——— 2. Maj+S : extension ajoutée désactivée (Escaliers), activée d'un clic, sa commande lancée.
await rechercher("escalier");
const ligneEscalier = page.locator('[data-planche-recherche-desactivee="escaliers"]').first();
await ligneEscalier.waitFor();
check("Maj+S : les commandes d'Escaliers (extension ajoutée) sont trouvées", (await page.locator('[data-planche-recherche-desactivee="escaliers"]').count()) >= 4, String(await page.locator('[data-planche-recherche-desactivee="escaliers"]').count()));
check("Maj+S : la ligne dit « Escaliers · désactivée »", /Escaliers · désactivée/.test(await ligneEscalier.innerText()));
await page.screenshot({ path: join(OUT, "2-recherche-activer.png") });
const [active] = await Promise.all([
  page.waitForResponse((r) => new URL(r.url()).pathname === "/sandbox/preferences/extensions/escaliers" && r.request().method() === "PUT"),
  ligneEscalier.locator("[data-planche-recherche-activer]").click(),
]);
check("Activer l'extension : enregistré sur le compte (200)", active.status() === 200);
await attendu(page.waitForFunction(() => document.querySelectorAll('[data-planche-panneau-icone^="extension:escaliers"], [data-planche-panneau-icone*="escaliers"]').length > 0, null, { timeout: 15000 }), "panneau Escaliers dans la colonne");
check("Escaliers activée : son panneau rejoint la colonne", (await racine.locator('[data-planche-panneau-icone*="escaliers"]').count()) >= 1);
await rechercher("escalier");
await page.locator("#planche-recherche-liste [data-planche-recherche-ligne]").first().waitFor();
check("Escaliers activée : ses lignes ne portent plus « Activer »", (await page.locator('[data-planche-recherche-desactivee="escaliers"]').count()) === 0);
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");

// ——— 4. Page Extensions dans un autre onglet : libellés, effet immédiat dans la Planche ouverte.
const autre = await context.newPage();
autre.setDefaultTimeout(30000);
autre.on("pageerror", (e) => erreurs.push(e.message));
await autre.goto(`${BASE}/extensions`);
const page2 = autre.locator("[data-extensions-page]");
await page2.locator("[data-extensions-liste] [data-extension]").first().waitFor();
check("page : options « Actives » et « Disponibles »", /^Actives/.test((await autre.locator('[data-extensions-option="installees"]').innerText()).trim()) && /^Disponibles/.test((await autre.locator('[data-extensions-option="disponibles"]').innerText()).trim()));
check("page : « Désactiver » sur les extensions actives", (await page2.locator("[data-extension-desinstaller]").first().innerText()).trim() === "Désactiver");
check("page : la note dit l'effet sur une Planche déjà ouverte", /même déjà ouverte/.test(await page2.locator(".extensions-note").innerText()));
await autre.screenshot({ path: join(OUT, "4-page-actives.png") });
await autre.locator('[data-extensions-option="disponibles"]').click();
check("page : « Activer » sur les extensions disponibles", (await page2.locator("[data-extension-installer]").first().innerText()).trim() === "Activer");
check("Planche ouverte : Contrôle pas encore là", (await racine.locator('[data-planche-panneau-icone="controle"]').count()) === 0);
await page2.locator('[data-extension="controle"] [data-extension-installer]').click();
await attendu(racine.locator('[data-planche-panneau-icone="controle"]').waitFor({ timeout: 15000 }), "panneau Contrôle dans la colonne");
check("effet immédiat : Contrôle activée depuis l'autre onglet apparaît dans la Planche, sans recharger", (await racine.locator('[data-planche-panneau-icone="controle"]').count()) === 1);
// 3. Échanges DXF activée depuis la page : ses formats rejoignent le menu ☰ de la Planche ouverte.
await page2.locator('[data-extension="echanges-dxf"] [data-extension-installer]').click();
await racine.locator("[data-planche-menu-ouvrir]").click();
await racine.locator('[data-planche-menu-item="exporter"]').waitFor();
await attendu(page.waitForFunction(() => /DXF/.test(document.querySelector('[data-planche-menu-item="exporter"]')?.textContent ?? ""), null, { timeout: 15000 }), "DXF dans le menu Exporter");
check("menu ☰ : « Exporter en IFC, OBJ, STL, glTF, DXF »", /Exporter en IFC, OBJ, STL, glTF, DXF/.test(await racine.locator('[data-planche-menu-item="exporter"]').innerText()));
await racine.locator('[data-planche-menu-item="exporter"]').click();
check("menu ☰ Exporter : « Exporter en DXF… » et « Plan masse en figure-fond (SVG ou DXF)… »", (await racine.locator('[data-planche-exporter="dxf-exporter"]').innerText()) === "Exporter en DXF…" && (await racine.locator('[data-planche-exporter="dxf-figure-fond"]').innerText()) === "Plan masse en figure-fond (SVG ou DXF)…");
await page.screenshot({ path: join(OUT, "3-menu-exporter-dxf.png") });
await racine.locator('[data-planche-menu-item="importer"]').click();
check("menu ☰ Importer : « Importer un plan DXF… », unité du DXF dite", (await racine.locator('[data-planche-importer="dxf-importer"]').innerText()) === "Importer un plan DXF…" && /le DXF portent la leur/.test(await racine.locator(".planche-menu-unite").innerText()));
await page.screenshot({ path: join(OUT, "3-menu-importer-dxf.png") });
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
// Désactivée depuis la page : le menu redevient IFC, OBJ, STL.
await autre.locator('[data-extensions-option="installees"]').click();
await page2.locator('[data-extension="echanges-dxf"] [data-extension-desinstaller]').click();
await attendu(page.waitForFunction(() => !document.querySelector('[data-planche-panneau-icone*="echanges-dxf"]'), null, { timeout: 15000 }), "panneau Échanges DXF retiré");
await racine.locator("[data-planche-menu-ouvrir]").click();
await attendu(page.waitForFunction(() => !/DXF/.test(document.querySelector('[data-planche-menu-item="exporter"]')?.textContent ?? "DXF"), null, { timeout: 15000 }), "DXF retiré du menu Exporter");
check("Échanges DXF désactivée : le menu redevient IFC, OBJ, STL", !/DXF/.test(await racine.locator('[data-planche-menu-item="exporter"]').innerText()));
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
await page2.locator('[data-extension="controle"] [data-extension-desinstaller]').click();
await attendu(page.waitForFunction(() => !document.querySelector('[data-planche-panneau-icone="controle"]'), null, { timeout: 15000 }), "panneau Contrôle retiré");
check("effet immédiat : Contrôle désactivée depuis l'autre onglet quitte la Planche", (await racine.locator('[data-planche-panneau-icone="controle"]').count()) === 0);
await autre.close();

// ——— 5. Ombres : nord vrai, même valeur que l'Emplacement.
const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const nordModele = async () => (await modele()).annotations?.reglages?.emplacement?.nord;
await racine.locator("[data-planche-menu-ouvrir]").click();
await racine.locator('[data-planche-menu-item="extensions"]').click();
await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
await racine.locator('[data-planche-panneau-icone="emplacement"]').waitFor();
await racine.locator('[data-planche-panneau-icone="emplacement"]').click();
const lieu = racine.locator("[data-planche-lieu]");
for (const [champ, valeur] of [["lieu", "Parcelle exemple"], ["latitude", "46,2"], ["longitude", "6,15"], ["nord", "12"]]) await lieu.locator(`[data-planche-lieu-champ="${champ}"]`).fill(valeur);
await lieu.locator("[data-planche-lieu-enregistrer]").click();
await attendu(page.waitForFunction(() => window.fadiPlanche.modele().annotations?.reglages?.emplacement?.nord === 12, null, { timeout: 10000 }), "nord de l'Emplacement à 12°");
await racine.locator('[data-planche-panneau-icone="ombres"]').click();
const nord = racine.locator("[data-planche-ombres-nord]");
await nord.waitFor();
check("Ombres : « Nord vrai : 12,0° », la valeur de l'Emplacement", /Nord vrai : 12,0°/.test(await nord.innerText()) && (await nord.locator("input").inputValue()) === "12", await nord.innerText());
await nord.locator("input").fill("20,57");
await nord.locator("input").press("Enter");
await attendu(page.waitForFunction(() => window.fadiPlanche.modele().annotations?.reglages?.emplacement?.nord === 20.57, null, { timeout: 10000 }), "nord modifié à 20,57°");
check("Ombres : le nord modifié ici est celui de l'Emplacement (20,57°)", (await nordModele()) === 20.57, String(await nordModele()));
// Entrer puis quitter le champ sans rien changer : la valeur exacte reste (pas d'arrondi), aucun pas de plus.
await nord.locator("input").click();
await vue.focus();
check("Ombres : le champ garde la valeur exacte (20,57), le libellé l'arrondit (20,6°)", (await nordModele()) === 20.57 && (await nord.locator("input").inputValue()) === "20,57" && /Nord vrai : 20,6°/.test(await nord.innerText()), `${await nordModele()} / ${await nord.locator("input").inputValue()}`);
await nord.scrollIntoViewIfNeeded();
await page.screenshot({ path: join(OUT, "5-ombres-nord.png") });
await vue.focus();
await page.keyboard.press("Control+z");
await attendu(page.waitForFunction(() => window.fadiPlanche.modele().annotations?.reglages?.emplacement?.nord === 12, null, { timeout: 10000 }), "nord revenu à 12° après l'annulation");
check("Ombres : une annulation rend 12°", (await nordModele()) === 12, String(await nordModele()));
await racine.locator('[data-planche-panneau-icone="emplacement"]').click();
await racine.locator('[data-planche-lieu-champ="nord"]').waitFor();
check("Emplacement : même valeur (12)", /^12([,.]0+)?$/.test(await racine.locator('[data-planche-lieu-champ="nord"]').inputValue()), await racine.locator('[data-planche-lieu-champ="nord"]').inputValue());
await racine.locator("[data-planche-menu-ouvrir]").click();
await racine.locator('[data-planche-menu-item="extensions"]').click();
await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
await racine.locator('[data-planche-panneau-icone="ombres"]').click();
await racine.locator("[data-planche-ombres]").waitFor();
check("Emplacement désactivée : la ligne du nord quitte Ombres, le nord reste dans le dessin", (await racine.locator("[data-planche-ombres-nord]").count()) === 0 && (await nordModele()) === 12);

check("aucune erreur JavaScript dans la page", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
await sql.end();
console.log(echecs === 0 ? "Recette des écarts 2 à 5 : tout est conforme." : `Recette des écarts 2 à 5 : ${echecs} échec(s).`);
process.exit(echecs === 0 ? 0 : 1);
