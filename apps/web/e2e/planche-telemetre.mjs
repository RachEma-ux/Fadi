/**
 * Recette « Télémètre laser » de la Planche (cas 4 du catalogue des extensions, lot C1, étape 3 : D1-F19-028 ; maquettes
 * `analyses/catalogue-extensions/cas-4/maquettes/c1-etape-3a-telemetre-appairage.png` et `c1-etape-3b-telemetre-mesure.png`).
 * Aucun appareil réel : le Bluetooth du navigateur est simulé dans la page, et la lecture des profils renvoie un profil
 * d'essai (valeurs de test) ; l'essai sur un vrai télémètre reste à faire par le maître d'ouvrage.
 * - navigateur sans Bluetooth : la commande le dit, la saisie manuelle reste entière ;
 * - Ctrl+Maj+Espace, Maj+I, T : listée dans la famille Échanges ; sans profil en base, aucun appareil n'est reconnu ;
 * - avec un profil : appareil associé, panneau « Connecté », pastille près de Mesures ;
 * - tir pendant un tracé de Ligne : Mesures rempli (« 3,482 m », source télémètre), un nouveau tir le remplace ;
 *   Entrée valide : ligne de 3,482 m, provenance « mesurée au télémètre » dans l'Info entité, en un pas ;
 * - la même commande déconnecte : pastille retirée ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-telemetre node apps/web/e2e/planche-telemetre.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-telemetre";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

// Profil d'essai (aucun appareil réel) et Bluetooth simulé : `window.__tir(m)` émet une trame float32 en mètres.
const PROFIL = { id: "essai", fabricant: "Essai", modele: "T1", prefixeNom: "ESSAI", service: "0000aaaa-0000-1000-8000-00805f9b34fb", caracteristique: "0000bbbb-0000-1000-8000-00805f9b34fb", format: "float32-le", decalage: 0, unite: "m", source: "Profil de recette" };
const bluetoothSimule = () => {
  const carac = new EventTarget();
  carac.startNotifications = async () => carac;
  const appareil = new EventTarget();
  appareil.name = "ESSAI-42";
  appareil.gatt = {
    connected: false,
    async connect() {
      this.connected = true;
      return { getPrimaryService: async () => ({ getCharacteristic: async () => carac }) };
    },
    disconnect() {
      this.connected = false;
      appareil.dispatchEvent(new Event("gattserverdisconnected"));
    },
  };
  Object.defineProperty(navigator, "bluetooth", { value: { requestDevice: async () => appareil }, configurable: true });
  window.__tir = (m) => {
    const v = new DataView(new ArrayBuffer(4));
    v.setFloat32(0, m, true);
    carac.value = v;
    carac.dispatchEvent(new Event("characteristicvaluechanged"));
  };
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
let profils = [];
await page.route("**/sandbox/telemetres/profils", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ profils }) }));
await inscrireDansLaPage(page, `telemetre-${Date.now()}@example.com`, "planche-telemetre-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const vue = page.locator("[data-planche-vue]");
const panneau = page.locator("[data-planche-panneau='telemetre']");
const message = panneau.locator("[data-planche-telemetre-message]");
const commande = async () => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+I");
  await page.locator("[data-planche-deux-temps-commande='telemetre']").waitFor();
  await page.keyboard.press("t");
};

// --- Navigateur sans Bluetooth ------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+I");
const entree = page.locator("[data-planche-deux-temps-commande='telemetre']");
await entree.waitFor();
check("famille Échanges : « Télémètre laser » listé avec sa touche T", ((await entree.textContent()) ?? "").includes("Télémètre laser"), (await entree.textContent()) ?? "");
await page.keyboard.press("t");
await message.waitFor();
check("navigateur sans Bluetooth : dit, saisie manuelle intacte", ((await message.textContent()) ?? "").includes("ne permet pas le Bluetooth"), (await message.textContent()) ?? "");
check("panneau : Non connecté, dernier tir non évalué", (await panneau.locator("[data-planche-telemetre-etat]").getAttribute("data-planche-telemetre-etat")) === "deconnecte" && ((await panneau.locator("[data-planche-telemetre-tir]").textContent()) ?? "") === "non évalué");

