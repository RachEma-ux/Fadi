/**
 * Recette « Télémètre laser » de la Planche (cas 4 du catalogue des extensions, lot C1, étape 3 : D1-F19-028 ; maquettes
 * `analyses/catalogue-extensions/cas-4/maquettes/c1-etape-3a` à `3d`, toute marque). Aucun appareil réel : le Bluetooth
 * du navigateur est simulé dans la page (un appareil d'une marque inconnue, au nom propre à chaque passage, qui envoie
 * ses distances en entier 32 bits petit-boutiste, en millimètres, à l'octet 2) ; profils et services passent par la vraie
 * API. L'essai sur un vrai télémètre reste à faire par le maître d'ouvrage.
 * - navigateur sans Bluetooth : la commande le dit, la saisie manuelle reste entière ;
 * - Ctrl+Maj+Espace, Maj+I, T : listée dans la famille Échanges ;
 * - appareil sans profil : « appareil inconnu », étape 1 Canal (2 caractéristiques trouvées) ; premier tir et valeur tapée :
 *   lecture « entier 32 bits, octet 2, en mm » retenue ; second tir : profil appris rangé en base (étape 4, source datée) ;
 * - tir pendant un tracé de Ligne : Mesures rempli (« 3,482 m », source télémètre), un nouveau tir le remplace ;
 *   Entrée valide : ligne de 3,482 m, provenance « mesurée au télémètre » dans l'Info entité, en un pas ;
 * - la même commande déconnecte ; reconnecté, l'appareil est reconnu d'emblée par son profil appris ;
 * - « Oublier ce profil » : profil retiré de la base, appareil déconnecté ; format saisi depuis la notice, vérifié sur un
 *   tir puis rangé (« saisi depuis la notice ») ; un service saisi rejoint la liste en base ; aucune erreur JavaScript.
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

// Bluetooth simulé : un appareil sans profil, deux caractéristiques qui notifient ; `window.__tir(m)` émet une trame de
// 8 octets (en-tête 0xA5 0x01, distance en mm en entier 32 bits petit-boutiste à l'octet 2, fin 0x00 0x0D).
const SERVICE = "0000ffe0-0000-1000-8000-00805f9b34fb";
const MESURE = "0000ffe1-0000-1000-8000-00805f9b34fb";
const NOM = `LASER-${Date.now()}`;
const bluetoothSimule = ([nom, service, mesure]) => {
  const carac = (uuid) => {
    const c = new EventTarget();
    c.uuid = uuid;
    c.properties = { notify: true };
    c.startNotifications = async () => c;
    return c;
  };
  const mesures = carac(mesure);
  const etat = carac("0000ffe2-0000-1000-8000-00805f9b34fb");
  const s = { uuid: service, getCharacteristic: async (u) => (u === mesure ? mesures : etat), getCharacteristics: async () => [mesures, etat] };
  const appareil = new EventTarget();
  appareil.name = nom;
  appareil.gatt = {
    connected: false,
    async connect() {
      this.connected = true;
      return { getPrimaryService: async () => s, getPrimaryServices: async () => [s] };
    },
    disconnect() {
      this.connected = false;
      appareil.dispatchEvent(new Event("gattserverdisconnected"));
    },
  };
  window.__options = [];
  Object.defineProperty(navigator, "bluetooth", {
    value: {
      requestDevice: async (o) => {
        window.__options.push(o);
        return appareil;
      },
    },
    configurable: true,
  });
  window.__tir = (m) => {
    const v = new DataView(new ArrayBuffer(8));
    v.setUint8(0, 0xa5);
    v.setUint8(1, 0x01);
    v.setUint32(2, Math.round(m * 1000), true);
    v.setUint8(7, 0x0d);
    mesures.value = v;
    mesures.dispatchEvent(new Event("characteristicvaluechanged"));
  };
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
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

// --- Bluetooth simulé, appareil sans profil : apprentissage sur deux tirs -------------------------------------------------
await page.evaluate(bluetoothSimule, [NOM, SERVICE, MESURE]);
// Le service de l'appareil n'est pas encore dans la liste en base : il est ajouté comme depuis la notice (route réelle).
const ajout = await page.evaluate(async (s) => (await fetch("/sandbox/telemetres/services", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ service: s }) })).status, SERVICE);
check("service saisi depuis la notice : rangé dans la liste en base", ajout === 201, String(ajout));
await commande();
await page.waitForSelector("[data-planche-telemetre-apprentissage]");
const options = await page.evaluate(() => window.__options.at(-1));
const titre = (await page.locator("[data-planche-panneau='telemetre'] header h3").textContent()) ?? "";
check("fenêtre du navigateur sans filtre ; service de la liste en base ouvert", options.acceptAllDevices === true && !options.filters && options.optionalServices.includes(SERVICE), JSON.stringify(options));
check("appareil inconnu : étape 1 Canal, 2 caractéristiques trouvées", titre.includes("appareil inconnu") && (await panneau.locator("[data-planche-telemetre-etape]").getAttribute("data-planche-telemetre-etape")) === "1" && ((await panneau.textContent()) ?? "").includes("2 trouvée"), titre);
await page.evaluate(() => window.__tir(3.482));
await page.waitForSelector("[data-planche-telemetre-etape='2']");
const valeur = panneau.locator("[data-planche-telemetre-valeur]");
await valeur.fill("3,482");
const retenue = panneau.locator("[data-planche-telemetre-lecture='retenue']");
await retenue.first().waitFor();
const lignes = await panneau.locator("[data-planche-telemetre-lectures] tbody tr").allTextContents();
check("premier tir : lectures essayées, « entier 32 bits, octet 2, en mm » retenue à 3,482 m", lignes.some((l) => l.includes("entier 32 bits, octet 2, en mm") && l.includes("3,482 m")) && lignes.length === 4, lignes.join(" | "));
await page.screenshot({ path: `${OUT}/1-apprentissage-premier-tir.png` });
await valeur.press("Enter");
await page.waitForSelector("[data-planche-telemetre-etape='3']");
await page.evaluate(() => window.__tir(12.5));
await valeur.fill("12,5");
await retenue.first().waitFor();
// Écran tactile : le bouton Valider fait comme Entrée.
await panneau.locator("[data-planche-telemetre-valider]").click();
await page.waitForSelector("[data-planche-telemetre-etape='4']");
const source = (await panneau.locator("[data-planche-telemetre-profil]").textContent()) ?? "";
const lecture = (await panneau.locator("[data-planche-telemetre-lecture-profil]").textContent()) ?? "";
check("second tir : profil appris rangé en base, source datée, lecture entier 32 bits octet 2 en mm", /^appris sur l'appareil, le \d{2}\.\d{2}\.\d{4}$/.test(source) && lecture === "entier 32 bits, octet 2, en mm", `${source} · ${lecture}`);
const enBase = await page.evaluate(async (n) => (await (await fetch("/sandbox/telemetres/profils", { credentials: "include" })).json()).profils.filter((p) => p.prefixeNom === n), NOM);
check("profil en base : origine appris, uint32-le, octet 2, mm", enBase.length === 1 && enBase[0].origine === "appris" && enBase[0].format === "uint32-le" && enBase[0].decalage === 2 && enBase[0].unite === "mm", JSON.stringify(enBase));
const pastille = page.locator("[data-planche-telemetre-pastille]");
check("appareil connecté : nom de l'appareil, pastille près de Mesures", ((await panneau.locator("[data-planche-telemetre-appareil]").textContent()) ?? "") === NOM && (await pastille.count()) === 1 && ((await pastille.textContent()) ?? "").includes("Télémètre connecté"));
await page.screenshot({ path: `${OUT}/2-profil-appris.png` });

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
await page.screenshot({ path: `${OUT}/3-tir-dans-mesures.png` });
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
await page.screenshot({ path: `${OUT}/4-provenance.png` });

// --- La même commande déconnecte ; reconnecté, l'appareil est reconnu d'emblée ------------------------------------------
await commande();
await page.waitForSelector("[data-planche-telemetre-etat='deconnecte']");
check("même commande : déconnecté, pastille retirée", (await pastille.count()) === 0);
await commande();
await page.waitForSelector("[data-planche-telemetre-etape='4']");
check("reconnecté : reconnu d'emblée par son profil appris", (await page.locator("[data-planche-telemetre-apprentissage]").count()) === 0 && ((await panneau.locator("[data-planche-telemetre-profil]").textContent()) ?? "").startsWith("appris sur l'appareil"));

// Profil en usage : un format saisi se vérifie sur un tir de sa caractéristique (revue de #563).
await panneau.locator("[data-planche-telemetre-saisie-format]").selectOption("uint32");
await panneau.locator("[data-planche-telemetre-saisie-octet]").fill("2");
await panneau.locator("[data-planche-telemetre-saisie-unite]").selectOption("mm");
await panneau.locator("[data-planche-telemetre-verifier]").click();
await page.evaluate(() => window.__tir(4.2));
await panneau.locator("[data-planche-telemetre-saisie] [data-planche-telemetre-lecture='retenue']").waitFor();
check("profil en usage : le format saisi reçoit le tir à vérifier", ((await panneau.locator("[data-planche-telemetre-saisie] [data-planche-telemetre-lectures]").textContent()) ?? "").includes("4,200 m"));

// --- Oublier ce profil ; format saisi depuis la notice, vérifié sur un tir ------------------------------------------------
await panneau.locator("[data-planche-telemetre-oublier]").click();
await page.waitForSelector("[data-planche-telemetre-etat='deconnecte']");
const restants = await page.evaluate(async (n) => (await (await fetch("/sandbox/telemetres/profils", { credentials: "include" })).json()).profils.filter((p) => p.prefixeNom === n).length, NOM);
check("Oublier ce profil : retiré de la base, appareil déconnecté", restants === 0, String(restants));
await commande();
await page.waitForSelector("[data-planche-telemetre-apprentissage]");
await panneau.locator("[data-planche-telemetre-saisir]").click();
await panneau.locator("[data-planche-telemetre-saisie-canal]").selectOption({ label: MESURE });
await panneau.locator("[data-planche-telemetre-saisie-format]").selectOption("uint32");
await panneau.locator("[data-planche-telemetre-saisie-octet]").fill("2");
await panneau.locator("[data-planche-telemetre-saisie-unite]").selectOption("mm");
await panneau.locator("[data-planche-telemetre-verifier]").click();
await page.evaluate(() => window.__tir(2));
await valeur.waitFor();
await valeur.fill("2");
await page.screenshot({ path: `${OUT}/5-format-saisi.png` });
await valeur.press("Enter");
await page.waitForSelector("[data-planche-telemetre-etape='4']");
check("format saisi : vérifié sur un tir, rangé « saisi depuis la notice »", ((await panneau.locator("[data-planche-telemetre-profil]").textContent()) ?? "").startsWith("saisi depuis la notice"));
await panneau.locator("[data-planche-telemetre-oublier]").click();
await page.waitForSelector("[data-planche-telemetre-etat='deconnecte']");

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`Recette télémètre : ${echecs} échec(s)`);
  process.exit(1);
}
console.log("Recette télémètre : tout est vert");
