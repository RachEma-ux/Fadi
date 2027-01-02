/**
 * Essais serveur et navigateur des lignes restantes de la matrice GeoData (A04, A05, A09, A14, B07, B18, B24, C01, D01,
 * X01, X06), un par ligne, sur le critère de V01-MATRICE-CLOTURE.tsv. Un essai qui montre l'absence d'une fonction
 * l'écrit « manque » : il échoue le jour où la fonction arrive, et la ligne est alors à relire.
 *
 * Tout est réel (serveur, base, navigateur), sauf l'écran de C01, où une couleur est retirée de la réponse pour montrer
 * une catégorie non reconnue. Témoins synthétiques, et une source publiée du dépôt pour B24. Base jetable uniquement.
 *   FADI_RECETTE_JETABLE=oui BASE_URL=… node --import tsx apps/web/e2e/geodata-archimap.mjs
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { cercleWgs84, COMPOSITION_INITIALE, longueurM } from "@parcours/geodata-model";
import { cameraGeoData, LIRE_CAMERA } from "./lib-camera-geodata.mjs";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const base = process.env.BASE_URL ?? "http://127.0.0.1:3001";
assert.ok(process.env.FADI_RECETTE_JETABLE === "oui" && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base), "Base jetable locale obligatoire");
const captures = process.env.OUT ?? null;
if (captures) mkdirSync(captures, { recursive: true });

/** Point à (est, nord) mètres d'un lieu, rayons de courbure WGS 84 à sa latitude. */
const LIEU = [-7.6, 33.5];
const E2 = 0.0066943799901413165, A = 6378137, PHI = (LIEU[1] * Math.PI) / 180;
const W = Math.sqrt(1 - E2 * Math.sin(PHI) ** 2);
const xy = (e, n) => [LIEU[0] + ((e / ((A / W) * Math.cos(PHI))) * 180) / Math.PI, LIEU[1] + ((n / ((A * (1 - E2)) / W ** 3)) * 180) / Math.PI];
const boite = (o, s, e, n) => ({ type: "Polygon", coordinates: [[xy(o, s), xy(e, s), xy(e, n), xy(o, n), xy(o, s)]] });
const objet = (code, geometry, plus = {}) => ({ type: "Feature", properties: { code, ...plus }, geometry });
const proche = (obtenu, attendu, relatif, quoi) =>
  assert.ok(Math.abs(obtenu - attendu) <= attendu * relatif, `${quoi} : ${obtenu} au lieu de ${attendu}`);

const constats = [];
const ligne = (id, verdict, texte) => { constats.push(id); console.log(`✓ ${id} ${verdict} : ${texte}`); };

const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }));

/** Compte jetable et ses appels, avec la vraie session. */
async function ouvrirCompte(prefixe) {
  const contexte = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  const page = await contexte.newPage();
  const compte = { email: `${prefixe}-${randomUUID()}@example.com`, password: "archimap-" + randomUUID() };
  assert.equal((await inscrireAvecContexte(page.request, base, compte)).status, 201, "inscription du compte jetable");
  const appel = async (methode, chemin, data, attendu) => {
    const r = await page.request.fetch(`${base}/geodata/api/${chemin}`, { method: methode, headers: { origin: base }, ...(data === undefined ? {} : { data }) });
    const texte = await r.text();
    assert.equal(r.status(), attendu, `${methode} ${chemin} ${texte.slice(0, 300)}`);
    return { corps: texte ? JSON.parse(texte) : null, octets: texte.length };
  };
  return {
    page,
    lire: async (chemin, attendu = 200) => (await appel("GET", chemin, undefined, attendu)).corps,
    peser: (chemin) => appel("GET", chemin, undefined, 200),
    post: async (chemin, data, attendu = 201) => (await appel("POST", chemin, data, attendu)).corps,
    put: async (chemin, data, attendu = 200) => (await appel("PUT", chemin, data, attendu)).corps,
    patch: async (chemin, data, attendu = 200) => (await appel("PATCH", chemin, data, attendu)).corps,
  };
}

