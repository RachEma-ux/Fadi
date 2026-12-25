// C05-220 : mode Profil / Coupe de Source. Panneau Source réel, réponses GeoData synthétiques réservées à la recette
// (relief fictif, aucune donnée réelle, aucun appel hors de la page).
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";
import { parametresLus } from "./lib-lecture-position.mjs";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sortie = resolve(process.env.OUT || "atelier-captures/geodata-source-profil");
await mkdir(sortie, { recursive: true });
const zoneDe = (revision, cote) => ({ id: "z-1", revision, nature: "zone", nom: "Secteur témoin", provenance: "dessin",
  geometrie: { type: "Polygon", coordinates: [[[0, 0], [0, cote], [cote, cote], [0, 0]]] } });
const hote = `
  import { useState } from "react";
  import { createRoot } from "react-dom/client";
  import { demarrerTraductionDom } from "./src/lib/i18n/dom";
  import { Traducteur } from "./src/lib/i18n/traduire";
  import en from "./src/lib/i18n/en.json";
  import { SourcePanel } from "./src/modules/geodata/panneaux/SourcePanel";
  import "./src/style.css";
  import "./src/modules/geodata/geodata.css";
  if (document.documentElement.lang === "en") demarrerTraductionDom(new Traducteur(en));
  function Hote() {
    const [zone, fixerZone] = useState(null);
    window.fixerZone = fixerZone;
    const [ligne, fixerLigne] = useState(null);
    window.ligneCarte = ligne;
    return <main className="geodata-page" data-gd-onglet-actif="source"><div className="gd-corps">
      <div className="gd-carte" aria-hidden="true"></div>
      <SourcePanel zoneEtude={zone} onLigneProfil={fixerLigne}
        couches={[]} erreurCatalogue={null} territoire="Territoire témoin" zone={{ pays: "MA", code: null, rang: null }}
        carteDisponible onEmprises={() => {}} onRechargerCatalogue={() => {}} onCentrer={() => {}} />
    </div></main>;
  }
  createRoot(document.getElementById("app")).render(<Hote />);
`;
const bundle = await build({
  stdin: { contents: hote, loader: "tsx", resolveDir: web },
  outdir: sortie, bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic",
  loader: { ".md": "text", ".svg": "dataurl" }, define: { "process.env.NODE_ENV": '"production"' },
});
const ressource = (suffixe) => bundle.outputFiles.find((f) => f.path.endsWith(suffixe)).text;

const base = "http://127.0.0.1:9419";
const slashApi = "/geodata/api/";
const droits = { consultation: "autorise", calcul: "autorise", tuiles: "autorise" };
const source = { id: "source-test", titre: "Jeu de recette", producteur: "Producteur témoin", theme: "Test",
  couverture: "Territoire fictif", description: "Aucune donnée réelle" };
const version = { id: "v-1", libelle: "Version de recette", periode: "2024", droits, etat: "publiee", transformations: [],
  attribution: "Données fictives de recette", licence: "Licence de recette", source, synthetique: true };
const indicateur = { id: "i-1", titre: "Ménages", description: "Ménages du territoire de recette", unite: "ménages", denominateur: null,
  periode: "2024", theme: "Population", famille: "Ménages", modalite: null, milieu: "ensemble", sexe: "ensemble",
  nature: "source", methode: "Publication témoin", total: 30, absentes: 0 };
const couche = { id: "c-1", titre: "Équipements témoins", version, typeGeometrie: "point", niveau: null, niveauAdministratif: null,
  indicateurs: [indicateur], proprietesExposees: [], emprise: { type: "Polygon", coordinates: [[[0, 0], [0.01, 0], [0.01, 0.01], [0, 0.01], [0, 0]]] }, raster: null, styleDefaut: { mode: "simple", couleur: "#1a6b70" } };
