// SRC-4c : panneau Source réel et graphes natifs, réponses GeoData synthétiques réservées à la recette.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";
import { demandeDesReliefs } from "./lib-lecture-position.mjs";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sortie = resolve(process.env.OUT || "atelier-captures/geodata-source-modes");
await mkdir(sortie, { recursive: true });
// Même zone synthétique que la recette des calques GDE.
const zoneEtude = { id: "t03", revision: 1, nature: "zone", nom: "T03", provenance: "dessin",
  geometrie: { type: "Polygon", coordinates: [[[0, 0], [0, 0.01], [0.01, 0.01], [0, 0]]] } };
const hote = `
  import { createRoot } from "react-dom/client";
  import { demarrerTraductionDom } from "./src/lib/i18n/dom";
  import { Traducteur } from "./src/lib/i18n/traduire";
  import en from "./src/lib/i18n/en.json";
  import { SourcePanel } from "./src/modules/geodata/panneaux/SourcePanel";
  import { ModeTableau } from "./src/modules/geodata/panneaux/source/ModeTableau";
  import "./src/style.css";
  import "./src/modules/geodata/geodata.css";
  const scenario = new URL(location.href).searchParams;
  const serie = scenario.get("mode") === "serie";
  if (document.documentElement.lang === "en") demarrerTraductionDom(new Traducteur(en));
  const racine = createRoot(document.getElementById("app"));
  if (scenario.has("tableau-zone")) {
    const reference = { coucheId: "c-2024", versionId: "v-2024" };
    const couche = {
      id: reference.coucheId, typeGeometrie: "polygone",
      version: { id: reference.versionId, etat: "publiee", droits: { consultation: "autorise" } },
    };
    racine.render(<ModeTableau retenues={[reference]} couchesRelues={[couche]} couplesRetires={new Set()}
      zone={{ id: "zone-absente", nom: "Zone témoin" }}
      onIndisponible={() => document.body.dataset.gdSourceRetrait = "signale"} />);
  } else racine.render(
    <main className="geodata-page" data-gd-onglet-actif="source">
      <div className="gd-corps">
        <div className="gd-carte" aria-hidden="true"></div>
        <SourcePanel zoneEtude={scenario.has("spatial") ? ${JSON.stringify(zoneEtude)} : null} couches={[]} erreurCatalogue={null} territoire="Territoire témoin"
          zone={{ pays: "MA", code: serie ? "001" : null, rang: serie ? 2 : null }}
          carteDisponible onEmprises={() => {}} onRechargerCatalogue={() => {}} onCentrer={() => {}} />
      </div>
    </main>,
  );
`;
const bundle = await build({
  stdin: { contents: hote, loader: "tsx", resolveDir: web },
  outdir: sortie, bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic",
  loader: { ".md": "text", ".svg": "dataurl" }, define: { "process.env.NODE_ENV": '"production"' },
});
const ressource = (suffixe) => bundle.outputFiles.find((f) => f.path.endsWith(suffixe)).text;

const droits = { consultation: "autorise", calcul: "autorise", tuiles: "autorise" };
const base = "http://127.0.0.1:9417";
const slashApi = "/geodata/api/";
const source = { id: "source-test", titre: "Jeu de recette", producteur: "Producteur témoin", theme: "Test",
  couverture: "Territoire fictif", description: "Aucune donnée réelle" };
const registre = { empreinte: "test", domaines: [], familles: [], sousFamilles: [], niveauxPreuve: [], sources: [], total: 0 };
const regroupements = { registreRevision: "test", revision: "test", chargeLe: "" };
const metier = { statut: null, motif: "matrice_metier_non_disponible" };

function edition(annee, serie) {
  const id = `c-${annee}`;
  const version = { id: `v-${annee}`, libelle: `Version ${annee}`, periode: annee, droits, etat: "publiee",
    transformations: [], attribution: "Données fictives de recette", licence: "Licence de recette", source,
    synthetique: !serie || annee === "2019",
    qualification: !serie || annee === "2021"
      ? { etat: "provisoire", decision: "D-GD-54", motif: "Qualification de recette à confirmer." } : undefined };
  const indicateur = { id: `i-${annee}`, titre: serie ? "Part des ménages raccordés" : "Part des ménages équipés",
    description: serie ? "Part des ménages raccordés du territoire de recette" : "Part des ménages équipés du territoire de recette",
    unite: "%", denominateur: "Ménages recensés", periode: annee,
    theme: "Population", famille: "Ménages", modalite: null, milieu: "ensemble", sexe: "ensemble",
    nature: "source", methode: "Publication témoin", total: 4, absentes: 1 };
  const couche = { id, titre: indicateur.titre, version, typeGeometrie: "polygone", niveau: "ADM2",
    niveauAdministratif: { pays: "MA", code: "ADM2", rang: 2 }, indicateurs: [indicateur], proprietesExposees: [], emprise: null,
    raster: null, styleDefaut: { mode: "simple", couleur: "#1a6b70" } };
  const reference = { type: "couche", coucheId: id, versionId: version.id };
  const retenue = { cle: JSON.stringify(["couche", id, version.id]), reference, etat: "consultable", motif: null, motifRetrait: null,
    titre: couche.titre, fournisseur: source.producteur, version: version.libelle, territoire: source.couverture, periode: annee,
    droits, limites: null };
  return { couche, retenue, indicateur };
}

function donneesMode(mode, choixDiagramme) {
  const serie = mode === "serie";
  const annees = choixDiagramme ? ["2023", "2024", "2018", "2021", "2019"]
    : serie ? ["2024", "2018", "2021", "2019", "2023"] : ["2024"];
  const editions = annees.map((a) => edition(a, serie));
  const basique = {
    "registre-sources": { registre },
    "registre/natures": { regroupements, natures: [] },
    "registre/metier": { regroupements, metier, domaines: [] },
    "registre/referentiels": { regroupements, referentiels: [] },
    "registre/selection": { regroupements, metier, references: [], pairesRecouvrement: 0, territoireFiltre: null },
    "registre/projections": { regroupements, metier: { ...metier, domaines: [] }, natures: [], references: [] },
    "source/retenues": { revision: 1, retenues: editions.map((e) => e.retenue) },
    disponibilite: {
      matrice: { territoire: { pays: "MA", nom: "Territoire témoin", code: serie ? "001" : null, rang: serie ? 2 : null },
        domaines: [], totaux: { publie: 0, verifie: 0 } },
      emprises: null, correspondances: null,
    },
  };
  return { basique, editions, serie };
}

