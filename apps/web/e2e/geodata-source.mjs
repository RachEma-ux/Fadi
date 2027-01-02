#!/usr/bin/env node
// SRC-7 : application compilée et carte natives, services et géographies de recette synthétiques.
import { ouvrirVueSource } from "./lib-geodata-source-vues.mjs";
import assert from "node:assert/strict";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { cameraGeoData, LIRE_CAMERA } from "./lib-camera-geodata.mjs";
import { preparerSourceAxes } from "./lib-geodata-source-axes.mjs";
import { demandeDesReliefs } from "./lib-lecture-position.mjs";

const dist = fileURLToPath(new URL("../dist", import.meta.url));
const sortie = resolve(process.env.OUT || "atelier-captures/geodata-source");
const html = await readFile(join(dist, "index.html"), "utf8");
const origine = "https://application.invalid";
const origineRaster = "https://raster.invalid";
const attribution = "Raster synthétique SRC-7";
const shaSrc4c = process.env.SRC7_SHA_4C || null;
const anglais = {
  "Axes de sélection": "Selection axes",
  "Aucune donnée retenue.": "No data selected.",
  "Rechercher dans cet axe": "Search this axis",
  "Niveau de preuve": "Evidence level",
  "Source documentaire, sans autorisation d’exploitation.": "Documentary source, without operational authorization.",
  "Natures documentaires": "Documentary natures",
  "Les révisions de la sélection divergent. Le registre natif reste consultable.": "Selection revisions do not match. The native register is still available.",
  "Réessayer": "Retry",
  "Blocs non définis": "Blocks not defined",
  "Périmètre urbain": "Urban perimeter",
  "Aucune donnée retenue ne peut être affichée sur la carte.": "None of the selected data can be shown on the map.",
  "Aucune donnée retenue ne dispose d’un tableau consultable.": "None of the selected data has a table available to view.",
  "Le panneau Source ne peut pas encore afficher de diagramme.": "The Source panel cannot display charts yet.",
  "Le panneau Source ne peut pas encore afficher de série temporelle.": "The Source panel cannot display time series yet.",
  "Le panneau Source ne peut pas encore afficher de profil ou de coupe.": "The Source panel cannot display profiles or sections yet.",
  "Aucune donnée retenue consultable pour la 3D.": "No retained data is available for 3D.",
  "Aucune surface numérique qualifiée pour les données retenues.": "No qualified digital surface is available for the retained data.",
  "Aucune donnée retenue consultable.": "No selected data can be viewed.",
  "Aucun relief publié.": "No published relief.",
  "Certaines versions retenues ne sont plus consultables.": "Some selected versions can no longer be viewed.",
};
const racineGeoData = "/geodata/api";

// Même géométrie de démonstration que la recette du contexte Source.
const anneau = [[0.10, 0.10], [0.11, 0.10], [0.11, 0.11], [0.10, 0.11], [0.10, 0.10]];
const site = {
  id: "e0201622-ce7b-4aae-9728-1ebb008aaa11", nom: "Site synthétique SRC-7",
  actif: true, revision: 2, portee: "privee", origine: "kml",
  geometrie: { repere: "geographic", type: "Polygon", coordinates: [anneau] },
  perimetres: [{ echelle: "local", rayonM: 300 }, { echelle: "urbain", rayonM: 1500 },
    { echelle: "territorial", rayonM: null }, { echelle: "regional", rayonM: null }],
  creeLe: "2026-01-01T00:00:00Z", modifieLe: "2026-01-01T00:00:00Z",
};
const unites = [
  { code: "001", nom: "Unité synthétique", emprise: [0.10, 0.10, 0.11, 0.11] },
  { code: "002", nom: "Seconde unité synthétique", emprise: [0.12, 0.12, 0.13, 0.13] },
].map(({ code, nom, emprise }) => {
  const [ouest, sud, est, nord] = emprise;
  return {
    code, nom, rang: 2, emprise, pays: "MA", coucheId: "src7-c-2018", versionId: "src7-v-2018",
    ancetres: [], enfants: 0, attribution: "Découpage synthétique SRC-7",
    contour: { type: "Polygon", coordinates: [[[ouest, sud], [est, sud], [est, nord], [ouest, nord], [ouest, sud]]] },
  };
});
const pays = { code: "MA", nom: "Pays témoin", niveaux: [{ rang: 2, singulier: "Unité", pluriel: "Unités", unites: unites.length }],
  versions: ["src7-v-2018"] };
const tuile = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4+ewxAAU+AqP9WxASAAAAAElFTkSuQmCC", "base64");
const fonds = [
  { id: "neutre", libelle: "Fond neutre", type: "neutre", tuiles: null, attribution: "", export: true, zoomMax: null },
  { id: "temoin", libelle: attribution, type: "raster", tuiles: [origineRaster + "/{z}/{x}/{y}.png"], attribution, export: false, zoomMax: 17 },
];
const reponses = {
  "/auth/me": { id: "src-7", email: "src-7@example.test", displayName: "SRC-7", platformRole: "user", status: "active", emailVerified: true },
  "/notifications": { seenAt: null, items: [] },
  "/projects": [],
  "/geodata/api/espace": { espace: { id: "src-7", type: "personnel", creeLe: site.creeLe }, roles: [], capacites: [], fonds, geocodage: { externe: false, message: "" } },
  "/geodata/api/categories": { categories: [], affectations: {}, modifiable: false },
  "/geodata/api/zones": { zones: [] },
  "/geodata/api/analyses": { analyses: [] },
  "/geodata/api/territoires": { pays: [pays] },
  "/geodata/api/territoires/contours-pays": { pays: [] },
  [`${racineGeoData}/territoires/${pays.code}/decoupage`]: {
    pays: pays.code,
    niveaux: [{ code: "ADM2", rang: 2, singulier: "Unité", pluriel: "Unités", fiche: null, coucheId: null }],
    entites: unites.map(({ code }) => ({ code, parent: null, niveau: "ADM2" })),
  },
  "/geodata/api/registre/projections": { regroupements: null },
};

