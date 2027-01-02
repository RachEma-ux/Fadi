/**
 * G21-a (22.12.2026) : impression 3D du relief d'un site dans la Planche, sur base jetable seulement.
 * Le MNT est SYNTHÉTIQUE (lib-k1-mnt.mjs : publié par l'API de recette, avec lacunes). Aucun site réel.
 * 1. Document K1 émis par GeoData, posé dans la Planche : le relief à lacunes est refusé avec le nombre de points manquants.
 * 2. Variante complète du même document (altitudes de recette ajoutées, document et relecture du serveur modifiés de
 *    concert, tout reste synthétique) : socle à saisir, contrôle, dépassement avec échelle proposée (jamais appliquée),
 *    droits refusés par le serveur (403), bilan conforme, STL téléchargé : fermé, sans nom de site ni coordonnée absolue.
 * 3. GeoData : la rubrique Fabrication numérique n'a qu'un lien vers la Planche.
 * Français et anglais, 1 280 et 390 px ; sections pliées ouvertes avant d'agir. CAPTURES=<dossier> enregistre les vues.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { preparerMntK1 } from "./lib-k1-mnt.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

assert.equal(process.env.FADI_RECETTE_JETABLE, "oui");
const base = new URL(process.env.BASE_URL).origin;
await preparerMntK1(base);
const { lon, lat, id } = JSON.parse(process.env.K1_LIEU);
const systemeVertical = "EPSG:5728"; // celui du MNT synthétique (lib-k1-mnt.mjs)
const out = process.env.CAPTURES ?? process.env.OUT ?? "atelier-captures/planche-impression-relief";
mkdirSync(out, { recursive: true });

/** Contrôle motifVisible : le texte est à l'écran, dans la largeur de la fenêtre, et rien ne le recouvre. */
async function motifVisible(locator, message) {
  await locator.scrollIntoViewIfNeeded();
  const ok = await locator.evaluate((n) => {
    const b = n.getBoundingClientRect();
    const haut = document.elementFromPoint(b.left + Math.min(8, b.width / 2), b.top + b.height / 2);
    return b.width > 0 && b.height > 0 && b.left >= -1 && b.right <= innerWidth + 1 && b.top >= 0 && b.bottom <= innerHeight + 1
      && (haut === n || n.contains(haut));
  });
  assert.ok(ok, message);
}

async function emettre(page) {
  await page.goto(base + "/geodata");
  await page.locator("[data-gd-moteur]").first().waitFor();
  await page.locator("body").press("Alt+q");
  // « Lire un autre lieu » est une section pliée : ouverte avant la saisie.
  const lieuPlie = page.locator('[data-gd-pli-bouton="lieu"]');
  await lieuPlie.waitFor();
  if ((await lieuPlie.getAttribute("aria-expanded")) === "false") await lieuPlie.click();
  await page.locator("[data-gd-site-lon]").fill(lon.toFixed(6));
  await page.locator("[data-gd-site-lat]").fill(lat.toFixed(6));
  await page.locator("[data-gd-site-coordonnees] button[type=submit]").click();
  await page.locator("[data-gd-site-lieu]").filter({ hasText: String(lat).slice(0, 5) }).waitFor();
  const formulaire = page.locator("[data-k1-transmission]");
  await page.locator(".gd-k1 > summary").click();
  await formulaire.locator("[name=nord]").fill("0");
  await formulaire.locator("[name=produit]").selectOption("MNT");
  await formulaire.locator("[name=version]").selectOption(id);
  await formulaire.locator("[name=zero]").fill("0");
  const lecture = page.waitForResponse(r => r.url().endsWith("/terrain/k1"));
  const fichier = page.waitForEvent("download");
  await formulaire.locator("button[type=submit]").click();
  const preuve = await (await lecture).json();
  const chemin = await (await fichier).path();
  const doc = JSON.parse(readFileSync(chemin, "utf8"));
  assert.deepEqual(doc, preuve.contrat);
  return { chemin, doc, preuve };
}

