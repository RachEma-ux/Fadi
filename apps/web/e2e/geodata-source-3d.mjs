// SRC-4d : le vrai panneau Source et son catalogue FR/EN, avec des réponses synthétiques isolées.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";

const ici = dirname(fileURLToPath(import.meta.url));
const sortie = resolve(process.env.OUT || "atelier-captures/geodata-source-3d");
mkdirSync(sortie, { recursive: true });
const bundle = await build({
  entryPoints: [join(ici, "geodata-source-qualification-hote.tsx")],
  platform: "browser", format: "iife", jsx: "automatic", bundle: true, write: false, outdir: sortie,
  loader: { ".md": "text" }, define: { "process.env.NODE_ENV": '"production"' },
});
const contenu = (suffixe) => bundle.outputFiles.find((f) => f.path.endsWith(suffixe)).text;
const origine = "https://source-3d.invalid";
const api = "/geodata/api/";
const cheminRetenues = "source/retenues";
const cheminCatalogue = "catalogue?version=v-test";
const presentation = '[data-gd-source-bloc="presentation"]';
const commande = '[data-gd-presentation-mode="3d"]';
const motifs = {
  fr: {
    surface: "Aucune surface numérique qualifiée pour les données retenues.",
    attente: "Vérification des données retenues pour la 3D.",
    vide: "Aucune donnée retenue consultable pour la 3D.",
  },
  en: {
    surface: "No qualified digital surface is available for the retained data.",
    attente: "Checking the retained data for 3D.",
    vide: "No retained data is available for 3D.",
  },
};
const reference = { type: "couche", coucheId: "c-test", versionId: "v-test" };
const retenue = (droits) => ({
  cle: JSON.stringify(["couche", reference.coucheId, reference.versionId]),
  reference, etat: "consultable", motif: null, motifRetrait: null, titre: "Raster synthétique",
  fournisseur: null, version: "Version de test", territoire: null, periode: null, droits, limites: null,
});

async function verifierMotive(page, motif) {
  await page.waitForFunction(({ presentation, commande, motif }) => {
    const bloc = document.querySelector(presentation);
    const bouton = bloc?.querySelector(commande);
    const description = document.getElementById(bouton?.getAttribute("aria-describedby"));
    if (!bouton?.disabled || description?.textContent.trim() !== motif) return false;
    // Le bouton porte le détail visible au bureau. Au téléphone, la liste prend le relais.
    const detailBouton = bouton.querySelector(".gd-source-presentation-detail");
    return [detailBouton, description].some((element) =>
      element?.textContent.trim() === motif && element.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
  }, { presentation, commande, motif });
  const bloc = page.locator(presentation);
  assert.equal(await bloc.getByRole("button", { name: "3D", exact: true, disabled: true }).count(), 1);
  assert.equal(await bloc.locator("canvas").count(), 0);
}

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true });
try {
  for (const [langue, largeur] of [["fr", 1280], ["en", 390]]) {
    const contexte = await navigateur.newContext({ viewport: { width: largeur, height: 900 }, serviceWorkers: "block" });
    const page = await contexte.newPage();
    page.setDefaultTimeout(15_000);
    const erreurs = [];
    const ecritures = [];
    page.on("pageerror", (erreur) => erreurs.push(erreur.message));
    let fixtures;
    let retard;
    let revision;
    await contexte.route("**/*", async (route) => {
      const demande = route.request();
      const url = new URL(demande.url());
      const methode = demande.method();
      if (url.origin === origine && url.pathname === "/" && demande.isNavigationRequest()) {
        return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="${langue}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="app"></div></html>` });
      }
      if (url.origin === origine && url.pathname.startsWith(api)) {
        const cle = url.pathname.slice(api.length) + url.search;
        if (cle === cheminRetenues && methode === "PUT") {
          ecritures.push(demande.postDataJSON());
          return route.fulfill({ json: { revision: revision + 1, retenues: [] } });
        }
        if (methode === "GET" && Object.hasOwn(fixtures ?? {}, cle)) {
          const json = fixtures[cle];
          if (cle === cheminCatalogue && retard) await retard.promise;
          return route.fulfill({ json });
        }
      }
      erreurs.push(`${methode} ${url.pathname}`);
      return route.abort();
    });
    async function monter(numero) {
      revision = numero;
      await page.goto(origine);
      await page.addStyleTag({ content: contenu(".css") });
      await page.addScriptTag({ content: contenu(".js") });
      fixtures = await page.evaluate(() => window.fixtures);
      const couche = fixtures[cheminCatalogue].couches[0];
      couche.typeGeometrie = "raster";
      couche.indicateurs = [];
      couche.version.etat = "publiee";
      fixtures[cheminRetenues] = { revision, retenues: [retenue(couche.version.droits)] };
      await page.evaluate(() => window.monter());
    }
    try {
      await monter(3);
      await verifierMotive(page, motifs[langue].surface);
      await page.locator(presentation).screenshot({ path: join(sortie, `source-3d-${langue}-${largeur}.png`) });
      assert.equal(ecritures.length, 0, "Consulter le motif 3D ne déclenche aucune écriture");

      retard = Promise.withResolvers();
      const ancienneDemande = page.waitForRequest((r) => r.url() === `${origine}${api}${cheminCatalogue}`);
      await monter(7);
      await ancienneDemande;
      await verifierMotive(page, motifs[langue].attente);
      const reponseRetrait = page.waitForResponse((r) => r.url() === `${origine}${api}${cheminRetenues}` && r.request().method() === "PUT");
      await page.locator("[data-gd-source-retirer]").click();
      assert.equal((await reponseRetrait).status(), 200);
      await verifierMotive(page, motifs[langue].vide);
      const ancienneReponse = page.waitForResponse((r) => r.url() === `${origine}${api}${cheminCatalogue}`);
      retard.resolve();
      assert.equal(await (await ancienneReponse).finished(), null);
      // Laisser au navigateur traiter la réponse puis peindre l'état courant.
      await page.evaluate(() => new Promise((fin) => requestAnimationFrame(() => requestAnimationFrame(fin))));
      await verifierMotive(page, motifs[langue].vide);
      assert.deepEqual(ecritures, [{ revision: 7, selection: [] }]);
      assert.deepEqual(erreurs, []);
      console.log(`SRC-4d ${langue} ${largeur} px : motif visible, révision retirée et ancienne lecture ignorée`);
    } finally {
      retard?.resolve();
      await contexte.close();
    }
  }
} finally {
  await navigateur.close();
}
