// E40 : droits et dates. Écrans réels, données synthétiques, aucun appel hors de la page. FR/EN à 1 280 et 390 px.
// X-145, GWS-488 : rappel avant l'échéance de la revue des prix ; G7-016 : quota et attente communs dits à l'écran ;
// F5-023 : avis de poste partagé avant de conserver la clé ; X-271 : échec de lecture visible, archiver sans la saisie.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";

const ici = dirname(fileURLToPath(import.meta.url));
const sortie = resolve(process.env.OUT || "atelier-captures/geodata-droits-dates");
await mkdir(sortie, { recursive: true });
const bundle = await build({
  entryPoints: [join(ici, "geodata-droits-dates-hote.tsx")], outdir: sortie, bundle: true, write: false,
  platform: "browser", format: "iife", jsx: "automatic", loader: { ".md": "text", ".svg": "dataurl", ".woff2": "dataurl", ".png": "dataurl", ".wasm": "dataurl" },
  define: { "process.env.NODE_ENV": '"production"', "import.meta.env": "{}", "import.meta.url": '"https://isolated.invalid/"' },
});
const ressource = (suffixe) => bundle.outputFiles.find((f) => f.path.endsWith(suffixe)).text;
const base = "https://isolated.invalid/", api = base + "geodata/api/";
const T = {
  fr: { rappel: "Droits à revoir avant le 31.01.2027.", erreur: "Gabarits illisibles :", minuit: "remis à zéro à minuit, heure suisse", commun: "communs à tous les comptes", avis: "Poste partagé : ne cochez pas.", saisie: "Saisie non enregistrée." },
  en: { rappel: "Rights to be reviewed before 31.01.2027.", erreur: "Templates unreadable:", minuit: "reset at midnight, Swiss time", commun: "shared by all accounts", avis: "Shared computer: do not tick.", saisie: "Changes not saved." },
};
const gabarit = { id: "g1", nom: "Témoin", description: "", etat: "actif", revision: 3, coteDefautM: 500, coteMaxM: 1000,
  couches: [{ propriete: "highway", geometrie: "ligne", plafond: 100 }] };
const source = (x) => ({ cle: "temoin", titre: "Source témoin", couche: "annonces", produit: "agregat-publie", statut: "active", editeur: "Éditeur témoin", url: null,
  licence: "Licence témoin", motif: null, prochaineAction: null, derivee: false, ficheGeodata: null, revueLe: "2026-10-31", revueAvant: "2027-01-31", ...x });
