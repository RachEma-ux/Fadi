#!/usr/bin/env node
/**
 * SRC-3a, SU-7. Après compilation du web, lancer avec Node et, au besoin, CHROMIUM_PATH et OUT.
 * Application et moteur WebGL réels. Session, API et fournisseur de tuiles simulés par Playwright.
 * Le site est déjà actif côté API. L'import et le cycle de vie restent couverts par recette-p118.mjs.
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { adresseSansPosition, cameraGeoData, LIRE_CAMERA } from "./lib-camera-geodata.mjs";
import { demandeDesReliefs } from "./lib-lecture-position.mjs";

const dist = fileURLToPath(new URL("../dist", import.meta.url));
const sortie = resolve(process.env.OUT || "atelier-captures/geodata-source-contexte");
const html = readFileSync(join(dist, "index.html"), "utf8");
mkdirSync(sortie, { recursive: true });
const base = "https://application.invalid";
const raster = "https://raster.invalid";
const attribution = "SU7-RASTER";
// Une tuile unie de 1 px, sans cartographie ni géographie réelle.
const tuile = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4+ewxAAU+AqP9WxASAAAAAElFTkSuQmCC", "base64");

// Deuxième contour et rayons du témoin synthétique de recette-p118.mjs.
const anneau = [[0.10, 0.10], [0.11, 0.10], [0.11, 0.11], [0.10, 0.11], [0.10, 0.10]];
const site = {
  id: "e0201622-ce7b-4aae-9728-1ebb008aaa11", nom: "SU7", actif: true, revision: 2, portee: "privee", origine: "kml",
  geometrie: { repere: "geographic", type: "Polygon", coordinates: [anneau] },
  perimetres: [{ echelle: "local", rayonM: 300 }, { echelle: "urbain", rayonM: 1500 },
    { echelle: "territorial", rayonM: null }, { echelle: "regional", rayonM: null }],
  creeLe: "2026-01-01T00:00:00Z", modifieLe: "2026-01-01T00:00:00Z",
};
const fonds = [
  { id: "neutre", libelle: "Fond neutre", type: "neutre", tuiles: null, attribution: "", export: true, zoomMax: null },
  { id: "temoin", libelle: "Raster SU7", type: "raster", tuiles: [raster + "/{z}/{x}/{y}.png"], attribution, export: false, zoomMax: 17 },
];
const reponses = {
  "/auth/me": { id: "su7", email: "su7@example.test", displayName: "SU7", platformRole: "user", status: "active", emailVerified: true },
  "/notifications": { seenAt: null, items: [] }, "/projects": [],
  "/geodata/api/espace": { espace: { id: "su7", type: "personnel", creeLe: site.creeLe }, roles: [], capacites: [], fonds, geocodage: { externe: false, message: "" } },
  "/geodata/api/categories": { categories: [], affectations: {}, modifiable: false },
  "/geodata/api/catalogue": { couches: [], suivant: null }, "/geodata/api/zones": { zones: [] }, "/geodata/api/analyses": { analyses: [] },
  "/geodata/api/territoires": { pays: [] }, "/geodata/api/territoires/contours-pays": { pays: [] },
  "/geodata/api/registre-sources": { registre: null }, "/geodata/api/registre/projections": { regroupements: null },
  "/geodata/api/source/retenues": { revision: 0, retenues: [] },
  "/geodata/api/registre/natures": { regroupements: null, natures: [] }, "/geodata/api/registre/metier": { regroupements: null, domaines: [], statut: null },
  "/geodata/api/registre/referentiels": { regroupements: null, referentiels: [] }, "/geodata/api/registre/selection": { regroupements: null },
};

const PLACES = "/geodata/api/sites-zones";

async function intercepter(contexte, r, attente) {
  // Compter dès l'émission (y compris les requêtes ensuite annulées), pas seulement les réponses.
  contexte.on("request", req => {
    const url = new URL(req.url());
    if (!/^https?:$/.test(url.protocol)) return;
    if (url.origin !== base) r.externes.push({ phase: r.phase, url: req.url() });
    if ((req.method() !== "GET" && !demandeDesReliefs(req)) || url.pathname.includes("/acquisitions")) r.erreurs.push(req.method() + " " + url.pathname);
    if (url.pathname.startsWith("/geodata/api/")) r.lectures.push(url.pathname);
  });
  await contexte.routeWebSocket("**/*", ws => {
    r.erreurs.push("WebSocket " + ws.url());
    void ws.close();
  });
  await contexte.route("**/*", async route => {
    const req = route.request();
    const { origin, pathname, search } = new URL(req.url());
    if (req.method() === "GET" || demandeDesReliefs(req)) {
      if (origin === raster && /^\/\d+\/\d+\/\d+\.png$/.test(pathname) && !search) {
        return route.fulfill({ contentType: "image/png", body: tuile, headers: { "Access-Control-Allow-Origin": base } });
      }
      if (origin === base) {
        if (req.isNavigationRequest() && pathname === "/geodata") return route.fulfill({ contentType: "text/html; charset=utf-8", body: html });
        if (pathname === "/geodata/api/sites") {
          await attente;
          return route.fulfill({ json: { sites: [site], garde: { actif: true, motif: "SU7" } } });
        }
        // Place du site par rapport aux zones (E65) : l'espace témoin n'a aucune zone, la réponse exacte du service.
        if (pathname === PLACES && !search) return route.fulfill({ json: { places: { [site.id]: { etat: "sans-zone" } } } });
        if (pathname === "/geodata/api/tableau-de-bord") {
          return route.fulfill({ status: 404, json: { error: "not_found", message: "Aucun tableau de bord en base pour ce pays." } });
        }
        // Aucune clé de fond fournie par la plateforme : la réponse exacte du service, sans clé inventée.
        if (pathname === "/geodata/api/cle-maptiler" && search === "?usage=fond") {
          return route.fulfill({ status: 404, json: { error: "non_fournie", message: "Aucune clé MapTiler n'est fournie par la plateforme." } });
        }
        // Le mode Profil lit les reliefs publiés : cette recette n'en publie aucun.
        if (pathname === "/geodata/api/terrain/jeux") return route.fulfill({ json: { jeux: [] } });
        if (Object.hasOwn(reponses, pathname)) return route.fulfill({ json: reponses[pathname] });
        const fichier = resolve(dist, "." + decodeURIComponent(pathname));
        if (fichier.startsWith(dist + sep) && existsSync(fichier) && statSync(fichier).isFile()) return route.fulfill({ path: fichier });
      }
    }
    r.erreurs.push("Requête inattendue " + req.url());
    return route.abort("blockedbyclient");
  });
}