// --- Bluetooth simulé, aucun profil en base -----------------------------------------------------------------------------
await page.evaluate(bluetoothSimule);
await commande();
await page.waitForFunction(() => document.querySelector("[data-planche-telemetre-message]")?.textContent?.includes("Aucun profil"));
check("sans profil en base : aucun appareil reconnu, motif donné", true);

// --- Profil en base : association ---------------------------------------------------------------------------------------
profils = [PROFIL];
await commande();
await page.waitForSelector("[data-planche-telemetre-etat='connecte']");
const pastille = page.locator("[data-planche-telemetre-pastille]");
check("appareil associé : panneau Connecté, nom de l'appareil, pastille près de Mesures", ((await panneau.locator("[data-planche-telemetre-appareil]").textContent()) ?? "") === "ESSAI-42" && (await pastille.count()) === 1 && ((await pastille.textContent()) ?? "").includes("Télémètre connecté"));
await page.screenshot({ path: `${OUT}/1-telemetre-associe.png` });

// --- Ligne : un tir remplit Mesures, Entrée valide ----------------------------------------------------------------------
const boite = await page.locator("[data-planche-vue] canvas").boundingBox();
const cx = boite.x + boite.width * 0.35;
const cy = boite.y + boite.height * 0.6;
await vue.focus();
await page.keyboard.press("l");
const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const a0 = Object.keys((await modele()).racine.aretes).length;
await page.mouse.move(cx, cy, { steps: 4 });
await page.mouse.click(cx, cy);
await page.mouse.move(cx + 140, cy, { steps: 6 });
await page.keyboard.press("ArrowRight");
await page.evaluate(() => window.__tir(2.5));
await page.waitForFunction(() => document.querySelector("#planche-mesures")?.value === "2,500 m");
await page.evaluate(() => window.__tir(3.482));
await page.waitForFunction(() => document.querySelector("#planche-mesures")?.value === "3,482 m");
check("tirs : Mesures rempli, le second remplace le premier, source télémètre", (await page.locator("[data-planche-mesures-telemetre]").count()) === 1 && ((await panneau.locator("[data-planche-telemetre-tir]").textContent()) ?? "") === "3,482 m");
await page.screenshot({ path: `${OUT}/2-tir-dans-mesures.png` });
const pas0 = await page.evaluate(() => window.fadiPlanche.pas());
await page.locator("#planche-mesures").press("Enter");
await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.aretes).length === n + 1, a0);
await vue.focus();
await page.keyboard.press("Escape");
const m1 = await modele();
const arete = Object.values(m1.racine.aretes).find((a) => a.mesureeTelemetre !== undefined);
check("Entrée : ligne de 3,482 m, mesurée au télémètre, en un pas", !!arete && Math.abs(arete.mesureeTelemetre - 3.482) < 1e-6 && (await page.evaluate(() => window.fadiPlanche.pas())) === pas0 + 1, JSON.stringify(arete));

// --- Info entité : provenance -------------------------------------------------------------------------------------------
await page.evaluate((id) => window.fadiPlanche.choisir([id]), arete.id);
await page.locator("[data-planche-panneau-icone='info-entite']").click();
const prov = page.locator("[data-planche-panneau='info-entite'] [data-planche-info-provenance]");
await prov.waitFor();
check("Info entité : Provenance « mesurée au télémètre »", (await prov.getAttribute("data-planche-info-provenance")) === "telemetre" && ((await prov.textContent()) ?? "").includes("mesurée au télémètre"));
await page.screenshot({ path: `${OUT}/3-provenance.png` });

// --- La même commande déconnecte ----------------------------------------------------------------------------------------
await commande();
await page.waitForSelector("[data-planche-telemetre-etat='deconnecte']");
check("même commande : déconnecté, pastille retirée", (await pastille.count()) === 0);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`Recette télémètre : ${echecs} échec(s)`);
  process.exit(1);
}
console.log("Recette télémètre : tout est vert");
