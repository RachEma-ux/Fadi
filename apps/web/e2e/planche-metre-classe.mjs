/** Recette du panneau réel. Compte, stockage et projet témoins interceptés ; aucune écriture réseau, pas de DB-3. */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";
import { chromium } from "playwright";
import { sectionsOuvertes } from "./lib-sections.mjs";

const DIST = process.env.FADI_METRE_CLASSE_DIST ? resolve(process.env.FADI_METRE_CLASSE_DIST) : null;
const BASE = DIST ? "http://localhost:31996" : (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-metre-classe";
const MURS = JSON.parse(readFileSync(new URL("./donnees/planche-murs-modele.json", import.meta.url), "utf8"));
const GRAINE = JSON.parse(readFileSync(new URL("./donnees/planche-metres-modele.json", import.meta.url), "utf8"));
/** Estimatif enregistré avec un seuil de 2 m² : 42,5 m² de murs. */
const ESTIMATIF = { id: "7", partageLe: "2026-12-20T00:00:00Z", peutRetirer: false, portee: "metres", bordereau: "12", devise: "CHF", date: "2026-12-19",
  empreinteBordereau: "a".repeat(64), regleSurface: 3, seuilBaies: 2, calcul: { evalues: 1, nombre: 1, sousTotal: "425", total: "425", coefficient: null,
    lots: [{ lot: "Maçonnerie", montant: "425", evalues: 1, nombre: 1 }],
    postes: [{ genre: "metres", libelle: "", lot: "Maçonnerie", unite: "m²", quantite: "42.5", code: "M", prixUnitaire: "10", sourcePrix: "Offre témoin", montant: "425", motif: null, mursRecouverts: { nombre: 2, surface: "0.3" } }] } };
const CHIFFRAGE = {
  "/projects": [{ id: "f114-projet", code: "T01", name: "Projet témoin", role: "proprietaire" }],
  "/projects/f114-projet/sandbox/chiffrage/bordereaux": { bordereaux: [{ revision: "12", date: "2026-12-19", devise: "CHF", sha256: "a".repeat(64) }], avant: null },
  "/projects/f114-projet/sandbox/chiffrage/estimatifs": { estimatifs: [ESTIMATIF] },
  "/projects/f114-projet/sandbox/chiffrage/estimatifs/comparaison-sources": { sources: [] },
  "/projects/f114-projet/sandbox/chiffrage/estimatifs/lignes": { lignes: [] },
};
mkdirSync(OUT, { recursive: true });
const args = (process.env.FADI_CHROMIUM_ARGS ?? "").split(/\s+/).filter(Boolean);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args });
try {
  /** Page du compte témoin, avec `graine` pour dessin ; `chiffrage(chemin)` répond aux routes de projet simulées. */
  const ouvrir = async (langue, largeur, graine, chiffrage) => {
    const en = langue === "en";
    const context = await sectionsOuvertes(browser.newContext({ viewport: { width: largeur, height: 860 }, hasTouch: largeur === 390,
      isMobile: largeur === 390, locale: en ? "en-GB" : "fr-FR", serviceWorkers: "block", acceptDownloads: true }));
    await context.addInitScript(l => localStorage.setItem("fadi.langue", l), langue);
    const page = await context.newPage();
    const erreurs = [];
    page.on("pageerror", e => erreurs.push(e.message));
    const resume = { id: "f114-temoin", nom: "Dessin F11.4", version: 1, modifieLe: "2026-12-20T00:00:00Z",
      incarnation: "d451f366-2024-4b2a-833a-4eab11ebb754", taille: 100 };
    let dessin = structuredClone(graine), version = 1;
    await page.route("**/*", route => route.abort("blockedbyclient"));
    await page.route(BASE + "/**", async route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      const json = (v, status = 200) => route.fulfill({ status, json: v });
      if (path === "/auth/me") return json({ id: "f114", email: "f114@example.invalid", displayName: "F11", emailVerified: true });
      if (path === "/notifications") return json({ seenAt: null, items: [] });
      const reponse = chiffrage?.(path);
      if (reponse) return json(reponse);
      if (path === "/projects") return json([]);
      if (path === "/sandbox/planches") return json({ planches: [{ ...resume, version }] });
      if (path === "/sandbox/planches/" + resume.id) {
        if (req.method() === "GET") return json({ ...resume, version, modele: dessin });
        if (req.method() === "PUT") {
          const v = req.postDataJSON();
          if (v.modele?.racine) { dessin = structuredClone(v.modele); version++; }
          return json({ ...resume, version });
        }
      }
      if (!path.startsWith("/assets/") && ["fetch", "xhr"].includes(req.resourceType())) return json({});
      if (!DIST) return route.continue();
      const f = req.resourceType() === "document" ? resolve(DIST, "index.html") : resolve(DIST, "." + path);
      if (!f.startsWith(DIST + sep) || !statSync(f, { throwIfNoEntry: false })?.isFile()) return route.fulfill({ status: 404 });
      return route.fulfill({ path: f });
    });

    await page.goto(BASE + "/sandbox", { waitUntil: "domcontentloaded" });
    const vue = page.locator("[data-planche-vue]");
    await vue.locator("canvas").first().waitFor({ timeout: 60000 });
    await page.locator("[data-planche-menu-ouvrir]").click();
    await page.locator("[data-planche-menu-item='ouvrir']").click();
    await page.locator("[data-planche-ouvrir-compte='f114-temoin']").click();
    await page.waitForFunction(ids => ids.every(id => window.fadiPlanche?.modele?.().racine.occurrences[id]), Object.keys(graine.racine.occurrences));
    const panneau = async (id, touche) => {
      if (largeur === 1280) {
        await vue.focus();
        await page.keyboard.press("Control+Shift+Space");
        await page.keyboard.press("Shift+B");
        await page.locator(`[data-planche-deux-temps-commande='${id}']`).waitFor();
        await page.keyboard.press(touche);
      } else {
        await page.locator(`[data-planche-panneau-icone='${id}']`).tap();
      }
    };
    return { context, page, erreurs, panneau, compte: () => dessin };
  };
  for (const langue of ["fr", "en"]) for (const largeur of [1280, 390]) {
    if ((process.env.FADI_METRE_LANG && langue !== process.env.FADI_METRE_LANG) ||
        (process.env.FADI_METRE_LARGEUR && largeur !== Number(process.env.FADI_METRE_LARGEUR))) continue;
    const en = langue === "en";
    const lib = (fr, anglais) => en ? anglais : fr;
    const { context, page, erreurs, panneau: ouvrirPanneau } = await ouvrir(langue, largeur, GRAINE);
    await ouvrirPanneau("metre-classe", "Shift+Digit5");
    // Un nom saisi reste tel quel dans le fil d'Ariane, en anglais aussi.
    assert.equal(await page.locator("[data-sandbox-fil-planche]").getAttribute("translate"), "no");
    const panneau = page.locator("[data-planche-metre-classe]");
    await panneau.waitFor();
    const categories = panneau.getByRole("button", { name: lib("Catégories", "Categories"), exact: true });
    await categories.click();
    const dialog = page.getByRole("dialog", { name: lib("Catégories", "Categories") });
    for (const [c, v] of Object.entries({ lot: "Mobilier", code: "M1", libelle: "Tables", couleur: "#226655" })) await dialog.locator(`input[name=${c}]`).fill(v);
    await dialog.locator("select[name=unite]").selectOption("m²");
    await dialog.getByRole("button", { name: lib("Enregistrer", "Save"), exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await categories.evaluate(x => x === document.activeElement), true);
    await categories.click();
    for (const [c, v] of Object.entries({ lot: "Bois", code: "Mur", libelle: "Tables" })) await dialog.locator(`input[name=${c}]`).fill(v);
    await dialog.locator("select[name=unite]").selectOption("m²");
    await dialog.getByRole("button", { name: lib("Enregistrer", "Save"), exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    const options = panneau.locator("option[translate=no]");
    await options.getByText("Bois / Mur / Tables", { exact: true }).waitFor({ state: "attached" });
    assert.deepEqual((await options.allTextContents()).sort(), ["Bois / Mur / Tables", "Mobilier / M1 / Tables"]);
    await panneau.getByRole("button", { name: lib("Règles", "Rules"), exact: true }).click();
    const regles = page.getByRole("dialog", { name: lib("Règles", "Rules") });
    assert.deepEqual((await regles.locator("select[name=categorie] option[translate=no]").allTextContents()).sort(),
      ["Bois / Mur / Tables", "Mobilier / M1 / Tables"]);
    await regles.locator("select[name=categorie]").selectOption({ label: "Mobilier / M1 / Tables" });
    await regles.locator("input[name=valeur]").fill("Table");
    await regles.getByRole("button", { name: lib("Enregistrer", "Save"), exact: true }).click();
    await regles.getByRole("button", { name: lib("Prévisualiser les règles actives", "Preview active rules"), exact: true }).click();
    await regles.locator("[data-metre-classe-apercu]").getByText(lib(/2 correspondances, 0 conflits/, /2 matches, 0 conflicts/)).waitFor();
    const avant = await page.evaluate(() => window.fadiPlanche.modele().annotations.classementMetre.affectations.length);
    assert.equal(avant, 0);
    await regles.getByRole("button", { name: lib("Confirmer", "Confirm"), exact: true }).click();
    await regles.waitFor({ state: "hidden" });
    assert.deepEqual(await page.evaluate(() => window.fadiPlanche.modele().annotations.classementMetre.affectations.map(a => a.chemin).sort()), [["o67"], ["o68"]]);
    assert.equal(await panneau.locator("[data-metre-classe-ligne='M1']").getByText(lib("2 objets", "2 objects")).count(), 1);
    assert.equal(await panneau.getByText(lib("Non classés", "Unclassified"), { exact: true }).count(), 1);
    const ligne = panneau.locator("[data-metre-classe-ligne='M1']");
    await ligne.focus(); await page.keyboard.press("Enter");
    assert.equal(await ligne.getAttribute("aria-pressed"), "true");
    const couleurs = panneau.getByRole("button", { name: lib("Couleurs", "Colours"), exact: true });
    await couleurs.click(); assert.equal(await couleurs.getAttribute("aria-pressed"), "true");
    assert.equal(await panneau.evaluate(n => n.scrollWidth <= n.clientWidth + 1), true);
    const [fichier] = await Promise.all([page.waitForEvent("download"), panneau.getByRole("button", { name: lib("Exporter le CSV", "Export CSV") }).click()]);
    const csv = readFileSync(await fichier.path(), "utf8");
    // Une table n'a pas de surface définie : aucune quantité ; la somme de ses faces reste lisible, sans prix, sous son nom.
    assert.match(csv, /"Catégorie";"Mobilier";"M1";"Tables";"m²";"";"2";"0";"Non évaluée";"Surface non évaluée : aucune surface définie pour cet objet \(genre sans surface, ou copie dont l'original a été refait\)";"[0-9]+,[0-9]+"/);
    assert.match(csv, /"Surface de toutes les faces \(m², sans prix\)"/);
    assert.match(csv, /"Non classés"/);
    await panneau.locator("[data-metre-classe-faces]").getByText(lib(/^Surface de toutes les faces\s: .*\sm² \(sans prix\)$/, /^Area of all faces: .*\sm² \(not priced\)$/)).waitFor();
    // Les objets non classés disent leur motif et leur nombre, au résumé comme dans le fichier.
    const provenance = panneau.locator("[data-metre-classe-provenance='1']");
    await provenance.waitFor();
    assert.match(await provenance.textContent() ?? "", lib(/Surface non évaluée : provenance non prouvée.*Éclater le groupe/s, /Area not assessed: unproven provenance.*Explode the group/s));
    await panneau.locator("[data-metre-classe-motif='definition-absente']").getByText(lib(/aucune surface définie/, /no area is defined/)).waitFor();
    // Le même mot au résumé du lot, dans sa couverture et au résumé des non classés.
    assert.equal(await panneau.getByText(lib(/2 non évalués/, /2 not assessed/)).count(), 3);
    assert.match(csv, /"Quantité non classée";"";"";"";"m²";"";"1";"0";"Non évaluée";"Surface non évaluée : provenance non prouvée"/);
    await page.screenshot({ path: resolve(OUT, `${langue}-${largeur}.png`) });
    // L'esquisse reste au même état quand on ne fait que surligner ou changer la couleur de vue.
    assert.equal(await page.evaluate(() => window.fadiPlanche.modele().annotations.classementMetre.affectations.length), 2);
    assert.deepEqual(erreurs, []);
    console.log(`OK ${langue} ${largeur} : commande, catégories, règle, confirmation, surbrillance, couleurs, CSV français`);
    await context.close();

    // Murs : 6 × 3 − 1,2 − 2,5 (extérieur), 5 × 3 (intérieur) et 4 × 3 m² ; un mur étiré et un mur penché n'ont pas de surface.
    // Les deux derniers murs mesurés se recouvrent de 10 cm : 0,3 m² comptés deux fois.
    const m = await ouvrir(langue, largeur, MURS, chemin => CHIFFRAGE[chemin]);
    await m.panneau("metre-classe", "Shift+Digit5");
    const metre = m.page.locator("[data-planche-metre-classe]");
    const murs = metre.locator("[data-metre-classe-murs='3']");
    const lireLigne = async cle => (await murs.locator(`[data-metre-classe-mur-ligne='${cle}'] td`).allTextContents()).join(" ");
    const nb = v => lib(v, v.replace(",", "."));
    await murs.locator("[data-metre-classe-definition]").getByText(lib("Une face, à l'axe du mur, baies déduites.", "One face, at the wall axis, openings deducted."), { exact: true }).waitFor();
    await murs.locator("[data-metre-classe-murs-absents='2']").getByText(lib("2 murs non évalués, absents du total", "2 walls not assessed, not included in the total"), { exact: true }).waitFor();
    assert.match(await metre.locator("[data-metre-classe-ligne='M1']").textContent() ?? "", new RegExp(`${nb("41,3")} m²`));
    await metre.locator("[data-metre-classe-ligne='M1']").getByText(lib("3 murs évalués sur 5", "3 of 5 walls assessed"), { exact: true }).waitFor();
    assert.deepEqual(await murs.locator("thead th").allTextContents(), lib(["Nombre", "Surface"], ["Number", "Area"]));
    const seuil = metre.locator("[data-metre-classe-seuil]");
    assert.equal(await seuil.inputValue(), "", "Aucun seuil n'est proposé.");
    assert.equal(await lireLigne("deduites"), `2 ${nb("3,7")} m²`);
    assert.equal(await lireLigne("exterieurs"), `1 ${nb("14,3")} m²`);
    assert.equal(await lireLigne("interieurs"), "1 15 m²");
    assert.equal(await lireLigne("non-precises"), "1 12 m²");
    await murs.locator("[data-metre-classe-mur-motif='geometrie-modifiee']").getByText(lib(/\(1 mur\)$/, /\(1 wall\)$/)).waitFor();
    await murs.locator("[data-metre-classe-mur-motif='mur-incline']").getByText(lib("Mur incliné (1 mur)", "Inclined wall (1 wall)"), { exact: true }).waitFor();
    await murs.locator("[data-metre-classe-murs-recouverts='2']").getByText(lib("2 murs se recouvrent : 0,3 m² comptés deux fois dans ce total", "2 walls overlap: 0.3 m² counted twice in this total"), { exact: true }).waitFor();
    await murs.locator("[data-metre-classe-regle-recouvrement]").getByText(lib(/jusqu'à 3\s% en commun/, /up to 3% in common/)).waitFor();
    assert.equal(await lireLigne("compte-double"), `2 ${nb("0,3")} m²`);
    // Une saisie refusée ne change rien ; un seuil saisi change le chiffre, la définition et le fichier.
    await seuil.fill("-1"); await seuil.press("Enter");
    await metre.getByRole("alert").waitFor();
    assert.equal(await m.page.evaluate(() => window.fadiPlanche.modele().annotations.classementMetre.seuilBaies), undefined);
    await seuil.fill(nb("1,5")); await seuil.press("Enter");
    await murs.locator("[data-metre-classe-definition]").getByText(lib("Une face, à l'axe du mur, baies de 1,5 m² et plus déduites.", "One face, at the wall axis, openings of 1.5 m² and over deducted."), { exact: true }).waitFor();
    assert.match(await metre.locator("[data-metre-classe-ligne='M1']").textContent() ?? "", new RegExp(`${nb("42,5")} m²`));
    assert.equal(await lireLigne("non-deduites"), `1 ${nb("1,2")} m²`);
    const [exportMurs] = await Promise.all([m.page.waitForEvent("download"), metre.getByRole("button", { name: lib("Exporter le CSV", "Export CSV") }).click()]);
    const csvMurs = readFileSync(await exportMurs.path(), "utf8");
    assert.match(csvMurs, /"Surface des murs";"Maçonnerie";"M1";"Une face, à l'axe du mur, baies de 1,5 m² et plus déduites";"m²";"42,5";"5";"3";"Partielle"/);
    assert.match(csvMurs, /"Murs non évalués";"Maçonnerie";"M1";"Absents du total";"m²";"";"1";"0";"Non évaluée";"Surface non évaluée : mur incliné"/);
    assert.match(csvMurs, /"Murs qui se recouvrent, comptés deux fois \(jusqu'à 3 % de leur surface\)";"m²";"0,3";"2"/);
    // Le seuil est gardé avec le dessin envoyé au compte.
    for (let i = 0; i < 100 && m.compte().annotations.classementMetre.seuilBaies !== 1.5; i++) await m.page.waitForTimeout(100);
    assert.equal(m.compte().annotations.classementMetre.seuilBaies, 1.5);
    assert.equal(await metre.evaluate(n => n.scrollWidth <= n.clientWidth + 1), true);
    await murs.scrollIntoViewIfNeeded();
    await m.page.screenshot({ path: resolve(OUT, `murs-${langue}-${largeur}.png`) });
    // Détail replié : la définition et les murs absents du total restent visibles.
    await murs.locator("summary").click();
    assert.equal(await murs.locator("[data-metre-classe-mur-ligne]").filter({ visible: true }).count(), 0);
    for (const x of ["definition", "murs-absents", "murs-recouverts", "regle-recouvrement"]) assert.equal(await murs.locator(`[data-metre-classe-${x}]`).isVisible(), true);
    await seuil.scrollIntoViewIfNeeded();
    await murs.locator("[data-metre-classe-murs-absents]").scrollIntoViewIfNeeded();
    await m.page.screenshot({ path: resolve(OUT, `murs-plie-${langue}-${largeur}.png`) });
    // L'estimatif enregistré au seuil de 2 m² garde ses chiffres et le dit.
    await m.panneau("chiffrage", "Shift+Digit4");
    const chiffrage = m.page.locator("[data-planche-chiffrage]");
    await chiffrage.locator("[data-chiffrage-projet]").selectOption("f114-projet");
    const estimatif = chiffrage.locator("[data-chiffrage-partage='7']");
    await estimatif.locator("summary").click();
    await estimatif.locator("[data-chiffrage-seuil-baies]").getByText(lib("Estimatif calculé avec un autre seuil de baies : 2 m². La Planche ouverte utilise : 1,5 m². Ses chiffres ne changent pas.",
      "Estimate calculated with another opening threshold: 2 m². The open Planche uses: 1.5 m². Its figures do not change."), { exact: true }).waitFor();
    assert.equal(await estimatif.getByText(nb("425,00") + " CHF", { exact: true }).count() > 0, true);
    await estimatif.locator("[data-chiffrage-murs-recouverts='2']").getByText(lib(/^Murs qui se recouvrent\s: 2, soit 0,3\sm² comptés deux fois.*jusqu'à 3\s%/, /^Overlapping walls: 2, that is 0\.3\sm² counted twice.*up to 3%/)).waitFor();
    await estimatif.locator("[data-chiffrage-murs-recouverts]").scrollIntoViewIfNeeded();
    await m.page.screenshot({ path: resolve(OUT, `estimatif-recouverts-${langue}-${largeur}.png`) });
    await estimatif.locator("[data-chiffrage-seuil-baies]").scrollIntoViewIfNeeded();
    await m.page.screenshot({ path: resolve(OUT, `seuil-${langue}-${largeur}.png`) });
    assert.deepEqual(m.erreurs, []);
    console.log(`OK ${langue} ${largeur} : murs, seuil des baies, motifs, CSV, estimatif au seuil différent`);
    await m.context.close();
  }
} finally { await browser.close(); }