async function installerBanc(contexte, rapport, fixture) {
  const siteDisponible = Promise.withResolvers();
  let requeteUniteRetenue = null;
  contexte.on("request", (requete) => {
    const url = new URL(requete.url());
    if (url.origin !== origine && /^https?:$/.test(url.protocol)) {
      rapport.sorties.push({ origine: url.origin, chemin: url.pathname, phase: rapport.phase });
    }
    // La demande des reliefs est une lecture en POST : elle n'entre pas au relevé des écritures.
    if (url.pathname.startsWith("/geodata/api/") && !demandeDesReliefs(requete)) {
      rapport.requetes.push({
        methode: requete.method(), chemin: url.pathname, params: Object.fromEntries(url.searchParams),
      });
    }
  });
  await contexte.routeWebSocket("**/*", (ws) => {
    rapport.erreurs.push("WebSocket inattendu " + new URL(ws.url()).origin);
    void ws.close();
  });
  await contexte.route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const methode = req.method();
    const chemin = url.pathname;
    if (methode === "GET" && url.origin === origineRaster && /^\/\d+\/\d+\/\d+\.png$/.test(chemin) && !url.search) {
      return route.fulfill({ contentType: "image/png", body: tuile, headers: { "Access-Control-Allow-Origin": origine } });
    }
    if (url.origin === origine) {
      const mutationRetenues = methode === "PUT" && chemin === "/geodata/api/source/retenues";
      if (methode === "GET" || mutationRetenues) {
        const reponse = await fixture.repondre({
          methode, chemin, params: url.searchParams, corps: mutationRetenues ? req.postDataJSON() : undefined,
        });
        if (reponse) return route.fulfill(reponse);
      }
      if (methode === "GET" || demandeDesReliefs(req)) {
        if (req.isNavigationRequest() && ["/geodata", "/geodata/source"].includes(chemin)) {
          return route.fulfill({ contentType: "text/html; charset=utf-8", body: html });
        }
        if (chemin === "/geodata/api/sites") {
          await siteDisponible.promise;
          return route.fulfill({ json: { sites: [site], garde: { actif: true, motif: "SRC-7 synthétique" } } });
        }
        if (chemin === "/geodata/api/tableau-de-bord") {
          return route.fulfill({ status: 404, json: { error: "not_found", message: "Aucun tableau de bord en base pour ce pays." } });
        }
        if (chemin === `${racineGeoData}/territoires/${pays.code}/unites`) {
          return route.fulfill({ json: { unites: url.searchParams.has("parent") ? [] : unites } });
        }
        const unite = unites.find(({ code }) => chemin === `${racineGeoData}/territoires/${pays.code}/unites/${code}`);
        if (unite) {
          assert.equal(url.searchParams.get("rang"), String(unite.rang));
          if (requeteUniteRetenue?.code === unite.code) {
            const garde = requeteUniteRetenue;
            requeteUniteRetenue = null;
            await garde.reponse.promise;
            return route.fulfill({ json: unite, headers: { "x-src7-unite-tardive": garde.marqueur } });
          }
          return route.fulfill({ json: unite });
        }
        if (chemin === `${racineGeoData}/disponibilite`) {
          const cible = unites.find(({ code }) => code === url.searchParams.get("code")) ?? pays;
          const matrice = { territoire: { pays: pays.code, nom: cible.nom, code: cible === pays ? null : cible.code, rang: cible.rang ?? null },
            domaines: [], totaux: { publie: 0, verifie: 0 } };
          return route.fulfill({ json: { matrice, correspondances: null, emprises: {} } });
        }
        // Aucune clé de fond fournie par la plateforme : la réponse exacte du service, sans clé inventée.
        if (chemin === `${racineGeoData}/cle-maptiler`) {
          assert.equal(url.searchParams.get("usage"), "fond");
          return route.fulfill({ status: 404, json: { error: "non_fournie", message: "Aucune clé MapTiler n'est fournie par la plateforme." } });
        }
        if (chemin === `${racineGeoData}/terrain/jeux`) return route.fulfill({ json: { jeux: [] } });
        if (Object.hasOwn(reponses, chemin)) return route.fulfill({ json: reponses[chemin] });
        const fichier = resolve(dist, "." + decodeURIComponent(chemin));
        if (fichier.startsWith(dist + sep) && (await stat(fichier).catch(() => null))?.isFile()) {
          return route.fulfill({ path: fichier });
        }
      }
    }
    rapport.erreurs.push(`Requête inattendue ${methode} ${url.origin}${chemin}`);
    return route.abort("blockedbyclient");
  });
  return {
    revelerSite: siteDisponible.resolve,
    retenirUnite(code) {
      const garde = { code, marqueur: `unite-${code}`, reponse: Promise.withResolvers() };
      requeteUniteRetenue = garde;
      return garde;
    },
  };
}

function traduction(langue, texte) {
  return langue === "en" ? anglais[texte] : texte;
}

async function activerAuClavier(page, bouton, touche = "Enter") {
  await bouton.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  assert.equal(await bouton.evaluate((el) => el === document.activeElement && el.matches(":focus-visible")), true);
  await page.keyboard.press(touche);
}

async function verifierStructure(page, panneau, langue, largeur) {
  const blocs = panneau.locator("[data-gd-source-bloc]");
  assert.deepEqual(await blocs.evaluateAll((elements) => elements.map((el) => el.dataset.gdSourceBloc)),
    ["source", "qualification", "retenues", "presentation"]);
  await panneau.getByRole("group", { name: traduction(langue, "Axes de sélection"), exact: true }).waitFor();
  assert.deepEqual(await panneau.locator("[data-gd-source-axe]").evaluateAll((elements) =>
    elements.map((el) => el.dataset.gdSourceAxe)), ["familles", "natures", "fournisseurs"]);
  const modes = panneau.locator("[data-gd-presentation-mode]");
  assert.deepEqual(await modes.evaluateAll((elements) => elements.map((el) => el.dataset.gdPresentationMode)),
    ["carte", "tableau", "diagramme", "serie", "profil", "3d"]);
  await panneau.getByText(traduction(langue, "Aucune donnée retenue."), { exact: true }).waitFor();
  assert.equal(await modes.filter({ visible: true }).count(), 6);
  assert.equal(await panneau.locator("[data-gd-presentation-mode]:disabled").count(), 6);
  const disposition = await page.evaluate(() => {
    const panneau = document.querySelector("[data-gd-source-panel]");
    const carte = document.querySelector(".gd-carte");
    const region = panneau.getBoundingClientRect();
    const boiteCarte = carte.getBoundingClientRect();
    const dimensions = (selecteur) => [...panneau.querySelectorAll(selecteur)].map((el) => {
      const r = el.getBoundingClientRect();
      return { haut: Math.round(r.top), hauteur: r.height };
    });
    return {
      largeurs: { page: document.documentElement.scrollWidth, vue: innerWidth, panneau: panneau.scrollWidth - panneau.clientWidth },
      aDroite: region.left >= boiteCarte.right - 2,
      enDessous: region.top >= boiteCarte.bottom - 2,
      axes: dimensions("[data-gd-source-axe]"),
      modes: dimensions("[data-gd-presentation-mode]"),
    };
  });
  assert.equal(await page.locator("[data-gd-moteur] canvas.maplibregl-canvas").count(), 1);
  assert.equal(largeur === 390 ? disposition.enDessous : disposition.aDroite, true, JSON.stringify(disposition));
  assert.ok(disposition.largeurs.page <= disposition.largeurs.vue + 1 && disposition.largeurs.panneau <= 1,
    "Panneau sans défilement horizontal : " + JSON.stringify(disposition.largeurs));
  assert.deepEqual(disposition.modes.map(({ haut }) => haut), [
    ...Array(3).fill(disposition.modes[0].haut), ...Array(3).fill(disposition.modes[3].haut),
  ]);
  assert.ok(disposition.modes[3].haut > disposition.modes[0].haut, "La grille de présentation utilise deux rangées");
  if (largeur === 390) {
    assert.equal(new Set(disposition.axes.map(({ haut }) => haut)).size, 1);
    assert.ok([...disposition.axes, ...disposition.modes].every(({ hauteur }) => hauteur >= 44));
  }
  return disposition;
}

