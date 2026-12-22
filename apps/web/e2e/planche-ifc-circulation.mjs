/**
 * IP-4c : volée, palier et rampe déclarés à la main dans la rubrique BIM (liste fermée, code IFC sous le champ), sur un
 * objet puis sur 150 volumes choisis ensemble (un seul pas, une seule annulation), un mur de la sélection restant un mur ;
 * export IFC4. En français et en anglais, à 1 280 et 390 px. OUT=<dossier> garde les captures.
 */
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { ajouterNiveau, ajouterRectangle, grouper, modeleVide, modifierSolFini, poserMurs, pousserTirer, renommerOccurrence, v3 } from "@parcours/sandbox-planche-model";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base = (process.env.BASE_URL ?? "http://127.0.0.1:3001").replace(/\/$/, "");
assert(new Set(["localhost", "127.0.0.1", "[::1]"]).has(new URL(base).hostname));
const sortie = process.env.OUT;
if (sortie) mkdirSync(sortie, { recursive: true });
const ok = (r) => { assert(r.ok, JSON.stringify(r)); return r; };

// Volumes distincts aux noms neutres, et un mur : quatre volumes pour l'essai un par un, 150 pour l'essai d'ensemble.
function dessin(nombre) {
  const niveau = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 }));
  let m = ok(modifierSolFini(niveau.modele, niveau.id, 0)).modele;
  m = ok(poserMurs(m, [[v3(0, -2, 0), v3(8, -2, 0)]], { epaisseur: 0.2, hauteur: 2.6, reference: "axe" })).modele;
  const mur = Object.keys(m.racine.occurrences)[0], volumes = [];
  for (let i = 0; i < nombre; i++) {
    const avant = new Set([...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]);
    const sol = ajouterRectangle(m, v3((i % 15) * 2, Math.floor(i / 15) * 2, 0), v3(1.2, 0, 0), v3(0, 1, 0)).modele;
    const f = Object.keys(sol.racine.faces).find((id) => !avant.has(id));
    const p = pousserTirer(sol, f, sol.racine.faces[f].normale.z > 0 ? 0.3 : -0.3).modele;
    const g = grouper(p, [...Object.keys(p.racine.faces), ...Object.keys(p.racine.aretes)].filter((id) => !avant.has(id)));
    m = renommerOccurrence(g.modele, g.occurrence, `Volume ${i + 1}`).modele;
    volumes.push(g.occurrence);
  }
  return { modele: m, mur, volumes };
}
const petit = dessin(4), grand = dessin(150);

