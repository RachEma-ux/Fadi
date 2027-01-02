/**
 * Recette PLA-442 : une présentation publiée AVANT le portage du lecteur (ADR-MOTEUR3D-02) s'ouvre toujours.
 * `donnees/publication-avant-portage/` garde un fichier hors ligne et un lien produits par le code du 19.12.2026 (voir
 * LISEZMOI.md), avec ce que son lecteur montrait : textes, caméras, images réduites.
 * - Fichier : il porte son propre lecteur ; sans réseau, chaque plan rend la même image et les mêmes textes.
 * - Lien : posé en base avec les seules colonnes d'alors, lu par l'API et le lecteur du jour. Mêmes plans, textes et
 *   caméras (l'arrivée est recadrée, exprès), même dessin ambiance coupée ; le ciel et la lumière suivent le lecteur du jour.
 * - Audience (Q19) : « moi seul », même pour un membre de la même organisation, avant comme après lecture.
 * - Téléphone : le fichier et le lien s'ouvrent. Aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 DATABASE_URL=… OUT=atelier-captures/planche-publication-ancienne node apps/web/e2e/planche-publication-ancienne.mjs
 *   REFERENCES=ecrire (sur le code d'alors seulement) refait references.json au lieu de comparer.
 */
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";
import pg from "pg";
import { chromium, devices } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-publication-ancienne";
const ECRIRE = process.env.REFERENCES === "ecrire";
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL attendu : la recette pose en base une publication d'avant le portage.");
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });
const donnee = (nom) => new URL(`./donnees/publication-avant-portage/${nom}`, import.meta.url);
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

/** Images réduites : la moyenne efface le grain, un objet déplacé ou d'une autre couleur reste visible. */
const [LARGEUR, HAUTEUR] = [96, 60];
const PRET = "[data-planche-lecteur='pret'][data-planche-lecteur-camera]";

const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
const erreurs = [];
const ouvrir = async (options) => {
  const contexte = await browser.newContext({ viewport: { width: 960, height: 600 }, locale: "fr-CH", reducedMotion: "reduce", ...options });
  // Horloge et hasard fixés : deux ouvertures donnent la même image. Le tirage doit varier, il nomme les matières.
  await contexte.addInitScript(() => {
    let [ms, g] = [0, 7];
    const suivante = window.requestAnimationFrame.bind(window);
    performance.now = () => ms;
    window.requestAnimationFrame = (f) => suivante(() => f((ms += 1000 / 60)));
    Math.random = () => (g = (g * 16807) % 2147483647) / 2147483647;
  });
  const page = await contexte.newPage();
  page.setDefaultTimeout(60_000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  return page;
};

/** Chaque plan du lecteur : caméra posée, textes, image réduite. */
const lirePlans = async (page) => {
  await page.locator(PRET).waitFor();
  const lecteur = page.locator("[data-planche-lecteur]");
  const n = await page.locator("[data-planche-lecteur-point]").count(), plans = [];
  for (let k = 1; k <= n; k++) {
    await page.locator(`[data-planche-lecteur-point='${k}']`).evaluate((e) => e.click());
    await page.locator(`[data-planche-lecteur-plan='${k}']`).waitFor();
    let camera = "";
    for (let i = 0; i < 80; i++) {
      await page.waitForTimeout(150);
      const lue = await lecteur.getAttribute("data-planche-lecteur-camera");
      if (lue === camera) break;
      camera = lue;
    }
    const textes = await page.evaluate(() => [...document.querySelectorAll(".planche-lecteur-scene, [data-planche-lecteur-texte], [data-planche-lecteur-etiquette]")].map((e) => e.textContent.replace(/\s+/g, " ").trim()));
    const image = await page.evaluate(([l, h]) => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => {
      const petite = Object.assign(document.createElement("canvas"), { width: l, height: h }), c = petite.getContext("2d");
      const rendu = document.querySelector("canvas.planche-lecteur-rendu"), [pl, ph] = [rendu.width / l, rendu.height / h];
      const pleine = Object.assign(document.createElement("canvas"), { width: rendu.width, height: rendu.height }), d = pleine.getContext("2d");
      d.drawImage(rendu, 0, 0);
      const px = d.getImageData(0, 0, rendu.width, rendu.height).data, sortie = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) {
        const s = [0, 0, 0];
        let nb = 0;
        for (let v = Math.floor(y * ph); v < (y + 1) * ph; v++) for (let u = Math.floor(x * pl); u < (x + 1) * pl; u++, nb++) for (let q = 0; q < 3; q++) s[q] += px[(v * rendu.width + u) * 4 + q];
        sortie.push(...s.map((z) => Math.round(z / nb)));
      }
      ok(btoa(String.fromCharCode(...sortie)));
    }))), [LARGEUR, HAUTEUR]);
    plans.push({ camera, textes, image });
  }
  return plans;
};
/** Part des cases dont la couleur s'écarte de plus de 12 niveaux sur 255. */
const ecart = (a, b) => {
  const [p, q] = [Buffer.from(a, "base64"), Buffer.from(b, "base64")];
  if (p.length !== q.length) return 1;
  let n = 0;
  for (let i = 0; i < p.length; i += 3) if (Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])) > 12) n++;
  return n / (p.length / 3);
};
const memeImage = (nom, plans, attendus, depuis = 0) => {
  const parts = plans.slice(depuis).map((p, i) => ecart(p.image, attendus[i + depuis]?.image ?? ""));
  check(nom, parts.length > 0 && parts.every((x) => x <= 0.005), `cases différentes par plan : ${parts.map((x) => `${(100 * x).toFixed(2)} %`).join(", ")}`);
};
const memesTextes = (nom, plans, attendus) => check(nom, JSON.stringify(plans.map((p) => p.textes)) === JSON.stringify(attendus.map((p) => p.textes)), plans.map((p) => p.textes.at(-1)).join(" | "));
const memesCameras = (nom, plans, attendus) => check(nom, plans.length === attendus.length && plans.every((p, i) => p.camera === attendus[i].camera), plans.map((p) => p.camera.split("|")[0]).join(" "));