async function verifierAxes({ page, panneau, langue, axes }) {
  const axe = (nom) => panneau.locator(`[data-gd-source-axe="${nom}"]`);
  const option = (code) => panneau.locator(`[data-gd-source-option=${JSON.stringify(code)}]`);
  const registre = panneau.locator('[data-gd-source-mode="registre"]');
  const attendreCompte = (n) => panneau.locator("[data-gd-source-compte] strong").getByText(`${n} / 3`, { exact: true }).waitFor();
  await registre.click();
  await attendreCompte(3);
  await activerAuClavier(page, axe("familles"));
  const recherche = panneau.getByRole("searchbox", { name: traduction(langue, "Rechercher dans cet axe"), exact: true });
  await recherche.fill("C01.01");
  await option("C01.01").waitFor();
  assert.equal(await option("C01.02").count(), 0, "La recherche par code restreint les options de la famille");
  await recherche.clear();
  await option("C01.01").click();
  await option("C01.02").click();
  await attendreCompte(2);
  await axe("natures").click();
  await option("N07").click();
  await axe("fournisseurs").click();
  await option("Autre producteur").click();
  await attendreCompte(0);
  await option("Atlas, Maroc").click();
  await attendreCompte(1);
  await Promise.all([page.waitForResponse((r) => {
    const url = new URL(r.url());
    return url.pathname === `${racineGeoData}/registre/selection`
      && url.searchParams.getAll("fournisseurs").join() === "Atlas, Maroc";
  }), option("Autre producteur").click()]);
  await attendreCompte(1);
  const choix = axes.requetes.at(-1).searchParams;
  assert.deepEqual(choix.getAll("familles"), ["C01.01", "C01.02"]);
  assert.deepEqual(choix.getAll("natures"), ["N07"]);
  assert.deepEqual(choix.getAll("fournisseurs"), ["Atlas, Maroc"]);
  assert.deepEqual(await panneau.locator("[data-gd-source-id]").evaluateAll((els) => els.map((el) => el.dataset.gdSourceId)), ["test-a"]);

  const preuve = panneau.locator("[data-gd-source-preuve]");
  const nombreChoix = axes.requetes.length;
  await preuve.selectOption("R");
  await attendreCompte(0);
  assert.equal(axes.requetes.length, nombreChoix, "La preuve filtre les références sans modifier les axes retenus");
  await preuve.selectOption("");
  await attendreCompte(1);
  const fiche = panneau.locator('[data-gd-source-id="test-a"]');
  await activerAuClavier(page, fiche.locator("summary"));
  await fiche.locator("dl").getByText(traduction(langue, "Niveau de preuve"), { exact: true }).waitFor();
  await fiche.getByText(traduction(langue, "Source documentaire, sans autorisation d’exploitation."), { exact: true }).waitFor();
  await fiche.getByText(traduction(langue, "Natures documentaires"), { exact: true }).waitFor();
  const pastilles = panneau.locator("[data-gd-source-pastille]");
  assert.equal(await pastilles.count(), 4);
  await activerAuClavier(page, fiche.locator("summary"), "Space");
  assert.equal(await fiche.getAttribute("open"), null);
  assert.equal(await pastilles.count(), 4, "Les filtres restent au retour de la fiche documentaire");
  const selection = Object.fromEntries(["familles", "natures", "fournisseurs"].map((nom) => [nom, choix.getAll(nom)]));
  axes.divergence = true;
  await panneau.locator('[data-gd-source-pastille="natures"]').click();
  const avis = panneau.getByRole("alert").filter({ hasText: traduction(langue, "Les révisions de la sélection divergent. Le registre natif reste consultable.") });
  await avis.waitFor();
  assert.equal(await panneau.locator("[data-gd-source-selection-compteurs]").count(), 0);
  axes.divergence = false;
  await avis.getByRole("button", { name: traduction(langue, "Réessayer"), exact: true }).click();
  await avis.waitFor({ state: "detached" });
  await panneau.locator("[data-gd-source-selection-compteurs]").waitFor();
  await axe("natures").click();
  await option("N07").click();
  await attendreCompte(1);
  return { selection, divergence: "résultat incohérent écarté et réessai réussi" };
}

async function verifierQualification(page, panneau) {
  await ouvrirVueSource(panneau, "disponibilite");
  const resultat = panneau.locator(".gd-source-resultats .gd-qualification li").filter({ hasText: "Relief de test" });
  const fiche = resultat.locator(".gd-qualification-fiches");
  await activerAuClavier(page, fiche);
  const donnee = panneau.locator('[data-gd-fiche-donnee="C01.01"]');
  const retourDonnee = donnee.locator("nav button");
  await retourDonnee.waitFor();
  assert.equal(await retourDonnee.evaluate((el) => el === document.activeElement), true);
  await page.keyboard.press("Enter");
  await fiche.waitFor();
  assert.equal(await fiche.evaluate((el) => el === document.activeElement), true);

  const produit = resultat.locator(".gd-qualification-produit");
  await activerAuClavier(page, produit);
  const retourFournisseur = panneau.locator('.gd-ff[data-gd-source-id="test-a"] .gd-ff-retour');
  await retourFournisseur.waitFor();
  assert.equal(await retourFournisseur.evaluate((el) => el === document.activeElement), true);
  await page.keyboard.press("Enter");
  await produit.waitFor();
  assert.equal(await produit.evaluate((el) => el === document.activeElement), true);
  assert.equal(await panneau.locator("[data-gd-source-pastille]").count(), 4);
  return "Fiches donnée et fournisseur, focus restauré et croisement préservé";
}

async function mesurerContraste(locators) {
  const mesures = [];
  for (const [etat, locator] of Object.entries(locators)) {
    mesures.push(await locator.evaluate((el, etat) => {
      const dessin = document.createElement("canvas");
      dessin.width = dessin.height = 1;
      const ctx = dessin.getContext("2d", { willReadFrequently: true });
      function couleurs(couleur) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = couleur;
        ctx.fillRect(0, 0, 1, 1);
        return ctx.getImageData(0, 0, 1, 1).data;
      }
      function superposer(premier, fond) {
        const [r, g, b, alpha] = premier;
        const a = alpha / 255;
        return [r, g, b].map((canal, i) => canal * a + fond[i] * (1 - a));
      }
      function luminance(c) {
        const [r, g, b] = c.map((v) => {
          const x = v / 255;
          return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      }
      const couches = [];
      for (let n = el; n && couches.at(-1)?.[3] !== 255; n = n.parentElement) {
        couches.push(couleurs(getComputedStyle(n).backgroundColor));
      }
      const fond = couches.reverse().reduce((dessous, dessus) => superposer(dessus, dessous), [255, 255, 255]);
      const texte = superposer(couleurs(getComputedStyle(el).color), fond);
      const valeurs = [luminance(texte), luminance(fond)].sort((a, b) => b - a);
      return { etat, rapport: (valeurs[0] + 0.05) / (valeurs[1] + 0.05) };
    }, etat));
  }
  return mesures;
}

async function verifierContexte(page, rapport, langue, moteurInitial) {
  const contexte = page.locator("[data-gd-contexte]");
  const moteur = page.locator("[data-gd-moteur]");
  const boutonSite = contexte.locator("[data-gd-contexte-site]");
  const fond = page.locator("[data-gd-mini-fond]");
  const zoom = page.locator("[data-gd-zoom]");
  const statut = contexte.locator("[data-gd-contexte-etat] dd");
  assert.equal(await contexte.getAttribute("data-gd-contexte"), "vide");
  await contexte.getByText(traduction(langue, "Blocs non définis"), { exact: true }).waitFor();
  assert.equal(await contexte.locator("[data-gd-contexte-bloc]").isDisabled(), true);
  assert.equal(await statut.count(), 4);
  await page.locator("[data-gd-contexte-site]:enabled").waitFor();

  await activerAuClavier(page, boutonSite);
  const annuler = contexte.locator("[data-gd-contexte-annuler]");
  await annuler.waitFor();
  assert.equal(await annuler.evaluate((el) => el === document.activeElement), true);
  await page.keyboard.press("Escape");
  await annuler.waitFor({ state: "hidden" });
  assert.equal(await boutonSite.evaluate((el) => el === document.activeElement), true);
  assert.equal(await fond.getAttribute("data-gd-fond-actif"), "temoin");
  assert.ok(!await moteur.getAttribute("data-gd-site-prive-carte"));

  const trace = await page.evaluateHandle(() => {
    const moteur = document.querySelector("[data-gd-moteur]");
    const resultat = [];
    const observateur = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.target.matches(".maplibregl-ctrl-attrib.maplibregl-attrib-empty")) resultat.push("retrait-raster");
        if (mutation.attributeName === "data-gd-site-prive-carte" && moteur.getAttribute(mutation.attributeName)) resultat.push("contour");
      }
    });
    observateur.observe(moteur, { subtree: true, attributes: true, attributeFilter: ["class", "data-gd-site-prive-carte"] });
    return { resultat, observateur };
  });
  const zoomPublic = Number(await zoom.getAttribute("data-gd-zoom"));
  await activerAuClavier(page, boutonSite);
  await annuler.waitFor();
  const accepter = contexte.locator("[data-gd-contexte-accepter]");
  rapport.phase = "prive";
  await accepter.press("Enter");
  await page.waitForFunction((z) =>
    document.querySelector("[data-gd-contexte=prive]") &&
    document.querySelector('[data-gd-site-prive-carte="3"]') &&
    document.querySelector('[data-gd-mini-fond][data-gd-fond-actif="neutre"]') &&
    Number(document.querySelector("[data-gd-zoom]")?.dataset.gdZoom) > z, zoomPublic);
  const ordre = await trace.evaluate(({ resultat, observateur }) => {
    observateur.disconnect();
    return resultat;
  });
  assert.ok(ordre.includes("retrait-raster") && ordre.indexOf("retrait-raster") < ordre.indexOf("contour"), JSON.stringify(ordre));
  await trace.dispose();
  assert.equal(await moteurInitial.evaluate((el) => el === document.querySelector("[data-gd-moteur]")), true);
  assert.equal(await statut.last().innerText(), String(site.revision));
  assert.equal(await contexte.locator("button[aria-pressed]").count(), 2);
  await contexte.getByRole("button", { name: traduction(langue, "Périmètre urbain") + " 1500 m" }).click();
  await page.locator("[data-gd-contexte=perimetre]").waitFor();
  assert.equal(await statut.last().innerText(), String(site.revision));
  const zoomPrive = await zoom.getAttribute("data-gd-zoom");
  await page.locator("[data-gd-barre-outil=zoom-plus]").click();
  await page.waitForFunction((z) =>
    Number(document.querySelector("[data-gd-zoom]")?.dataset.gdZoom) > Number(z) &&
    document.querySelector("[data-gd-contexte=perimetre] [data-gd-contexte-etat]"), zoomPrive);
  assert.equal(await contexte.getAttribute("data-gd-contexte"), "perimetre");
  assert.equal(await statut.last().innerText(), String(site.revision));
  await contexte.locator("[data-gd-contexte-unite]").click();
  await page.locator("[data-gd-contexte=vide]").waitFor();
  await page.locator('[data-gd-moteur][data-gd-site-prive-carte]:not([data-gd-site-prive-carte=""])')
    .waitFor({ state: "detached" });
  await boutonSite.click();
  await page.locator("[data-gd-contexte=prive]").waitFor();
  await page.locator('[data-gd-site-prive-carte="3"]').waitFor();
  return { bloc: traduction(langue, "Blocs non définis"), ordre, revision: site.revision, retraitAuRetourUnite: true };
}

