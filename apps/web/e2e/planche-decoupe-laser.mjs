/**
 * G21-b (22.12.2026) : découpe laser des contours d'une couche du site dans la Planche, sur base jetable seulement.
 * Le MNT est SYNTHÉTIQUE (lib-k1-mnt.mjs) ; aucun site réel.
 * 1. Document K1 émis par GeoData : la route réelle des contours refuse une version hors du contexte du document (422).
 * 2. Variante de recette du même document, avec une couche de contexte « Parcelles de recette » (enveloppe de site
 *    reconstituée par le modèle GeoData, relecture du serveur et contours servis par la page, tout reste synthétique) :
 *    Bilan « Non évalué » et exports inactifs avec leur raison, contours ouverts refusés avec leur nombre, dépassement avec
 *    échelle proposée (jamais appliquée), bande trop fine, droits refusés (403), couche qui tient avec contacts et bords
 *    coupés (icône d'information), aperçu avec légende et attribution, SVG et DXF : 1:1, à l'origine, attribution, sans site.
 * 3. GeoData : la rubrique Fabrication numérique renvoie la découpe laser à la Planche.
 * Français et anglais, 1 280 et 390 px ; sections pliées ouvertes avant d'agir. CAPTURES=<dossier> enregistre les vues.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { assemblerLectureSite, constituerEnveloppeSite, constituerReferenceSite } from "@parcours/geodata-model";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { preparerMntK1 } from "./lib-k1-mnt.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

assert.equal(process.env.FADI_RECETTE_JETABLE, "oui");
const base = new URL(process.env.BASE_URL).origin;
await preparerMntK1(base);
const { lon, lat, id } = JSON.parse(process.env.K1_LIEU);
const systemeVertical = "EPSG:5728"; // celui du MNT synthétique (lib-k1-mnt.mjs)
const out = process.env.CAPTURES ?? process.env.OUT ?? "atelier-captures/planche-decoupe-laser";
mkdirSync(out, { recursive: true });
const ATTRIBUTION = "© Producteur de recette";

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

/** Variante de recette : même document, avec une couche de contexte polygonale (version synthétique, six usages accordés). */
function avecContexte({ doc, preuve }) {
  const droits = { consultation: "autorise", stockage: "autorise", calcul: "autorise", tuiles: "autorise",
    commercial: "inconnu", partage: "autorise", telechargement: "autorise", export: "autorise" };
  const version = { id: "parcelles-recette", empreinte: "e".repeat(64), libelle: "Recette", periode: null, publieeLe: null,
    licence: "Licence de recette", attribution: ATTRIBUTION, urlSource: null, precision: null, privee: false,
    source: { id: "source-recette", titre: "Parcelles de recette", producteur: "Recette", couverture: "" }, droits };
  const { nature, repere, crs, point, rayonM } = doc.site.reference.entree;
  const maintenant = new Date();
  const lecture = assemblerLectureSite({ entree: { nature, repere, crs, point, rayonM }, maintenant, unites: null, fiche: null, prix: null, terrain: null,
    services: { ok: true, valeur: [{ coucheId: "c", accessible: true, titre: "Parcelles de recette", nombre: 0, plusProche: null, version }] } });
  const e = constituerEnveloppeSite(constituerReferenceSite(lecture, [], maintenant));
  if (!e.ok) throw new Error(e.erreur);
  const site = e.enveloppe;
  const contexte = site.sources.flatMap((s, i) => s.rubrique === "terrain" ? [] : [i]);
  const contrat = { ...doc, site, contexte };
  // Le relief peut aussi figurer parmi les sources du site, sous la même version : seule l'entrée du relief dit son produit.
  const terrain = preuve.portee.versionsAutorisees.find(v => v.versionId === doc.terrain.versionId && v.produit === doc.terrain.produit);
  assert.ok(terrain, "Le relief du document est autorisé, avec son produit.");
  const reponse = { ...preuve, contrat,
    portee: { empreinteSite: site.empreinte, versionsAutorisees: [...site.sources.map(({ versionId, empreinteVersion }) => ({ versionId, empreinteVersion })), terrain] },
    recu: { ...preuve.recu, empreinteSite: site.empreinte },
    qualification: { ...preuve.qualification, empreinteSite: site.empreinte } };
  const chemin = join(tmpdir(), `decoupe-contexte-${randomUUID()}.json`);
  writeFileSync(chemin, JSON.stringify(contrat));
  return { chemin, reponse, rayonM, versionId: version.id, empreinte: version.empreinte };
}

