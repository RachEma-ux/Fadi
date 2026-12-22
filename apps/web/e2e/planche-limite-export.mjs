/**
 * Recette « export des sommets d'une limite » sur l'API réelle : le fichier porte une position, le serveur dit seul qui
 * peut le sortir. Aucune réponse n'est simulée ici ; l'écran lui-même est vérifié par planche-c3-site.mjs.
 *
 * Coordonnées fictives, sur base jetable : Planche seule du compte, puis rattachée au projet d'un autre où le compte est
 * concepteur, lecteur sans export, lecteur avec export ; puis serveur injoignable.
 *
 *   BASE_URL=http://localhost:3001 API_LOG=api.log DATABASE_URL=… node apps/web/e2e/planche-limite-export.mjs
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { partagerEnBase } from "./lib-partage-sql.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "atelier-captures/planche-limite-export";
const URL_BASE = process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL ?? "postgresql://parcours:parcours@localhost:5432/parcours";
if (!["localhost", "127.0.0.1", "[::1]", "postgres"].includes(new URL(URL_BASE).hostname)) throw new Error("planche-limite-export : base jetable locale exigée");
mkdirSync(OUT, { recursive: true });
const sql = new pg.Client({ connectionString: URL_BASE });
await sql.connect();
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ["--enable-unsafe-swiftshader"] });
const T = Date.now();
const TEXTES = {
  fr: { refus: /demande le droit d’export sur chaque projet/, inconnu: /Le serveur n’a pas confirmé le droit d’export/, fichier: "limite-sommets.csv" },
  en: { refus: /requires the export right on every project/, inconnu: /The server has not confirmed the export right/, fichier: "boundary-vertices.csv" },
};
const TABLEAU = "N° ; E ; N\nB1 ; 500000,40 ; 300000,20\nB2 ; 500008,40 ; 300000,20\nB3 ; 500008,40 ; 300003,20";

async function compte(nom, options = {}) {
  const contexte = await navigateur.newContext({ serviceWorkers: "block", ...options });
  const r = await inscrireAvecContexte(contexte.request, BASE, { email: `limite-${nom}-${T}@example.test`, password: `${crypto.randomUUID()}-Aa1`, displayName: nom });
  assert.equal(r.status, 201, JSON.stringify(r));
  const appel = async (methode, chemin, data) => {
    const x = await contexte.request.fetch(BASE + chemin, { method: methode, headers: { origin: BASE }, ...(data === undefined ? {} : { data }) });
    return { status: x.status(), body: await x.json().catch(() => null) };
  };
  return { id: r.body.id, contexte, appel };
}

try {
  const hote = await compte("hote");
  for (const [largeur, langue] of [[1280, "fr"], [390, "en"], ...(process.env.QUATRE_VUES ? [[1280, "en"], [390, "fr"]] : [])]) {
    const dit = TEXTES[langue];
    const auteur = await compte(`auteur-${largeur}-${langue}`, { viewport: { width: largeur, height: 844 }, deviceScaleFactor: 2 });
    await auteur.contexte.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
    const page = await auteur.contexte.newPage();
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    let fichiers = 0;
    page.on("download", () => { fichiers++; });
    await page.goto(`${BASE}/sandbox`);
    await page.waitForFunction(() => !!window.fadiPlanche);
    const racine = page.locator("[data-sandbox-planche]");
    await racine.locator("[data-planche-menu-ouvrir]").click();
    await racine.locator('[data-planche-menu-item="extensions"]').click();
    await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
    await page.locator('[data-planche-extension-interrupteur="emplacement"][aria-checked="true"]').waitFor({ state: "attached" });
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await racine.locator('[data-planche-panneau-icone="emplacement"]').click();
    for (const [champ, valeur] of [["lieu", "Essai"], ["latitude", "1,5"], ["longitude", "2,5"], ["nord", "0"]]) await racine.locator(`[data-planche-lieu-champ="${champ}"]`).fill(valeur);
    await racine.locator("[data-planche-lieu-enregistrer]").click();
    for (const [champ, valeur] of [["e", "500000"], ["n", "300000"], ["systeme", "EPSG:26191"], ["rotation", "0"]]) await racine.locator(`[data-planche-point-de-base-champ="${champ}"]`).fill(valeur);
    await racine.locator("[data-planche-point-de-base-enregistrer]").click();
    await page.waitForFunction(() => window.fadiPlanche.modele().annotations?.reglages?.pointDeBase);
    await attendreSynchroAuRepos(page, { envoiAccepte: true });
    await page.locator("[data-planche-vue]").focus();
    for (const touche of ["Control+Shift+Space", "Shift+T", "Shift+B"]) await page.keyboard.press(touche);
    const limite = page.locator('[data-planche-c3="limite-coordonnees"]');
    await limite.locator("[data-section-pliable='limite-coller'] > summary").click();
    await limite.locator("[data-c3-coller]").fill(TABLEAU);
    await limite.locator("[data-c3-coller-valider]").click();
    assert.deepEqual(await limite.locator("tbody td:first-child").allTextContents(), ["B1", "B2", "B3"]);
    const bouton = limite.locator("[data-c3-sommets-csv]");
    assert.equal(await bouton.locator("svg[data-picto]").count(), 1);
    const reponse = () => page.waitForResponse((r) => r.url().includes("/position-exportable"));
    const sort = async (quoi) => {
      const [r, fichier] = await Promise.all([reponse(), page.waitForEvent("download"), bouton.click()]);
      assert.deepEqual([r.status(), await r.json()], [200, { accordee: true }], quoi);
      assert.equal(fichier.suggestedFilename(), dit.fichier);
      assert.equal(readFileSync(await fichier.path(), "utf8"), "\uFEFFMatricule;E (EPSG:26191);N (EPSG:26191)\r\nB1;500000,40;300000,20\r\nB2;500008,40;300000,20\r\nB3;500008,40;300003,20\r\n", quoi);
      assert.equal(await limite.getByRole("alert").count(), 0);
    };
    const refuse = async (quoi) => {
      const avant = fichiers;
      const [r] = await Promise.all([reponse(), bouton.click()]);
      assert.deepEqual([r.status(), await r.json()], [200, { accordee: false }], quoi);
      await limite.getByRole("alert").waitFor();
      assert.match(await limite.getByRole("alert").innerText(), dit.refus);
      assert.equal(fichiers, avant, quoi);
    };
    if (langue === "en") assert.doesNotMatch(await limite.innerText(), /Non évalué/);
    await sort("Planche du compte, sans projet");
    await bouton.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/export-${largeur}-${langue}.png` });

    // Rattachée au projet d'un autre : le droit d'export de ce projet décide.
    const projet = (await hote.appel("POST", "/projects", { code: `LIM-${T}-${largeur}-${langue}`, name: "Fictif" })).body.id;
    await partagerEnBase(sql, projet, auteur.id, "editeur");
    const planche = (await auteur.appel("GET", "/sandbox/planches")).body.planches[0].id;
    assert.equal((await auteur.appel("POST", `/projects/${projet}/contenus`, { genre: "planche", cible: planche })).status, 204);
    await sort("concepteur du projet");
    const participation = await partagerEnBase(sql, projet, auteur.id, "lecteur");
    await refuse("lecteur sans export");
    await limite.getByRole("alert").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/refus-${largeur}-${langue}.png` });
    await sql.query("UPDATE project_participations SET can_export = true WHERE id = $1", [participation]);
    await sort("lecteur avec export");
    // La Planche d'un autre compte n'est pas nommée.
    assert.equal((await hote.appel("GET", `/sandbox/planches/${planche}/position-exportable`)).status, 404);

    // Serveur injoignable : dit pour ce que c'est, jamais comme un refus, et rien ne sort.
    const avant = fichiers;
    await auteur.contexte.setOffline(true);
    await bouton.click();
    await limite.getByRole("alert").waitFor();
    assert.match(await limite.getByRole("alert").innerText(), dit.inconnu);
    assert.equal(fichiers, avant);
    await auteur.contexte.setOffline(false);
    assert.ok(await limite.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    assert.deepEqual(erreurs, []);
    console.log(largeur, langue, "export : compte, concepteur, lecteur sans puis avec export, serveur injoignable OK");
    await auteur.contexte.close();
  }
} finally {
  await navigateur.close();
  await sql.end();
}