async function choisirUnite(page, unite) {
  const choix = page.locator('[data-gd-navigation-ouverte="oui"] [data-gd-niveau-select="2"]');
  if (!(await choix.isVisible())) await page.locator("[data-gd-mini-navigation]").click();
  await choix.selectOption(unite.code);
}

function attendreUnite(page, unite) {
  return page.locator("[data-gd-contexte=unite] [data-gd-contexte-etat] dd").first().getByText(unite.nom, { exact: true }).waitFor();
}

async function observerCorpsUnite(page, marqueur) {
  return page.evaluateHandle((marqueur) => {
    const trace = { terminal: null };
    const fetchOriginal = window.fetch;
    const fetchObserve = async function (...args) {
      const reponse = await Reflect.apply(fetchOriginal, this, args);
      if (reponse.headers.get("x-src7-unite-tardive") !== marqueur) return reponse;
      const lire = reponse.json.bind(reponse);
      const lectures = new Set();
      const terminer = (etat) => {
        // Cette tâche navigateur vient après les microtâches de Response.json, appeler et allerUnite.
        const canal = new MessageChannel();
        canal.port1.onmessage = () => {
          trace.terminal = { ...etat, lectures: [...lectures] };
          canal.port1.close();
          canal.port2.close();
        };
        canal.port2.postMessage(null);
      };
      reponse.json = async () => {
        try {
          const corps = await lire();
          const { code, rang, pays } = corps;
          terminer({ code, rang, pays });
          // Le garde E-16 retourne avant le premier accès métier (u.pays), même avant le commit React.
          return new Proxy(corps, {
            get(objet, propriete, recepteur) {
              if (typeof propriete === "string" && Object.hasOwn(objet, propriete)) lectures.add(propriete);
              return Reflect.get(objet, propriete, recepteur);
            },
          });
        } catch (erreur) {
          terminer({ erreur: String(erreur) });
          throw erreur;
        }
      };
      return reponse;
    };
    window.fetch = fetchObserve;
    return {
      trace,
      retirer() { if (window.fetch === fetchObserve) window.fetch = fetchOriginal; },
    };
  }, marqueur);
}

async function verifierTerritoires(page, banc) {
  const [ancienne, nouvelle] = unites;
  const garde = banc.retenirUnite(ancienne.code);
  const sonde = await observerCorpsUnite(page, garde.marqueur);
  try {
    const requeteExacte = (requete) => {
      const url = new URL(requete.url());
      return requete.method() === "GET" && url.origin === origine
        && url.pathname === `${racineGeoData}/territoires/${pays.code}/unites/${ancienne.code}`
        && url.search === `?rang=${ancienne.rang}`;
    };
    const [requete] = await Promise.all([page.waitForRequest(requeteExacte), choisirUnite(page, ancienne)]);
    await choisirUnite(page, nouvelle);
    await attendreUnite(page, nouvelle);

    const reponse = requete.response();
    garde.reponse.resolve();
    const recue = await reponse;
    assert.equal(recue?.request(), requete);
    assert.equal(recue.status(), 200);
    assert.equal(await recue.headerValue("x-src7-unite-tardive"), garde.marqueur);
    assert.equal(await recue.finished(), null);
    await page.waitForFunction(({ trace }) => trace.terminal !== null, sonde, { polling: 30, timeout: 10_000 })
      .catch((erreur) => { throw new Error("E-16 : traitement du corps tardif de 001 non terminé", { cause: erreur }); });
    assert.deepEqual(await sonde.evaluate(({ trace }) => trace.terminal),
      { code: ancienne.code, rang: ancienne.rang, pays: pays.code, lectures: [] },
      "E-16 : le client a reçu le corps de 001, puis a écarté le résultat avant de lire l’unité");
    const etat = await page.locator("[data-gd-contexte=unite] [data-gd-contexte-etat] dd").allTextContents();
    assert.equal(etat[0], nouvelle.nom, "Une réponse ancienne ne change pas l’unité courante");
    assert.equal(etat.at(-1), nouvelle.versionId);
    return { unité: nouvelle.code, rang: nouvelle.rang, revision: nouvelle.versionId, ancienneIgnoree: ancienne.code, traitementTardif: "corps lu, résultat écarté" };
  } finally {
    garde.reponse.resolve();
    await sonde.evaluate(({ retirer }) => retirer());
    await sonde.dispose();
  }
}