const regroupements = { registreRevision: "test", revision: "test", chargeLe: "" };
const metier = { statut: null, motif: "matrice_metier_non_disponible" };
const reponses = {
  "registre-sources": { registre: { empreinte: "test", domaines: [], familles: [], sousFamilles: [], niveauxPreuve: [], sources: [], total: 0 } },
  "registre/natures": { regroupements, natures: [] },
  "registre/metier": { regroupements, metier, domaines: [] },
  "registre/referentiels": { regroupements, referentiels: [] },
  "registre/selection": { regroupements, metier, references: [], pairesRecouvrement: 0, territoireFiltre: null },
  "registre/projections": { regroupements, metier: { ...metier, domaines: [] }, natures: [], references: [] },
  "source/retenues": { revision: 1, retenues: [{ cle: JSON.stringify(["couche", couche.id, version.id]),
    reference: { type: "couche", coucheId: couche.id, versionId: version.id }, etat: "consultable", motif: null, motifRetrait: null,
    titre: couche.titre, fournisseur: source.producteur, version: version.libelle, territoire: source.couverture, periode: "2024", droits, limites: null }] },
  disponibilite: { matrice: { territoire: { pays: "MA", nom: "Territoire témoin", code: null, rang: null }, domaines: [], totaux: { publie: 0, verifie: 0 } },
    emprises: null, correspondances: null },
  catalogue: { couches: [couche], suivant: null },
  "couches/c-1": couche,
};
const relief = (versionId, titre, produit, options = {}) => ({
  versionId, cle: versionId, titre, produit, niveau: "leve-local", etiquette: "Données synthétiques — test seulement",
  pas: { metres: 30, declare: { valeur: 30, unite: "m" } }, unite: "m",
  referenceVerticale: { statut: "declaree", code: "TEST:1", libelle: "Système vertical fictif", origine: "documentation", source: "recette" },
  qualite: { etat: "non-evaluee", rmsez: null, p95: null, n: 0 }, precisionDeclaree: null, date: "2021", publieeLe: "2026-11-01T09:00:00.000Z",
  attribution: "Producteur témoin", licence: { nom: "Licence de recette", url: null }, acces: "local", couverture: null, droits,
  plageAltitude: [100, 200], courbes: { equidistanceMinimale: 10, calculees: [] }, empreinte: "a".repeat(64), ...options,
});
const TERRAIN = relief("r-terrain", "Relief témoin, terrain", "MNT"), SURFACE = relief("r-surface", "Relief témoin, surface", "MNS");
const DISTANT = relief("r-distant", "Relief témoin lu à distance", "MNT", { empreinte: null, acces: "a-la-demande" });
const REGIONAL = relief("r-regional", "Relief témoin régional", "MNS", { pas: { metres: 90, declare: { valeur: 90, unite: "m" } } });
const lien = (r) => ({ etat: "ouvert", versionId: r.versionId, empreinte: "a".repeat(64), produit: r.produit, titre: r.titre, emprise: [0, 0, 0.01, 0.01] });
const SANS_REFERENCE = relief("r-sans-reference", "Relief témoin sans système", "MNT", { referenceVerticale: { statut: "non-declaree", code: null, libelle: "", origine: "", source: "" } });
/** Profil fictif : 38 points, lacune de 180 m, du bord ouest au bord est. */
const profilDe = (corps) => {
  const points = Array.from({ length: 38 }, (_, i) => ({ chainage: i * 30, lon: corps.ligne[0][0], lat: corps.ligne[0][1],
    altitude: i >= 16 && i <= 20 ? null : 140 + 18 * Math.sin(i / 6) + i, source: corps.versionId, interpolee: false }));
  return { points, transitions: [], lacunes: [{ debut: 450, fin: 630 }], sources: [corps.versionId === "r-surface" ? SURFACE : TERRAIN], referencesEcartees: [],
    chainage: "mètres, projection transverse de Mercator locale (WGS 84) centrée sur le premier sommet", recu: { versionId: corps.versionId, empreinte: corps.empreinte, droits, echantillons: points.filter((p) => p.altitude !== null).map(({ lon, lat, altitude, source: s }) => ({ lon, lat, altitude, source: s })) } };
};