/** Contours de recette, déjà découpés par l'emprise (comme le serveur) : deux parcelles mitoyennes, une avec un trou, une coupée au bord est. */
function contoursRecette(rayonM, { ouvert = false } = {}) {
  const dLat = rayonM / 111_320, dLon = rayonM / (111_320 * Math.cos(lat * Math.PI / 180));
  const p = (x, y) => [lon + x * dLon, lat + y * dLat];
  const anneau = (...pts) => [...pts, pts[0]];
  const polygones = [
    [anneau(p(-0.8, -0.6), p(-0.4, -0.6), p(-0.4, -0.1), p(-0.8, -0.1))],
    [anneau(p(-0.4, -0.6), p(0, -0.6), p(0, -0.1), p(-0.4, -0.1))],
    [anneau(p(-0.6, 0.2), p(0.2, 0.2), p(0.2, 0.8), p(-0.6, 0.8)), anneau(p(-0.4, 0.4), p(-0.1, 0.4), p(-0.1, 0.6), p(-0.4, 0.6))],
    [anneau(p(0.5, -0.5), p(1, -0.5), p(1, 0.5), p(0.5, 0.5))],
  ];
  if (ouvert) polygones.push([[p(0.3, -0.9), p(0.4, -0.9), p(0.4, -0.8)]]);
  return { versionId: "parcelles-recette", empreinteVersion: "e".repeat(64), titre: "Parcelles de recette", licence: "Licence de recette",
    attribution: ATTRIBUTION, emprise: [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)], polygones, nonDecoupes: 2, invalides: 0 };
}