async function scenario(navigateur, langue, largeur) {
  const mobile = largeur === 390;
  const contexte = await navigateur.newContext({
    viewport: { width: largeur, height: mobile ? 844 : 900 }, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile,
    locale: langue === "en" ? "en-GB" : "fr-FR", serviceWorkers: "block",
  });
  const rapport = { langue, largeur, phase: "publique", erreurs: [], requetes: [], sorties: [], captures: [], ecarts: [] };
  const fixture = creerFixtureRetenuesModes();
  const banc = await installerBanc(contexte, rapport, fixture);
  const page = await contexte.newPage();
  page.on("pageerror", (erreur) => rapport.erreurs.push(erreur.message));
  const axes = await preparerSourceAxes(page);
  const panneau = page.locator("[data-gd-source-panel]");
  const source = page.locator("[data-gd-onglet-page=source]");
  const moteur = page.locator("[data-gd-moteur]");
  const langueRendue = () => page.locator(`html[lang="${langue}"]`).waitFor({ state: "attached" });
  const capture = async (nom) => {
    const fichier = `${langue}-${largeur}-${nom}.png`;
    await page.screenshot({ path: join(sortie, fichier), animations: "disabled" });
    rapport.captures.push(fichier);
  };
  const recharger = async () => {
    await page.reload();
    await langueRendue();
    await panneau.waitFor();
  };
  try {
    rapport.controle = "Chargement de GeoData et de sa carte";
    await page.goto(origine + "/geodata");
    if (langue === "en") {
      const choixLangue = page.locator("[data-choix-langue]");
      await choixLangue.waitFor({ state: "attached" });
      if (!(await choixLangue.isVisible())) await page.locator("[aria-controls='fadi-topbar-autres']").click();
      await choixLangue.selectOption(langue);
    }
    await langueRendue();
    await page.locator("[data-gd-etat-moteur=pret]").waitFor();
    await page.locator("[data-gd-mini-fond]").click();
    await page.locator("[data-gd-fond-choix=temoin]").click();
    await moteur.locator(".maplibregl-ctrl-attrib:not(.maplibregl-attrib-empty)").filter({ hasText: attribution }).waitFor({ state: "attached" });
    const moteurInitial = await moteur.evaluateHandle((el) => el);
    await page.waitForFunction(`location.pathname === "/geodata" && !!(${LIRE_CAMERA})`);
    const cameraInitiale = await cameraGeoData(page);
    rapport.controle = "Structure du panneau Source";
    await source.click();
    await panneau.waitFor();
    await page.locator("[data-gd-contexte-site]:disabled").waitFor();
    assert.ok(!await moteur.getAttribute("data-gd-site-prive-carte"));
    banc.revelerSite();
    rapport.disposition = await verifierStructure(page, panneau, langue, largeur);
    const contraste = await mesurerContraste({
      "axe Familles": panneau.locator('[data-gd-source-axe="familles"] span').first(),
      "Carte indisponible": panneau.locator('[data-gd-presentation-mode="carte"] strong'),
    });
    rapport.contrastes = contraste;
    for (const mesure of contraste.filter(({ rapport }) => rapport < 4.5)) {
      rapport.ecarts.push({ critere: 27, cas: mesure.etat, ratioMesure: mesure.rapport, attendu: 4.5 });
    }
    await capture("panneau");
    if (mobile) {
      rapport.blocsAtteints = [];
      for (const nom of ["source", "qualification", "retenues", "presentation"]) {
        const titre = panneau.locator(`[data-gd-source-bloc="${nom}"] h3`).first();
        await titre.scrollIntoViewIfNeeded();
        const atteint = await titre.evaluate((el) => {
          const boite = el.getBoundingClientRect();
          const panneau = el.closest("[data-gd-source-panel]").getBoundingClientRect();
          return boite.top >= Math.max(0, panneau.top) - 1 && boite.bottom <= Math.min(innerHeight, panneau.bottom) + 1;
        });
        assert.equal(atteint, true, `Le bloc ${nom} reste atteignable dans le panneau à 390 px`);
        rapport.blocsAtteints.push(nom);
      }
      await capture("bas-du-panneau");
    }
    rapport.controle = "Axes";
    rapport.axes = await verifierAxes({ page, panneau, langue, axes });
    await capture("axes");
    rapport.controle = "Qualification et clavier";
    rapport.qualification = await verifierQualification(page, panneau);
    rapport.controle = "Confidentialité du contexte";
    rapport.contexte = await verifierContexte(page, rapport, langue, moteurInitial);
    await capture("contexte");
    await page.locator("[data-gd-onglet-page=cartes]").click();
    await panneau.waitFor({ state: "detached" });
    await page.waitForFunction(`location.pathname === "/geodata" && (${LIRE_CAMERA}) === ${JSON.stringify(cameraInitiale)}`);
    assert.equal(await moteurInitial.evaluate((el) => el === document.querySelector("[data-gd-moteur]")), true);
    assert.equal(await page.locator("[data-gd-moteur] canvas.maplibregl-canvas").count(), 1);
    assert.equal(await page.locator("[data-gd-mini-fond]").getAttribute("data-gd-fond-actif"), "neutre");
    rapport.phase = "retour";
    await source.click();
    await panneau.waitFor();
    rapport.controle = "Territoires";
    rapport.territoire = await verifierTerritoires(page, banc);
    rapport.controle = "Retenues et modes";
    rapport.selection = await verifierRetenuesModes({
      page, panneau, langue, mobile, rapport, fixture, journal: rapport.requetes, recharger,
      activerTerritoire: async () => { await choisirUnite(page, unites[0]); await attendreUnite(page, unites[0]); },
    });
    if (rapport.selection.capaciteNative === "absente") {
      rapport.ecarts.push({
        criteres: [9, 11, 12, 13, 15, 23],
        cas: "Rendu natif Diagramme et Série, retrait tardif R4",
        motif: "SRC-4c absent de la base compilée. Les motifs d’indisponibilité sont vérifiés sur des retenues consultables.",
      });
    }
    rapport.ecarts.push({
      critere: 5, cas: "Bloc qualifié et rattachement parcellaire",
      motif: "Le scénario du navigateur exerce l’état sans Bloc défini avec deux unités synthétiques. Le contrat Bloc publié relève aussi du témoin DB-3.",
    });
    await panneau.locator("[data-gd-source-bloc=presentation]").scrollIntoViewIfNeeded();
    await capture("presentation");
    await moteurInitial.dispose();

    assert.ok(rapport.sorties.length > 0, "Le témoin synthétique du fond public a reçu au moins une requête de tuile");
    assert.ok(rapport.sorties.every((r) => r.origine === origineRaster && r.phase === "publique"), JSON.stringify(rapport.sorties));
    assert.deepEqual(rapport.requetes.filter(({ methode, chemin }) => methode !== "GET" &&
      !(methode === "PUT" && chemin === "/geodata/api/source/retenues")), []);
    assert.deepEqual(rapport.erreurs, []);
    rapport.phase = "termine";
  } catch (erreur) {
    rapport.erreurs.push(String(erreur.stack ?? erreur));
    await capture("interruption").catch(() => {});
  } finally {
    banc.revelerSite();
    await contexte.close();
  }
  console.log(`Source ${langue} ${largeur} px : ${rapport.erreurs.length ? rapport.controle + "\n" + rapport.erreurs.join("\n") : "OK"}, ${rapport.captures.length} captures`);
  return rapport;
}

// Les données et la révision de cette fixture ne quittent jamais la mémoire du banc.

const routeRetenuesModes = `${racineGeoData}/source/retenues`;
const cleRetenueMode = (r) => r.type === "couche" ? JSON.stringify([r.type, r.coucheId, r.versionId]) : JSON.stringify([r.type, r.sourceId]);