const TEXTES = {
  fr: { groupe: "Escalier et rampe", pieces: ["Volée d'escalier", "Palier", "Rampe entière", "Volée de rampe"], vide: "Non évalué",
    ensemble: "La classe choisie s'applique à 150 objets en une fois ; chacun garde son nom de type.", fixe: "1 objet n'est pas modifié : sa classe vient de son outil ou du fichier importé." },
  en: { groupe: "Stair and ramp", pieces: ["Stair flight", "Landing", "Whole ramp", "Ramp flight"], vide: "Not assessed",
    ensemble: "The chosen class applies to 150 objects at once; each keeps its type name.", fixe: "1 object is not modified: its class comes from its tool or the imported file." },
};
const CODES = { IfcStairFlight: "IfcStairFlight", "IfcSlab.LANDING": "IfcSlab, LANDING", IfcRamp: "IfcRamp", IfcRampFlight: "IfcRampFlight" };

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "fr-CH", deviceScaleFactor: 2, acceptDownloads: true });
  const page = await ctx.newPage(), erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.setDefaultTimeout(30000);
  await inscrireDansLaPage(page, `ip4c-${Date.now()}@example.com`, randomBytes(18).toString("base64url"), base);
  await page.waitForURL(/\/(accueil|projets)$/);
  for (const langue of (process.env.LANGUES ?? "fr,en").split(",")) {
    const T = TEXTES[langue];
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto(`${base}/sandbox`);
    await page.evaluate((l) => localStorage.setItem("fadi.langue", l), langue);
    await page.goto(`${base}/sandbox`);
    await page.waitForFunction(() => Boolean(window.fadiPlanche), null, { timeout: 45000 });
    const ouvrir = async (nom, d) => {
      const planche = `recette-ip4c-${nom}-${langue}`;
      const ecrit = await ctx.request.put(`${base}/sandbox/planches/${planche}`, { data: { nom: `Classes IFC, ${nom} (fixture)`, modele: d.modele, versionBase: 0, operations: [] } });
      assert(ecrit.ok(), `fixture rejetée : ${ecrit.status()}`);
      await page.locator("[data-planche-menu-ouvrir]").click();
      await page.locator("[data-planche-menu-item='ouvrir']").click();
      await page.locator(`[data-planche-ouvrir-compte='${planche}']`).click();
      await page.waitForFunction((n) => Object.keys(window.fadiPlanche?.modele().racine.occurrences ?? {}).length === n, d.volumes.length + 1);
    };
    const vue = page.locator("[data-planche-vue]"), choix = page.locator("[data-planche-info-bim-choix]");
    const pas = () => page.evaluate(() => window.fadiPlanche.pas());
    const classes = () => page.evaluate(() => { const x = window.fadiPlanche.modele(), r = {}; for (const o of Object.values(x.racine.occurrences)) { const c = x.definitions[o.definition].classeIfc; const k = c ? `${c.classe}${c.predefini ? "." + c.predefini : ""}` : "aucune"; r[k] = (r[k] ?? 0) + 1; } return r; });
    const classer = async (ids) => {
      await vue.focus();
      await page.keyboard.press("Escape");
      await page.evaluate((l) => window.fadiPlanche.choisir(l), ids);
      await vue.focus();
      for (const t of ["Control+Shift+Space", "Shift+I"]) await page.keyboard.press(t);
      await page.locator("[data-planche-deux-temps-commande='classer-objet-ifc']").waitFor();
      await page.keyboard.press("c");
      await choix.waitFor();
    };
    const tient = async (nom) => {
      const r = await page.locator("dl.planche-info").first().evaluate((e) => [...e.children, ...e.querySelectorAll("select")].filter((x) => x.getClientRects().length && x.getBoundingClientRect().right > e.getBoundingClientRect().right + 1).map((x) => x.outerHTML.slice(0, 80)));
      assert.deepEqual(r, [], `${nom} : rien ne déborde`);
      if (!sortie) return;
      await page.locator("[data-planche-info-bim]").evaluate((e) => e.scrollIntoView({ block: "start" }));
      await page.screenshot({ path: `${sortie}/${nom}-${langue}-${page.viewportSize().width}.png` });
    };

    await ouvrir("petit", petit);
    // Un seul objet : quatre pièces en un groupe, aucune proposée d'office, code IFC sous le champ.
    for (const largeur of [1280, 390]) {
      await page.setViewportSize({ width: largeur, height: 860 });
      await classer([petit.volumes[0]]);
      assert.equal(await choix.inputValue(), "IfcBuildingElementProxy", "aucune classe proposée");
      assert.equal(await choix.locator("optgroup").getAttribute("label"), T.groupe);
      assert.deepEqual(await choix.locator("optgroup option").allTextContents(), T.pieces);
      const depart = await pas();
      for (const [i, [valeur, code]] of Object.entries(CODES).entries()) {
        await choix.selectOption(valeur);
        await page.locator("small[data-planche-info-bim-code]").getByText(code, { exact: true }).waitFor();
        assert.equal(await page.locator("[data-planche-info-bim-code]").textContent(), code);
        assert.equal(await pas(), depart + i + 1, "un pas par choix");
        const volee = valeur === "IfcStairFlight";
        assert.equal(await page.locator("[data-planche-info-bim-volee]").count(), volee ? 1 : 0);
        assert.equal(await page.getByText(T.vide, { exact: true }).count(), volee ? 2 : 0);
        if (volee) await tient("volee");
        if (valeur === "IfcSlab.LANDING") await tient("palier");
      }
      await vue.focus();
      for (let i = 0; i < 4; i++) await page.keyboard.press("Control+z");
      await page.waitForFunction((n) => window.fadiPlanche.pas() === n, depart);
      assert.deepEqual(await classes(), { aucune: 5 });
    }

    // Classes différentes dans la sélection : dites, puis export du fichier.
    await page.setViewportSize({ width: 1280, height: 860 });
    for (const [i, valeur] of Object.keys(CODES).entries()) { await classer([petit.volumes[i]]); await choix.selectOption(valeur); }
    await classer(petit.volumes);
    assert.equal(await choix.inputValue(), "plusieurs");
    const commande = async (touche) => {
      await vue.focus();
      await page.keyboard.press("Escape");
      await page.keyboard.press("Control+Shift+Space");
      await page.locator("[data-planche-deux-temps]").waitFor();
      await page.keyboard.press(touche);
    };
    await commande("u");
    await page.locator("[data-planche-ifc]").waitFor();
    const attendu = page.waitForEvent("download");
    await commande("Shift+U");
    const telechargement = await attendu;
    const ifc = readFileSync(await telechargement.path(), "utf8");
    for (const [entite, n] of [["IFCSTAIRFLIGHT", 1], ["IFCRAMP", 1], ["IFCRAMPFLIGHT", 1], ["IFCWALL", 1], ["IFCSTAIR", 0], ["IFCBUILDINGELEMENTPROXY", 0]]) assert.equal(ifc.split(`=${entite}(`).length - 1, n, entite);
    assert.match(ifc, /=IFCSLAB\([^;]*'Volume 2'[^;]*,\.LANDING\.\);/);
    assert.match(ifc, /=IFCSTAIRFLIGHT\([^;]*'Volume 1'[^;]*,\$,\$,\$,\$,\.NOTDEFINED\.\);/);

    // 150 volumes et un mur choisis ensemble : un pas ; une annulation rend tout ; le mur reste un mur.
    await page.setViewportSize({ width: 1280, height: 860 });
    await ouvrir("grand", grand);
    for (const largeur of [1280, 390]) {
      await page.setViewportSize({ width: largeur, height: 860 });
      await classer([...grand.volumes, grand.mur]);
      await page.getByText(T.ensemble, { exact: true }).waitFor();
      await page.getByText(T.fixe, { exact: true }).waitFor();
      const depart = await pas();
      await choix.selectOption("IfcRampFlight");
      await page.waitForFunction((n) => window.fadiPlanche.pas() === n, depart + 1);
      assert.deepEqual(await classes(), { aucune: 1, IfcRampFlight: 150 });
      assert.equal(await choix.inputValue(), "IfcRampFlight");
      await tient("ensemble");
      await vue.focus();
      await page.keyboard.press("Control+z");
      await page.waitForFunction((n) => window.fadiPlanche.pas() === n, depart);
      assert.deepEqual(await classes(), { aucune: 151 });
    }
    console.log(`IP-4c ${langue} : quatre pièces en liste, 150 volumes classés et annulés en un pas, mur inchangé, export IFC4.`);
  }
  assert.deepEqual(erreurs, []);
} finally { await browser.close(); }