const references = ECRIRE ? null : JSON.parse(readFileSync(donnee("references.json"), "utf8"));

// --- Fichier hors ligne d'alors, sans réseau --------------------------------------------------------------------------
const chemin = resolve(OUT, "fichier-hors-ligne.html");
writeFileSync(chemin, gunzipSync(readFileSync(donnee("fichier-hors-ligne.html.gz"))));
const fichier = await ouvrir({ offline: true });
const requetes = [];
fichier.on("request", (r) => { if (!/^(file|data|blob):/.test(r.url())) requetes.push(r.url()); });
await fichier.goto(pathToFileURL(chemin).href);
const plansFichier = await lirePlans(fichier);
if (references) {
  memesTextes("fichier d'avant le portage : mêmes plans, mêmes textes", plansFichier, references.fichier);
  memesCameras("fichier d'avant le portage : mêmes caméras", plansFichier, references.fichier);
  memeImage("fichier d'avant le portage : mêmes images", plansFichier, references.fichier);
  check("fichier d'avant le portage : aucune requête", requetes.length === 0, requetes.join(" "));
}
await fichier.screenshot({ path: `${OUT}/1-fichier.png` });

// --- Lien d'alors, posé en base avec les colonnes d'alors ---------------------------------------------------------------
const page = await ouvrir({});
const suffixe = Date.now(), courriel = `publication-ancienne-${suffixe}@example.com`;
await inscrireDansLaPage(page, courriel, "planche-publication-ancienne-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
await sql.connect();
const compte = async (adresse) => (await sql.query("SELECT id FROM users WHERE email = $1", [adresse])).rows[0].id;
const proprietaire = await compte(courriel), jeton = randomBytes(24).toString("base64url");
const ancienne = JSON.parse(readFileSync(donnee("lien.json"), "utf8"));
await sql.query(
  "INSERT INTO sandbox_presentations (jeton, proprietaire_id, nom, scene_complete, scene_allegee, reglages, taille, echeance) VALUES ($1, $2, $3, $4, $5, $6, $7, NULL)",
  [jeton, proprietaire, ancienne.nom, Buffer.from(ancienne.scene_complete, "base64"), Buffer.from(ancienne.scene_allegee, "base64"), JSON.stringify(ancienne.reglages), ancienne.taille],
);
const lien = `${BASE}/presentation/${jeton}`;
/** Le même lien, ambiance coupée dans la réponse : reste le dessin seul, sans ciel, halo ni grain. */
const sansAmbiance = async (route) => {
  const reponse = await route.fetch(), corps = await reponse.json();
  Object.assign(corps.publication.ambiance, { environnement: false, halo: false, etalonnage: false });
  await route.fulfill({ response: reponse, json: corps });
};
await page.goto(lien);
const plansLien = await lirePlans(page);
await page.screenshot({ path: `${OUT}/2-lien.png` });
await page.route("**/presentation/api/*", sansAmbiance);
await page.goto(lien);
const plansDessin = await lirePlans(page);
await page.screenshot({ path: `${OUT}/3-lien-sans-ambiance.png` });

if (ECRIRE) {
  writeFileSync(donnee("references.json"), `${JSON.stringify({ fichier: plansFichier, lien: plansLien.map(({ camera, textes }) => ({ camera, textes })), dessin: plansDessin }, null, 1)}\n`);
  console.log("références écrites");
} else {
  const sauf1 = (plans) => plans.slice(1);
  memesTextes("lien d'avant le portage : mêmes plans, mêmes textes", plansLien, references.lien);
  memesCameras("lien d'avant le portage : mêmes caméras après l'arrivée", sauf1(plansLien), sauf1(references.lien));
  check("arrivée recadrée : même direction de vue", plansLien[0].camera.split("|")[1] === references.lien[0].camera.split("|")[1], plansLien[0].camera);
  memeImage("lien d'avant le portage : même dessin, ambiance coupée", plansDessin, references.dessin, 1);

  // --- Audience : inchangée, jamais élargie ---------------------------------------------------------------------------
  const autre = await ouvrir({});
  const courrielMembre = `publication-ancienne-membre-${suffixe}@example.com`;
  await inscrireDansLaPage(autre, courrielMembre, "planche-publication-ancienne-ci-456", BASE);
  await autre.waitForURL(/\/(accueil|projets)$/);
  const organisation = `org_publication_ancienne_${suffixe}`;
  await sql.query("INSERT INTO organizations (id, name) VALUES ($1, 'Organisation de la recette')", [organisation]);
  for (const id of [proprietaire, await compte(courrielMembre)]) {
    await sql.query("INSERT INTO people (id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [`per_${id}`, id]);
    await sql.query("INSERT INTO organization_memberships (id, organization_id, person_id, role, status) SELECT $1, $2, id, 'membre', 'active' FROM people WHERE user_id = $3", [`orm_${id}`, organisation, id]);
  }
  await autre.goto(lien);
  await autre.locator("[data-presentation-page='indisponible']").waitFor();
  check("un membre de la même organisation : indisponible", true);
  const { presentations } = await page.evaluate(() => fetch("/sandbox/presentations").then((r) => r.json()));
  const lue = presentations.find((p) => p.jeton === jeton);
  check("après lecture : toujours « moi seul », signalée comme antérieure au choix", lue?.audience === "moi" && lue.audienceReprise === true, JSON.stringify({ audience: lue?.audience, reprise: lue?.audienceReprise }));

  // --- Téléphone --------------------------------------------------------------------------------------------------------
  const telephone = { ...devices["iPhone 13"], reducedMotion: "reduce" };
  const poche = await ouvrir(telephone);
  await poche.goto(pathToFileURL(chemin).href);
  await poche.locator(PRET).waitFor();
  const pocheLien = await ouvrir({ ...telephone, storageState: await page.context().storageState() });
  await pocheLien.goto(lien);
  await pocheLien.locator(PRET).waitFor();
  await pocheLien.screenshot({ path: `${OUT}/4-telephone-lien.png` });
  check("téléphone : le fichier et le lien s'ouvrent, tous les plans", (await poche.locator("[data-planche-lecteur-point]").count()) === references.fichier.length && (await pocheLien.locator("[data-planche-lecteur-point]").count()) === references.lien.length);
}
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await sql.end();
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