function creerFixtureRetenuesModes({ code = "001" } = {}) {
  const droits = { consultation: "autorise", calcul: "autorise", tuiles: "autorise" };
  const source = { id: "src7-modes", titre: "Jeu synthétique SRC-7", producteur: "Producteur témoin",
    theme: "Population", couverture: "Territoire de recette", description: "Données synthétiques pour la recette uniquement" };
  const editions = ["2018", "2024", "2021"].map((annee) => {
    const coucheId = `src7-c-${annee}`;
    const versionId = `src7-v-${annee}`;
    const titre = `Indicateur synthétique ${annee}`;
    const indicateur = { id: `src7-i-${annee}`, titre: "Part des ménages raccordés", nature: "source", unite: "%",
      denominateur: "Ménages recensés", methode: "Publication témoin", description: "Indicateur synthétique de recette",
      periode: annee, theme: "Population", famille: "Ménages", modalite: null, milieu: "ensemble", sexe: "ensemble", total: 2, absentes: 1 };
    const version = { id: versionId, libelle: `Version ${annee}`, empreinte: "fixture", periode: annee, droits, etat: "publiee",
      attribution: "Données de recette SRC-7", licence: "Licence de recette", source, synthetique: true, privee: false };
    const couche = { id: coucheId, titre, version, typeGeometrie: "polygone", niveau: "ADM2",
      niveauAdministratif: { pays: "MA", code: "ADM2", rang: 2 }, description: "", indicateurs: [indicateur],
      proprietesExposees: [], nombreObjets: 2, emprise: null, raster: null, styleDefaut: { mode: "simple", couleur: "#1a6b70" } };
    const reference = { type: "couche", coucheId, versionId };
    const retenue = { cle: cleRetenueMode(reference), reference, etat: "consultable", motif: null,
      motifRetrait: null, titre, fournisseur: source.producteur, version: version.libelle, territoire: source.couverture,
      periode: annee, droits, limites: null };
    const lignes = [
      { code, nom: "Unité synthétique", valeur: annee === "2018" ? 0 : annee === "2024" ? 55 : null,
        motifAbsence: annee === "2021" ? "non-publiee" : null },
      { code: "002", nom: "Unité sans données", valeur: null, motifAbsence: "non-publiee" },
    ].map(({ code, nom, valeur, motifAbsence }) => ({
      code, nom, niveau: "ADM2", geometrieReparee: false, proprietes: {}, valeurs: { [indicateur.id]: { valeur, motifAbsence } },
    }));
    return { couche, retenue, lignes };
  });
  const documentaire = { cle: JSON.stringify(["source", "src7-documentaire"]), reference: { type: "source", sourceId: "src7-documentaire" },
    etat: "instruction", motif: "source_documentaire", motifRetrait: null, titre: "Référence documentaire témoin", fournisseur: source.producteur,
    version: null, territoire: source.couverture, periode: null, droits: null, limites: null };
  const parCle = new Map([...editions.map(({ retenue }) => retenue), documentaire].map((r) => [cleRetenueMode(r.reference), r]));
  const fixture = { couches: editions.map(({ couche }) => couche), retenues: [], revision: 1, editions, documentaire,
    ecritures: [], gardeFiche: null, refuserEcriture: false, versionRetiree: null };
  fixture.repondre = async ({ methode, chemin, params, corps }) => {
    const lire = () => ({ revision: fixture.revision, retenues: fixture.retenues });
    if (chemin === routeRetenuesModes) {
      if (methode === "GET") return { json: lire() };
      assert.equal(methode, "PUT", "Seul le remplacement explicite de la sélection est permis");
      assert.deepEqual(Object.keys(corps).sort(), ["revision", "selection"]);
      const demande = corps.selection.map((reference) => parCle.get(cleRetenueMode(reference)));
      assert.ok(demande.every(Boolean), "Le PUT contient uniquement des références connues du banc");
      fixture.ecritures.push(corps);
      if (corps.revision !== fixture.revision) return { status: 409, json: { error: "revision_conflict", revisionCourante: fixture.revision } };
      if (fixture.refuserEcriture) {
        fixture.refuserEcriture = false;
        return { status: 422, json: { error: "reference_refusee" } };
      }
      fixture.retenues = demande;
      fixture.revision++;
      return { json: lire() };
    }
    if (methode !== "GET") return null;
    if (chemin === `${racineGeoData}/catalogue`) {
      const version = params.get("version");
      const garde = fixture.gardeFiche;
      if (garde?.version === version) {
        fixture.gardeFiche = null;
        await garde.reponse.promise;
        return { json: { couches: [], suivant: null } };
      }
      if (version && !fixture.couches.some((c) => c.version.id === version)) return null;
      return { json: { couches: fixture.couches.filter((c) => c.version.id !== fixture.versionRetiree && (!version || c.version.id === version)), suivant: null } };
    }
    const tuile = /^\/geodata\/api\/tuiles\/([^/]+)\/\d+\/\d+\/\d+$/.exec(chemin);
    if (tuile && editions.some(({ couche }) => couche.id === tuile[1])) {
      return { contentType: "application/vnd.mapbox-vector-tile", body: Buffer.alloc(0) };
    }
    const edition = editions.find(({ couche }) => chemin === `${racineGeoData}/couches/${couche.id}` || chemin === `${racineGeoData}/couches/${couche.id}/table`);
    if (!edition) return null;
    if (edition.couche.version.id === fixture.versionRetiree) return { status: 404, json: { error: "not_found" } };
    if (chemin.endsWith("/table")) {
      const lignes = params.get("propriete") === "code" ? edition.lignes.filter((l) => l.code === params.get("valeur")) : edition.lignes;
      return { json: { page: 1, taille: 25, total: lignes.length, lignes } };
    }
    return { json: edition.couche };
  };
  return fixture;
}

async function verifierDescriptionProfil(page, attendu) {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { root } = await cdp.send("DOM.getDocument", { depth: 0 });
    const { nodeId } = await cdp.send("DOM.querySelector", {
      nodeId: root.nodeId, selector: '[data-gd-source-bloc="presentation"] [data-gd-presentation-mode="profil"]',
    });
    assert.ok(nodeId, "Le bouton Profil est présent");
    const { nodes } = await cdp.send("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false });
    const [profil] = nodes;
    assert.ok(profil && !profil.ignored && profil.role?.value === "button", "Le bouton Profil est présent dans l’arbre d’accessibilité");
    assert.equal(profil.description?.value, attendu, "Profil : la description accessible calculée par Chromium doit coïncider avec le motif attendu");
  } finally {
    await cdp.detach();
  }
}

