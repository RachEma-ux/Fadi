/** IFC 3/4-d · BASE_URL=… node --import tsx apps/web/e2e/planche-ifc-globalid.mjs */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { ajouterNiveau, guidIfc, modeleVide, modifierSolFini, poserEscalier, v3 } from "@parcours/sandbox-planche-model";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
function ok(r) {
  assert.equal(r.ok, true, r.erreur);
  return r;
}
const bas = ok(ajouterNiveau(modeleVide(), { nom: "A", altitude: 0, hauteur: 3 }));
const haut = ok(ajouterNiveau(bas.modele, { nom: "B", altitude: 3, hauteur: 3 }));
const m = ok(modifierSolFini(ok(modifierSolFini(haut.modele, bas.id, 0)).modele, haut.id, 0)).modele;
const pose = ok(poserEscalier(m, v3(0,0,0), v3(4,0,0), {
  depart: bas.id, arrivee: haut.id, largeur: 1, contremarches: 16, paillasse: .18,
}));
const occurrence = pose.modele.annotations.escaliers[pose.id].occurrence;
const globalId = guidIfc("niveau|" + bas.id);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  for (const langue of ["fr","en"]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
    const erreurs = [], fichiers = [];
    page.on("pageerror", e => erreurs.push(e.message));
    page.on("download", d => fichiers.push(d.suggestedFilename()));
    await inscrireDansLaPage(page, `ifc-doublon-${langue}-${Date.now()}@example.com`, "planche-ifc-temoin-123", base);
    await page.waitForURL(/\/(accueil|projets)$/);
    await page.evaluate(l => localStorage.setItem("fadi.langue",l), langue);
    await page.goto(base+"/sandbox");
    await page.waitForFunction(() => !!window.fadiPlanche);
    await page.locator("[data-planche-vue] canvas").waitFor();
    // Document synthétique du compte jetable, chargé par le crochet de recette.
    await page.evaluate(doc => Object.assign(window.fadiPlanche.modele(),doc), pose.modele);
    await page.locator("[data-planche-vue]").focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.locator("[data-planche-deux-temps]").waitFor();
    await page.keyboard.press("u");
    const panneau = page.locator("[data-planche-ifc]");
    const lancer = () => panneau.locator("[data-planche-commande='exporter-ifc']").click();
    for (const [schema, format] of [["IFC4","ifc"],["IFC2X3","ifczip"]]) {
      await panneau.locator(`[data-planche-ifc-schema="${schema}"]`).check();
      await panneau.locator(`[data-planche-ifc-format="${format}"]`).check();
      const [fichier] = await Promise.all([page.waitForEvent("download"),lancer()]);
      assert.ok(fichier.suggestedFilename().endsWith("."+format));
      await panneau.locator("[data-planche-ifc-note]").waitFor();
      assert.equal(await panneau.locator("[data-planche-ifc-erreur]").count(),0);
      const avant = fichiers.length;
      await page.evaluate(({ occurrence, globalId }) => {
        window.fadiPlanche.modele().racine.occurrences[occurrence].ifc = { classe: "IfcStair", globalId };
      }, { occurrence, globalId });
      await lancer();
      const attendu = langue === "fr" ? `Export IFC refusé. Le GlobalId ${globalId} est utilisé plusieurs fois.`
        : `IFC export refused. GlobalId ${globalId} is used more than once.`;
      await panneau.getByText(attendu,{ exact: true }).waitFor({ timeout: 5000 });
      assert.equal(await panneau.locator("[data-planche-ifc-note]").count(),0);
      assert.deepEqual(erreurs,[]);
      assert.equal(fichiers.length,avant);
      await page.evaluate(id => { delete window.fadiPlanche.modele().racine.occurrences[id].ifc; }, occurrence);
      console.log("✓",langue,schema,format,attendu);
    }
    await page.close();
  }
} finally { await browser.close(); }