// Comme T03, vérifier le fond SVG du vrai dialogue sans charger de tuiles.
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true, args: ["--disable-webgl"] });
const rapport = { chromium: navigateur.version(), captures: [] };
const temoinsRetrait = ["apres-lecture", "reponse-tardive"];
const retraitsEnChangeantDeMode = [
  { refusTableau: 404, quitterTableau: "serie", retrait: "apres-lecture" },
  { refusTableau: 200, quitterTableau: "diagramme", retrait: "apres-lecture" },
  { refusTableau: 404, quitterTableau: "carte", retrait: "apres-lecture" },
  { refusTableau: 200, quitterTableau: "carte", retrait: "reponse-tardive" },
];
const retraitsParLecture = ["nom", "code", "code-tardif", "zone"].map((refusLignes) => ({ refusLignes }));
const cas = [
  { lang: "fr", largeur: 1280, mode: "diagramme", incomplet: true },
  { lang: "en", largeur: 390, mode: "diagramme", incomplet: true },
  ...["fr", "en"].flatMap(lang => [1280, 390].map(largeur => ({ lang, largeur, mode: "diagramme", pyramide: true }))),
  ...["vide", "refuse", "404"].flatMap((refusFiche) => temoinsRetrait.flatMap((retrait) => [
    { lang: "fr", largeur: 1280, mode: "serie", refusFiche, retrait },
    { lang: "en", largeur: 390, mode: "serie", refusFiche, retrait },
  ])),
  { lang: "fr", largeur: 1280, mode: "serie", choixDiagramme: true },
  { lang: "en", largeur: 390, mode: "serie", choixDiagramme: true },
  ...[...retraitsEnChangeantDeMode, ...retraitsParLecture].map((cas) => ({ lang: "fr", largeur: 1280, mode: "serie", ...cas, r3: true })),
  ...[404, 200].flatMap((refusTableau) => temoinsRetrait.map((retrait) => ({ lang: "fr", largeur: 1280, mode: "serie", retrait, refusTableau }))),
  ...temoinsRetrait.map((retrait) => ({ lang: "fr", largeur: 1280, mode: "serie", retrait })),
  ...["fr", "en"].flatMap((lang) => [1280, 390].flatMap((largeur) =>
    ["diagramme", "serie"].map((mode) => ({ lang, largeur, mode })))),
];
const echecsScenarios = [];
try {
  for (const { lang, largeur, mode, retrait, refusTableau, quitterTableau, refusLignes, r3, choixDiagramme, refusFiche, pyramide, incomplet } of cas) {
    const mobile = largeur === 390;
    const context = await navigateur.newContext({ viewport: { width: largeur, height: mobile ? 844 : 900 },
      deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile, locale: lang === "en" ? "en-US" : "fr-FR", serviceWorkers: "block" });
    const page = await context.newPage();
    const erreurs = [];
    const premiereLecture = Promise.withResolvers();
    const appels = [];
    page.on("pageerror", (erreur) => erreurs.push(erreur.message));
    const { basique, editions, serie } = donneesMode(mode, choixDiagramme);
    if (incomplet) {
      // La retenue reste autorisée. Seule la version du catalogue omet les tuiles.
      const { couche, indicateur } = editions[0];
      couche.version.droits = { ...droits };
      delete couche.version.droits.tuiles;
      couche.version.periode = indicateur.periode = null;
      couche.version.attribution = "";
    }
    if (pyramide) {
      // Même matrice incomplète que ModeDiagramme.test.ts.
      const { couche, indicateur } = editions[0];
      couche.version.droits = { ...droits, tuiles: "refuse" };
      couche.indicateurs = Array.from({ length: 5 }, (_, k) => ["masculin", "feminin"].map(sexe => ({
        ...indicateur, id: sexe + k, famille: "Âges", modalite: (k * 5) + "-" + (k * 5 + 4) + " ans",
        sexe, unite: "personnes", denominateur: null,
      }))).flat().filter(i => i.sexe === "masculin" || i.id === "feminin0");
    }
    let echecCatalogue = false;
    let consultationRefusee = false;
    let versionRetiree = false;
    let retenirFiche2024 = false;
    let tableRetardee = false;
    let reponsesTableauRejouables = !r3 && refusTableau === 404 && retrait === "apres-lecture" ? 2 : 0;
    let premiereLecture2021 = true;
    let rejeterLectureNative = false;
    const refusLectureNative = refusLignes === "code" || refusLignes === "code-tardif";
    let navigations = 0;
    const liberationTable = Promise.withResolvers();
    const liberationMetadonnees = Promise.withResolvers();
    const estMetadonnees2024 = (requete) => new URL(requete.url()).pathname === `${slashApi}couches/c-2024`;
    const estCatalogue2024 = (requete) => {
      const url = new URL(requete.url());
      return url.pathname === `${slashApi}catalogue` && url.searchParams.get("version") === "v-2024";
    };
    const estTable2024 = (requete) => new URL(requete.url()).pathname === `${slashApi}couches/c-2024/table`;
    const estLignes2024 = (requete, tri) => estTable2024(requete) && new URL(requete.url()).searchParams.get("tri") === tri;
    const temoinR3 = quitterTableau
      ? `tableau-${refusTableau}-vers-${quitterTableau}-${retrait}`
      : `lignes-404-${refusLignes}`;
    const temoinFiche = `fiche-quittee-${refusFiche}-${retrait}-${lang}-${largeur}`;
    await context.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== base || (req.method() !== "GET" && !demandeDesReliefs(req))) {
        erreurs.push(`Requête inattendue ${req.method()} ${url.pathname}`);
        return route.abort();
      }
      if (url.pathname === "/geodata/source" && req.isNavigationRequest()) {
        navigations++;
        return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
          <meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0}#app>main{height:100dvh}</style>
          </head><body><div id="app"></div></body></html>` });
      }
      const chemin = url.pathname.slice(slashApi.length);
      appels.push(chemin + url.search);
      if (choixDiagramme || incomplet) {
        if (chemin === "diagrammes/fond") return route.fulfill({ json: {
          zone: { id: zoneEtude.id, revision: zoneEtude.revision }, vue: [0, 0, 0.01, 0.01],
          calques: [{ coucheId: "c-2024", versionId: "v-2024", etat: "dessine",
            objets: [{ code: "001", geometrie: zoneEtude.geometrie }] }],
        } });
        if (chemin === "zones") return route.fulfill({ json: { zones: [zoneEtude] } });
        if (chemin === "diagrammes") return route.fulfill({ json: { revisions: [] } });
        if (chemin === "couches/c-2024") return route.fulfill({ json: editions.find(e => e.couche.id === "c-2024").couche });
        if (chemin === "indicateurs/i-2023/valeurs") {
          await premiereLecture.promise;
          return route.fulfill({ json: { valeurs: [] } });
        }
        if (chemin === "indicateurs/i-2024/valeurs") return route.fulfill({ json: {
          valeurs: [55, 0, 10, 20, 60].map((valeur, i) => ({ code: String(i + 1).padStart(3, "0"), valeur, motifAbsence: null })),
        } });
      }
      if (chemin === "source/retenues" && consultationRefusee) {
        const retenues = basique[chemin].retenues.map((r) => r.reference.versionId === "v-2021"
          ? { ...r, etat: "indisponible", motif: "consultation_refusee", droits: { ...droits, consultation: "refuse" } } : r);
        return route.fulfill({ json: { revision: 2, retenues } });
      }
      if (chemin === "catalogue") {
        const version = url.searchParams.get("version");
        if (echecCatalogue && version === "v-2021") return route.fulfill({ status: 503, json: {} });
        if (versionRetiree && version === "v-2024") return route.fulfill({ json: { couches: [], suivant: null } });
        const edition = editions.find((e) => e.couche.version.id === version);
        if (retenirFiche2024 && version === "v-2024") {
          retenirFiche2024 = false;
          await liberationMetadonnees.promise;
          if (refusFiche === "404") return route.fulfill({ status: 404, json: {} });
          const couche = edition.couche;
          return route.fulfill({ json: { couches: refusFiche === "vide" ? [] : [
            { ...couche, version: { ...couche.version, droits: { ...droits, consultation: "refuse" } } },
          ], suivant: null } });
        }
        return route.fulfill({ json: { couches: edition ? [edition.couche] : [] } });
      }
      if (chemin === "couches/c-2024" && (refusTableau || refusLignes)) {
        const couche = editions.find((e) => e.couche.id === "c-2024").couche;
        if (refusLignes) return route.fulfill({ json: couche });
        if (quitterTableau) await liberationMetadonnees.promise;
        if (reponsesTableauRejouables === 2) {
          reponsesTableauRejouables--;
          return route.fulfill({ status: 503, json: {} });
        }
        if (reponsesTableauRejouables === 1) {
          reponsesTableauRejouables--;
          return route.fulfill({ json: { ...couche, version: { ...couche.version, id: "v-decalee", droits: { ...droits, consultation: "refuse" } } } });
        }
        if (refusTableau === 404) return route.fulfill({ status: 404, json: {} });
        return route.fulfill({ json: { ...couche, version: { ...couche.version, droits: { ...droits, consultation: "refuse" } } } });
      }
      if (chemin.startsWith("couches/") && chemin.endsWith("/table")) {
        const e = editions.find((x) => chemin === `couches/${x.couche.id}/table`);
        if (!e) { erreurs.push(chemin); return route.fulfill({ status: 404, body: "" }); }
        const tri = url.searchParams.get("tri");
        if (serie && tri === "code") assert.equal(url.searchParams.get("valeur"), "001");
        if (refusLectureNative && chemin === "couches/c-2021/table" && tri === "code" && premiereLecture2021) {
          premiereLecture2021 = false;
          return route.fulfill({ status: 503, json: {} });
        }
        if (refusLignes && estTable2024(req)) {
          const zone = url.searchParams.get("zone");
          if ((tri === "nom" && refusLignes === "nom" && zone === null)
            || (tri === "code" && rejeterLectureNative && zone === null)
            || (tri === "nom" && refusLignes === "zone" && zone === "zone-absente")) {
            return route.fulfill({ status: 404, json: { message: "Indisponible pour cette lecture." } });
          }
          if (refusLignes === "code-tardif" && tri === "nom") await liberationTable.promise;
        }
        if (retrait === "reponse-tardive" && estTable2024(req) && !tableRetardee) {
          tableRetardee = true;
          await liberationTable.promise;
        }
        if (pyramide) {
          const valeurs = Object.fromEntries(e.couche.indicateurs.map(i => [i.id, { valeur: 5, motifAbsence: null }]));
          return route.fulfill({ json: { page: 1, taille: 25, lignes: [{ code: "A", nom: "Zone A", valeurs }], total: 1 } });
        }
        const valeur = { 2018: 0, 2019: 0.001, 2021: null, 2023: 51, 2024: 55 }[e.couche.version.periode];
        const lignes = (serie ? [["001", valeur]] : [["A", 35], ["B", 0], ["C", null], ["D", 48]]).map(([code, v]) => ({
          code, nom: code === "A" ? "Unité" : `Zone ${code}`, niveau: "ADM2", proprietes: {}, geometrieReparee: false,
          valeurs: { [e.indicateur.id]: { valeur: v, motifAbsence: v === null ? "non-publiee" : null } },
        }));
        return route.fulfill({ json: { page: 1, taille: 25, lignes, total: serie ? lignes.length : 26 } });
      }
      if (chemin === "terrain/jeux") return route.fulfill({ json: { jeux: [] } });
      if (Object.hasOwn(basique, chemin)) return route.fulfill({ json: basique[chemin] });
      erreurs.push(`Appel inattendu ${chemin}`);
      return route.fulfill({ status: 404, body: "{}" });
    });

    try {
      await page.goto(`${base}/geodata/source?mode=${mode}${choixDiagramme || pyramide || incomplet ? "&spatial" : ""}${refusLignes === "zone" ? "&tableau-zone" : ""}`);
      await page.addStyleTag({ content: ressource(".css") });
      const lectureRetardee = retrait === "reponse-tardive" ? page.waitForRequest(estTable2024) : null;
      // facultatif : rend « null », et la réponse est contrôlée après coup (relecture de la zone absente)
      const relectureZone = refusLignes === "zone" ? page.waitForResponse((reponse) =>
        estMetadonnees2024(reponse.request()) && appels.some((chemin) => chemin.includes("zone=zone-absente")),
      ).catch(() => null) : null;
      await page.addScriptTag({ content: ressource(".js") });
      const panneau = page.locator("[data-gd-source-panel]");
      const bouton = panneau.locator(`[data-gd-presentation-mode="${mode}"]`);
      if (refusFiche) {
        const retenue = (annee) => panneau.locator("[data-gd-source-retenue-etat]").filter({ hasText: `Version ${annee}` });
        const ouvrirFiche = (annee) => retenue(annee).getByRole("button", { name: /Retrouver la fiche|Find the record/ }).click();
        const serie2024 = panneau.locator('[data-gd-source-serie-version="v-2024"]');
        if (lectureRetardee) {
          await lectureRetardee;
          assert.equal(await bouton.isDisabled(), true);
        } else {
          await bouton.click();
          await serie2024.getByText("55", { exact: true }).waitFor();
        }
        retenirFiche2024 = true;
        const demande2024 = page.waitForRequest(estCatalogue2024);
        await ouvrirFiche(2024);
        await demande2024;
        await ouvrirFiche(2018);
        const fiche2018 = panneau.locator('details[data-gd-couche-publiee="c-2018"][open]');
        await fiche2018.waitFor();
        assert.equal(await retenue(2024).getAttribute("data-gd-source-retenue-etat"), "consultable");

        const demandeTerminee = page.waitForResponse((reponse) => estCatalogue2024(reponse.request()));
        liberationMetadonnees.resolve();
        assert.equal((await demandeTerminee).status(), refusFiche === "404" ? 404 : 200);
        await panneau.locator('[data-gd-source-retenue-etat="indisponible"]').filter({ hasText: "Version 2024" })
          .waitFor({ timeout: 5000 });
        if (lectureRetardee) {
          const reception = page.waitForResponse((reponse) => estTable2024(reponse.request()));
          liberationTable.resolve();
          const reponse = await reception;
          assert.equal(reponse.status(), 200);
          assert.equal(await reponse.finished(), null);
        }
        assert.equal(await fiche2018.count(), 1, "La fiche choisie après 2024 reste ouverte");
        assert.equal(await retenue(2018).getAttribute("data-gd-source-retenue-etat"), "consultable");
        assert.equal(await bouton.isDisabled(), true);
        assert.equal(await serie2024.count(), 0);
        const diagramme = panneau.locator("[data-gd-source-diagramme]");
        await panneau.locator('[data-gd-presentation-mode="diagramme"]').click();
        await diagramme.waitFor();
        assert.equal(await diagramme.locator("option").filter({ hasText: "Version 2024" }).count(), 0);
        assert.equal(await diagramme.locator("option").filter({ hasText: "Version 2018" }).count(), 1);
        assert.equal(await diagramme.locator("svg title").filter({ hasText: /55/ }).count(), 0);
        assert.equal(await fiche2018.count(), 1);
        assert.equal(navigations, 1);
        assert.deepEqual(erreurs, []);
        rapport[temoinFiche] = "2024 devient indisponible en Série et Diagramme. La fiche 2018 reste ouverte.";
        console.log(`OK Retrait Source ${temoinFiche}`);
        continue;
      }
      if (choixDiagramme) {
        const boutonDiagramme = panneau.locator('[data-gd-presentation-mode="diagramme"]');
        const diagramme = panneau.locator("[data-gd-source-diagramme]");
        const choix = diagramme.getByRole("combobox");
        const lecture2023 = page.waitForRequest("**/indicateurs/i-2023/valeurs", { timeout: 5000 });
        await boutonDiagramme.click();
        await choix.waitFor();
        await lecture2023;
        assert.match(await choix.locator("option:checked").textContent(), /Version 2023/);
        const choix2024 = await choix.selectOption({ label: "Part des ménages raccordés (Version 2024)" });
        await diagramme.locator("svg title").filter({ hasText: /55/ }).waitFor({ state: "attached" });

        const entree = diagramme.locator("[data-gd-diagramme]");
        await entree.waitFor({ timeout: 5000 });
        assert.equal(await diagramme.locator('button[aria-haspopup="dialog"]').count(), 1);
        assert.equal(await diagramme.locator('[data-gd-graphique="barres-horizontales"]').count(), 1);
        assert.equal(await diagramme.locator("svg[role=img]").count(), 1);
        const tardive = page.waitForResponse("**/indicateurs/i-2023/valeurs");
        premiereLecture.resolve();
        await (await tardive).finished();
        await entree.click();
        const editeur = page.locator("dialog.gd-diagramme");
        await editeur.locator('[data-gd-reglage="carte"]').waitFor({ timeout: 5000 });
        assert.equal(await editeur.locator('[data-gd-reglage="carte"]').count(), 1);
        await editeur.locator('option[value="i-2024"]:checked').waitFor({ state: "attached", timeout: 5000 });
        assert.equal(await editeur.locator('option[value="i-2024"]:checked').count(), 1);
        assert.ok(appels.includes("zones") && appels.includes("couches/c-2024"));
        assert.ok(appels.filter(p => p === "indicateurs/i-2024/valeurs").length >= 2);
        await editeur.locator('svg[data-gd-fond="svg"] g[data-gd-calque="c-2024"] path').first().waitFor({ timeout: 5000 });
        const fonds = appels.filter(p => p.startsWith("diagrammes/fond?"));
        assert.equal(fonds.length, 1);
        assert.deepEqual(Object.fromEntries(new URLSearchParams(fonds[0].split("?")[1])),
          { zone: zoneEtude.id, revision: String(zoneEtude.revision), couches: "c-2024:v-2024" });
        await page.keyboard.press("Escape");
        await editeur.waitFor({ state: "detached", timeout: 5000 });
        await page.waitForFunction(() => document.activeElement?.matches("[data-gd-source-spatial] [data-gd-diagramme]"), null, { timeout: 3000 });

        await bouton.click();
        await panneau.locator('[data-gd-source-serie-version="v-2024"]').getByText("55", { exact: true }).waitFor();
        assert.equal(await diagramme.count(), 0);

        await boutonDiagramme.click();
        await choix.waitFor();
        assert.equal(await choix.inputValue(), choix2024[0], "La version 2024 doit rester choisie au retour dans Diagramme");
        await diagramme.locator("svg title").filter({ hasText: /55/ }).waitFor({ state: "attached" });
        assert.equal(navigations, 1);
        assert.deepEqual(erreurs, []);
        rapport.choixDiagramme = "Version 2024 et valeur 55 retrouvées dans Diagramme après Série, à territoire et retenues identiques.";
        console.log("OK Source choix du Diagramme après Série et accès GDE", lang, largeur);
        continue;
      }
      if (r3) {
        if (refusLignes === "zone") {
          const table = page.locator('[data-gd-table="c-2024"]');
          await table.getByRole("alert").getByText("Indisponible pour cette lecture.").waitFor({ timeout: 3000 });
          const confirmation = await relectureZone;
          assert.ok(confirmation, `Confirmer la métadonnée après le 404 zoné : ${appels.join(", ")}`);
          assert.equal(confirmation.status(), 200);
          assert.equal(await confirmation.finished(), null);
          await page.evaluate(() => new Promise((resoudre) => requestAnimationFrame(() => requestAnimationFrame(resoudre))));
          assert.equal(await page.locator("body").getAttribute("data-gd-source-retrait"), null);
          assert.equal(appels.filter((chemin) => chemin === "couches/c-2024").length, 2, "Confirmer la métadonnée après le 404 zoné");
          assert.deepEqual(erreurs, []);
          assert.equal(navigations, 1);
          rapport[temoinR3] = "404 zoné, métadonnée du couple relue et autorisée, aucun retrait signalé.";
          console.log(`OK Retrait Source ${temoinR3}`);
          continue;
        }

        const modeBouton = (nom) => panneau.locator(`[data-gd-presentation-mode="${nom}"]`);
        const choisirTableau = () => panneau.getByRole("combobox", { name: "Choisir une donnée retenue" });
        const resultatSerie = panneau.locator("[data-gd-source-serie]");
        const resultatDiagramme = panneau.locator("[data-gd-source-diagramme]");
        const retenue = panneau.locator("[data-gd-source-retenue-etat]").filter({ hasText: "Version 2024" });
        const ouvrirTableau2024 = async () => {
          await modeBouton("tableau").click();
          await choisirTableau().selectOption(JSON.stringify(["c-2024", "v-2024"]));
        };
        const table2024 = panneau.locator('[data-gd-table="c-2024"]');
        const ouvrirSerieLue = async () => {
          await bouton.click();
          await resultatSerie.locator('[data-gd-source-serie-version="v-2024"]').getByText("55", { exact: true }).waitFor();
        };

        if (quitterTableau) {
          if (lectureRetardee) await lectureRetardee;
          else await ouvrirSerieLue();
          const verification = page.waitForRequest(estMetadonnees2024);
          await ouvrirTableau2024();
          await verification;
          await modeBouton(quitterTableau).click();
          assert.equal(await modeBouton(quitterTableau).getAttribute("aria-pressed"), "true");
          assert.equal(await choisirTableau().count(), 0, "Tableau est démonté avant la réponse");
          if (quitterTableau === "serie") {
            await resultatSerie.locator('[data-gd-source-serie-version="v-2024"]').getByText("55", { exact: true }).waitFor();
          }
          if (quitterTableau === "diagramme") {
            await resultatDiagramme.locator("select").selectOption({ label: "Part des ménages raccordés (Version 2024)" });
            await resultatDiagramme.locator("svg title").filter({ hasText: /55/ }).waitFor({ state: "attached" });
          }
          assert.equal(await retenue.getAttribute("data-gd-source-retenue-etat"), "consultable");
          const reponse = page.waitForResponse((reponse) => estMetadonnees2024(reponse.request()));
          liberationMetadonnees.resolve();
          assert.equal((await reponse).status(), refusTableau);
        } else if (refusLignes === "nom") {
          await ouvrirSerieLue();
          const reponse = page.waitForResponse((reponse) => estLignes2024(reponse.request(), "nom"));
          await ouvrirTableau2024();
          assert.equal((await reponse).status(), 404);
        } else {
          const relire = panneau.getByRole("alert").filter({ hasText: "Certaines valeurs retenues ne peuvent pas être relues." })
            .getByRole("button", { name: "Relire", exact: true });
          await relire.waitFor();
          const lectureTableau = refusLignes === "code-tardif" ? page.waitForRequest((requete) => estLignes2024(requete, "nom")) : null;
          await ouvrirTableau2024();
          if (lectureTableau) await lectureTableau;
          else await table2024.getByText("55", { exact: true }).waitFor();
          const reponse = page.waitForResponse((reponse) => estLignes2024(reponse.request(), "code"));
          rejeterLectureNative = true;
          await relire.click();
          assert.equal((await reponse).status(), 404);
        }

        await panneau.locator('[data-gd-source-retenue-etat="indisponible"]').filter({ hasText: "Version 2024" })
          .waitFor({ timeout: 3000 });
        assert.equal(await retenue.locator("dl div").filter({ hasText: "Droits par usage" }).locator("dd").textContent(), "non évaluée");
        if (lectureRetardee) {
          const reception = page.waitForResponse((reponse) => estTable2024(reponse.request()));
          liberationTable.resolve();
          await (await reception).finished();
        }
        if (refusLignes === "code-tardif") {
          const reception = page.waitForResponse((reponse) => estLignes2024(reponse.request(), "nom"));
          liberationTable.resolve();
          const reponse = await reception;
          assert.equal(reponse.status(), 200);
          assert.equal(await reponse.finished(), null);
        }
        assert.equal(await bouton.isDisabled(), true);
        assert.equal(await resultatSerie.count(), 0);
        await table2024.waitFor({ state: "detached" });
        if (await modeBouton("diagramme").getAttribute("aria-pressed") !== "true") await modeBouton("diagramme").click();
        await resultatDiagramme.waitFor();
        assert.equal(await resultatDiagramme.locator("option").filter({ hasText: "Version 2024" }).count(), 0);
        assert.equal(await resultatDiagramme.locator("option").filter({ hasText: "Version 2023" }).count(), 1);
        assert.equal(await resultatDiagramme.locator("svg title").filter({ hasText: /55/ }).count(), 0);
        await modeBouton("tableau").click();
        assert.equal(await choisirTableau().locator("option").filter({ hasText: "Version 2024" }).count(), 0);
        assert.equal(await choisirTableau().locator("option").filter({ hasText: "Version 2023" }).count(), 1);
        assert.equal(navigations, 1);
        assert.deepEqual(erreurs, []);
        rapport[temoinR3] = "Retrait signalé au bloc 3 et propagé à Tableau, Diagramme et Série, sans rechargement.";
        console.log(`OK Retrait Source ${temoinR3}`);
        continue;
      }
      if (retrait) {
        const resultatSerie = panneau.locator("[data-gd-source-serie]");
        const resultatDiagramme = panneau.locator("[data-gd-source-diagramme]");
        const boutonDiagramme = panneau.locator('[data-gd-presentation-mode="diagramme"]');
        if (lectureRetardee) {
          await lectureRetardee;
          assert.equal(await bouton.isDisabled(), true, "La table 2024 est encore attendue");
        } else {
          await bouton.click();
          await resultatSerie.locator('[data-gd-source-serie-version="v-2024"]').getByText("55", { exact: true }).waitFor();
        }
        const appelsAvantRetrait = appels.length;
        const retenue = panneau.locator("[data-gd-source-retenue-etat]").filter({ hasText: "Version 2024" });
        const boutonTableau = panneau.locator('[data-gd-presentation-mode="tableau"]');
        const choisirTableau = () => panneau.getByRole("combobox", { name: "Choisir une donnée retenue" });
        if (refusTableau) {
          await boutonTableau.click();
          await choisirTableau().selectOption(JSON.stringify(["c-2024", "v-2024"]));
          if (refusTableau === 404 && !lectureRetardee) {
            const avisTemporaire = panneau.getByRole("alert").filter({ hasText: "La version retenue ne peut pas être vérifiée actuellement." });
            for (const motif of ["HTTP 503", "identité de version décalée"]) {
              await avisTemporaire.waitFor();
              assert.equal(await retenue.getAttribute("data-gd-source-retenue-etat"), "consultable", motif);
              assert.equal(await bouton.isDisabled(), false, motif);
              await avisTemporaire.getByRole("button", { name: "Réessayer" }).click();
            }
          }
          await panneau.getByText("La version retenue n’est plus consultable en tableau.", { exact: true }).waitFor();
        } else {
          versionRetiree = true;
          await retenue.getByRole("button", { name: /Retrouver la fiche/ }).click();
          await panneau.getByText("Version publiée retirée ou inaccessible.", { exact: true }).waitFor();
        }
        const etatAuRetrait = await retenue.getAttribute("data-gd-source-retenue-etat");
        if (lectureRetardee) {
          const reception = page.waitForResponse((reponse) => estTable2024(reponse.request()));
          liberationTable.resolve();
          await (await reception).finished();
        }
        await page.waitForFunction(() => document.querySelector('[data-gd-presentation-mode="diagramme"]')?.disabled === false);
        const serieBloquee = await bouton.isDisabled();
        const serieRetiree = await resultatSerie.count() === 0;
        await boutonDiagramme.click();
        await resultatDiagramme.waitFor();
        const diagramme2024 = await resultatDiagramme.locator("option").filter({ hasText: "Version 2024" }).count();
        const autresDiagrammes = await resultatDiagramme.locator("option").filter({ hasText: "Version 2023" }).count();
        await boutonTableau.click();
        assert.deepEqual({
          serieBloquee, serieRetiree, etatAuRetrait,
          diagramme2024, autresDiagrammes,
          etatRetenue: await retenue.getAttribute("data-gd-source-retenue-etat"),
          tableau2024: await choisirTableau().locator("option").filter({ hasText: "Version 2024" }).count(),
          metadonnees2024: appels.slice(appelsAvantRetrait).filter((x) => x === "couches/c-2024").length,
          nouvellesTables2024: appels.slice(appelsAvantRetrait).filter((x) => x.startsWith("couches/c-2024/table")).length,
          navigations,
          erreurs,
        }, { serieBloquee: true, serieRetiree: true, etatAuRetrait: "indisponible", diagramme2024: 0, autresDiagrammes: 1, etatRetenue: "indisponible",
          tableau2024: 0, metadonnees2024: refusTableau ? (refusTableau === 404 && !lectureRetardee ? 3 : 1) : 0,
          nouvellesTables2024: 0, navigations: 1, erreurs: [] });
        const temoin = refusTableau ? `tableau-${refusTableau}-${retrait}` : retrait;
        rapport[temoin] = "Série bloquée, version retirée du Diagramme et du Tableau, et retenue indisponible sans recharger la page.";
        console.log(`OK Retrait Source ${temoin}`);
        continue;
      }
      await page.waitForFunction((m) => document.querySelector(`[data-gd-presentation-mode="${m}"]`)?.disabled === false, mode);
      assert.equal(await panneau.locator("[data-gd-presentation-mode]").count(), 6);
      await bouton.click();
      assert.equal(await bouton.getAttribute("aria-pressed"), "true");
      const bloc = panneau.locator(`[data-gd-source-${mode}]`);
      await bloc.waitFor();
      if (incomplet) {
        const spatial = bloc.locator("[data-gd-source-spatial]");
        const absent = lang === "fr" ? "Non évaluée" : "Not evaluated";
        const motif = lang === "fr" ? "Droit d’accès aux tuiles non établi." : "Tile access is unconfirmed.";
        const provenance = bloc.locator("dl dd");
        await spatial.getByRole("button").evaluate(b => b.click());
        assert.deepEqual({
          entrees: await spatial.locator("[data-gd-diagramme]").count(),
          periode: await provenance.nth(2).textContent(),
          attribution: await provenance.last().textContent(),
          indisponible: await spatial.getByRole("button").isDisabled(),
          motif: await spatial.getByRole("status").textContent(),
          dialogues: await page.locator("dialog.gd-diagramme").count(),
          lectures: appels.filter(p => /^(zones|indicateurs|diagrammes)/.test(p)),
        }, { entrees: 0, periode: absent, attribution: absent, indisponible: true, motif, dialogues: 0, lectures: [] });
        assert.equal(await bloc.locator("tbody td").nth(1).textContent(), "0");
        assert.deepEqual(erreurs, []);
        console.log("OK Source provenance et droit tuiles absents", lang, largeur);
        continue;
      }
      if (pyramide) {
        const absent = lang === "en" ? "Not evaluated" : "Non évaluée";
        const graphique = bloc.locator('[data-gd-graphique="pyramide"]');
        await graphique.waitFor({ timeout: 5000 });
        assert.deepEqual(await graphique.locator(".gd-txt-nd").allTextContents(), Array(4).fill(absent));
        assert.equal(await bloc.locator("td").filter({ hasText: absent }).count(), 4);
        assert.equal(await bloc.locator("[data-gd-source-spatial] button:disabled").count(), 1);
        assert.match(await bloc.locator("[data-gd-source-spatial]").innerText(), /tuiles est refusé|tiles is denied/);
        assert.equal(await graphique.locator("svg").evaluate(svg => [...svg.querySelectorAll(".gd-txt-nd")].every(t => {
          const boite = t.getBoundingClientRect(), cadre = svg.getBoundingClientRect();
          return boite.left >= cadre.left - 1 && boite.right <= cadre.right + 1;
        })), true);
        assert.ok(!appels.some(p => /^(zones|indicateurs|diagrammes)/.test(p)));
        assert.deepEqual(erreurs, []);
        console.log("OK Source pyramide", lang, largeur);
        continue;
      }
      const profil = panneau.locator('[data-gd-presentation-mode="profil"]');
      assert.equal(await profil.isDisabled(), true);
      const profilMotif = mobile ? panneau.locator(".gd-source-presentation-motifs") : profil;
      await profilMotif.getByText(lang === "en" ? "No published relief." : "Aucun relief publié.", { exact: true }).waitFor();
      await bloc.getByText(lang === "en" ? "Synthetic dataset: demonstration values with no real-world meaning."
        : "Jeu synthétique : valeurs de démonstration, sans portée réelle.", { exact: true }).waitFor();
      assert.equal(await bloc.locator("[data-gd-source-synthetique]").count(), 1);
      const provisoire = bloc.locator(`[data-gd-source-provisoire="${serie ? "v-2021" : "v-2024"}"]`);
      await provisoire.getByText(lang === "en" ? "Provisional, unqualified source: values not to be shared or relied on for a decision."
        : "Source provisoire, non qualifiée : valeurs à ne pas diffuser ni retenir pour une décision.", { exact: true }).waitFor();
      assert.match(await provisoire.locator('[translate="no"]').textContent(), new RegExp(`Version ${serie ? "2021" : "2024"}.*D-GD-54.*Qualification de recette`));
      if (serie) {
        const lignes = bloc.locator("tbody tr");
        assert.deepEqual(await lignes.evaluateAll((rows) => rows.map((r) => r.getAttribute("data-gd-source-serie-version"))),
          ["v-2018", "v-2019", "v-2021", "v-2023", "v-2024"]);
        await lignes.nth(0).getByText("0", { exact: true }).waitFor();
        const tresPetiteValeur = lang === "en" ? "0.001" : "0,001";
        await lignes.nth(1).getByText(tresPetiteValeur, { exact: true }).waitFor();
        assert.ok((await bloc.locator("svg circle title").allTextContents()).some((titre) => /0[,.]001/.test(titre)));
        await lignes.nth(2).getByText(lang === "en" ? "Not evaluated" : "Non évaluée", { exact: true }).waitFor();
        const segments = await bloc.locator('[data-gd-graphique="courbe"] path').getAttribute("d");
        assert.equal((segments.match(/M/g) ?? []).length, 2);
        await bloc.getByText(lang === "en" ? "Values by declared period" : "Valeurs par période déclarée", { exact: true }).waitFor();
        assert.equal(await bloc.locator("[data-gd-source-axe-irregulier]").isVisible(), true);
      } else {
        await bloc.getByText(lang === "en" ? "Denominator" : "Dénominateur", { exact: true }).waitFor();
        assert.equal(await bloc.locator("[data-gd-graphique='barres-horizontales']").count(), 1);
        assert.equal(await bloc.locator("[data-gd-source-spatial] button:disabled").count(), 1);
        assert.equal(await bloc.locator("[data-gd-diagramme]").count(), 0);
        assert.deepEqual(await bloc.locator("tbody td").allTextContents(), ["35", "0", lang === "en" ? "Not evaluated" : "Non évaluée", "48"]);
        assert.equal(await bloc.locator(".gd-txt-nd").count(), 1);
        assert.equal(await bloc.locator(".gd-txt-nd").textContent(), lang === "en" ? "Not evaluated" : "Non évaluée");
        assert.equal(await bloc.locator("td span[title]").getAttribute("title"),
          lang === "en" ? "Value not published by the producer" : "Valeur non publiée par le producteur");
        await bloc.getByText(lang === "en" ? "Features shown 4 of 26" : "Objets affichés 4 sur 26", { exact: true }).waitFor();
        assert.equal(await bloc.locator("svg .gd-txt-libelle").first().textContent(), "Unité");
        assert.match(await bloc.locator("svg rect title").first().textContent(), /^Unité /);
        assert.equal(await panneau.locator('[data-gd-presentation-mode="serie"]').isDisabled(), true);
        const serieMotif = mobile ? panneau.locator(".gd-source-presentation-motifs") : panneau.locator('[data-gd-presentation-mode="serie"]');
        await serieMotif.getByText(lang === "en" ? "Only one date." : "Une seule date.", { exact: true }).waitFor();
      }
      const annotations = await bloc.locator("svg[role=img]").evaluate((svg) => {
        const { a, b } = svg.getScreenCTM();
        const cadre = svg.getBoundingClientRect();
        const textes = [...svg.querySelectorAll(".gd-txt")];
        return {
          taille: Math.min(...textes.map((el) => parseFloat(getComputedStyle(el).fontSize) * Math.hypot(a, b))),
          decoupees: textes.filter((el) => {
            const limites = el.getBoundingClientRect();
            return limites.left < cadre.left - 1 || limites.right > cadre.right + 1
              || limites.top < cadre.top - 1 || limites.bottom > cadre.bottom + 1;
          }).map((el) => el.textContent),
        };
      });
      assert.ok(Number.isFinite(annotations.taille) && annotations.taille >= 11, `Taille des annotations SVG : ${annotations.taille} px`);
      assert.deepEqual(annotations.decoupees, []);
      assert.deepEqual(erreurs, []);
      assert.equal(appels.filter((x) => x.startsWith("catalogue?version=")).length, editions.length);
      const mesures = await panneau.evaluate((el) => ({
        largeur: Math.round(el.getBoundingClientRect().width),
        horizontal: el.scrollWidth - el.clientWidth,
        commandes: [...el.querySelectorAll("[data-gd-presentation-mode]")].map((b) => b.getBoundingClientRect().height),
      }));
      assert.ok(mesures.horizontal <= 1, JSON.stringify(mesures));
      if (mobile) assert.ok(mesures.commandes.every((h) => h >= 44), JSON.stringify(mesures));
      // Le panneau natif défile. Tester l’accès au bas du résultat dans ce panneau avant la capture de détail.
      const dernier = bloc.locator(serie ? "tbody tr:last-child" : ".gd-graphique");
      await dernier.scrollIntoViewIfNeeded();
      const atteintDansLePanneau = await dernier.evaluate((el) => {
        const boite = el.getBoundingClientRect();
        const panneau = el.closest("[data-gd-source-panel]").getBoundingClientRect();
        return boite.bottom <= panneau.bottom + 1 && boite.top >= panneau.top - 1;
      });
      assert.ok(atteintDansLePanneau, "Le bas du résultat est atteignable dans le panneau natif");
      const fichier = `source-${mode}-${lang}-${largeur}.png`;
      // Vue de détail : lever le découpage de la zone défilante pendant la prise de vue.
      await panneau.locator("section.gd-source-presentation").screenshot({
        path: join(sortie, fichier), animations: "disabled",
        style: "[data-gd-source-panel] { overflow: visible !important; } .gd-corps { overflow: visible !important; }",
      });
      rapport.captures.push({ mode, lang, largeur, fichier, mesures, annotations, appels: appels.length, atteintDansLePanneau });
      if (serie && lang === "fr" && !mobile) {
        echecCatalogue = true;
        await page.reload();
        await page.addStyleTag({ content: ressource(".css") });
        await page.addScriptTag({ content: ressource(".js") });
        const avis = panneau.locator("[data-gd-source-retenues-relecture]");
        await avis.waitFor();
        await bouton.getByText("Certaines valeurs retenues ne peuvent pas être relues.", { exact: true }).waitFor();
        assert.equal(await bouton.isDisabled(), true, "Une version en erreur empêche de tracer une série partielle");
        echecCatalogue = false;
        await avis.getByRole("button", { name: "Relire" }).click();
        await page.waitForFunction(() => document.querySelector('[data-gd-presentation-mode="serie"]')?.disabled === false);
        await bouton.click();
        assert.equal(await bloc.locator("tbody tr").count(), 5);
        rapport.relectureIncomplete = "Série indisponible puis rétablie avec les cinq versions.";

        consultationRefusee = true;
        const avantRefus = appels.length;
        await page.reload();
        await page.addStyleTag({ content: ressource(".css") });
        await page.addScriptTag({ content: ressource(".js") });
        await panneau.locator('[data-gd-source-retenue-etat="indisponible"]').waitFor();
        await bouton.getByText("Certaines versions retenues ne sont plus consultables.", { exact: true }).waitFor();
        assert.equal(await bouton.isDisabled(), true);
        assert.equal(await bloc.count(), 0);
        assert.ok(!appels.slice(avantRefus).some((x) => x.includes("v-2021") || x.startsWith("couches/c-2021/")));
        assert.deepEqual(erreurs, []);
        rapport.consultationRefusee = "Version toujours retenue, aucune relecture ni série partielle.";
      }
      console.log(`OK Source ${mode}, ${lang}, ${largeur} px`);
    } catch (erreur) {
      if (!retrait && !r3 && !choixDiagramme) throw erreur;
      const temoin = refusFiche ? temoinFiche : choixDiagramme ? "choix-diagramme" : r3 ? temoinR3
        : refusTableau ? `tableau-${refusTableau}-${retrait}` : retrait;
      echecsScenarios.push(new Error(`Le témoin Source ${temoin} échoue`, { cause: erreur }));
      console.error(`ÉCHEC Source ${temoin}`, erreur);
    } finally {
      liberationTable.resolve();
      liberationMetadonnees.resolve();
      await context.close();
    }
  }
  if (echecsScenarios.length) throw new AggregateError(echecsScenarios, "Échecs des scénarios de continuité Source");
  await writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2));
} finally {
  await navigateur.close();
}