// Lecture passive des mutations. Le contrôle d'attribution de MapLibre se met à jour
// à la fin de l'application du fond, après removeLayer et removeSource du raster.
async function observerMoteur(page) {
  return page.evaluateHandle(() => {
    const moteur = document.querySelector("[data-gd-moteur]");
    const trace = [];
    const observateur = new MutationObserver(liste => {
      for (const m of liste) {
        if (m.attributeName === "class" && m.target.matches(".maplibregl-ctrl-attrib.maplibregl-attrib-empty")) trace.push("retrait");
        if (m.attributeName === "data-gd-site-prive-carte" && moteur.getAttribute(m.attributeName)) trace.push("contour");
        if (m.attributeName === "data-gd-zoom") trace.push("zoom " + m.oldValue + " vers " + m.target.dataset.gdZoom);
      }
    });
    observateur.observe(moteur.parentElement, { subtree: true, attributeOldValue: true, attributeFilter: ["class", "data-gd-site-prive-carte", "data-gd-zoom"] });
    return { moteur, trace };
  });
}

async function naviguer(page) {
  const canvas = page.locator("[data-gd-moteur] canvas.maplibregl-canvas");
  const point = await canvas.evaluate(c => {
    const b = c.getBoundingClientRect();
    for (const dx of [0.5, 0.25, 0.65, 0.15]) for (const dy of [0.5, 0.7, 0.4, 0.6]) {
      const x = b.x + dx * b.width, y = b.y + dy * b.height;
      if (document.elementFromPoint(x, y) === c && document.elementFromPoint(x + 40, y + 15) === c) return { x, y };
    }
  });
  assert.ok(point, "Surface interactive de carte disponible");
  // Le moteur préserve son tampon WebGL pour l'export. Sur fond neutre, le
  // contour et les périmètres sont les seuls signes. Contrôler leur déplacement.
  const pixels = () => canvas.evaluate(c => c.toDataURL());
  const avant = await pixels();
  const zoom = () => page.locator("[data-gd-zoom]").getAttribute("data-gd-zoom");
  const initial = await zoom();
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 40, point.y + 15, { steps: 10 });
  await page.mouse.up();
  await page.waitForFunction(image => document.querySelector("[data-gd-moteur] canvas").toDataURL() !== image, avant);
  assert.equal(await zoom(), initial, "Le panoramique seul conserve le zoom");
  await page.mouse.wheel(0, -450);
  await page.waitForFunction(z => Number(document.querySelector("[data-gd-zoom]").dataset.gdZoom) > Number(z), initial);
  return { avant: initial, apres: await zoom() };
}

