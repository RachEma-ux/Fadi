/** E55 (PLA-130, PLA-151) · Population dans l'onglet Source de GeoData (cinquième vue) et reprise dans l'étude
 * économique sur clic. Base locale où les fiches de population qualifiées de docs/geodata/sources sont publiées
 * (geodata:import-reference --archiver --livraison) ; sinon chaque jeu doit être refusé avec son motif.
 * Contrôles : rangée des cinq vues lisible à 390 (aucun bouton hors écran, cibles de 44 px), jeux publiés avec leur
 * source ou refusés avec leur motif, lecture par nom, anglais sans texte français ; images 390 et 1280, FR et EN. */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { publierPopulationFictive, retirerPopulationFictive } from "./lib-population-fictive.mjs";

const base = process.env.BASE_URL ?? "http://localhost:3001";
const sortie = process.env.OUT ?? "test-results";
// Par défaut (CI) : jeux FICTIFS publiés sur une base jetable ; POPULATION_FICTIVE=non lit les fiches qualifiées déjà importées.
const fictive = process.env.POPULATION_FICTIVE !== "non";
const nom = process.env.POPULATION_NOM ?? (fictive ? "témoin" : "Rabat");
mkdirSync(sortie, { recursive: true });
assert(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
const id = Date.now().toString(36);
if (fictive) {
  assert(["localhost", "127.0.0.1"].includes(new URL(process.env.DATABASE_URL).hostname));
  // L'import automatique publierait les vraies éditions par-dessus les jeux fictifs : la recette exige qu'il soit éteint.
  const { geodata } = await (await fetch(base + "/version/donnees")).json();
  assert.equal(geodata?.etat, "desactive", "Lancer l'API avec GEODATA_IMPORT_AUTO=non : import automatique « " + geodata?.etat + " »");
}
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  if (fictive) await publierPopulationFictive();
  for (const langue of ["fr", "en"]) for (const largeur of [390, 1280]) {
    const p = await navigateur.newPage({ viewport: { width: largeur, height: largeur === 390 ? 844 : 900 }, deviceScaleFactor: 2 });
    // Le premier dessin de la carte (WebGL logiciel, 1 280 px en densité 2) occupe la page 20 s et plus : aucune attente ne
    // mesure ici une durée, elles laissent seulement ce dessin finir.
    p.setDefaultTimeout(90_000);
    await p.goto(base + "/inscription");
    await p.locator("[data-choix-langue]").selectOption(langue);
    await p.waitForFunction(l => document.documentElement.lang === l, langue);
    await inscrireDansLaPage(p, `pop-${largeur}${langue}-${id}@example.test`, "geodata-recette-123", base, { dejaSurLaPage: true });
    await p.waitForURL(/\/(accueil|projets)/);
    await p.goto(base + "/geodata/source");
    const modes = p.locator("[data-gd-source-mode]");
    await p.locator("[data-gd-source-mode='population']").waitFor();
    // Quatre vues secondaires pliées : toutes dans l'écran, cibles d'au moins 44 px.
    const boites = await modes.evaluateAll(bs => bs.map(b => { const r = b.getBoundingClientRect(); return { mode: b.dataset.gdSourceMode, gauche: r.left, droite: r.right, haut: r.top, hauteur: r.height }; }));
    assert.equal(boites.length, 4, JSON.stringify(boites));
    for (const b of boites) {
      assert.ok(b.gauche >= 0 && b.droite <= largeur + 0.5, `${b.mode} hors écran à ${largeur} px : ${JSON.stringify(b)}`);
      assert.ok(b.hauteur >= 44, `${b.mode} : ${b.hauteur} px`);
    }
    const rangees = new Set(boites.map(b => Math.round(b.haut))).size;
    // Aucun mot coupé : un mot seul tient sur une seule ligne dans son bouton.
    const coupes = await modes.evaluateAll(bs => bs.flatMap(b => {
      const r = document.createRange();
      return [...b.textContent.matchAll(/\S+/g)].filter(m => {
        const t = [...b.childNodes].find(n => n.nodeType === 3 && n.textContent.includes(m[0])) ?? b.firstChild;
        if (!t || t.nodeType !== 3) return false;
        const i = t.textContent.indexOf(m[0]);
        r.setStart(t, i); r.setEnd(t, i + m[0].length);
        return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size > 1;
      }).map(m => m[0]);
    }));
    assert.deepEqual(coupes, [], `mots coupés à ${largeur} px`);
    await modes.first().scrollIntoViewIfNeeded();
    await p.screenshot({ path: join(sortie, `geodata-population-vues-${largeur}-${langue}.png`) });
    await p.locator("[data-gd-source-mode='population']").click();
    const vue = p.locator("[data-gd-population]");
    await vue.locator("[data-gd-population-jeu]").first().waitFor();
    const jeux = await vue.locator("[data-gd-population-jeu]").evaluateAll(ls => ls.map(l => ({ cle: l.dataset.gdPopulationJeu, etat: l.dataset.etat, texte: l.textContent })));
    for (const j of jeux) assert.ok(j.etat === "publie" ? /RGPH|WorldPop|HCP|Haut-Commissariat|Licence|Licence/i.test(j.texte) || j.texte.length > 20 : j.texte.length > 10, JSON.stringify(j));
    assert.ok(jeux.some(j => /ghsl/i.test(j.cle) && j.etat !== "publie"), "GHSL doit être refusé : " + JSON.stringify(jeux.map(j => [j.cle, j.etat])));
    if (fictive) assert.deepEqual([jeux.length, jeux.filter(j => j.etat === "publie").length], [6, 5], JSON.stringify(jeux.map(j => [j.cle, j.etat])));
    await vue.locator("[data-gd-population-saisie]").fill(nom);
    await vue.locator("[data-gd-population-lire]").click();
    await attendu(vue.locator("[data-gd-population-unite]").first().waitFor(), "population : unité lue");
    const unites = await vue.locator("[data-gd-population-unite]").count();
    // L'exemple fictif est sous le champ, pas à côté du bouton.
    const sous = await vue.evaluate(v => v.querySelector("[data-gd-population-exemple]").getBoundingClientRect().top
      - v.querySelector("[data-gd-population-saisie]").getBoundingClientRect().bottom);
    assert.ok(sous >= 0 && sous < 24, `exemple à ${sous} px sous le champ`);
    if (fictive) {
      assert.equal(unites, 1);
      assert.match(await vue.locator("[data-gd-population-unite]").first().textContent(), /Ville témoin/);
      // Commune sans contour du nom cherché : montrée, et le nombre des communes absentes sous les résultats.
      await vue.locator("[data-gd-population-sans-contour='01103']").getByText(langue === "fr" ? /Contour non disponible/ : /Boundary not available/).waitFor();
      await vue.locator("[data-gd-population-couverture='1']").getByText(langue === "fr" ? /1 commune du recensement/ : /1 census commune/).waitFor();
      // L'écart des communes est dit, jamais réparti.
      await vue.getByText(langue === "fr" ? /non réparti/ : /not distributed/).first().waitFor();
    }
    if (langue === "en") {
      // L'anglais se pose après le rendu : attendre qu'il ne reste aucun texte français, sinon nommer ceux qui restent.
      const releve = () => vue.evaluate(v => [...v.querySelectorAll("p, h4, label, button, dt")].map(e => e.textContent.trim())
        .filter(t => /\b(Population légale|recensement|Lire la population|refusé|Comparaison des niveaux|Saisissez|personnes|Contour)\b/.test(t)));
      let francais = await releve();
      for (const limite = Date.now() + 5_000; francais.length && Date.now() < limite;) { await p.evaluate(() => new Promise(requestAnimationFrame)); francais = await releve(); }
      assert.deepEqual(francais, []);
      // Nombres à l'anglaise (« 871,063 »), jamais l'espace fine française.
      const nombresFr = await vue.evaluate(v => (v.innerText.match(/\d[\u202f\u00a0]\d{3}/g) ?? []));
      assert.deepEqual(nombresFr, []);
    }
    await p.screenshot({ path: join(sortie, `geodata-population-${largeur}-${langue}.png`) });
    await vue.locator("[data-gd-population-saisie]").scrollIntoViewIfNeeded();
    await p.screenshot({ path: join(sortie, `geodata-population-lecture-${largeur}-${langue}.png`) });
    // Étude économique, onglet Données : rien n'est lu à l'ouverture, la reprise demande un clic.
    await p.goto(base + "/studio/analyse-economique");
    await p.locator("[data-studio-economie-onglet='donnees']").click();
    const bloc = p.locator("[data-studio-population]");
    await bloc.waitFor();
    assert.equal(await bloc.locator("[data-studio-population-unite]").count(), 0);
    await bloc.locator("[data-studio-population-nom]").fill(nom);
    await bloc.locator("[data-studio-population-chercher]").click();
    await bloc.locator("[data-studio-population-unite], [data-studio-population-vide]").first().waitFor();
    const reprises = await bloc.locator("[data-studio-population-reprendre]").count();
    // Champ et bouton séparés d'au moins 8 px.
    const ecart = await bloc.evaluate(b => b.querySelector("[data-studio-population-chercher]").getBoundingClientRect().top
      - b.querySelector("[data-studio-population-nom]").getBoundingClientRect().bottom);
    assert.ok(ecart >= 8, `écart champ / bouton : ${ecart} px`);
    if (fictive) {
      assert.equal(reprises, 1);
      await bloc.locator("[data-studio-population-sans-contour='01103']").waitFor();
      assert.equal(await bloc.locator("[data-studio-population-reprendre='01103']").count(), 0);
      await bloc.locator("[data-studio-population-couverture='1']").waitFor();
    }
    await bloc.scrollIntoViewIfNeeded();
    await p.screenshot({ path: join(sortie, `studio-population-${largeur}-${langue}.png`) });
    console.log(`✓ ${langue} · ${largeur} px : cinq vues dans l'écran (${rangees} rangée(s)), ${jeux.length} jeux (${jeux.filter(j => j.etat === "publie").length} publiés), GHSL refusé, « ${nom} » : ${unites} unité(s) ; étude : ${reprises} reprise(s) proposée(s), aucune sans clic`);
    await p.close();
  }
} finally {
  await navigateur.close();
  if (fictive) await retirerPopulationFictive();
}