try {
  const c = await ouvrirCompte("archimap");
  assert.equal((await c.page.goto(base + "/geodata/api/espace")).status(), 200);
  const importer = async (titre, features, compte = c) => {
    const recu = await compte.post("imports", { requestId: randomUUID(), nomFichier: "temoin.geojson", contenu: JSON.stringify({ type: "FeatureCollection", features }) });
    assert.equal(recu.etat, "valide", JSON.stringify(recu).slice(0, 300));
    return compte.post(`imports/${recu.id}/confirmer`, { titre });
  };
  const zone = (nom, geometrie) => c.post("zones", { nature: "zone", nom, geometrie, provenance: "dessin" });
  const couche = (k, style = { mode: "simple", couleur: "#2b8cbe" }) => ({ coucheId: k.coucheId, versionId: k.versionId, visible: true, opacite: 1, filtre: null, style });
  const composer = (couches, plus = {}) => ({ ...COMPOSITION_INITIALE, camera: { lon: LIEU[0], lat: LIEU[1], zoom: 16, cap: 0 }, couches, ...plus });

  // A04 : le cercle et le rectangle déclarés sont gardés, ainsi que les mesures du contour relu.
  {
    const rayon = 100, centre = { lon: LIEU[0], lat: LIEU[1] };
    const formeRonde = { type: "cercle", centre, rayonM: rayon };
    const formeDroite = { type: "rectangle", centre, estOuestM: 120, nordSudM: 80 };
    const rond = await c.post("zones", { nature: "zone", nom: "Cercle témoin", forme: formeRonde, provenance: "coordonnees" });
    const droit = await c.post("zones", { nature: "zone", nom: "Rectangle témoin", forme: formeDroite, provenance: "coordonnees" });
    const libre = await zone("Contour témoin", boite(-60, -40, 60, 40));
    const { zones } = await c.lire("zones");
    const relire = (z) => zones.find((x) => x.id === z.id);
    const tour = (z) => longueurM(relire(z).geometrie.coordinates[0].map(([lon, lat]) => ({ repere: "geographic", lon, lat })));
    assert.deepEqual(relire(rond).forme, formeRonde);
    assert.deepEqual(relire(droit).forme, formeDroite);
    assert.equal(relire(libre).forme, null, "un contour libre ne déclare aucune forme");
    proche(relire(rond).aireM2, Math.PI * rayon ** 2, 0.01, "aire du cercle");
    proche(tour(rond), 2 * Math.PI * rayon, 0.01, "périmètre du cercle");
    proche(relire(droit).aireM2, 120 * 80, 0.001, "aire du rectangle");
    proche(tour(droit), 400, 0.001, "périmètre du rectangle");
    ligne("A04", "constat", "cercle et rectangle relus avec leur forme saisie, aire et périmètre comparés aux valeurs attendues, contour libre sans forme");
  }

  // A05 : le site se déplace librement, sa place est relue séparément et la zone reste intacte.
  {
    const compte = await ouvrirCompte("archimap-sites");
    const etude = await compte.post("zones", { nature: "zone", nom: "Zone du site", geometrie: boite(-200, -200, 200, 200), provenance: "dessin" });
    const forme = (g) => ({ repere: "geographic", ...g });
    const site = await compte.post("sites", { nom: "Site témoin", origine: "dessin", geometrie: forme(boite(-20, -20, 20, 20)) });
    const place = async () => (await compte.lire("sites-zones")).places[site.id];
    assert.deepEqual(await place(), { etat: "dedans", zone: { id: etude.id, nom: etude.nom } });
    const deplace = await compte.put(`sites/${site.id}`, { nom: "Site témoin", origine: "dessin", geometrie: forme(boite(980, -20, 1020, 20)), revisionAttendue: site.revision });
    assert.equal(deplace.revision, site.revision + 1);
    const intacte = (await compte.lire("zones")).zones.find((z) => z.id === etude.id);
    assert.deepEqual([intacte.revision, intacte.geometrie], [etude.revision, etude.geometrie], "déplacer le site ne touche pas la zone");
    assert.ok(!/zone|inclus|dehors|hors/i.test(JSON.stringify({ ...deplace, geometrie: null, nom: null })), "la réponse d'écriture ne contient aucune qualification de place");
    const hors = await place();
    assert.equal(hors.etat, "hors");
    assert.deepEqual(hors.zone, { id: etude.id, nom: etude.nom });
    assert.ok(Number.isFinite(hors.distanceM) && hors.distanceM > 0, "distance hors de la zone");
    ligne("A05", "constat", "site et zone indépendants, déplacement accepté et révision du site seule modifiée, place lue de dedans à hors avec distance");
  }

  // A09 : 16 km² mesurés, chronométrés, avec les octets reçus, la mémoire de la page et l'avertissement de lecture.
  {
    const quadrillage = [];
    for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) {
      quadrillage.push(objet(`q${i}-${j}`, boite(-2000 + i * 100, -2000 + j * 100, -1900 + i * 100, -1900 + j * 100)));
    }
    const grille = await importer("Quadrillage de 16 km²", quadrillage);
    const grande = await zone("Zone de 16 km²", boite(-2000, -2000, 2000, 2000));
    proche(grande.aireM2, 16e6, 0.001, "aire de la grande zone");
    const depart = performance.now();
    const analyse = await c.post("analyses", { zoneId: grande.id, coucheId: grille.coucheId });
    const dureeMs = Math.round(performance.now() - depart);
    const { resultat } = analyse;
    assert.ok(resultat.unitesIntersectees >= 1600, "les 1 600 unités sont comptées");
    assert.ok(resultat.aireHorsCouvertureM2 !== null && resultat.aireHorsCouvertureM2 < 16e6 * 0.001, "la zone est couverte en entier");
    // La lecture d'objets à l'emprise est bornée : au-delà, le refus dit son motif au lieu de rendre une partie.
    const [o, s] = xy(-2000, -2000), [e, n] = xy(2000, 2000);
    const refus = await c.lire(`couches/${grille.coucheId}/objets-emprise/compte?version=${grille.versionId}&bbox=${[o, s, o + 0.01, s + 0.01].join(",")}&zone=${grande.id}`, 400);
    assert.ok(JSON.stringify(refus).includes("zone-au-dela-de-la-limite"), JSON.stringify(refus));
    assert.ok(e > o && n > s);
    const carte = await c.post("cartes", { nom: "16 km²", composition: composer([couche(grille)], { camera: { lon: LIEU[0], lat: LIEU[1], zoom: 13, cap: 0 } }) });
    let octets = 0, reponses = 0;
    const peser = async (r) => {
      if (!r.url().includes("/geodata/api/")) return;
      const corps = await r.body().catch(() => null);
      if (corps) { octets += corps.length; reponses++; }
    };
    c.page.on("response", peser);
    const ouverture = performance.now();
    const cheminTuile = `/geodata/api/tuiles/${encodeURIComponent(grille.coucheId)}/`;
    await Promise.all([
      c.page.waitForResponse((r) => r.ok() && new URL(r.url()).pathname.startsWith(cheminTuile)),
      c.page.goto(`${base}/geodata#carte=${carte.id}`),
    ]);
    await c.page.locator("canvas.maplibregl-canvas").waitFor();
    await c.page.waitForLoadState("networkidle");
    const ouvertureMs = Math.round(performance.now() - ouverture);
    c.page.off("response", peser);
    const memoireMo = await c.page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576));
    assert.ok(octets > 0 && reponses > 0 && memoireMo > 0);
    ligne("A09", "constat", `16 km², 1 600 unités : analyse en ${dureeMs} ms, carte ouverte en ${ouvertureMs} ms, ${Math.round(octets / 1024)} Kio en ${reponses} réponses, ${memoireMo} Mo de mémoire de page ; lecture d'objets refusée avec son motif au-delà de la limite`);
  }

  // B07 : empreinte témoin mesurée et comparée à la surface écrite sur l'unité.
  {
    const bati = await importer("Empreinte témoin", [objet("bat-1", boite(-10, -5, 10, 5), { surface_m2: "200" })]);
    const autour = await zone("Autour du bâtiment", boite(-50, -50, 50, 50));
    const { resultat } = await c.post("analyses", { zoneId: autour.id, coucheId: bati.coucheId });
    const [unite] = resultat.unites;
    const [oo, ss] = xy(-50, -50), [ee, nn] = xy(50, 50);
    const lus = await c.lire(`couches/${bati.coucheId}/objets-emprise?version=${bati.versionId}&bbox=${[oo, ss, ee, nn].join(",")}`);
    const etiquette = Number(lus.objets[0].proprietes.surface_m2);
    assert.equal(resultat.unites.length, 1);
    proche(unite.aireUniteM2, etiquette, 0.001, "surface mesurée et surface écrite");
    proche(unite.aireIntersectionM2, etiquette, 0.001, "empreinte entière dans la zone");
    ligne("B07", "constat", `empreinte mesurée ${unite.aireUniteM2.toFixed(2)} m² pour ${etiquette} m² écrits`);
  }

  // B18 : quatre familles activées ensemble ; la part couverte est mesurée, la famille absente de la zone est dite.
  {
    const familles = [["Eau", boite(-100, -100, 0, 0)], ["Parcs", boite(0, -100, 100, 0)], ["Bois", boite(-100, 0, 0, 50)], ["Agriculture", boite(5000, 5000, 5100, 5100)]];
    const posees = [];
    for (const [titre, forme] of familles) posees.push(await importer(titre, [objet(titre, forme)]));
    const carte = await c.post("cartes", { nom: "Occupation du sol", composition: composer(posees.map((k) => couche(k))) });
    assert.equal((await c.lire(`cartes/${carte.id}`)).composition.couches.filter((k) => k.visible).length, 4);
    const sol = await zone("Zone d'occupation", boite(-100, -100, 100, 100));
    const parts = [];
    for (const k of posees) {
      const { resultat } = await c.post("analyses", { zoneId: sol.id, coucheId: k.coucheId });
      parts.push([resultat.unitesIntersectees, 1 - resultat.aireHorsCouvertureM2 / resultat.aireZoneM2]);
    }
    for (const [i, part] of [[0, 0.25], [1, 0.25], [2, 0.125]]) {
      assert.equal(parts[i][0], 1);
      proche(parts[i][1], part, 0.005, familles[i][0]);
    }
    assert.equal(parts[3][0], 0, "la famille absente n'a aucune unité");
    assert.ok(Math.abs(parts[3][1]) < 1e-6, "la zone entière est dite hors de sa couverture");
    ligne("B18", "constat", "quatre familles actives ; 25 %, 25 % et 12,5 % couverts, la quatrième dite absente de la zone");
  }

  // B24 : établissements de santé comptés par catégorie, comparés au fichier publié du dépôt.
  {
    const fichier = fileURLToPath(new URL("../../../docs/geodata/sources/donnees/osm-mar-etablissements-sante.geojson", import.meta.url));
    const source = JSON.parse(readFileSync(fichier, "utf8"));
    // L'emprise la plus dense du fichier, cherchée sans rien supposer des lieux.
    const cote = 0.018, mailles = new Map();
    for (const f of source.features) {
      const [x, y] = f.geometry.coordinates, cle = `${Math.floor(x / cote)},${Math.floor(y / cote)}`;
      mailles.set(cle, [...(mailles.get(cle) ?? []), f]);
    }
    const [cle, dedans] = [...mailles].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1))[0];
    const [mx, my] = cle.split(",").map(Number);
    const bbox = [mx * cote, my * cote, (mx + 1) * cote, (my + 1) * cote].join(",");
    const attendus = {};
    for (const f of dedans) attendus[f.properties.amenity] = (attendus[f.properties.amenity] ?? 0) + 1;
    assert.ok(Object.keys(attendus).length >= 2, "au moins deux catégories dans l'emprise");
    const sante = await importer("Santé", source.features);
    const compter = async (valeurs) => (await c.lire(`couches/${sante.coucheId}/objets-emprise/compte?version=${sante.versionId}&bbox=${bbox}${valeurs}`)).nombre;
    let somme = 0;
    for (const [categorie, nombre] of Object.entries(attendus)) {
      const compte = await compter(`&propriete=amenity&valeurs=${encodeURIComponent(categorie)}`);
      assert.equal(compte, nombre, categorie);
      somme += compte;
    }
    assert.equal(await compter(""), somme, "les catégories sont disjointes et complètes");
    ligne("B24", "constat", `${somme} équipements, ${Object.entries(attendus).map(([k, v]) => `${v} ${k}`).join(", ")}, égaux au fichier publié`);
  }

  // C01 : couleur par défaut, deux catégories, puis la couleur d'une catégorie non reconnue.
  {
    // Compte à part : aucune zone d'étude ne teinte la carte par-dessus la couche.
    const peintre = await ouvrirCompte("archimap-couleurs");
    const trois = await importer("Trois catégories", [-120, 0, 120].map((x, i) => objet("abc"[i], boite(x - 40, -40, x + 40, 40))), peintre);
    const cartes = {
      simple: await peintre.post("cartes", { nom: "Couleur unie", composition: composer([couche(trois)]) }),
      categories: await peintre.post("cartes", { nom: "Par catégorie", composition: composer([couche(trois, { mode: "categories" })]) }),
    };
    // Une couche importée reçoit ses codes de Fadi : 1, 2, 3, dans l'ordre du fichier.
    assert.deepEqual((await peintre.lire(`couches/${trois.coucheId}/categories`)).categories.map((k) => k.code), ["1", "2", "3"]);
    /**
     * Ordre rare, rendu certain : la carte enregistrée est reçue, puis le moteur est créé avant que React ait rendu la page.
     * Le module du moteur attend la réponse, et les tâches de React attendent la toile du moteur.
     */
    const moteurAvantRendu = async (page, id) => {
      let recue, retenus = 0;
      const reponse = new Promise((r) => { recue = r; });
      await page.exposeFunction("fadiCarteRecue", () => recue());
      await page.addInitScript((id) => {
        let retenir = false;
        const attente = [], Canal = window.MessageChannel, lire = Response.prototype.json;
        window.MessageChannel = class extends Canal {
          constructor() {
            super();
            // Retenir à la remise, pas à l'envoi : une tâche déjà partie rendrait la page.
            const { set } = Object.getOwnPropertyDescriptor(MessagePort.prototype, "onmessage");
            Object.defineProperty(this.port1, "onmessage", { set: (f) => set.call(this.port1, (e) => { if (retenir) attente.push(() => f(e)); else f(e); }) });
          }
        };
        Response.prototype.json = async function () {
          const corps = await lire.call(this);
          if (this.url.endsWith(`/cartes/${id}`)) { retenir = true; void window.fadiCarteRecue(); }
          return corps;
        };
        new MutationObserver(() => {
          if (!retenir || !document.querySelector("canvas.maplibregl-canvas")) return;
          retenir = false;
          window.fadiRetenus = attente.length;
          for (const f of attente.splice(0)) f();
        }).observe(document, { childList: true, subtree: true });
      }, id);
      await page.route(/\/assets\/moteur-maplibre-[^/]*\.js$/, async (route) => { retenus += 1; await reponse; await route.continue(); });
      page.verifierOrdre = async () => {
        assert.equal(retenus, 1, "le module du moteur a attendu la carte");
        assert.ok((await page.evaluate(() => window.fadiRetenus)) > 0, "le moteur est né avant le rendu de la carte reçue");
      };
    };
    /** Couleurs peintes au centre des trois carrés, puis entre deux carrés (le fond), lues dans l'image de la page. */
    const couleurs = async (carte, sansCode, avantRendu = false) => {
      // Le service worker garde le module du moteur : sans lui, l'ordre des réponses se règle.
      const page = avantRendu ? await (await browser.newContext({ storageState: await peintre.page.context().storageState(), viewport: { width: 1280, height: 900 }, serviceWorkers: "block" })).newPage()
        : await peintre.page.context().newPage();
      if (avantRendu) await moteurAvantRendu(page, carte.id);
      await page.route(`**/couches/${trois.coucheId}/categories`, async (route) => {
        const r = await route.fetch(), corps = await r.json();
        await route.fulfill({ response: r, json: { categories: corps.categories.filter((k) => k.code !== sansCode) } });
      });
      await page.goto(`${base}/geodata#carte=${carte.id}`);
      const toile = page.locator("canvas.maplibregl-canvas").first();
      await toile.waitFor();
      const lire = async () => {
        const image = (await page.screenshot({ type: "png" })).toString("base64"), cadre = await toile.boundingBox();
        // À la latitude du lieu, au zoom 16, tuiles de 512 px : mètres par pixel de la projection Web Mercator.
        const mpp = (2 * Math.PI * A * Math.cos(PHI)) / (512 * 2 ** 16);
        return page.evaluate(async ({ image, points }) => {
          const img = await createImageBitmap(await (await fetch("data:image/png;base64," + image)).blob());
          const t = new OffscreenCanvas(img.width, img.height).getContext("2d");
          t.drawImage(img, 0, 0);
          return points.map(([x, y]) => [...t.getImageData(x, y, 1, 1).data.slice(0, 3)].join(","));
        }, { image, points: [-120, 0, 120, 60].map((m) => [Math.round(cadre.x + cadre.width / 2 + m / mpp), Math.round(cadre.y + cadre.height / 2 + 12)]) });
      };
      // La carte est peinte quand deux lectures de suite donnent la même chose, les carrés distincts du fond.
      let avant = "", lues = [];
      for (let i = 0; i < 40; i++) {
        const [a, b, c3, fond] = await lire();
        lues = [a, b, c3];
        const cle = lues.join(" ");
        if (cle === avant && !lues.includes(fond) && (carte === cartes.simple || new Set(lues).size > 1)) break;
        avant = cle;
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      }
      await page.verifierOrdre?.();
      if (captures) await page.screenshot({ path: `${captures}/c01-${avantRendu ? "moteur-avant-rendu" : carte.id === cartes.simple.id ? "unie" : sansCode ? "non-reconnue" : "categories"}.png` });
      await (avantRendu ? page.context() : page).close();
      return lues;
    };
    const unie = await couleurs(cartes.simple, null);
    assert.equal(new Set(unie).size, 1, `couleur unie : ${unie}`);
    const parCategorie = await couleurs(cartes.categories, null);
    assert.equal(new Set(parCategorie).size, 3, `trois catégories distinctes : ${parCategorie}`);
    assert.ok(!parCategorie.includes(unie[0]), "aucune catégorie reconnue ne prend la couleur par défaut");
    assert.deepEqual(await couleurs(cartes.categories, null, true), parCategorie, "carte reçue avant la création du moteur : même vue, mêmes couleurs");
    // La vue entière passe au moteur : un petit déplacement au clavier fait relire son cap et son inclinaison.
    const inclinee = await peintre.post("cartes", { nom: "Carte inclinée", composition: composer([couche(trois)], { camera: { lon: LIEU[0], lat: LIEU[1], zoom: 16, cap: 20, inclinaison: 30 } }) });
    const penchee = await (await browser.newContext({ storageState: await peintre.page.context().storageState(), viewport: { width: 1280, height: 900 }, serviceWorkers: "block" })).newPage();
    await moteurAvantRendu(penchee, inclinee.id);
    await penchee.goto(`${base}/geodata#carte=${inclinee.id}`);
    await penchee.locator("[data-gd-etat-moteur=pret]").waitFor();
    await penchee.verifierOrdre();
    await penchee.locator("canvas.maplibregl-canvas").first().focus();
    const depart = await cameraGeoData(penchee);
    await penchee.keyboard.press("ArrowRight");
    await penchee.waitForFunction(`${LIRE_CAMERA} !== ${JSON.stringify(depart)}`);
    assert.match(await cameraGeoData(penchee), /,16,20,30$/, "carte inclinée reçue avant la création du moteur : zoom, cap et inclinaison gardés");
    await penchee.context().close();
    const sansC = await couleurs(cartes.categories, "3");
    assert.deepEqual(sansC, [parCategorie[0], parCategorie[1], unie[0]], "la catégorie non reconnue prend la couleur par défaut, les autres gardent la leur");
    ligne("C01", "constat", "couleur par défaut, catégories distinctes, catégorie non reconnue à la couleur par défaut");
  }

  const tiers = await ouvrirCompte("archimap-tiers");
  // A14 : plus de cent couches au catalogue, la limite par composition inchangée.
  {
    const objets = [objet("u", boite(-5, -5, 5, 5))], posees = [];
    for (let i = 0; i < 101; i++) posees.push(await importer(`Volume ${String(i).padStart(3, "0")}`, objets));
    const depart = performance.now();
    const { corps, octets } = await c.peser("catalogue?q=volume");
    const dureeMs = Math.round(performance.now() - depart);
    const indexees = new Set(corps.couches.map((k) => k.id ?? k.coucheId));
    assert.ok(posees.every((k) => indexees.has(k.coucheId)), "les 101 couches sont au catalogue");
    assert.equal((await tiers.lire("catalogue?q=volume")).couches.length, 0, "le second compte n'en voit aucune");
    await c.post("cartes", { nom: "Vingt", composition: composer(posees.slice(0, 20).map((k) => couche(k))) });
    await c.post("cartes", { nom: "Vingt et une", composition: composer(posees.slice(0, 21).map((k) => couche(k))) }, 400);
    ligne("A14", "constat", `101 couches lues en ${dureeMs} ms, ${Math.round(octets / 1024)} Kio ; 20 couches par carte acceptées, 21 refusées`);
  }

  // D01 : familles recensées par un identifiant stable, chacune rejouée sur une zone autorisée.
  const fond = await importer("Fond du diagramme", [objet("f", boite(-80, -80, 80, 80))]);
  const surZone = composer([couche(fond, { mode: "categories" })]);
  const etude = await zone("Zone du diagramme", boite(-50, -50, 50, 50));
  {
    const demande = { definition: null, selection: { zoneId: etude.id, revision: etude.revision, carte: surZone } };
    const [une, deux] = [await c.post("catalogue-thematique", demande, 200), await c.post("catalogue-thematique", demande, 200)];
    const noms = une.familles.map((f) => f.famille);
    assert.equal(new Set(noms).size, 36);
    assert.deepEqual(deux.familles.map((f) => f.famille), noms, "mêmes identifiants, même ordre");
    const pretes = une.familles.filter((f) => f.disponible);
    assert.ok(une.familles.every((f) => f.disponible || (f.motif && f.condition)), "chaque famille absente dit pourquoi");
    assert.ok(pretes.length < 29, "au moins 29 familles seraient prêtes : relire D01");
    ligne("D01", "manque", `36 familles recensées, ${pretes.length} prête sans donnée de plus sur cette zone ; les autres disent leur motif`);
  }

  // X06 : un fond de surfaces et une voie sortent en 3D, chacun dans son calque ; la voie reste une ligne, à sa longueur.
  {
    const voie = await importer("Voie", [objet("v", { type: "LineString", coordinates: [xy(-40, 0), xy(40, 0)] })]);
    const presentee = composer([fond, voie].map((k) => couche(k, { mode: "categories" })));
    const carte = await c.post("cartes", { nom: "Voie", composition: presentee });
    const decoupee = await c.post("decoupages/zones", { nom: "Zone de la voie", forme: boite(-50, -50, 50, 50) });
    const definition = {
      format: "geospatial-diagram/1", id: "voie", revision: 1, gabarit: { id: "superposition", version: "1" },
      demande: { format: "geospatial-diagram-reference/1", zone: decoupee, composition: { carteId: carte.id, revision: carte.revision },
        methode: { id: "gde-intersection-laea", version: "2" } },
      sources: [fond, voie].map(({ coucheId, versionId, empreinte }) => ({ coucheId, versionId, empreinte, analytique: true,
        spatial: { crsSource: "OGC:CRS84", unite: "deg", vertical: { etat: "sans objet" },
          repereLocal: { id: "laea-zone", origine: [0, 0, 0], axes: ["E", "N", "Z"], unite: "m", transformation: { id: "laea-wgs84-zone", version: "1" } } } })),
      decoupage: { mode: "zone", tolerance: 0, unite: "m" }, disponibilite: { etat: "disponible" }, resultats: [],
      presentation: { carte: presentee, legende: [], masque: null, projection: "orthographique", espacementM: 0, annotations: [] },
    };
    definition.resultats = [(await c.post("decoupages", definition, 200)).reference];
    const d = await c.post("diagrammes", { nom: "Voie", zoneId: decoupee.zoneId, revisionZone: decoupee.revision, carte: presentee, mode: "polygone",
      traces: ["sommets", "contour"].map((type) => ({ type, visible: true, opacite: 1 })),
      feuille: { gabarit: "superposition", version: "1", orientation: "portrait", legende: "dessous", terrain: null }, definition }, 200);
    const verdict = await c.post(`diagrammes/${d.id}/${d.revision}/exports`, { format: "glb", espacementM: 0 });
    assert.equal(verdict.etat, "autorise", JSON.stringify(verdict.refus));
    const glb = await (await c.page.request.get(base + verdict.fichier)).body();
    const gltf = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString("utf8").trimEnd());
    const traces = gltf.meshes.flatMap((m) => m.primitives).filter((p) => p.mode === 1);
    assert.equal(traces.length, 1, "une seule ligne, celle de la voie");
    const { min, max } = gltf.accessors[traces[0].attributes.POSITION];
    proche(Math.hypot(...max.map((v, i) => v - min[i])), 80, 0.001, "longueur de la voie en 3D");
    assert.deepEqual(gltf.nodes.filter((n) => n.extras?.coucheId && n.extras?.rang !== undefined).map((n) => n.extras.coucheId).sort(), [fond.coucheId, voie.coucheId].sort());
    ligne("X06", "constat", "un fond de surfaces et une voie sortent ensemble en 3D, un calque chacun ; la voie reste une ligne de 80 m");
  }

  // X01 : image de la carte téléchargée, taille de la vue ou taille choisie (E64), attribution jointe, fond non exportable refusé.
  {
    const carte = await c.post("cartes", { nom: "Export témoin", composition: surZone });
    const verdict = await c.post("exports", { carteId: carte.id, revisionAttendue: carte.revision });
    assert.equal(verdict.etat, "autorise");
    const interdit = await c.post("cartes", { nom: "Fond interdit", composition: { ...surZone, fond: "navigateur:maptiler:rues" } });
    const refus = await c.post("exports", { carteId: interdit.id, revisionAttendue: interdit.revision });
    assert.equal(refus.etat, "refuse");
    assert.ok(refus.refus[0].motif);
    const exporter = async (largeur) => {
      const page = await c.page.context().newPage();
      await page.setViewportSize({ width: largeur, height: 900 });
      await page.goto(`${base}/geodata#carte=${carte.id}`);
      const toile = page.locator("canvas.maplibregl-canvas").first();
      await toile.waitFor();
      await page.waitForLoadState("networkidle");
      await page.locator("[data-gd-menu]").click();
      if (!(await page.locator("[data-gd-volet='export']").isVisible())) await page.locator("[data-gd-menu-cartes]").click();
      await page.locator("[data-gd-volet='export']").click();
      const image = async () => {
        const attendu = page.waitForEvent("download");
        await page.locator("[data-gd-exporter]").click();
        const octets = readFileSync(await (await attendu).path());
        assert.equal(octets.subarray(1, 4).toString(), "PNG");
        await page.locator("[data-gd-export-ok]").waitFor();
        return [octets.readUInt32BE(16), octets.readUInt32BE(20)];
      };
      const taille = await image();
      await page.locator("[data-gd-export-taille]").selectOption("0");
      const choisie = await image();
      const ecran = await toile.evaluate((t) => t.width);
      const lien = await page.locator("[data-gd-export-ok] a").getAttribute("href");
      const fiche = await (await page.request.get(base + lien)).text();
      assert.ok(fiche.includes("Fond du diagramme"), "la fiche nomme la source");
      await page.close();
      return { taille, choisie, ecran };
    };
    const [grand, petit] = [await exporter(1280), await exporter(1000)];
    assert.notEqual(grand.taille[0], petit.taille[0], "à la taille de la vue, l'image suit la fenêtre");
    assert.deepEqual([grand.choisie, petit.choisie], [[1920, 1080], [1920, 1080]], "une taille choisie ne dépend pas de la fenêtre");
    ligne("X01", "constat", `1 920 × 1 080 pixels quelle que soit la fenêtre ; à la taille de la vue, images de ${grand.taille.join(" × ")} et ${petit.taille.join(" × ")} pixels ; attribution jointe, fond non exportable refusé`);
  }

  assert.deepEqual([...constats].sort(), ["A04", "A05", "A09", "A14", "B07", "B18", "B24", "C01", "D01", "X01", "X06"]);
  console.log("Matrice GeoData : onze lignes essayées.");
} finally {
  await browser.close();
}