/** Variante complète, synthétique : chaque point sans altitude reçoit l'altitude de recette du point couvert le plus bas. */
function completer({ doc, preuve }) {
  const plancher = Math.min(...preuve.recu.profils.flat().filter(p => p.altitude !== null).map(p => p.altitude));
  const profils = doc.terrain.profils.map(l => l.map(p => ({ ...p, couverte: true })));
  const contrat = { ...doc, terrain: { ...doc.terrain, profils } };
  const total = profils.flat().length;
  const reponse = { ...preuve, contrat,
    recu: { ...preuve.recu, profils: preuve.recu.profils.map(l => l.map(p => ({ ...p, altitude: p.altitude ?? plancher }))) },
    qualification: { ...preuve.qualification, couverture: `${total} / ${total}` } };
  const chemin = join(tmpdir(), `relief-complet-${randomUUID()}.json`);
  writeFileSync(chemin, JSON.stringify(contrat));
  return { chemin, reponse, total };
}

/** Emplacement, ±0,00 et système vertical saisis dans la Planche, comme une personne. */
async function declarerSite(page) {
  const racine = page.locator("[data-sandbox-planche]");
  const point = v => String(v).replace(".", ",");
  await racine.locator("[data-planche-menu-ouvrir]").click();
  await racine.locator('[data-planche-menu-item="extensions"]').click();
  await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
  await page.locator('[data-planche-extensions] [data-planche-extension-interrupteur="controle"]').click();
  await page.waitForTimeout(600);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await racine.locator('[data-planche-panneau-icone="emplacement"]').click();
  const lieu = racine.locator("[data-planche-lieu]");
  for (const [champ, valeur] of [["lieu", "Site d'essai"], ["latitude", point(lat.toFixed(6))], ["longitude", point(lon.toFixed(6))], ["nord", "0"]])
    await lieu.locator(`[data-planche-lieu-champ="${champ}"]`).fill(valeur);
  await lieu.locator("[data-planche-lieu-enregistrer]").click();
  const zero = racine.locator("[data-planche-zero]");
  await zero.locator("summary").click();
  await zero.locator("[data-planche-zero-valeur]").click();
  await zero.locator("[data-planche-zero-saisie]").fill("0,00");
  await zero.locator("[data-planche-zero-saisie]").press("Enter");
  await racine.locator('[data-planche-zero="0"]').waitFor();
  await zero.locator("[data-planche-zero-systeme]").fill(systemeVertical);
  await zero.locator("[data-planche-zero-systeme]").press("Enter");
  await page.locator('[data-sandbox-planche] [data-planche-panneau-icone="affichage"]').click();
}

async function poserRelief(page, chemin) {
  const panneau = page.locator("[data-terrain-a10]");
  if (!await panneau.isVisible()) await page.locator('[data-sandbox-planche] [data-planche-panneau-icone="affichage"]').click();
  // Panneau plié par défaut.
  if (await panneau.getAttribute("open") === null) await panneau.locator("summary").first().click();
  const choisir = page.waitForEvent("filechooser");
  await panneau.locator("button.terrain-a10-ouvrir").click();
  await (await choisir).setFiles(chemin);
  await page.locator('[data-terrain-a10="evalue"]').waitFor();
}

async function ouvrirImpression(page) {
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+I");
  await page.keyboard.press("Shift+D");
  await page.locator("[data-planche-impression-3d]").waitFor();
  await page.locator("[data-impression-portee]").selectOption("relief");
  await page.locator("[data-impression-relief]").waitFor();
}

const section = (page, nom) => page.locator(`[data-section-pliable="${nom}"]`);
async function ouvrirSection(page, nom) {
  const s = section(page, nom);
  if (!await s.evaluate(d => d.open)) await s.locator(":scope > summary").click();
}
const resume = (page, nom) => section(page, nom).locator(":scope > summary .planche-section-resume");
const espaces = (t) => t.replace(/[\s\u202f\u00a0]+/gu, " ").trim();