async function verifierRetenuesModes({ page, panneau, langue, mobile, rapport, fixture, journal, recharger, activerTerritoire }) {
  const noms = langue === "en" ? { retenir: "Retain", carte: "The selected data is shown on the Source map.", absence: "Value not published by the producer" }
    : { retenir: "Retenir", carte: "Les données retenues sont affichées sur la carte de Source.", absence: "Valeur non publiée par le producteur" };
  const [premiere, seconde, intermediaire] = fixture.editions;
  const ordre = ["carte", "tableau", "diagramme", "serie", "profil", "3d"];
  const retenues = panneau.locator("[data-gd-source-retenues]");
  const boutons = panneau.locator("[data-gd-presentation-mode]");
  const mode = (nom) => panneau.locator(`[data-gd-presentation-mode="${nom}"]`);
  const ligne = (titre) => retenues.locator("[data-gd-source-retenue-etat]").filter({ hasText: titre });
  const couche = ({ couche }) => panneau.locator(`[data-gd-couche-publiee="${couche.id}"]`);
  const chemin = (reponse) => new URL(reponse.url()).pathname;
  const attendre = (nom, disponible) => page.waitForFunction(({ nom, disponible }) => {
    const bouton = document.querySelector(`[data-gd-presentation-mode="${nom}"]`);
    return bouton && bouton.disabled === !disponible;
  }, { nom, disponible });
  const attendreEtat = (titre, etat) => ligne(titre).and(retenues.locator(`[data-gd-source-retenue-etat="${etat}"]`)).waitFor();
  const activerMode = async (nom) => {
    await attendre(nom, true);
    await mode(nom).click();
    await panneau.locator(`[data-gd-presentation-mode="${nom}"][aria-pressed="true"]`).waitFor();
    assert.equal(await panneau.locator('[data-gd-presentation-mode][aria-pressed="true"]').count(), 1);
  };
  const verifierEtats = async (actif) => {
    const grille = panneau.locator(".gd-source-presentation-grille");
    const mots = langue === "en" ? ["Active", "Available"] : ["Actif", "Disponible"];
    await grille.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    const etats = {};
    for (const nom of ordre) {
      const bouton = mode(nom);
      const etat = bouton.locator(".gd-source-presentation-etat");
      if (await bouton.isDisabled()) {
        assert.equal(await etat.count(), 0, nom);
        continue;
      }
      assert.equal(await bouton.getAttribute("aria-pressed"), String(nom === actif));
      const mot = mots[nom === actif ? 0 : 1];
      await bouton.getByText(mot, { exact: true }).waitFor();
      assert.equal(await etat.innerText(), mot);
      assert.ok(await etat.evaluate((el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true })
        && el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight), nom);
      etats[actif + " / " + nom + " / " + mot] = etat;
    }
    assert.ok(Object.keys(etats).length >= 2);
    for (const mesure of await mesurerContraste(etats)) {
      rapport.contrastes.push(mesure);
      assert.ok(mesure.rapport >= 4.5, JSON.stringify(mesure));
    }
    const fichier = langue + "-" + rapport.largeur + "-grille-" + actif + ".png";
    await grille.screenshot({ path: join(sortie, fichier), animations: "disabled" });
    rapport.captures.push(fichier);
  };
  const texteMotif = (texte) => traduction(langue, texte);
  const motifsSocle = {
    diagramme: texteMotif("Le panneau Source ne peut pas encore afficher de diagramme."),
    serie: texteMotif("Le panneau Source ne peut pas encore afficher de série temporelle."),
    profil: texteMotif("Le panneau Source ne peut pas encore afficher de profil ou de coupe."),
  };
  const profilNatif = texteMotif("Aucun relief publié.");
  // SRC-4d : le mode 3D est raccordé ; sans surface numérique qualifiée, il reste indisponible avec son motif.
  const motif3dSansRetenue = texteMotif("Aucune donnée retenue consultable pour la 3D.");
  const motif3d = texteMotif("Aucune surface numérique qualifiée pour les données retenues.");
  const attendreMotifs = async (attendus, autresAttendus = attendus) => {
    const motifsVerifies = await page.waitForFunction(({ jeux, mobile }) => {
      const bloc = document.querySelector("[data-gd-source-bloc=presentation]");
      if (!bloc) return false;
      const motifs = jeux.find((motifs) => Object.entries(motifs).every(([nom, attendu]) => {
        const bouton = bloc.querySelector(`[data-gd-presentation-mode="${nom}"]`);
        if (!bouton?.disabled) return false;
        const description = document.getElementById(bouton.getAttribute("aria-describedby"));
        let visible = bouton.querySelector(".gd-source-presentation-detail");
        if (mobile) {
          // Le texte visible doit venir de la ligne du mode, indépendamment de la cible ARIA.
          const libelle = bouton.querySelector(".gd-source-presentation-libelle-complet") ?? bouton.querySelector("strong");
          const lignes = bloc.querySelectorAll(".gd-source-presentation-motifs li");
          const ligne = [...lignes].find((el) => el.querySelector("strong")?.textContent.trim() === libelle?.textContent.trim());
          visible = ligne?.querySelector("span");
        }
        return bloc.contains(description) && description.textContent.trim() === attendu
          && visible?.checkVisibility({ visibilityProperty: true, opacityProperty: true })
          && visible.textContent.trim() === attendu;
      }));
      return motifs ? { profil: motifs.profil } : false;
    }, { jeux: [attendus, autresAttendus], mobile }, { timeout: 10_000 })
      .catch((erreur) => { throw new Error("Motif aria-describedby : texte lié, texte visible et attendu doivent coïncider", { cause: erreur }); });
    try {
      const { profil } = await motifsVerifies.jsonValue();
      if (profil !== undefined) await verifierDescriptionProfil(page, profil);
    } finally {
      await motifsVerifies.dispose();
    }
  };
  const ouvrirCatalogue = () => ouvrirVueSource(panneau, "publie");
  const ouvrirCouche = async (edition) => {
    const cible = couche(edition);
    await cible.locator("summary").waitFor();
    if (await cible.getAttribute("open") === null) await cible.locator("summary").click();
    return cible;
  };
  const attendreEcriture = (statut, revision, selection) => page.waitForResponse((r) => {
    if (chemin(r) !== routeRetenuesModes || r.request().method() !== "PUT" || r.status() !== statut) return false;
    const corps = r.request().postDataJSON();
    return corps.revision === revision && JSON.stringify(corps.selection.map(cleRetenueMode)) === JSON.stringify(selection.map(cleRetenueMode));
  });
  const lectureSelection = (revision) => page.waitForResponse(async (r) => chemin(r) === routeRetenuesModes
    && r.request().method() === "GET" && r.ok() && (await r.json()).revision === revision);
  const consulter = async (edition, statut, revision, selection) => {
    const cible = await ouvrirCouche(edition);
    const [r] = await Promise.all([attendreEcriture(statut, revision, selection), cible.getByRole("button", { name: noms.retenir, exact: true }).click()]);
    return r.json();
  };

  await retenues.waitFor();
  assert.deepEqual(await boutons.evaluateAll((els) => els.map((b) => b.dataset.gdPresentationMode)), ordre);
  assert.equal(await panneau.locator("[data-gd-presentation-mode]:disabled").count(), 6, "Sans retenue, les six modes sont indisponibles");
  const motifsSansRetenue = {
    carte: texteMotif("Aucune donnée retenue ne peut être affichée sur la carte."),
    tableau: texteMotif("Aucune donnée retenue ne dispose d’un tableau consultable."),
    "3d": motif3dSansRetenue,
  };
  const aucuneRetenueConsultable = texteMotif("Aucune donnée retenue consultable.");
  await attendreMotifs({ ...motifsSansRetenue, ...motifsSocle }, {
    ...motifsSansRetenue, diagramme: aucuneRetenueConsultable, serie: aucuneRetenueConsultable, profil: profilNatif,
  });
  await ouvrirCatalogue();
  const r0 = fixture.revision;
  const ref1 = premiere.retenue.reference;
  const ref2 = seconde.retenue.reference;
  const refDoc = fixture.documentaire.reference;
  const refIntermediaire = intermediaire.retenue.reference;
  const acceptee = await consulter(premiere, 200, r0, [ref1]);
  assert.equal(acceptee.revision, r0 + 1);
  await attendreEtat(premiere.couche.titre, "consultable");

  const attendreMoteurPret = async () => {
    const etat = await page.waitForFunction(() => {
      const etat = document.querySelector(".gd-carte [data-gd-moteur]")?.dataset.gdEtatMoteur;
      return ["pret", "sans-webgl", "echec-demarrage"].includes(etat) && etat;
    });
    try {
      assert.equal(await etat.jsonValue(), "pret", "Preuve Carte incomplète : le moteur doit être prêt après la relecture des retenues");
    } finally {
      await etat.dispose();
    }
  };
  const [relue] = await Promise.all([lectureSelection(r0 + 1), recharger()]);
  assert.deepEqual((await relue.json()).retenues.map((r) => r.reference), [ref1], "La relecture reprend le couple exact du serveur simulé");
  await attendreMoteurPret();
  await attendreEtat(premiere.couche.titre, "consultable");
  const table = panneau.locator(`[data-gd-table="${premiere.couche.id}"]`);
  await activerMode("tableau");
  await table.getByRole("table").waitFor();
  await verifierEtats("tableau");
  await table.getByRole("cell", { name: "0", exact: true }).waitFor();
  await table.getByRole("row").filter({ hasText: "Unité sans données" }).getByText(noms.absence, { exact: true }).waitFor();
  assert.ok(journal.some((r) => r.methode === "GET" && r.chemin === `${racineGeoData}/catalogue` && r.params.version === ref1.versionId));

  const moteur = page.locator(".gd-carte [data-gd-moteur]");
  await attendreMoteurPret();
  assert.equal(await moteur.count(), 1);
  const canevas = moteur.locator("canvas.maplibregl-canvas");
  await canevas.waitFor({ state: "attached" });
  const [hoteAvant, canevasAvant] = await Promise.all([moteur.elementHandle(), canevas.elementHandle()]);
  try {
    const prefixeTuile = `${racineGeoData}/tuiles/${encodeURIComponent(premiere.couche.id)}/`;
    const [tuileSource] = await Promise.all([page.waitForResponse((r) => {
      const adresse = new URL(r.url());
      return r.request().method() === "GET" && adresse.origin === origine && r.status() === 200
        && adresse.pathname.startsWith(prefixeTuile) && /^\d+\/\d+\/\d+$/.test(adresse.pathname.slice(prefixeTuile.length));
    }), activerMode("carte")]);
    await panneau.locator("[data-gd-source-presentation-carte]").filter({ hasText: noms.carte }).waitFor();
    await verifierEtats("carte");
    assert.equal(await tuileSource.finished(), null, "La réponse de tuile synthétique est arrivée à terme");
    assert.equal(await moteur.getAttribute("data-gd-etat-moteur"), "pret");
    assert.equal(await moteur.count(), 1);
    assert.equal(await moteur.evaluate((actuel, avant) => actuel === avant, hoteAvant), true, "Carte conserve le conteneur moteur de Source");
    assert.equal(await canevas.count(), 1);
    assert.equal(await canevas.evaluate((actuel, avant) => actuel === avant && avant.isConnected, canevasAvant),
      true, "Carte conserve le même canevas MapLibre après l’activation et la réponse de la tuile");
  } finally {
    await Promise.all([hoteAvant.dispose(), canevasAvant.dispose()]);
  }

  // Un autre acteur ajoute une référence documentaire et une édition lacunaire au compte de recette simulé.
  // Le premier PUT conserve la révision lue, et l'interface doit reconnaître le conflit avant une seconde action.
  fixture.retenues = [...fixture.retenues, fixture.documentaire, intermediaire.retenue];
  fixture.revision++;
  await ouvrirCatalogue();
  await Promise.all([lectureSelection(r0 + 2), consulter(seconde, 409, r0 + 1, [ref1, ref2])]);
  await panneau.locator("[data-gd-source-retenues-avis][role=alert]").waitFor();
  await attendreEtat(fixture.documentaire.titre, "instruction");
  assert.equal(await ligne(seconde.couche.titre).count(), 0);
  fixture.refuserEcriture = true;
  await consulter(seconde, 422, r0 + 2, [ref1, refDoc, refIntermediaire, ref2]);
  await panneau.getByText(langue === "en" ? "This data cannot be selected: it can no longer be consulted."
    : "Cette donnée ne peut pas être retenue : elle n’est plus consultable.", { exact: true }).waitFor();
  assert.equal(await ligne(seconde.couche.titre).count(), 0);
  await consulter(seconde, 200, r0 + 2, [ref1, refDoc, refIntermediaire, ref2]);
  await attendreEtat(seconde.couche.titre, "consultable");

  const resultat = { persistance: "écriture et relecture sur serveur simulé, révision exacte", carte: "moteur prêt après relecture, même canevas MapLibre et lecture de tuile synthétique vide vérifiés",
    tableau: "couple exact, zéro et ligne sans valeur", profil: "indisponible, motif visible", "3d": "indisponible, motif visible" };
  const capaciteNative = await page.waitForFunction((motif) => {
    const bouton = document.querySelector('[data-gd-presentation-mode="diagramme"]');
    if (!bouton) return false;
    if (!bouton.disabled) return "disponible";
    const description = document.getElementById(bouton.getAttribute("aria-describedby"));
    return description?.textContent?.trim() === motif && "absente";
  }, motifsSocle.diagramme);
  resultat.capaciteNative = await capaciteNative.jsonValue();
  await capaciteNative.dispose();
  if (shaSrc4c !== null) {
    assert.equal(resultat.capaciteNative, "disponible", `SRC-4c ${shaSrc4c} : la cible intégrée exige Diagramme et Série natifs`);
  }
  if (resultat.capaciteNative === "disponible") {
    if (activerTerritoire) await activerTerritoire();
    await activerMode("diagramme");
    const diagramme = panneau.locator("[data-gd-source-diagramme]");
    const choix = diagramme.getByRole("combobox");
    await choix.selectOption({ label: "Part des ménages raccordés (Version 2024)" });
    await diagramme.locator("svg rect title").filter({ hasText: /55/ }).waitFor({ state: "attached" });
    if (activerTerritoire) {
      await activerMode("serie");
      await panneau.locator('[data-gd-source-serie-version="src7-v-2024"]').waitFor();
      await panneau.locator('[data-gd-source-serie-version="src7-v-2021"]').getByRole("cell", { name: langue === "en" ? "Not evaluated" : "Non évaluée", exact: true }).waitFor();
      const courbe = panneau.locator('[data-gd-source-serie] [data-gd-graphique="courbe"] path');
      assert.equal(await courbe.getAttribute("d"), "", "Une lacune ne joint pas les deux dates non adjacentes");
      await activerMode("diagramme");
      assert.match(await choix.locator("option:checked").textContent(), /Version 2024/);
      resultat.serie = "versions, lacune et retour au choix du Diagramme vérifiés";
    } else resultat.serie = "scénario actif non exercé, territoire qualifié absent du banc";
    resultat.diagramme = "barres SVG natives et version choisie";

    const garde = { version: ref2.versionId, reponse: Promise.withResolvers() };
    fixture.gardeFiche = garde;
    const lireFiche = (edition) => ligne(edition.couche.titre).locator(".gd-source-retenue-fiche").click();
    try {
      await Promise.all([page.waitForRequest((r) => {
        const url = new URL(r.url());
        return r.method() === "GET" && url.pathname === `${racineGeoData}/catalogue` && url.searchParams.get("version") === ref2.versionId;
      }), lireFiche(seconde)]);
      await lireFiche(premiere);
      await couche(premiere).waitFor();
      fixture.versionRetiree = ref2.versionId;
      garde.reponse.resolve();
      await attendreEtat(seconde.couche.titre, "indisponible");
      await attendreEtat(premiere.couche.titre, "consultable");
      assert.equal(await couche(premiere).count(), 1, "La réponse tardive préserve la fiche courante");
      await attendre("serie", false);
      await attendreMotifs({ serie: texteMotif("Certaines versions retenues ne sont plus consultables.") });
      await attendre("diagramme", true);
      assert.equal(await diagramme.locator("svg rect title").filter({ hasText: /55/ }).count(), 0);
      resultat.retraitPendantLecture = "fiche quittée, version exclue et fiche courante préservée sur réponses simulées";
    } finally {
      garde.reponse.resolve();
      fixture.gardeFiche = null;
    }
  } else {
    await attendreMotifs({ diagramme: motifsSocle.diagramme, serie: motifsSocle.serie });
    resultat.diagramme = motifsSocle.diagramme;
    resultat.serie = motifsSocle.serie;
    resultat.retraitPendantLecture = "scénario SRC-4c-R4 à rejouer sur la tête intégrée";
  }
  await attendreMotifs({
    profil: resultat.capaciteNative === "disponible" ? profilNatif : motifsSocle.profil,
    "3d": motif3d,
  });

  const retrait = ligne(seconde.couche.titre).locator("[data-gd-source-retirer]");
  const [reponseRetrait] = await Promise.all([attendreEcriture(200, r0 + 3, [ref1, refDoc, refIntermediaire]), retrait.click()]);
  assert.deepEqual((await reponseRetrait.json()).retenues.map((r) => r.reference), [ref1, refDoc, refIntermediaire]);
  await ligne(seconde.couche.titre).waitFor({ state: "detached" });
  assert.deepEqual(fixture.ecritures.map(({ revision }) => revision), [r0, r0 + 1, r0 + 2, r0 + 2, r0 + 3]);
  assert.ok(journal.filter(({ methode }) => methode !== "GET" && methode !== "HEAD")
    .every(({ methode, chemin }) => methode === "PUT" && chemin === routeRetenuesModes), "Aucune mutation implicite ni acquisition");
  resultat.retrait = "suppression volontaire du seul couple visé";
  return resultat;
}

await mkdir(sortie, { recursive: true });
const navigateur = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  headless: true,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--host-resolver-rules=MAP * ~NOTFOUND"],
});
const rapport = {
  chromium: navigateur.version(), compilation: html.match(/name="fadi-build" content="([^"]+)"/)?.[1] ?? null,
  source4c: shaSrc4c, banc: "Application compilée, carte native et services synthétiques", scenarios: [],
};
try {
  rapport.scenarios.push(await scenario(navigateur, "fr", 1280));
  rapport.scenarios.push(await scenario(navigateur, "en", 390));
  rapport.scenarios.push(await scenario(navigateur, "fr", 390));
  rapport.scenarios.push(await scenario(navigateur, "en", 1280));
} finally {
  await navigateur.close();
  await writeFile(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2));
}
assert.equal(rapport.scenarios.filter(({ erreurs }) => erreurs.length).length, 0, "Recette navigateur Source");