const lecture = { couche: "voirie", coucheId: "osm-voirie", bloc: [1.5, 2.49, 1.53, 2.52], sitePriveActif: false, fournisseurConfigure: true,
  mailles: [{ maille: "-733_3370", etat: "lue", motif: null, cache: false, baseOsm: "2026-12-22T03:00:00Z", lueLe: "2026-12-22T04:00:00Z", nbObjets: 0, ecartes: 0, perimee: false }],
  fournisseur: { etat: "configure", motif: null }, budget: { faites: 12, parJour: 50 }, attribution: null, liens: null,
  fiche: { etat: "valide", cle: "temoin", empreinte: "a".repeat(64), mention: "Contenu témoin", motif: null }, objets: { type: "FeatureCollection", features: [] } };

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true });
try {
  for (const lang of ["fr", "en"]) for (const largeur of [1280, 390]) {
    const m = T[lang], mobile = largeur === 390;
    const contexte = await navigateur.newContext({ viewport: { width: largeur, height: mobile ? 844 : 900 }, deviceScaleFactor: mobile ? 2 : 1,
      isMobile: mobile, hasTouch: mobile, locale: lang === "en" ? "en-US" : "fr-FR", serviceWorkers: "block" });
    const page = await contexte.newPage(), erreurs = [], ecritures = [];
    let panne = false, revision = 3, etat = "actif", revisionB = 1, descriptionB = "", sources = [source()];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await contexte.route("**/*", async (route) => {
      const req = route.request(), url = req.url();
      if (url === base) return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0}#app>.geodata-page{height:100dvh}</style></head><body><div id="app"></div></body></html>` });
      const chemin = url.startsWith(api) ? url.slice(api.length) : null;
      if (chemin === "contexte/gabarits") return panne ? route.fulfill({ status: 503, json: { error: "indisponible", message: "Service témoin arrêté." } })
        : route.fulfill({ json: { gabarits: [{ ...gabarit, revision, etat }, { ...gabarit, id: "g2", nom: "Autre témoin", description: descriptionB, revision: revisionB }], administrateur: true, utilisations: {} } });
      if (chemin === "contexte/gabarits/g1" && req.method() === "PUT") { ecritures.push(req.postDataJSON()); etat = "archive"; revision++; return route.fulfill({ json: { ...gabarit, etat, revision } }); }
      if (chemin === "contexte/gabarits/g2" && req.method() === "PUT") { ecritures.push(req.postDataJSON()); revisionB++; descriptionB = req.postDataJSON().description; return route.fulfill({ json: { ...gabarit, id: "g2", nom: "Autre témoin", description: descriptionB, revision: revisionB } }); }
      if (chemin === "prix/sources") return route.fulfill({ json: { sources, dossier: null } });
      if (chemin === "prix/couches") return route.fulfill({ json: { couches: [{ couche: "annonces", etat: "disponible", motifs: [], produits: [] }], capacites: [] } });
      erreurs.push(`Appel inattendu ${req.method()} ${url}`);
      return route.abort();
    });
    const monter = async (ecran, donnees = null, jour = null) => {
      await page.goto(base);
      if (jour) await page.clock.setFixedTime(new Date(jour));
      await page.addStyleTag({ content: ressource(".css") });
      await page.addScriptTag({ content: ressource(".js") });
      await page.evaluate(([e, d]) => window.monter(e, d), [ecran, donnees]);
    };
    const capture = (nom) => page.screenshot({ path: join(sortie, `${nom}-${lang}-${largeur}.png`), animations: "disabled" });
    const lisible = async (cible, nom) => {
      await cible.scrollIntoViewIfNeeded();
      const b = await cible.evaluate((e) => ({ droite: e.getBoundingClientRect().right, coupe: e.scrollWidth - e.clientWidth, taille: parseFloat(getComputedStyle(e).fontSize) }));
      assert.ok(b.droite <= largeur && b.coupe <= 0 && b.taille >= 12, `${nom} coupé ou trop petit : ${JSON.stringify(b)}`);
    };

    // X-271 : premier échec de lecture dit à l'ouverture, avec de quoi recommencer.
    panne = true;
    await monter("gabarits");
    const erreur = page.locator("[data-gabarits-erreur]");
    await erreur.waitFor();
    assert.ok((await erreur.innerText()).startsWith(m.erreur), await erreur.innerText());
    assert.equal(await page.locator("[data-gabarit-nouveau]").count(), 0, "Création proposée sans lecture");
    await lisible(erreur, "Échec de lecture");
    await capture("1-gabarits-echec");
    panne = false;
    await page.locator("[data-gabarits-relire]").click();
    await page.locator("[data-gabarit='g1'] summary").click();
    assert.equal(await erreur.count(), 0);
    // X-271 : « Archiver » attend que la saisie soit enregistrée ou abandonnée, et dit pourquoi.
    const g1 = page.locator("[data-gabarit='g1']"), g2 = page.locator("[data-gabarit='g2']"), archiver = g1.locator("[data-gabarit-archiver]");
    const enCours = g1.locator("[data-gabarit-saisie-en-cours]");
    assert.equal(await archiver.isDisabled(), false);
    await g1.locator("[data-gabarit-nom]").fill("Saisie commencée");
    await enCours.waitFor();
    assert.ok(await archiver.isDisabled(), "Archiver effacerait la saisie en cours");
    assert.equal(await archiver.getAttribute("aria-describedby"), await enCours.getAttribute("id"));
    assert.ok((await enCours.innerText()).startsWith(m.saisie), await enCours.innerText());
    await lisible(enCours, "Raison de l'attente");
    await capture("1b-gabarits-saisie");
    // Enregistrer un autre gabarit, ou en créer un, ne vide pas la saisie commencée ici.
    await g2.locator("summary").click();
    await g2.locator("[data-gabarit-description]").fill("Autre");
    await g2.locator("[data-gabarit-enregistrer]").click();
    await page.locator("[data-gd-gabarits-contexte] > [role='status']").waitFor();
    assert.equal(await g1.locator("[data-gabarit-nom]").inputValue(), "Saisie commencée", "Saisie perdue à l'enregistrement d'un autre gabarit");
    // Le gabarit enregistré montre la valeur rendue par le serveur, sans fausse saisie en cours.
    assert.equal(await g2.locator("[data-gabarit-description]").inputValue(), "Autre", "Ancienne valeur montrée après l'enregistrement");
    assert.equal(await g2.locator("[data-gabarit-saisie-en-cours]").count(), 0);
    assert.equal(await g2.locator("[data-gabarit-archiver]").isDisabled(), false);
    // Revenue à la valeur enregistrée : plus rien à perdre, le geste est rendu.
    await g1.locator("[data-gabarit-nom]").fill("Témoin");
    assert.equal(await enCours.count(), 0);
    ecritures.length = 0;
    await archiver.click();
    await page.waitForFunction(() => document.querySelector("[data-gabarit='g1']").dataset.gabaritEtat === "archive");
    assert.equal(ecritures.length, 1);
    assert.deepEqual([ecritures[0].nom, ecritures[0].coteMaxM, ecritures[0].etat, ecritures[0].revisionAttendue], ["Témoin", 1000, "archive", 3]);

    // X-145, GWS-488 : rien à 22 jours, le rappel à 21 jours, rien pour une source bloquée.
    const rappel = page.locator("[data-gd-prix-rappel-revue]"), pret = page.locator("[data-gd-prix-panneau='pret']");
    await monter("prix", null, "2027-01-09T12:00:00+01:00");
    await pret.waitFor();
    assert.equal(await rappel.count(), 0, "Rappel trop tôt");
    await monter("prix", null, "2027-01-10T00:30:00+01:00");
    await pret.waitFor();
    assert.equal(await rappel.count(), 1);
    assert.ok((await rappel.innerText()).trim().startsWith(m.rappel), await rappel.innerText());
    await lisible(rappel, "Rappel de revue");
    await capture("2-prix-rappel");
    sources = [source({ statut: "bloquee" })];
    await monter("prix", null, "2027-01-20T12:00:00+01:00");
    await pret.waitFor();
    assert.equal(await rappel.count(), 0, "Rappel pour une source bloquée");

    // G7-016 : quota à l'heure suisse et comportement commun, dans la fiche de la couche.
    await monter("osm", { active: true, lecture, chargement: false, erreur: null });
    const fiche = page.locator("[data-gd-osm-detail-ouvert]");
    await fiche.waitFor();
    for (const t of [m.minuit, m.commun]) assert.ok((await fiche.innerText()).includes(t), `Absent de la fiche : ${t}`);
    await lisible(page.locator("[data-gd-osm-partage]"), "Comportement commun");
    await capture("3-osm-commun");

    // F5-023 : l'avis se lit avec la case, avant de conserver la clé.
    for (const [ecran, n] of [["parametres", 4], ["parcours", 5]]) {
      await monter(ecran);
      const avis = page.locator("[data-cle-poste-partage]"), coche = page.locator("input[type='checkbox']");
      await avis.waitFor();
      assert.ok((await avis.innerText()).trim().startsWith(m.avis), await avis.innerText());
      assert.equal(await coche.getAttribute("aria-describedby"), await avis.getAttribute("id"));
      assert.equal(await coche.isChecked(), false);
      await lisible(avis, "Avis de poste partagé");
      const ecart = await page.evaluate(() => document.querySelector("[data-cle-poste-partage]").getBoundingClientRect().top - document.querySelector("input[type='checkbox']").getBoundingClientRect().bottom);
      assert.ok(ecart >= 0 && ecart < 40, `Avis à ${ecart} px de la case`);
      await capture(`${n}-cle-${ecran}`);
    }
    assert.deepEqual(erreurs, []);
    console.log(`✓ droits et dates ${lang} ${largeur} px`);
    await contexte.close();
  }
} finally { await navigateur.close(); }