const navigateur = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }));
try {
  for (const langue of ["fr", "en"]) for (const width of [1280, 390]) {
    const en = langue === "en";
    const page = await navigateur.newPage({ viewport: { width, height: 900 }, hasTouch: width < 500, isMobile: width < 500, acceptDownloads: true });
    const erreurs = [];
    page.on("pageerror", e => erreurs.push(e.message));
    const cas = langue + "-" + width;
    const capture = async (nom) => { await page.screenshot({ path: `${out}/${nom}-${cas}.png` }); };
    try {
      await page.goto(base + "/inscription");
      if (en) await page.locator("[data-choix-langue]").selectOption("en");
      await page.waitForFunction(l => document.documentElement.lang === l, langue);
      await inscrireDansLaPage(page, randomUUID() + "@example.test", randomUUID() + "Aa1!", base, { dejaSurLaPage: true });
      await page.waitForURL(/\/(accueil|projets)$/);
      const emis = await emettre(page);

      // GeoData : la fabrication n'est qu'un lien vers la Planche, section pliée.
      await page.locator("[data-gd-menu]").click();
      await page.locator('[data-gd-volet="export"]').click();
      const fabrication = page.locator("[data-gd-fabrication]");
      await fabrication.waitFor();
      {
        assert.equal(await fabrication.evaluate(d => d.open), false, "Fabrication numérique pliée par défaut.");
        assert.match(espaces(await fabrication.locator("summary").innerText()), en ? /Digital fabrication 3D printing of the relief and laser cutting: in the Planche/ : /Fabrication numérique Impression 3D du relief et découpe laser : dans la Planche/);
        await fabrication.locator("summary").click();
        assert.equal(await fabrication.locator("[data-gd-fabrication-planche]").getAttribute("href"), "/sandbox");
        await capture("geodata-fabrication");
      }

      await page.goto(base + "/sandbox");
      await page.locator("[data-planche-vue] canvas").waitFor();
      await declarerSite(page);

      // 1. Relief à lacunes : refusé, avec le nombre de points sans altitude ; Contrôler inactif.
      await poserRelief(page, emis.chemin);
      await ouvrirImpression(page);
      const lus = emis.preuve.recu.profils.flat();
      const manquants = lus.filter(p => p.altitude === null).length, total = lus.length;
      assert.ok(manquants > 0);
      const nb = (n) => n.toLocaleString(en ? "en-GB" : "fr-FR");
      assert.equal(espaces(await resume(page, "impression-relief").innerText()),
        espaces(en ? `Incomplete relief: ${nb(manquants)} points without elevation out of ${nb(total)}` : `Relief incomplet : ${nb(manquants)} points sans altitude sur ${nb(total)}`));
      assert.equal(await section(page, "impression-relief").evaluate(d => d.open), true, "Une erreur ouvre sa section.");
      for (const nom of ["impression-socle", "impression-plateau", "impression-bilan", "impression-references"])
        assert.equal(await section(page, nom).evaluate(d => d.open), false, `${nom} pliée par défaut.`);
      assert.ok(await page.locator("[data-impression-controler]").isDisabled());
      await motifVisible(resume(page, "impression-relief"), "Le motif des lacunes est visible.");
      await capture("relief-lacunes");

      // 2. Variante complète (synthétique) : la relecture du serveur rend la même variante.
      const complet = completer(emis);
      let refuserDroits = false;
      await page.route("**/geodata/api/terrain/k1", route => refuserDroits
        ? route.fulfill({ status: 403, contentType: "application/json", body: "{}" })
        : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(complet.reponse) }));
      await poserRelief(page, complet.chemin);
      await page.locator("[data-planche-vue]").focus();
      await ouvrirImpression(page);
      assert.match(espaces(await resume(page, "impression-relief").innerText()), new RegExp(`${nb(complet.total).replace(/[\s\u202f\u00a0]/g, " ")} points$`));
      assert.equal(espaces(await resume(page, "impression-socle").innerText()), en ? "Thickness to enter" : "Épaisseur à saisir");
      assert.equal(espaces(await resume(page, "impression-bilan").innerText()), en ? "Not checked" : "Non contrôlé");
      await ouvrirSection(page, "impression-plateau");
      for (const [k, v] of Object.entries({ x: "220", y: "220", z: "250", echelle: "100", seuil: en ? "0.8" : "0,8" })) await page.locator(`[data-impression-champ='${k}']`).fill(v);
      assert.ok(await page.locator("[data-impression-controler]").isDisabled(), "Sans socle saisi, aucun contrôle.");
      await ouvrirSection(page, "impression-socle");
      await page.locator("[data-impression-socle]").fill("5");
      assert.equal(espaces(await resume(page, "impression-plateau").innerText()), "220 × 220 × 250 mm · 1:100");

      // Dépassement : une échelle est proposée, jamais appliquée.
      await page.locator("[data-impression-controler]").click();
      const bilan = resume(page, "impression-bilan");
      await bilan.filter({ hasText: en ? /suggested scale/ : /échelle proposée/ }).waitFor();
      assert.equal(await page.locator("[data-impression-champ='echelle']").inputValue(), "100", "L'échelle n'est jamais changée d'office.");
      const proposee = Number(espaces(await bilan.innerText()).match(/1:([\d ,.]+)$/)[1].replace(/[ ,.]/g, ""));
      assert.ok(proposee > 100);
      await motifVisible(bilan, "Le dépassement est visible.");
      await capture("relief-depasse");

      // Droits refusés par le serveur au contrôle.
      await page.locator("[data-impression-champ='echelle']").fill(String(proposee));
      refuserDroits = true;
      await page.locator("[data-impression-controler]").click();
      await bilan.filter({ hasText: en ? "Fabrication rights not established" : "Droits de fabrication non établis" }).waitFor();
      assert.ok(await page.locator("[data-impression-exporter-relief]").isDisabled());
      await capture("relief-droits");
      refuserDroits = false;

      // Bilan conforme, taille imprimée, STL : fermé, ramené à l'origine, sans nom de site.
      await page.locator("[data-impression-controler]").click();
      await bilan.filter({ hasText: en ? "Fits the build volume" : "Tient sur le plateau" }).waitFor();
      // Le résumé ne dit pas plus que ce qui est mesuré : le socle seul, le relief fin reste non évalué.
      assert.equal(espaces(await resume(page, "impression-bilan").innerText()), en ? "Fits the build volume · base meets the minimum wall · thin relief not evaluated" : "Tient sur le plateau · socle conforme à la paroi minimale · relief fin non évalué");
      const portee = await page.locator("[data-impression-portee]").boundingBox();
      assert.ok(portee && portee.height >= 44, `Périmètre : ${portee?.height} px`);
      const taille = espaces(await page.locator("[data-impression-taille]").innerText());
      assert.match(taille, en ? /^Printed size: [\d.,]+ × [\d.,]+ × [\d.,]+ mm$/ : /^Taille imprimée : [\d ,]+ × [\d ,]+ × [\d ,]+ mm$/);
      await ouvrirSection(page, "impression-references");
      assert.match(await section(page, "impression-references").innerText(), new RegExp(emis.doc.terrain.versionId));
      await capture("relief-conforme");
      const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("[data-impression-exporter-relief]").click()]);
      assert.equal(dl.suggestedFilename(), "relief-du-site-mm.stl");
      const stl = readFileSync(await dl.path(), "utf8");
      assert.match(stl, /^solid Planche_mm/);
      assert.doesNotMatch(stl, /Site|essai|recette|EPSG/i);
      const sommets = [...stl.matchAll(/vertex (\S+) (\S+) (\S+)/g)].map(m => [Number(m[1]), Number(m[2]), Number(m[3])]);
      assert.ok(sommets.length > 0 && sommets.reduce((m, p) => Math.min(m, ...p), Infinity) === 0, "Solide ramené à l'origine : aucune coordonnée du site.");
      const aretes = new Map();
      for (let i = 0; i < sommets.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
        const cle = [sommets[i + a].join(), sommets[i + b].join()].sort().join("|");
        aretes.set(cle, (aretes.get(cle) ?? 0) + 1);
      }
      assert.ok([...aretes.values()].every(n => n === 2), "STL fermé : chaque arête est portée par deux triangles.");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Aucun débordement horizontal.");
      assert.deepEqual(erreurs, []);
      await page.unroute("**/geodata/api/terrain/k1");
      console.log(`Impression 3D du relief vérifiée (${cas}) : lacunes ${manquants}/${total}, échelle proposée 1:${proposee}, droits, STL fermé.`);
    } catch (e) {
      console.error(cas, erreurs);
      await page.screenshot({ path: out + "/" + cas + "-echec.png" });
      throw e;
    } finally { await page.close(); }
  }
} finally { await navigateur.close(); }