const navigateur = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--host-resolver-rules=MAP * ~NOTFOUND"],
});
const rapport = { chromium: navigateur.version(), compilation: html.match(/name="fadi-build" content="([^"]+)"/)?.[1], scenarios: [] };
const anglais = JSON.parse(readFileSync(new URL("../src/lib/i18n/en.json", import.meta.url), "utf8"));
async function scenario(langue, mobile) {
  const cas = langue + "-" + (mobile ? "mobile" : "bureau");
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  const r = { cas, viewport, phase: "installation", lectures: [], externes: [], erreurs: [], captures: [] };
  rapport.scenarios.push(r);
  const contexte = await navigateur.newContext({ viewport, isMobile: mobile, hasTouch: mobile, serviceWorkers: "block", locale: langue === "fr" ? "fr-FR" : "en-GB" });
  const { promise, resolve: communiquerSite } = Promise.withResolvers();
  await intercepter(contexte, r, promise);
  const page = await contexte.newPage();
  page.on("pageerror", e => r.erreurs.push(e.message));
  page.setDefaultTimeout(12000);
  const L = s => page.locator(s);
  const section = L("[data-gd-contexte]");
  const bouton = L("[data-gd-contexte-site]");
  const annuler = L("[data-gd-contexte-annuler]");
  const accepter = L("[data-gd-contexte-accepter]");
  const moteur = L("[data-gd-moteur]");
  const fond = () => L("[data-gd-mini-fond]").getAttribute("data-gd-fond-actif");
  const zoom = () => L("[data-gd-zoom]").getAttribute("data-gd-zoom");
  const etat = () => L("[data-gd-contexte-etat]").innerText();
  const actif = () => section.getAttribute("data-gd-contexte");
  const libelle = fr => langue === "fr" ? fr : anglais[fr];
  // La carte passe du globe au site privé dès que la lecture du site aboutit.
  const verifierAttribution = async () => {
    const credit = moteur.locator(".maplibregl-ctrl-attrib-inner").filter({ hasText: attribution });
    await credit.waitFor({ state: "visible" });
    const texte = await credit.boundingBox();
    const carte = await L(".gd-carte").boundingBox();
    assert.ok(texte && carte && texte.x >= carte.x && texte.y >= carte.y &&
      texte.x + texte.width <= carte.x + carte.width + 1 && texte.y + texte.height <= carte.y + carte.height + 1,
      "Attribution intégralement dans la carte");
    for (const selecteur of ["[data-gd-barre-outils]", "[data-gd-barre-recherche]"]) {
      const b = await L(selecteur).boundingBox();
      assert.ok(b && (b.x >= texte.x + texte.width || texte.x >= b.x + b.width ||
        b.y >= texte.y + texte.height || texte.y >= b.y + b.height), "Attribution dégagée de " + selecteur);
    }
    return texte;
  };
  // Sans carte graphique, la page demande ses images bien plus vite qu'elles ne se dessinent, et une capture attend toute la
  // file. Lire un pixel rend la main quand les images déjà demandées sont dessinées : la capture garde son délai pour elle.
  const carteDessinee = async () => {
    let garde;
    const trop = new Promise((_, non) => { garde = setTimeout(() => non(new Error("Carte toujours pas dessinée après 60 s")), 60_000); });
    const lecture = moteur.locator("canvas.maplibregl-canvas").first().evaluate(c => {
      const g = c.getContext("webgl2") ?? c.getContext("webgl");
      g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4));
    });
    try { await Promise.race([lecture, trop]); } finally { clearTimeout(garde); }
  };
  const capture = async nom => {
    await carteDessinee();
    const fichier = cas + "-" + nom + ".png";
    await page.screenshot({ path: join(sortie, fichier), animations: "disabled" });
    r.captures.push(fichier);
    const alerte = L("[data-gd-puce-site-prive]");
    const puce = await alerte.boundingBox(), barre = await L("[data-gd-barre-recherche]").boundingBox();
    assert.ok(puce && barre && puce.x + puce.width <= barre.x, "La mini-barre ne masque pas la puce du site privé");
    assert.ok(await alerte.evaluate(e => e.scrollWidth <= e.clientWidth), "Avertissement du site privé lisible en entier");
    assert.ok(await section.evaluate(e => e.scrollWidth <= e.clientWidth && e.getBoundingClientRect().right <= innerWidth + 1), "Contexte sans débordement");
  };
  const focus = async element => {
    await element.waitFor();
    assert.ok(await element.evaluate(e => e === document.activeElement && e.matches(":focus-visible") && parseFloat(getComputedStyle(e).outlineWidth) >= 3), "Focus visible de 3 px sur " + await element.innerText());
  };
  try {
    await page.goto(base + "/geodata");
    if (langue === "en") {
      const choix = L("[data-choix-langue]");
      await choix.waitFor({ state: "attached" });
      if (!(await choix.isVisible())) await L("[aria-controls='fadi-topbar-autres']").click();
      await choix.selectOption("en");
    }
    await L("html[lang=" + langue + "] [data-gd-etat-moteur=pret]").waitFor();
    await L("[data-gd-mini-fond]").click();
    await L("[data-gd-fond-choix=temoin]").click();
    await moteur.locator(".maplibregl-ctrl-attrib:not(.maplibregl-attrib-empty)").filter({ hasText: attribution }).waitFor({ state: "attached" });
    const camera = async () => (await cameraGeoData(page))?.split(",").map(Number);
    const publique = await camera();
    assert.equal(publique?.length, 4, "Caméra initiale de la carte");
    await L("[data-gd-onglet-page=source]").click();
    await section.waitFor();
    assert.ok(r.lectures.includes("/geodata/api/sites") && await bouton.isDisabled(), "Statut du site en attente, cadrage désactivé");
    assert.ok(!r.lectures.includes(PLACES), "Aucune place demandée tant que le site n'est pas lu");
    assert.ok(!await moteur.getAttribute("data-gd-site-prive-carte"));
    r.attributionEnAttente = await verifierAttribution();
    communiquerSite();
    await L("[data-gd-contexte-site]:enabled").waitFor();
    await L("[data-gd-puce-site-prive]").waitFor();
    assert.equal(await L("[data-gd-source-bloc]").count(), 4);
    assert.equal(await L(".gd-rotation-source").count(), 0);
    assert.ok(await L("[data-gd-contexte-bloc]").isDisabled());
    assert.equal(await L("[data-gd-contexte-vide]").innerText(), libelle("Blocs non définis"));
    assert.equal(await bouton.innerText(), libelle("Cadrer le site privé"));
    const carte = await L(".gd-carte").boundingBox(), panneau = await L("[data-gd-source-panel]").boundingBox();
    assert.ok(mobile ? carte.y + carte.height <= panneau.y + 1 : carte.x + carte.width <= panneau.x + 1, "Disposition de la carte et de Source");
    await page.waitForLoadState("networkidle");
    const initial = await etat(), zoomInitial = await zoom();
    assert.deepEqual(await L("[data-gd-contexte-etat] dt").allInnerTexts(), ["Emprise", "Nature", "Statut", "Révision"].map(libelle));
    assert.deepEqual(await L("[data-gd-contexte-etat] dd").allInnerTexts(), Array(4).fill(libelle("Non évalué")));
    r.initial = initial;
    const verifierAttente = async () => {
      assert.equal(await actif(), "vide");
      assert.equal(await etat(), initial);
      assert.equal(await fond(), "temoin");
      assert.equal(await zoom(), zoomInitial);
      assert.ok(!await moteur.getAttribute("data-gd-site-prive-carte"), "Pas de contour privé sur le raster");
    };
    await verifierAttente();
    await capture("contexte");
    r.attribution = await verifierAttribution();
    r.territoire = await L("[data-gd-source-panel] .gd-source-synthese dt").first().innerText();
    assert.equal(r.territoire, langue === "en" ? "Territory" : "Territoire", "Territoire traduit dans la synthèse");
    assert.ok(r.externes.length > 0, "Le raster témoin a demandé des tuiles");
    const journal = await observerMoteur(page);
    // L'éditeur existant du site ne doit pas permettre un cadrage implicite sur le raster.
    r.phase = "volet";
    await page.keyboard.press("Alt+b");
    await L("[data-gd-site-ouvrir='" + site.id + "']").click();
    await L("[data-gd-site-formulaire='" + site.id + "']").waitFor();
    assert.ok(await L("[data-gd-site-fond-neutre]").isVisible(), "Fond neutre proposé dans le volet");
    // Laisser passer les 600 ms du fitBounds de l'adaptateur, même en l'absence de mouvement.
    await page.waitForTimeout(750);
    await verifierAttente();
    await page.keyboard.press("Alt+b");
    await L("[data-gd-site-prive]").waitFor({ state: "hidden" });
    await L("[data-gd-contexte-site]:enabled").waitFor();
    await verifierAttente();
    assert.deepEqual(await journal.evaluate(j => j.trace), [], "Pas de cadrage privé via Alt+B sur fond externe");
    r.phase = "choix";
    await bouton.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await focus(bouton);
    for (const touche of ["Enter", "Escape", "Tab"]) {
      await page.keyboard.press("Enter");
      await annuler.waitFor();
      await focus(annuler);
      assert.equal(await annuler.innerText(), langue === "fr" ? "Annuler" : "Cancel");
      assert.equal(await accepter.innerText(), libelle("Activer le fond neutre et cadrer"));
      await verifierAttente();
      if (touche === "Enter") await capture("fond-neutre-proposition");
      await page.keyboard.press(touche);
      if (touche === "Tab") {
        await focus(accepter);
        r.phase = "transition";
        await page.keyboard.press("Enter");
      } else {
        await annuler.waitFor({ state: "hidden" });
        await focus(bouton);
        await verifierAttente();
      }
    }
    await L("[data-gd-contexte=prive]").waitFor();
    await L("[data-gd-site-prive-carte='3']").waitFor();
    await page.waitForFunction(z => Number(document.querySelector("[data-gd-zoom]").dataset.gdZoom) > Number(z), zoomInitial);
    assert.equal(await fond(), "neutre");
    assert.equal(await moteur.locator(".maplibregl-ctrl-attrib.maplibregl-attrib-empty").count(), 1);
    r.ordre = await journal.evaluate(j => j.trace);
    assert.ok(r.ordre[0] === "retrait" && r.ordre.includes("contour") && r.ordre.some(e => e.startsWith("zoom ")), "Retrait effectif du raster avant géométrie et cadrage " + r.ordre);
    const prive = await etat();
    r.prive = prive;
    assert.deepEqual(await L("[data-gd-contexte-etat] dd").allInnerTexts(), [...["Site de projet", "Site privé", "Privé"].map(libelle), String(site.revision)]);
    assert.deepEqual(await section.locator("button[aria-pressed]").allInnerTexts(),
      [libelle("Périmètre local") + " 300 m", libelle("Périmètre urbain") + " 1500 m"]);
    await capture("fond-neutre-actif");
    r.phase = "navigation";
    r.zoom = await naviguer(page);
    assert.equal(await etat(), prive);
    assert.equal(await actif(), "prive");
    assert.equal(await moteur.getAttribute("data-gd-site-prive-carte"), "3");
    assert.ok(await journal.evaluate(j => j.moteur === document.querySelector("[data-gd-moteur]")), "Moteur conservé");
    await section.getByRole("button", { name: libelle("Périmètre urbain") + " 1500 m" }).click();
    await L("[data-gd-contexte=perimetre]").waitFor();
    assert.ok((await etat()).includes(libelle("Périmètre urbain")));
    await page.waitForFunction(z => Number(document.querySelector("[data-gd-zoom]").dataset.gdZoom) < Number(z), r.zoom.apres);
    await L("[data-gd-contexte-unite]").click();
    await L("[data-gd-contexte=vide]").waitFor();
    await L("[data-gd-site-prive-carte='3']").waitFor({ state: "detached" });
    assert.ok(!await moteur.getAttribute("data-gd-site-prive-carte"));
    assert.equal(await etat(), initial);
    assert.equal(await fond(), "neutre");
    await bouton.click();
    await L("[data-gd-contexte=prive]").waitFor();
    assert.ok(!await annuler.isVisible(), "Déjà neutre, cadrage direct");
    await L("[data-gd-site-prive-carte='3']").waitFor();
    assert.equal(await etat(), prive);
    await page.waitForFunction(z => Number(document.querySelector("[data-gd-zoom]").dataset.gdZoom) === Number(z), r.zoom.avant);
    assert.equal(await fond(), "neutre");
    r.phase = "retour";
    await L("[data-gd-onglet-page=cartes]").click();
    await page.waitForFunction(LIRE_CAMERA);
    assert.deepEqual(await camera(), publique, "Aucune caméra privée dans la session au retour");
    assert.ok(adresseSansPosition(page.url()), "Aucune caméra dans l'adresse au retour");
    // Le zoom centré force le moteur à relire son propre centre après la restauration.
    await L("[data-gd-barre-outil=zoom-plus]").click();
    await page.waitForFunction(`Number((${LIRE_CAMERA})?.split(",")[2]) > ${publique[2]}`);
    const retour = await camera();
    assert.deepEqual(retour.slice(0, 2), publique.slice(0, 2), "Centre public effectivement rétabli");
    assert.equal(retour[2], publique[2] + 1);
    assert.equal(r.lectures.filter(l => l === PLACES).length, 1, "Place des sites demandée une seule fois");
    r.phase = "terminé";
  } catch (e) {
    r.erreurs.push(String(e.stack ?? e));
    await page.screenshot({ path: join(sortie, cas + "-interruption.png") }).catch(() => {});
  } finally {
    communiquerSite();
    await contexte.close();
  }
  if (r.externes.some(e => e.phase !== "installation" || !e.url.startsWith(raster + "/"))) r.erreurs.push("Sortie du choix au second cadrage ou hôte inattendu");
  console.log(cas, r.erreurs.length ? r.erreurs : "OK", r.captures.length, "captures");
}
try {
  for (const langue of ["fr", "en"]) for (const mobile of [false, true]) await scenario(langue, mobile);
} finally {
  await navigateur.close();
  writeFileSync(join(sortie, "rapport.json"), JSON.stringify(rapport, null, 2));
}
assert.equal(rapport.scenarios.filter(s => s.erreurs.length).length, 0, "Recette du contexte Source");
