/**
 * Recette « Sections pliées » des panneaux de la Planche (maquette validée le 22 décembre 2026), en français et en anglais, à
 * 1280 et 390 px, sur un lieu fictif :
 * - Ombres, Scènes, Info modèle, Affichage, Repères, Locaux, Métré classé, Plan vectoriel, Balises, Instructeur : chaque
 *   section est pliée à l'ouverture du panneau, avec un résumé d'une ligne, haute d'au moins 44 px, sans défilement de côté ;
 * - sans position : une seule alerte, à la section « Position et nord » ; les calculs qui en dépendent disent « Position
 *   requise » ; avec une position, aucun résumé n'en montre une valeur ;
 * - une section ouverte à la main le reste pendant que le panneau change ; un réglage d'Info modèle non enregistré se voit
 *   sections pliées ; « Contrôle des chaînes » sans chaîne le dit ;
 * - une commande qui vise une section pliée l'ouvre (motifs de hachure, renommer une scène) ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-sections-pliees node apps/web/e2e/planche-sections-pliees.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-sections-pliees";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const SECTIONS = {
  ombres: ["date-heure", "position-nord", "course-solaire", "etude-solaire", "diagramme-solaire", "heures-ensoleillement", "capturer-ombre", "serie-ombres", "ombres-cumulees", "ombre-voisins", "irradiation"],
  scenes: ["mes-scenes", "camera", "vues-standard", "scenes-types", "serie-images"],
  "info-modele": ["systeme", "unites", "parametres", "ressaut", "texte", "cotes", "controle-chaines", "textures"],
  affichage: ["voir"],
  reperes: ["coordonnees-exports", "affichage-reperes"],
  locaux: ["zones-thermiques"],
  "metre-classe": ["non-classes"],
  "plan-vectoriel": ["motifs-hachure"],
  balises: ["balises", "balises-reservees", "nouvelle-balise"],
  instructeur: ["operation", "touches", "ensuite"],
};
const TEXTES = {
  fr: { absente: "Position non définie", definie: "Position définie", requise: "Position requise", chaines: "Aucune chaîne à contrôler", nonEnregistre: "Réglages non enregistrés", note: "Options d'affichage de cette vue : rien n'est écrit dans la Planche." },
  en: { absente: "Position not set", definie: "Position set", requise: "Position required", chaines: "No chain to check", nonEnregistre: "Unsaved settings", note: "Display options of this view: nothing is written onto the Planche." },
};
/** Lieu fictif : ces valeurs ne doivent paraître dans aucun résumé plié. */
const LIEU = { lieu: "Lieu fictif", latitude: "41.25", longitude: "-30.75", nord: "12.5" };

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });

async function parcours(langue) {
  const T = TEXTES[langue];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, hasTouch: true, locale: "fr-CH" });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `sections-${langue}-${Date.now()}@example.com`, "planche-sections-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);

  const racine = page.locator("[data-sandbox-planche]");
  const panneau = (id) => racine.locator(`[data-planche-panneau="${id}"]`).first();
  const section = (nom) => racine.locator(`[data-section-pliable="${nom}"]`);
  const resume = async (nom) => (await section(nom).locator("> summary .planche-section-resume").innerText()).trim();
  const basculer = (nom) => section(nom).locator("> summary").click();
  const largeur = async (l) => {
    await page.setViewportSize({ width: l, height: 900 });
    await page.waitForTimeout(150);
  };
  /** Les icônes de la colonne se choisissent à 1280 ; le panneau ouvert le reste à 390. */
  const ouvrir = async (id) => {
    await largeur(1280);
    if (!(await panneau(id).count())) await racine.locator(`[data-planche-panneau-icone="${id}"]`).click();
    await panneau(id).waitFor();
  };

  // --- Sans position : l'alerte est à la cause, les calculs disent ce qui leur manque ---
  await ouvrir("ombres");
  check(`${langue} : sans position, « ${T.absente} »`, (await resume("position-nord")) === T.absente);
  check(`${langue} : une seule alerte dans Ombres, à la position`, (await panneau("ombres").locator(".est-alerte").count()) === 1 && (await section("position-nord").locator("> summary .est-alerte").count()) === 1);
  const dependants = ["heures-ensoleillement", "ombres-cumulees", "ombre-voisins", "irradiation"];
  const requis = await Promise.all(dependants.map(resume));
  check(`${langue} : les calculs qui en dépendent disent « ${T.requise} »`, requis.every((r) => r === T.requise), requis.join(" | "));
  check(`${langue} : la note d'Ombres sans code interne`, (await panneau("ombres").innerText()).includes(T.note));

  // --- Lieu fictif ---
  await racine.locator("[data-planche-menu-ouvrir]").click();
  await racine.locator('[data-planche-menu-item="extensions"]').click();
  await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
  await racine.locator('[data-planche-panneau-icone="emplacement"]').waitFor({ state: "attached" });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await racine.locator('[data-planche-panneau-icone="emplacement"]').click();
  for (const [champ, valeur] of Object.entries(LIEU)) await racine.locator(`[data-planche-lieu] [data-planche-lieu-champ="${champ}"]`).fill(valeur);
  await racine.locator("[data-planche-lieu] [data-planche-lieu-enregistrer]").click();
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele()).length > 0);

  // --- Les dix panneaux, à 1280 et 390 ---
  for (const [id, noms] of Object.entries(SECTIONS)) {
    await ouvrir(id);
    for (const l of [1280, 390]) {
      await largeur(l);
      const m = await panneau(id).evaluate((n) => ({
        deborde: n.scrollWidth - n.clientWidth,
        sections: [...n.querySelectorAll("details[data-section-pliable]")].map((d) => {
          const s = d.querySelector(":scope > summary");
          const r = s.querySelector(".planche-section-resume");
          const abrege = [...r.querySelectorAll(".est-abregeable")].some((x) => x.scrollWidth > x.clientWidth);
          return { nom: d.dataset.sectionPliable, ouverte: d.open, haut: s.getBoundingClientRect().height, resume: r.textContent.trim(), abrege };
        }),
      }));
      check(`${langue} ${l} ${id} : ${noms.length} section(s), dans l'ordre`, JSON.stringify(m.sections.map((s) => s.nom)) === JSON.stringify(noms), m.sections.map((s) => s.nom).join(" "));
      check(`${langue} ${l} ${id} : toutes pliées, résumé présent et entier`, m.sections.every((s) => !s.ouverte && s.resume && !s.abrege), m.sections.map((s) => s.resume).join(" | "));
      check(`${langue} ${l} ${id} : au moins 44 px, sans défilement de côté`, m.deborde <= 0 && m.sections.every((s) => s.haut >= 44), `débord ${m.deborde}`);
      const montrees = m.sections.filter((s) => Object.values(LIEU).some((v) => s.resume.includes(v) || s.resume.includes(v.replace(".", ","))));
      check(`${langue} ${l} ${id} : aucune valeur de position dans un résumé`, montrees.length === 0, montrees.map((s) => s.nom).join(" "));
      await panneau(id).screenshot({ path: `${OUT}/${id}-${langue}-${l}.png` });
    }
  }
  await ouvrir("ombres");
  check(`${langue} : avec un lieu, « ${T.definie} » sans alerte`, (await resume("position-nord")) === T.definie && (await panneau("ombres").locator(".est-alerte").count()) === 0);

  // --- Une section ouverte à la main le reste ; le panneau rouvert repart plié ---
  await basculer("position-nord");
  await basculer("diagramme-solaire");
  await section("diagramme-solaire").locator('input[type="checkbox"]').first().click();
  await panneau("ombres").locator('[data-planche-option="ombres"]').click();
  check(`${langue} : ouverte à la main, une section le reste quand le panneau change`, await section("position-nord").evaluate((d) => d.open));
  await ouvrir("info-modele");

  // --- Info modèle : chaînes, réglage non enregistré visible sections pliées ---
  check(`${langue} : « ${T.chaines} »`, (await resume("controle-chaines")) === T.chaines);
  const etat = panneau("info-modele").locator("[data-planche-reglages-etat]");
  check(`${langue} : au départ, rien à enregistrer`, (await etat.getAttribute("data-planche-reglages-etat")) === "enregistres");
  await basculer("cotes");
  const choix = section("cotes").locator("select").first();
  const avant = await choix.inputValue();
  await choix.selectOption(await choix.evaluate((s) => [...s.options].find((o) => o.value !== s.value).value));
  await basculer("cotes");
  check(`${langue} : sections pliées, « ${T.nonEnregistre} »`, (await etat.innerText()).trim() === T.nonEnregistre && !(await section("cotes").evaluate((d) => d.open)));
  await panneau("info-modele").locator("[data-planche-reglages-enregistrer]").click();
  await racine.locator('[data-planche-reglages-etat="enregistres"]').waitFor({ state: "attached" });
  await basculer("cotes");
  check(`${langue} : le réglage est gardé après « Enregistrer »`, (await choix.inputValue()) !== avant);

  // --- Une commande qui vise une section pliée l'ouvre ---
  await racine.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+F9");
  await page.waitForFunction(() => document.querySelector('[data-section-pliable="motifs-hachure"]')?.open === true);
  check(`${langue} : Ctrl+F9 ouvre « Motifs de hachure »`, true);
  await ouvrir("scenes");
  await panneau("scenes").locator("[data-planche-scene-ajouter]").click();
  await section("mes-scenes").locator("[data-planche-scene]").first().waitFor({ state: "attached" });
  check(`${langue} : ajouter une scène laisse la section pliée et change son résumé`, !(await section("mes-scenes").evaluate((d) => d.open)) && /^1 sc[eè]ne$/.test(await resume("mes-scenes")), await resume("mes-scenes"));
  // La scène choisie devient active ; la section est repliée avant la commande.
  await basculer("mes-scenes");
  await section("mes-scenes").locator("[data-planche-scene-choisir]").first().click();
  await basculer("mes-scenes");
  await racine.locator("[data-planche-vue]").focus();
  for (const touche of ["Control+Shift+Space", "Shift+M", "r"]) {
    await page.keyboard.press(touche);
    await page.waitForTimeout(120);
  }
  const champNom = section("mes-scenes").locator("[data-planche-scene-champ-nom]");
  await champNom.waitFor();
  check(`${langue} : « Renommer la scène » ouvre « Mes scènes », le curseur dans le nom`, await champNom.evaluate((n) => document.activeElement === n && n.selectionStart === 0 && n.selectionEnd === n.value.length));
  await page.keyboard.type("Toiture");
  await page.keyboard.press("Enter");
  await champNom.waitFor({ state: "detached" });
  check(`${langue} : la scène prend le nom saisi, jamais traduit`, (await section("mes-scenes").locator("[data-planche-scene]").first().innerText()).includes("Toiture"));

  check(`${langue} : aucune erreur JavaScript`, erreurs.length === 0, erreurs.join(" | "));
  await context.close();
}

try {
  await parcours("fr");
  await parcours("en");
} finally {
  await browser.close();
}
console.log(echecs ? `${echecs} contrôle(s) en échec` : "Recette terminée : tout est vert");
process.exit(echecs ? 1 : 0);
