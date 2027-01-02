#!/usr/bin/env node
/**
 * E45 (STU-158, STU-159, STU-162, STU-199, STU-268), sur la vraie API et sans réponse simulée : point récepteur et
 * obstacles saisis, durée d'exposition sur un instant, une journée et une année, neuf vues du même résultat sans aucun
 * calcul relancé, motif d'une vue impossible, saisie incomplète qui retient l'enregistrement, saisie retrouvée puis
 * retirée avec l'étude. Joué en français à 1280 px et en anglais à 390 px ; `ECRANS=tout` ajoute les deux autres
 * combinaisons. Lieu du cas de référence de la méthode solaire, obstacles fictifs.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/studio05-ombres node apps/web/e2e/studio05-ombres.mjs
 */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { listeFamilles, ouvrirSection } from "./lib-sections-pliees.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/studio05-ombres";
mkdirSync(OUT, { recursive: true });

const VUES = ["Plan 2D", "Axonométrie", "Perspective", "Coupe", "Éclaté", "Empilement", "Rayons X", "Façade", "Visite virtuelle"];
const OBSTACLES = [
  ["Immeuble est", "24", "-14", "12", "20", "20", "100", "116"],
  ["Mur sud", "-4", "-22", "26", "6", "0", "100", "108"],
];
const TEXTES = {
  fr: {
    enregistrer: "Enregistrer", ouvrir: "Ouvrir", vue: "Vue", latitude: "Latitude WGS 84 (°)", longitude: "Longitude WGS 84 (°)", fuseau: "Fuseau horaire IANA", date: "Date",
    emplacement: "Emplacement", quand: "Date et heure", recepteur: "Point récepteur", obstacles: "Obstacles", exposition: "Exposition",
    ajouter: "Ajouter un obstacle", retirer: "Retirer cet obstacle", repere: "Repère vertical", altitude: "Altitude du récepteur (m)", est: "Vers l’est (m)", nord: "Vers le nord (m)",
    instant: "Instant choisi", journee: "Journée type", annee: "Période annuelle", tableauJour: "Tableau de la journée", tableauAnnee: "Tableau de l’année",
    colonnes: ["Heure locale", "UTC", "Hauteur (°)", "Azimut (°)", "Soleil visible"], oui: "oui", non: "non",
    cache: /^Soleil caché à cet instant par : Immeuble est$/, visible: "À cet instant, le soleil est visible depuis le point récepteur.",
    surJournee: /^\d+ h \d\d sur la journée$/, surAnnee: /^\d[\d\s ]* h \d\d sur l’année$/u, nonEvalue: "Non évalué", nonSaisi: "Non saisi",
    limites: "Obstacles saisis par vous, non relevés ; terrain supposé plat. Le résultat ne vaut que dans ces conditions.",
    exemple: "Jour de l’année montré en exemple :", coupe: "Cette vue coupe la scène vers le soleil : prenez « Instant choisi » et une heure où il est levé.",
    vide: "Cette vue montre des obstacles : saisissez-en un dans « Ombres et exposition ».",
    incomplet: "Non évalué : complétez le repère vertical, le récepteur et chaque obstacle.", hauteur: "Non évalué : l’altitude du haut doit dépasser celle du bas.",
    retenu: "Le point récepteur ou un obstacle est à compléter dans Analyser avant l’enregistrement.",
    valeurs: "Ce résultat est une suite de valeurs, sans géométrie à dessiner : il reste affiché tel quel.", decimale: "101,5",
  },
  en: {
    enregistrer: "Save", ouvrir: "Open", vue: "View", latitude: "WGS 84 latitude (°)", longitude: "WGS 84 longitude (°)", fuseau: "IANA time zone", date: "Date",
    emplacement: "Location", quand: "Date and time", recepteur: "Receiver point", obstacles: "Obstacles", exposition: "Exposure",
    ajouter: "Add an obstacle", retirer: "Remove this obstacle", repere: "Vertical datum", altitude: "Receiver elevation (m)", est: "Eastwards (m)", nord: "Northwards (m)",
    instant: "Chosen time", journee: "Typical day", annee: "Whole year", tableauJour: "Day table", tableauAnnee: "Year table",
    colonnes: ["Local time", "UTC", "Altitude (°)", "Azimuth (°)", "Sun visible"], oui: "yes", non: "no",
    cache: /^Sun hidden at this time by: Immeuble est$/, visible: "At this time, the sun is visible from the receiver point.",
    surJournee: /^\d+ h \d\d over the day$/, surAnnee: /^\d[\d,]* h \d\d over the year$/, nonEvalue: "Not evaluated", nonSaisi: "Not entered",
    limites: "Obstacles entered by you, not surveyed; terrain assumed flat. The result holds only under these conditions.",
    exemple: "Day of the year shown as an example:", coupe: "This view cuts the scene towards the sun: use “Chosen time” and an hour when the sun is up.",
    vide: "This view shows obstacles: enter one in “Shadows and exposure”.",
    incomplet: "Not evaluated: complete the vertical datum, the receiver and each obstacle.", hauteur: "Not evaluated: the top elevation must be above the bottom elevation.",
    retenu: "The receiver point or an obstacle must be completed in Analyse before saving.",
    valeurs: "This result is a set of values, with no geometry to draw: it stays displayed as it is.", decimale: "101.5",
  },
};

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

