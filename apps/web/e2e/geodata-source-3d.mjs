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
  loader: { ".md": "text", ".svg": "dataurl" }, define: { "process.env.NODE_ENV": '"production"' },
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
    echec: "Impossible de vérifier les données retenues pour la 3D.",
    reessayer: "Réessayer",
    vide: "Aucune donnée retenue consultable pour la 3D.",
  },
  en: {
    surface: "No qualified digital surface is available for the retained data.",
    attente: "Checking the retained data for 3D.",
    echec: "The retained data could not be checked for 3D.",
    reessayer: "Retry",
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

const echecsRelance = [];
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true });
try {
  for (const [langue, largeur] of [["fr", 1280], ["en", 390]]) {
    const echecsAvant = echecsRelance.length;
    const contexte = await navigateur.newContext({ viewport: { width: largeur, height: 900 }, serviceWorkers: "block" });
    const page = await contexte.newPage();
    page.setDefaultTimeout(15_000);
    const erreurs = [];
    const ecritures = [];
    page.on("pageerror", (erreur) => erreurs.push(erreur.message));
    let fixtures;
    let retard;
    let relanceSelection;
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
          if (relanceSelection?.cause === "conflit") {
            return route.fulfill({ status: 409, json: { error: "revision_conflict", revisionCourante: revision + 1 } });
          }
          return route.fulfill({ json: { revision: revision + 1, retenues: [] } });
        }
        if (cle === cheminRetenues && methode === "GET" && relanceSelection) {
          const lecture = relanceSelection;
          lecture.nombre++;
          if (lecture.nombre === 1 && lecture.cause === "echec") {
            return route.fulfill({ status: 503, json: { error: "indisponible" } });
          }
          if (lecture.nombre > 1) {
            await lecture.reponse.promise;
            return route.fulfill({ json: { revision: revision + 1, retenues: [] } });
          }
        }
        // Mode Profil / Coupe : aucun relief publié dans cette recette.
        if (methode === "GET" && url.pathname === `${api}terrain/jeux`) return route.fulfill({ json: { jeux: [] } });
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

      retard = null;
      const estLectureSelection = (r) => r.url() === `${origine}${api}${cheminRetenues}` && r.method() === "GET";
      for (const [cause, numero] of [["conflit", 11], ["echec", 15]]) {
        relanceSelection = { cause, nombre: 0, reponse: Promise.withResolvers() };
        await monter(numero);
        await verifierMotive(page, motifs[langue][cause === "conflit" ? "surface" : "echec"]);
        const demandeRelance = page.waitForRequest(estLectureSelection);
        if (cause === "conflit") {
          await page.locator("[data-gd-source-retirer]").click();
          // G5-001 : la relecture est dite en cours ; l'avis « relue » n'arrive qu'avec la réponse.
          await page.locator("[data-gd-source-retenues-relecture-en-cours]").waitFor({ state: "visible" });
          assert.equal(await page.locator("[data-gd-source-retenues-avis]").count(), 0);
        } else {
          const blocRetenues = page.locator('[data-gd-source-bloc="retenues"]');
          await blocRetenues.getByRole("button", { name: motifs[langue].reessayer, exact: true }).click();
        }
        await demandeRelance;
        try {
          await verifierMotive(page, motifs[langue].attente);
        } catch (erreur) {
          // Collecter les deux témoins dans les deux langues, y compris sur le code de référence.
          echecsRelance.push(new Error(`${langue} ${largeur} px, relecture après ${cause}`, { cause: erreur }));
        }
        const reponseRelance = page.waitForResponse((r) => estLectureSelection(r.request()));
        relanceSelection.reponse.resolve();
        assert.equal((await reponseRelance).status(), 200);
        assert.equal(relanceSelection.nombre, 2, `Relecture effectivement lancée après ${cause}`);
        await verifierMotive(page, motifs[langue].vide);
      }
      assert.deepEqual(ecritures, [{ revision: 7, selection: [] }, { revision: 11, selection: [] }]);
      assert.deepEqual(erreurs, []);
      if (echecsRelance.length === echecsAvant) {
        console.log(`SRC-4d ${langue} ${largeur} px : motif visible, ancienne lecture ignorée, relances signalées`);
      }
    } finally {
      retard?.resolve();
      relanceSelection?.reponse.resolve();
      await contexte.close();
    }
  }
} finally {
  await navigateur.close();
}
if (echecsRelance.length) {
  throw new AggregateError(echecsRelance, "Motif incorrect pendant une relecture de la sélection");
}