const textes = {
  fr: { aucun: "Aucun relief publié ne couvre la zone d’étude.", distant: "Aucun relief lisible ici : lu à distance, non vérifiable en entier", reference: "Aucun relief lisible ici : aucun système d’altitude déclaré",
    tracer: "Tracer le profil", change: "Le relief a changé depuis sa lecture. Relisez les reliefs.", relire: "Relire les reliefs", ecartes: "2 reliefs", surface: "MNS, surface avec bâtiments et végétation", regional: "Aucun relief lisible ici : réservé à la vue régionale", relie: "Relié à la donnée retenue", commune: "À travers la zone commune à la donnée et au relief",
    courte: "Ligne plus courte que le pas de la grille : aucun profil." },
  en: { aucun: "No published relief covers the study area.", distant: "No readable relief here : read remotely, cannot be fully verified", reference: "No readable relief here : no height system declared",
    tracer: "Draw the profile", change: "The relief has changed since it was read. Read the reliefs again.", relire: "Read the reliefs again", ecartes: "2 reliefs", surface: "DSM, surface with buildings and vegetation", regional: "No readable relief here : for regional views only", relie: "Linked to the selected data", commune: "Across the area shared by the data and the relief",
    courte: "Line shorter than the grid spacing: no profile." },
};

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true, args: ["--disable-webgl"] });
try {
  for (const lang of ["fr", "en"]) for (const largeur of [1280, 390]) {
    const m = textes[lang], mobile = largeur === 390;
    const contexte = await navigateur.newContext({ viewport: { width: largeur, height: mobile ? 844 : 900 }, deviceScaleFactor: mobile ? 2 : 1,
      isMobile: mobile, hasTouch: mobile, locale: lang === "en" ? "en-US" : "fr-FR", serviceWorkers: "block" });
    const page = await contexte.newPage();
    const erreurs = [], profils = [];
    let reliefLie = null, jeux = [], versionServeur = "a".repeat(64);
    page.on("pageerror", (e) => erreurs.push(e.message));
    await contexte.route("**/*", async (route) => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin !== base) { erreurs.push(`Requête inattendue ${url}`); return route.abort(); }
      if (url.pathname === "/geodata/source") return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0}#app>main{height:100dvh}</style></head><body><div id="app"></div></body></html>` });
      const chemin = url.pathname.slice(slashApi.length);
      if (chemin === "terrain/jeux") return route.fulfill({ json: { jeux: jeux.filter((j) => j.produit === parametresLus(req).get("produit")) } });
      if (chemin === "terrain/profil" && req.method() === "POST") {
        const corps = req.postDataJSON(); profils.push(corps);
        if (corps.empreinte !== versionServeur) return route.fulfill({ status: 409, json: { error: "empreinte_divergente", message: "L’empreinte demandée ne correspond pas au dérivé altitude." } });
        return route.fulfill({ json: profilDe(corps) });
      }
      if (chemin === "couches/c-1/table") return route.fulfill({ json: { page: 1, taille: 25, total: 0, lignes: [] } });
      if (chemin === "source/retenues" && reliefLie) { const { revision, retenues: [r0] } = reponses[chemin]; return route.fulfill({ json: { revision, retenues: [{ ...r0, relief: reliefLie }] } }); }
      if (req.method() === "GET" && Object.hasOwn(reponses, chemin)) return route.fulfill({ json: reponses[chemin] });
      erreurs.push(`Appel inattendu ${req.method()} ${chemin}`);
      return route.fulfill({ status: 404, json: {} });
    });
    const panneau = page.locator("[data-gd-source-panel]"), mode = panneau.locator('[data-gd-presentation-mode="profil"]');
    const bloc = panneau.locator("[data-gd-source-profil]"), choix = (nom) => bloc.locator(`[data-gd-source-profil-${nom}]`);
    const ouvrir = async () => {
      await page.goto(`${base}/geodata/source`);
      await page.addStyleTag({ content: ressource(".css") });
      await page.addScriptTag({ content: ressource(".js") });
      await panneau.waitFor();
    };
    const poserZone = (z) => page.evaluate((zone) => window.fixerZone(zone), z);
    const ferme = (t) => page.waitForFunction((attendu) => { const b = document.querySelector('[data-gd-presentation-mode="profil"]');
      return b?.disabled && document.getElementById(b.getAttribute("aria-describedby"))?.textContent.trim() === attendu; }, t);
    const ouvert = () => page.waitForFunction(() => document.querySelector('[data-gd-presentation-mode="profil"]')?.disabled === false);
    const ligneCarte = () => page.evaluate(() => window.ligneCarte);
    const capture = async (nom, cible) => { await cible.evaluate((t) => { t.scrollIntoView({ block: "start" }); window.scrollTo(0, 0); });
      await page.screenshot({ path: join(sortie, `${nom}-${lang}-${largeur}.png`) }); };
    await ouvrir();

    // 1. Sans relief admis : mode fermé, cause écrite.
    await poserZone(zoneDe(1, 0.01));
    await ferme(m.aucun);
    await capture("1-ferme", panneau.locator('[data-gd-source-bloc="presentation"]'));
    for (const [i, [jeu, motif]] of [[DISTANT, m.distant], [SANS_REFERENCE, m.reference], [REGIONAL, m.regional]].entries()) {
      jeux = [jeu]; await poserZone(zoneDe(2 + i, 0.011 + i / 1000));
      await ferme(motif);
    }
    // Deux reliefs écartés : la cause principale sur la commande, toutes les autres dans la liste pliée.
    jeux = [{ ...REGIONAL, referenceVerticale: SANS_REFERENCE.referenceVerticale }, DISTANT]; await poserZone(zoneDe(5, 0.015));
    await ferme(m.distant);
    const ecartesFermes = panneau.locator("[data-gd-source-profil-ecartes]");
    assert.equal(await ecartesFermes.evaluate((d) => d.open), false);
    await ecartesFermes.locator("summary").click();
    assert.deepEqual((await ecartesFermes.locator("li span").allTextContents()).map((t) => t.split(" ; ").length), [1, 2]);
    await capture("1b-ferme-causes", panneau.locator('[data-gd-source-bloc="presentation"]'));

    // 2. Reliefs admis : nature, système d'altitude et ligne visibles ; rien n'est lu sans un geste.
    jeux = [DISTANT, SANS_REFERENCE, TERRAIN, SURFACE]; await poserZone(zoneDe(6, 0.01));
    await ouvert();
    await mode.click();
    await choix("altitude").getByText("Système vertical fictif (TEST:1)", { exact: true }).waitFor();
    assert.deepEqual(profils, []);
    assert.deepEqual(await choix("relief").locator("option").evaluateAll((o) => o.map((x) => x.value)), ["r-terrain", "r-surface"]);
    await capture("2-choix", bloc);

    // 3. Coupe par le milieu de la zone, sur la version choisie seule ; lacune mesurée, chaînage et ligne sur la carte.
    await choix("tracer").click();
    await choix("resultat").waitFor();
    const { pas, ...demande } = profils.at(-1);
    assert.deepEqual(demande, { ligne: [[0, 0.005], [0.01, 0.005]], produit: "MNT", versionId: "r-terrain", empreinte: "a".repeat(64) });
    assert.ok(pas > 5 && pas < 6, `Pas ${pas}`);
    assert.deepEqual(await ligneCarte(), demande.ligne, "La ligne du profil ouvert va à la carte");
    assert.equal(await bloc.locator("[data-gd-profil-lacune]").count(), 1);
    assert.equal(await bloc.locator("[data-gd-profil-segment]").count(), 2, "La lacune coupe le trait");
    const reperes = await bloc.locator("[data-gd-profil-chainage]").allTextContents();
    assert.equal(reperes.length, 3); assert.equal(reperes[0], "0 m");
    assert.ok(reperes[2].replace(/\s/g, " ") === (lang === "en" ? "1.11 km" : "1,11 km"), `Fin ${reperes}`);
    await capture("3-profil", choix("resultat"));
    const axe = await bloc.locator("svg").first().evaluate((svg) => {
      const trait = svg.querySelector(".gd-profil-axes").getBoundingClientRect();
      const textes = [...svg.querySelectorAll("text")].map((t) => ({ texte: t.textContent, chainage: t.hasAttribute("data-gd-profil-chainage"), b: t.getBoundingClientRect() }));
      return { cadre: svg.getBoundingClientRect().left, trait: trait.left, textes: textes.map(({ texte, chainage, b }) => ({ texte, chainage, gauche: b.left, droite: b.right, hauteur: b.height })) };
    });
    assert.ok(axe.textes.filter((t) => !t.chainage && / m$/.test(t.texte)).every((t) => t.droite <= axe.trait && t.gauche >= axe.cadre), `Altitudes hors du trait ${JSON.stringify(axe)}`);
    assert.ok(axe.textes.every((t) => t.hauteur >= 12), `Textes du graphique ${JSON.stringify(axe)}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Aucun débordement");
    for (const c of await bloc.locator("button:visible, select:visible, summary:visible").all()) { const b = await c.boundingBox(); assert.ok(b.height >= 44, `Cible ${b.height}`); }

    // 4. Autre relief ou autre ligne : l'ancien profil disparaît, à l'écran et sur la carte.
    await choix("relief").selectOption("r-surface");
    await choix("nature").getByText(m.surface, { exact: true }).waitFor();
    assert.equal(await choix("resultat").count(), 0);
    await page.waitForFunction(() => window.ligneCarte === null);
    await choix("direction").selectOption("points");
    await choix("points").fill("0 0\n0.00001 0");
    await choix("tracer").click();
    await bloc.getByText(m.courte, { exact: true }).waitFor();
    assert.equal(profils.length, 1);
    await choix("points").fill("0 0\n0.01 0.01");
    await choix("tracer").click();
    await choix("resultat").waitFor();
    assert.deepEqual([profils.at(-1).produit, profils.at(-1).versionId, profils.at(-1).ligne], ["MNS", "r-surface", [[0, 0], [0.01, 0.01]]]);

    // 5. Relief remplacé ailleurs : refus expliqué ; la relecture garde le relief et la ligne choisis.
    versionServeur = "b".repeat(64); jeux = [DISTANT, SANS_REFERENCE, TERRAIN, { ...SURFACE, empreinte: versionServeur }];
    await choix("points").fill("0 0\n0.01 0.008");
    await choix("tracer").click();
    await bloc.getByRole("alert").getByText(m.change, { exact: true }).waitFor();
    assert.equal(await choix("resultat").count(), 0);
    await capture("4-relief-change", bloc.getByRole("alert"));
    await bloc.getByRole("button", { name: m.relire }).click();
    await choix("refus").waitFor({ state: "detached" });
    await page.waitForFunction(() => document.querySelector("[data-gd-source-profil-tracer]")?.disabled === false);
    assert.deepEqual([await choix("relief").inputValue(), await choix("direction").inputValue(), await choix("points").inputValue()], ["r-surface", "points", "0 0\n0.01 0.008"]);
    await choix("tracer").click();
    await choix("resultat").waitFor();
    assert.equal(profils.at(-1).empreinte, versionServeur);
    assert.equal(await choix("ecartes").locator("summary svg").count() > 0, true, "Icône de Fadi");
    assert.equal(await choix("ecartes").locator("summary").evaluate((s) => getComputedStyle(s).display !== "list-item" || getComputedStyle(s).listStyleType === "none"), true, "Pas de signe du navigateur");
    await choix("ecartes").locator("summary").getByText(m.ecartes, { exact: true }).click();
    assert.equal(await choix("ecartes").locator("li").count(), 2);
    await capture("5-ecartes", choix("ecartes"));

    // 6. Relief relié : proposé d'abord, coupe par la zone commune sans zone d'étude ; relief régional écarté dès qu'une zone est active, même relié.
    versionServeur = "a".repeat(64); jeux = [TERRAIN, SURFACE]; reliefLie = lien(SURFACE);
    await ouvrir(); await ouvert(); await mode.click();
    await choix("liaison").getByText(m.relie, { exact: true }).waitFor();
    assert.equal(await choix("relief").inputValue(), "r-surface");
    await bloc.getByText(m.commune, { exact: true }).waitFor();
    jeux = [REGIONAL]; reliefLie = lien(REGIONAL);
    await ouvrir(); await ouvert();
    await poserZone(zoneDe(7, 0.01));
    await ferme(m.regional);
    assert.deepEqual(erreurs, []);
    console.log(`OK Profil / Coupe ${lang} ${largeur}`);
    await contexte.close();
  }
} finally {
  await navigateur.close();
}