async function jouer(langue, largeur) {
  const T = TEXTES[langue], anomalies = [];
  const contexte = await navigateur.newContext({ viewport: { width: largeur, height: 900 }, deviceScaleFactor: process.env.ECRANS === "tout" ? 2 : 1, serviceWorkers: "block" });
  const email = `ombres-${langue}-${largeur}-${randomUUID().slice(0, 8)}@example.test`;
  assert.equal((await inscrireAvecContexte(contexte.request, BASE, { email, password: randomBytes(18).toString("hex") })).status, 201);
  await contexte.addInitScript(l => localStorage.setItem("fadi.langue", l), langue);
  // Témoin des calculs : la position du soleil est la seule de l'écran à passer par Math.acos.
  await contexte.addInitScript(() => {
    const acos = Math.acos;
    window.calculsSolaires = 0;
    Math.acos = x => { window.calculsSolaires++; return acos(x); };
  });
  const page = await contexte.newPage();
  page.on("pageerror", e => anomalies.push(e.message));
  page.on("response", r => { if (r.url().startsWith(BASE) && r.status() >= 400) anomalies.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });

  const nomEtude = "Étude fictive des ombres";
  const cree = await contexte.request.post(BASE + "/studio05/api/studies", { headers: { origin: BASE }, data: {
    creationId: randomUUID(), sources: [], configuration: {
      schema: "studio05-brouillon/1", cadre: { nom: nomEtude, territoire: "", question: "", scenario: "A", phase: "Opportunité" }, revision: 0, references: [],
      poids: [0, 0, 0, 0], contraintes: true, mode: "Environnemental", vue: "Perspective",
      couleurs: { Bâti: "#c8c0b4", Végétation: "#a1b59a", Eau: "#b5d3d6", Voirie: "#e5e2db" }, recit: [],
    },
  } });
  assert.equal(cree.status(), 201, await cree.text());
  const { id } = await cree.json();
  const enregistree = async () => (await (await contexte.request.get(`${BASE}/studio05/api/studies/${id}`)).json()).configuration;

  const studio = page.locator(".analyse-sites"), etudes = page.locator("[data-etudes-section]");
  const onglet = nom => studio.locator(`nav a[href*="onglet=${nom}"]`).click();
  const famille = async numero => (await listeFamilles(studio)).locator("button").filter({ hasText: `${numero} · ` }).click();
  const soleil = studio.locator('[data-analyser-section="emplacement"]');
  const exacte = texte => new RegExp("^" + texte.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$");
  const section = titre => soleil.locator(".as-section-corps details.as-section-pliee").filter({ has: page.locator("summary .as-section-titre", { hasText: exacte(titre) }) });
  const deplier = titre => ouvrirSection(section(titre));
  const replier = async titre => { if (await section(titre).evaluate(d => d.open)) await section(titre).locator(":scope > summary").click(); };
  const resume = titre => section(titre).locator(":scope > summary .as-section-ligne");
  const attendre = (bloc, texte) => bloc.filter({ hasText: typeof texte === "string" ? exacte(texte) : texte }).first().waitFor();
  const heure = soleil.locator(".as-soleil-curseurs input[type=range]").nth(1);
  const vue = studio.locator(".as-controls select").nth(1);
  const scene = soleil.locator(".as-vue-soleil svg");
  const capture = async (nom, bloc = soleil) => {
    await page.setViewportSize({ width: largeur, height: 3400 });
    await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
    await bloc.screenshot({ path: `${OUT}/${nom}-${langue}-${largeur}.png` });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${nom} : la page ne défile pas de côté`);
    await page.setViewportSize({ width: largeur, height: 900 });
  };
  const ouvrirEtude = async () => {
    await page.goto(BASE + "/studio/analyse-sites?onglet=cadrer");
    await ouvrirSection(etudes);
    const choix = etudes.locator("select");
    await choix.locator("option").filter({ hasText: nomEtude }).waitFor({ state: "attached" });
    await choix.selectOption({ label: nomEtude });
    await etudes.getByRole("button", { name: T.ouvrir, exact: true }).first().click();
    await studio.locator("header").getByText(nomEtude, { exact: true }).waitFor();
    await onglet("analyser");
    await famille("10");
    await ouvrirSection(soleil);
  };
  const situer = async () => {
    await deplier(T.emplacement);
    await soleil.getByLabel(T.latitude).fill("39.742476");
    await soleil.getByLabel(T.longitude).fill("-105.1786");
    await replier(T.emplacement);
    await deplier(T.quand);
    await soleil.getByLabel(T.date, { exact: true }).fill("2026-03-21");
    await soleil.getByLabel(T.fuseau).fill("America/Denver");
    await heure.fill("600");
    await replier(T.quand);
  };
  const enregistrer = async () => {
    await onglet("cadrer");
    await ouvrirSection(etudes);
    await etudes.getByRole("button", { name: T.enregistrer, exact: true }).click();
  };
  const revisionSuivante = async avant => {
    for (let i = 0; i < 100; i++) {
      const lue = await enregistree();
      if (lue.revision > avant || JSON.stringify(lue.ombres) !== JSON.stringify(ombresAvant)) return lue;
      await page.waitForTimeout(100);
    }
    throw new Error("L'étude n'a pas été enregistrée");
  };
  let ombresAvant;

  // 1. Sans saisie : la course seule, une vue d'obstacles dit son motif, l'exposition reste non évaluée.
  await ouvrirEtude();
  await situer();
  await scene.waitFor();
  assert.equal(await resume(T.recepteur).innerText(), T.nonSaisi);
  assert.equal(await resume(T.obstacles).innerText(), T.nonSaisi);
  assert.equal(await resume(T.exposition).innerText(), T.nonEvalue);
  await vue.selectOption("Rayons X");
  await attendre(soleil.locator(".as-scene-motif"), T.vide);
  await vue.selectOption("Perspective");

  // 2. Récepteur et obstacles saisis ; ce qui manque est dit, et rien ne s'enregistre à moitié.
  await deplier(T.recepteur);
  await section(T.recepteur).getByLabel(T.est).fill("0");
  await section(T.recepteur).getByLabel(T.nord).fill("0");
  await section(T.recepteur).getByLabel(T.altitude).fill(T.decimale);
  await attendre(soleil.getByRole("status"), T.incomplet);
  await enregistrer();
  await attendre(etudes.getByRole("status"), T.retenu);
  assert.equal("ombres" in await enregistree(), false);
  await onglet("analyser");
  await ouvrirSection(soleil);
  // La saisie appartient à l'étude : changer d'étape ne l'efface pas.
  await deplier(T.recepteur);
  assert.equal(await section(T.recepteur).getByLabel(T.altitude).inputValue(), T.decimale);
  await section(T.recepteur).getByLabel(T.repere).fill("Relevé fictif");
  await replier(T.recepteur);
  await deplier(T.obstacles);
  const obstacle = i => section(T.obstacles).locator("fieldset.as-obstacle").nth(i);
  for (const [i, valeurs] of OBSTACLES.entries()) {
    await section(T.obstacles).getByRole("button", { name: T.ajouter }).click();
    for (const [k, valeur] of valeurs.entries()) await obstacle(i).locator("input").nth(k).fill(valeur);
  }
  await obstacle(1).locator("input").nth(7).fill("90");
  await attendre(obstacle(1).getByRole("alert"), T.hauteur);
  await obstacle(1).locator("input").nth(7).fill("108");
  await capture("1-obstacles", section(T.obstacles));
  await replier(T.obstacles);
  await situer();

  // 3. Instant : l'obstacle qui cache le soleil est nommé, puis le soleil passe.
  await deplier(T.exposition);
  await attendre(section(T.exposition).getByRole("status"), T.cache);
  assert.match(await resume(T.exposition).innerText(), T.surJournee);
  await section(T.exposition).getByText(T.limites, { exact: true }).waitFor();
  await capture("2-instant");
  const instantCache = await resume(T.exposition).innerText();
  await deplier(T.quand);
  await heure.fill("780");
  await section(T.exposition).getByText(T.visible, { exact: true }).waitFor();
  await heure.fill("600");
  await replier(T.quand);

  // 4. Neuf vues : chacune se dessine, le résultat ne bouge pas, aucune position du soleil n'est recalculée (STU-268).
  const calculs = () => page.evaluate(() => window.calculsSolaires);
  await page.waitForTimeout(200);
  const avant = await calculs(), dessins = new Set();
  assert.ok(avant > 0, "le témoin compte bien les calculs");
  for (const [i, nom] of VUES.entries()) {
    await vue.selectOption(nom);
    await scene.waitFor();
    dessins.add(await scene.innerHTML());
    assert.equal(await resume(T.exposition).innerText(), instantCache);
    if (process.env.ECRANS === "tout") await capture(`vue-${i + 1}`, soleil.locator(".as-vue-soleil"));
  }
  assert.equal(dessins.size, VUES.length, "neuf dessins différents");
  const regard = soleil.locator(".as-scene-orientation input"), tourne = await scene.innerHTML();
  await regard.fill("60");
  assert.notEqual(await scene.innerHTML(), tourne);
  assert.equal(await calculs(), avant, "changer de vue ou de regard ne relance aucun calcul");
  await vue.selectOption("Perspective");

  // 5. Journée : heure locale et UTC, colonne « visible » ; la coupe demande un instant.
  await soleil.getByLabel(T.journee).check();
  await deplier(T.tableauJour);
  const tableau = section(T.tableauJour).getByRole("table");
  assert.deepEqual(await tableau.locator("th").allInnerTexts(), T.colonnes);
  const lignes = await tableau.locator("tbody tr").evaluateAll(trs => trs.map(tr => [...tr.cells].map(c => c.textContent)));
  assert.deepEqual(lignes[0].slice(0, 2), ["07:15", "13:15"], "Denver est à l'heure d'été, six heures derrière UTC");
  assert.deepEqual([...new Set(lignes.map(l => l[4]))].sort(), [T.non, T.oui].sort());
  await capture("3-journee");
  await vue.selectOption("Coupe");
  await attendre(soleil.locator(".as-scene-motif"), T.coupe);
  await vue.selectOption("Perspective");

  // 6. Année : douze mois, et la scène dit que son jour n'est qu'un exemple.
  await soleil.getByLabel(T.annee).check();
  await deplier(T.tableauAnnee);
  assert.equal(await section(T.tableauAnnee).locator("tbody tr").count(), 12);
  assert.match(await resume(T.exposition).innerText(), T.surAnnee);
  await soleil.locator(".as-vue-soleil figcaption").getByText(T.exemple).waitFor();
  await capture("4-annee");
  await soleil.getByLabel(T.instant).check();

  // 7. Une famille sans géométrie dit pourquoi elle ne se dessine pas, et garde son résultat.
  await famille("07");
  await attendre(studio.locator(".as-scene-motif"), T.valeurs);

  // 8. Enregistrée puis relue ; retirée, la saisie ne revient pas.
  await enregistrer();
  let lue = await revisionSuivante(0);
  assert.equal(lue.ombres.repereVertical, "Relevé fictif");
  assert.deepEqual(lue.ombres.recepteur, { est: 0, nord: 0, altitude: 101.5 });
  assert.deepEqual(lue.ombres.obstacles.map(({ id: _id, nom, ...o }) => [nom, ...Object.values(o).map(String)]).map(l => l.sort()), OBSTACLES.map(o => [...o].sort()));
  ombresAvant = lue.ombres;
  await ouvrirEtude();
  await deplier(T.recepteur);
  assert.equal(await section(T.recepteur).getByLabel(T.altitude).inputValue(), T.decimale);
  assert.equal(await resume(T.obstacles).innerText(), "Immeuble est, Mur sud");
  await deplier(T.obstacles);
  for (let i = 0; i < 2; i++) await obstacle(0).getByRole("button", { name: T.retirer }).click();
  for (const champ of [T.est, T.nord, T.altitude, T.repere]) await section(T.recepteur).getByLabel(champ).fill("");
  await enregistrer();
  lue = await revisionSuivante(lue.revision);
  assert.equal("ombres" in lue, false, "une saisie retirée ne revient pas de la révision précédente");
  await ouvrirEtude();
  assert.equal(await resume(T.obstacles).innerText(), T.nonSaisi);

  assert.deepEqual(anomalies, []);
  await contexte.close();
}

try {
  const ecrans = [["fr", 1280], ["en", 390], ...(process.env.ECRANS === "tout" ? [["fr", 390], ["en", 1280]] : [])];
  for (const [langue, largeur] of ecrans) await jouer(langue, largeur);
  console.log("Studio 05 E45 : récepteur et obstacles, instant, journée et année, neuf vues sans recalcul, motifs, enregistrement et retrait, français et anglais, 1 280 et 390 px.");
} finally {
  await navigateur.close();
}