async function ouvrirDecoupe(page) {
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+I");
  await page.keyboard.press("i");
  await page.locator("[data-decoupe-laser]").waitFor();
  // La commande ouvre la section « Découpe laser » et l'amène en haut du panneau, devant le reste du Contrôle.
  const s = page.locator('[data-section-pliable="decoupe-laser"]');
  assert.equal(await s.evaluate(d => d.open), true, "Section Découpe laser ouverte par la commande.");
  await page.waitForFunction(() => {
    const d = document.querySelector('[data-section-pliable="decoupe-laser"]');
    // Le titre du panneau reste collé en haut : la section commence juste dessous.
    const titre = d.closest(".planche-panneau").querySelector(":scope > .canevas-panneau-tete").getBoundingClientRect();
    const haut = d.getBoundingClientRect().top;
    return haut >= titre.bottom - 1 && haut - titre.bottom < 24;
  });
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

      // 1. Route réelle : une version hors du contexte du document est refusée, sans lire aucun objet.
      const { site, repere, terrain } = emis.doc;
      const reelle = await page.request.post(base + "/geodata/api/terrain/k1/contours", { data: {
        document: { site, nord: repere.nord, zero: repere.zero, terrain: { produit: terrain.produit, versionId: terrain.versionId, empreinte: terrain.empreinteVersion, systemeVertical: terrain.systemeVertical } },
        versionId: "hors-contexte", empreinteVersion: "f".repeat(64) } });
      assert.equal(reelle.status(), 422);
      assert.equal((await reelle.json()).error ?? (await reelle.json()).code, "hors_contexte");

      // 3. GeoData : la découpe laser est renvoyée à la Planche.
      await page.locator("[data-gd-menu]").click();
      await page.locator('[data-gd-volet="export"]').click();
      const fabrication = page.locator("[data-gd-fabrication]");
      await fabrication.waitFor();
      assert.match(espaces(await fabrication.locator("summary").innerText()), en ? /laser cutting: in the Planche/ : /découpe laser : dans la Planche/);

      await page.goto(base + "/sandbox");
      await page.locator("[data-planche-vue] canvas").waitFor();
      await declarerSite(page);

      // 2. Variante de recette avec une couche de contexte.
      const variante = avecContexte(emis);
      let contours = contoursRecette(variante.rayonM), refuserDroits = false;
      await page.route("**/geodata/api/terrain/k1", route => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(variante.reponse) }));
      await page.route("**/geodata/api/terrain/k1/contours", route => refuserDroits
        ? route.fulfill({ status: 403, contentType: "application/json", body: "{}" })
        : route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(contours) }));
      await poserRelief(page, variante.chemin);
      await ouvrirDecoupe(page);

      // Avant tout contrôle : « Non évalué », exports inactifs avec leur raison, sections pliées.
      await resume(page, "decoupe-couche").filter({ hasText: "Parcelles de recette" }).waitFor();
      assert.equal(espaces(await resume(page, "decoupe-bilan").innerText()), en ? "Not evaluated" : "Non évalué");
      for (const nom of ["decoupe-couche", "decoupe-plateau", "decoupe-bilan", "decoupe-references"])
        assert.equal(await section(page, nom).evaluate(d => d.open), false, `${nom} pliée par défaut.`);
      assert.ok(await page.locator("[data-decoupe-exporter='svg']").isDisabled());
      assert.equal(espaces(await page.locator("[data-decoupe-raison]").innerText()), en ? "Exports inactive: check the cut first." : "Exports inactifs : contrôlez d’abord la découpe.");
      await ouvrirSection(page, "decoupe-couche");
      const couche = await page.locator("[data-decoupe-couche]").boundingBox();
      assert.ok(couche && couche.height >= 44, `Couche : ${couche?.height} px`);
      assert.match(await page.locator("[data-decoupe-attribution]").innerText(), new RegExp(ATTRIBUTION));
      await capture("decoupe-avant");

      await ouvrirSection(page, "decoupe-plateau");
      const point = (v) => en ? v : v.replace(".", ",");
      const saisir = async (o) => { for (const [k, v] of Object.entries(o)) await page.locator(`[data-decoupe-champ='${k}']`).fill(point(v)); };
      await saisir({ x: "600", y: "400", echelle: "100", largeur: "0.2" });
      const bilan = resume(page, "decoupe-bilan");

      // Contours ouverts : refus avec leur nombre, rien n'est réparé.
      contours = contoursRecette(variante.rayonM, { ouvert: true });
      await page.locator("[data-decoupe-controler]").click();
      await bilan.filter({ hasText: en ? "Open outlines: 1 of 6" : "Contours non fermés : 1 sur 6" }).waitFor();
      assert.ok(await bilan.locator("svg").count() > 0, "Un refus porte l'icône d'avertissement.");
      assert.equal(espaces(await page.locator("[data-decoupe-raison]").innerText()), en ? "Exports inactive: the report shows a refusal." : "Exports inactifs : le bilan porte un refus.");
      await capture("decoupe-ouverts");
      contours = contoursRecette(variante.rayonM);

      // Dépassement au 1:100 : échelle proposée, jamais appliquée.
      await page.locator("[data-decoupe-controler]").click();
      await bilan.filter({ hasText: en ? /suggested scale/ : /échelle proposée/ }).waitFor();
      assert.equal(await page.locator("[data-decoupe-champ='echelle']").inputValue(), "100", "L'échelle n'est jamais changée d'office.");
      const proposee = Number(espaces(await bilan.innerText()).match(/1:([\d ,.]+)$/)[1].replace(/[ ,.]/g, ""));
      assert.ok(proposee > 100);
      await capture("decoupe-depasse");

      // Bande trop fine : largeur minimale plus grande que l'écart entre deux contours.
      await saisir({ echelle: String(proposee), largeur: "80" });
      await page.locator("[data-decoupe-controler]").click();
      await bilan.filter({ hasText: en ? "Strip thinner than the minimum width" : "Bande plus fine que la largeur minimale" }).waitFor();
      await capture("decoupe-bande");

      // Droits refusés par le serveur.
      await saisir({ largeur: "0.2" });
      refuserDroits = true;
      await page.locator("[data-decoupe-controler]").click();
      await bilan.filter({ hasText: en ? "Fabrication rights not established" : "Droits de fabrication non établis" }).waitFor();
      await capture("decoupe-droits");
      refuserDroits = false;

      // Couche qui tient : information (contacts, bords coupés), pas un refus ; aperçu, légende, attribution.
      await page.locator("[data-decoupe-controler]").click();
      await bilan.filter({ hasText: en ? /^Fits the cutting bed/ : /^Tient sur le plateau de découpe/ }).waitFor();
      assert.equal(espaces(await bilan.innerText()), en
        ? "Fits the cutting bed · contacts between outlines: 1 · edges cut by the site extent: 1"
        : "Tient sur le plateau de découpe · contacts entre contours : 1 · bords coupés par l’emprise : 1");
      assert.equal(espaces(await resume(page, "decoupe-laser").innerText()), espaces(await bilan.innerText()), "Le résumé de la section reprend le bilan.");
      // L'aperçu suit immédiatement le résumé du bilan, avant les phrases de détail.
      assert.equal(await section(page, "decoupe-bilan").evaluate(d => d.querySelector(".planche-section-corps").firstElementChild?.matches("[data-decoupe-apercu]")), true);
      assert.equal(await section(page, "decoupe-bilan").evaluate(d => d.querySelector(".planche-section-resume").classList.contains("est-information")), true);
      await page.locator("[data-decoupe-apercu]").scrollIntoViewIfNeeded();
      assert.equal(await page.locator("[data-decoupe-apercu] .planche-decoupe-legende li").count(), 4);
      assert.equal(((await page.locator("[data-decoupe-apercu] > svg path.planche-decoupe-commun").getAttribute("d")).match(/M/g) ?? []).length, 1, "Seul le trait partagé par les deux parcelles est tracé à part.");
      assert.ok(await page.locator("[data-decoupe-apercu] svg path.planche-decoupe-bord").count() > 0, "Bords d'emprise tracés à part.");
      await motifVisible(page.locator("[data-decoupe-attribution-apercu]"), "Attribution sous l'aperçu.");
      await capture("decoupe-apercu");
      await ouvrirSection(page, "decoupe-bilan");
      await motifVisible(resume(page, "decoupe-bilan"), "Le bilan est visible.");
      await capture("decoupe-conforme");
      // Exports sur une ligne (390 compris).
      const boites = await Promise.all(["[data-decoupe-controler]", "[data-decoupe-exporter='svg']", "[data-decoupe-exporter='dxf']"].map(s => page.locator(s).boundingBox()));
      assert.ok(boites.every(b => b && b.height >= 44), "Boutons de 44 px.");
      // Les deux exports restent sur une ligne à 1 280 ; à 390, ils passent à la ligne plutôt que de sortir du panneau.
      if (width >= 1280) assert.ok(Math.abs(boites[1].y - boites[2].y) < 2, "Les deux exports sur une ligne.");
      const cadre = await page.locator("[data-decoupe-laser]").boundingBox();
      assert.ok(boites.every(b => b.x >= cadre.x - 1 && b.x + b.width <= cadre.x + cadre.width + 1), "Boutons dans le panneau.");
      const coupes = await page.locator(".planche-decoupe-actions button").evaluateAll(bs => bs.filter(b => b.scrollWidth > b.clientWidth + 1).map(b => `${b.textContent} ${b.scrollWidth}/${b.clientWidth}`));
      assert.deepEqual(coupes, [], "Aucun libellé coupé.");
      for (const [format, attendu] of [["svg", /<desc>[^<]*Source : © Producteur de recette<\/desc>/], ["dxf", /^999\n[^\n]*Source : © Producteur de recette\n/]]) {
        const [dl] = await Promise.all([page.waitForEvent("download"), page.locator(`[data-decoupe-exporter='${format}']`).click()]);
        assert.equal(dl.suggestedFilename(), `contours-decoupe-mm.${format}`);
        const texte = readFileSync(await dl.path(), "utf8");
        assert.match(texte, attendu);
        assert.doesNotMatch(texte, new RegExp(`Site|essai|${String(lon).slice(0, 5).replace(".", "\\.")}|${String(lat).slice(0, 5).replace(".", "\\.")}`));
        if (format === "svg") {
          const nombres = [...texte.matchAll(/[ML]([-\d.]+) ([-\d.]+)/g)].flatMap(m => [Number(m[1]), Number(m[2])]);
          assert.ok(nombres.length > 0 && nombres.reduce((m, v) => Math.min(m, v), Infinity) >= 0, "Ramené à l'origine.");
        }
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Aucun débordement horizontal.");
      assert.deepEqual(erreurs, []);
      await page.unrouteAll();
      console.log(`Découpe laser vérifiée (${cas}) : route réelle 422, ouverts, échelle proposée 1:${proposee}, bande, droits, contacts et bords, SVG et DXF.`);
    } catch (e) {
      console.error(cas, erreurs);
      await page.screenshot({ path: out + "/" + cas + "-echec.png" });
      throw e;
    } finally { await page.close(); }
  }
} finally { await navigateur.close(); }
