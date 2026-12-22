/**
 * Recette « page d'étape en sections pliables » (Parcours, étape 06 d'un projet neuf) : Harmonie pliée, questionnaire
 * ouvert, répartition pliée avec la matrice d'adjacence en sous-pli, plis du bas ; chaque en-tête est un bouton de 44 px
 * (aria-expanded) avec un résumé d'une ligne toujours visible. Vérifie aussi : saisie gardée au repli, erreur d'une
 * section pliée dite dans son résumé, ancre vers un champ qui ouvre sa section, conversations montées à l'ouverture,
 * colonne Surface lisible à 390 sans défilement de la page, impression tout ouverte, textes traduits, axe-core.
 *
 * Joué à 390 et 1280, en français et en anglais, sur des projets de recette supprimés à la fin. Aucune attente fixe.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/sections-pliables node apps/web/e2e/parcours-sections-pliables.mjs
 */
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { chromium } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/sections-pliables";
const AXE = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

/** Sections de la page d'étape 06, dans l'ordre, et leur état au premier affichage. */
const ORDRE = [["harmonie", "non"], ["questionnaire", "oui"], ["repartition", "non"], ["bibliotheque", "non"], ["sources", "non"], ["commentaires", "non"], ["conversations", "non"]];
const TEXTES = {
  fr: {
    questionnaire: /^Aucune rubrique renseignée sur (\d+) · À remplir : .+, .+ et \d+ autres$/,
    uneRubrique: (n) => new RegExp(`^1 rubrique sur ${n} renseignée · À remplir : `),
    repartition: /Surface de référence non renseignée$/,
    harmonie: /^À arbitrer · \d+ propositions$/,
    bibliotheque: /^\d+ cas · \d+ variantes( par cas)?$/,
    sources: "Aucune source importée", commentaires: "Aucun commentaire", conversations: "Ouvrir pour les lire",
    adjacence: /^\d+ relations?$/, erreur: /^Erreur · Surface de référence \(m²\) · /,
  },
  en: {
    questionnaire: /^No section filled in out of (\d+) · To fill in: .+, .+ and \d+ others$/,
    uneRubrique: (n) => new RegExp(`^1 section out of ${n} filled in · To fill in: `),
    repartition: /Reference area not filled in$/,
    harmonie: /^To decide · \d+ proposals$/,
    bibliotheque: /^\d+ cases · \d+ variants( per case)?$/,
    sources: "No source imported", commentaires: "No comment", conversations: "Open to read them",
    adjacence: /^\d+ relations?$/, erreur: /^Error · Reference area \(m²\) · /,
  },
};
/** Mots français courants : un texte d'interface qui en contient n'est pas traduit. */
const FRANCAIS = /[éèêàùçœ]|\b(le|la|les|des|du|une|un|et|ou|est|dans|pour|avec|sans|sur|aucune?|cette?|rubriques?|renseignée?s?|commentaires?|étape)\b/i;

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

async function passage(largeur, langue) {
  const nom = `${largeur} ${langue}`, t = TEXTES[langue];
  const ctx = await navigateur.newContext({ viewport: { width: largeur, height: 900 }, ...(largeur === 390 ? { isMobile: true, hasTouch: true } : {}) });
  await ctx.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  const api = async (m, chemin, data) => {
    const r = await ctx.request.fetch(`${BASE}${chemin}`, { method: m, headers: { origin: BASE }, ...(data === undefined ? {} : { data }) });
    return { status: r.status(), body: await r.json().catch(() => null) };
  };
  const capture = (n) => page.screenshot({ path: `${OUT}/${n}-${largeur}-${langue}.png`, fullPage: true });
  const bouton = (n) => page.locator(`[data-section-pliable-bouton="${n}"]`);
  const resume = async (n) => (await page.locator(`[data-section-pliable-resume="${n}"]`).textContent()).replace(/[\u202f\u00a0]/g, " ").trim();
  const ouverte = (n) => page.locator(`[data-section-pliable="${n}"]`).getAttribute("data-ouverte");
  let pid = null;
  try {
    await inscrireAvecContexte(ctx.request, BASE, { email: `sections-pliables-${largeur}-${langue}-${Date.now()}@example.com`, password: randomBytes(18).toString("hex") });
    pid = (await api("POST", "/projects", { code: "SP", name: "Essai des sections pliables" })).body.id;
    await page.goto(`${BASE}/projets/${pid}?module=parcours&etape=6`);
    await page.locator('[data-section-pliable="conversations"]').waitFor();
    await page.waitForFunction(() => document.querySelector('[data-section-pliable-resume="bibliotheque"]')?.textContent);

    // Ordre, état au premier affichage, bouton de 44 px avec aria-expanded et aria-controls.
    const lues = await page.evaluate(() => [...document.querySelectorAll("[data-section-pliable]:not(.est-sous)")].map((s) => {
      const b = s.querySelector(":scope > .section-pliable-tete > button");
      return [s.getAttribute("data-section-pliable"), s.getAttribute("data-ouverte"), b.getAttribute("aria-expanded"), Math.round(b.getBoundingClientRect().height),
        document.getElementById(b.getAttribute("aria-controls"))?.hidden];
    }));
    check(`${nom} · sections dans l'ordre de la maquette, Harmonie et répartition pliées, questionnaire ouvert`,
      JSON.stringify(lues.map(([n, o]) => [n, o])) === JSON.stringify(ORDRE), JSON.stringify(lues));
    check(`${nom} · chaque en-tête : bouton de 44 px au moins, aria-expanded et corps relié par aria-controls`,
      lues.every(([, o, aria, h, cache]) => h >= 44 && aria === (o === "oui" ? "true" : "false") && cache === (o !== "oui")), JSON.stringify(lues));

    // Résumés d'une ligne, traduits.
    const q = await resume("questionnaire");
    const total = Number((t.questionnaire.exec(q) ?? [])[1]);
    check(`${nom} · questionnaire : « ${q} »`, t.questionnaire.test(q));
    const r = await resume("repartition");
    check(`${nom} · répartition vide : surface non renseignée, ni surface d'exemple ni solde`, t.repartition.test(r) && !/\d{3}|solde|balance/i.test(r), r);
    const h = await resume("harmonie");
    check(`${nom} · Harmonie : « ${h} »`, t.harmonie.test(h));
    const b = await resume("bibliotheque");
    check(`${nom} · bibliothèque : « ${b} »`, t.bibliotheque.test(b));
    check(`${nom} · sources, commentaires, conversations`, (await resume("sources")) === t.sources && (await resume("commentaires")) === t.commentaires && (await resume("conversations")) === t.conversations,
      [await resume("sources"), await resume("commentaires"), await resume("conversations")].join(" | "));
    if (langue === "en") {
      const textes = await page.locator("[data-section-pliable] .section-pliable-bouton").allTextContents();
      const restes = textes.filter((x) => FRANCAIS.test(x.replace(/Harmonie/g, "")));
      check(`${nom} · titres et résumés traduits`, restes.length === 0, restes.join(" | "));
    }
    await capture("plis-premier-affichage");

    // Conversations : rien n'est monté avant la première ouverture.
    const corpsConversations = page.locator('[data-section-pliable="conversations"] > .section-pliable-corps');
    check(`${nom} · conversations : corps vide avant l'ouverture`, (await corpsConversations.evaluate((e) => e.childElementCount)) === 0);
    await bouton("conversations").click();
    await page.waitForFunction(() => document.querySelector('[data-section-pliable="conversations"] > .section-pliable-corps')?.childElementCount > 0);
    check(`${nom} · conversations : montées à l'ouverture`, (await ouverte("conversations")) === "oui" && (await bouton("conversations").getAttribute("aria-expanded")) === "true");

    // Saisie gardée au repli, puis résumé recompté sur la valeur enregistrée.
    const f1 = page.locator("#biz-f1");
    await f1.fill("Texte gardé au repli");
    await f1.blur();
    await bouton("questionnaire").click();
    check(`${nom} · questionnaire replié : corps caché, aria-expanded false`, (await ouverte("questionnaire")) === "non" && !(await f1.isVisible()) && (await bouton("questionnaire").getAttribute("aria-expanded")) === "false");
    await page.waitForFunction(([id, motif]) => new RegExp(motif).test(document.querySelector(`[data-section-pliable-resume="${id}"]`)?.textContent.replace(/[\u202f\u00a0]/g, " ") ?? ""),
      ["questionnaire", t.uneRubrique(total).source]);
    check(`${nom} · questionnaire replié : résumé recompté sur la valeur enregistrée`, t.uneRubrique(total).test(await resume("questionnaire")), await resume("questionnaire"));
    await bouton("questionnaire").click();
    check(`${nom} · questionnaire rouvert : saisie gardée`, (await f1.inputValue()) === "Texte gardé au repli");

    // Ancre vers un champ : sa section s'ouvre.
    await bouton("questionnaire").click();
    await page.evaluate(() => { location.hash = "#biz-f2"; });
    await page.waitForFunction(() => document.querySelector('[data-section-pliable="questionnaire"]')?.getAttribute("data-ouverte") === "oui");
    check(`${nom} · ancre vers un champ : sa section s'ouvre`, await page.locator("#biz-f2").isVisible());

    // Répartition : sous-pli de la matrice d'adjacence, puis erreur dite section pliée, saisie gardée.
    await bouton("repartition").click();
    const adj = await resume("repartition-adjacence");
    check(`${nom} · matrice d'adjacence : sous-pli replié « ${adj} »`, (await ouverte("repartition-adjacence")) === "non" && t.adjacence.test(adj));
    const surface = page.locator("#programme-area");
    await surface.fill("999999999");
    await surface.blur();
    await page.locator('[data-section-pliable="repartition"] [role="alert"]').first().waitFor();
    await bouton("repartition").click();
    const enErreur = await resume("repartition");
    check(`${nom} · répartition pliée : l'erreur est dite dans le résumé, ton d'alerte`, t.erreur.test(enErreur) &&
      (await page.locator('[data-section-pliable-resume="repartition"]').getAttribute("data-ton")) === "alerte", enErreur);
    await capture("repartition-erreur-pliee");
    await bouton("repartition").click();
    check(`${nom} · répartition rouverte : la valeur refusée reste dans la case`, (await surface.inputValue()) === "999999999");
    await surface.fill("");
    await surface.blur();
    await page.waitForFunction(() => document.querySelector('[data-section-pliable-resume="repartition"]')?.getAttribute("data-ton") !== "alerte");

    // Colonne Surface lisible à la largeur du téléphone, sans défilement de la page.
    await bouton("repartition-adjacence").click();
    const mesure = await page.evaluate(() => {
      const boite = document.querySelector('[data-section-pliable="repartition"] .table-scroll');
      const th = [...boite.querySelectorAll("th")].at(-1).getBoundingClientRect();
      return { deborde: document.documentElement.scrollWidth - innerWidth, tableau: boite.scrollWidth - boite.clientWidth, surface: Math.round(th.right - boite.getBoundingClientRect().right) };
    });
    check(`${nom} · Répartition ouverte : la page ne défile pas en largeur, la colonne Surface est dans le cadre`, mesure.deborde <= 0 && mesure.tableau <= 0 && mesure.surface <= 0, JSON.stringify(mesure));
    await page.locator('[data-section-pliable="repartition"]').screenshot({ path: `${OUT}/repartition-ouverte-${largeur}-${langue}.png` });

    // axe-core sur les sections de la page.
    await page.addScriptTag({ path: AXE });
    const violations = await page.evaluate(async () => (await window.axe.run({ include: [["[data-section-pliable]:not(.est-sous)"]] }, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    })).violations.map((v) => ({ id: v.id, impact: v.impact, cibles: v.nodes.map((n) => n.target) })));
    writeFileSync(join(OUT, `axe-${largeur}-${langue}.json`), JSON.stringify(violations, null, 2));
    const graves = violations.filter((v) => ["critical", "serious"].includes(v.impact));
    check(`${nom} · axe-core : aucune violation critique ou sérieuse dans les sections`, graves.length === 0, graves.map((v) => `${v.id} ${JSON.stringify(v.cibles.slice(0, 2))}`).join(" ; "));

    // Impression : toutes les sections s'impriment ouvertes, sans chevron.
    for (const n of ["harmonie", "questionnaire", "repartition"]) if ((await ouverte(n)) === "oui") await bouton(n).click();
    await page.emulateMedia({ media: "print" });
    const imprimees = await page.evaluate(() => [...document.querySelectorAll(".section-pliable-corps")].map((c) => getComputedStyle(c).display !== "none"));
    const chevrons = await page.evaluate(() => [...document.querySelectorAll(".section-pliable-chevron")].filter((c) => getComputedStyle(c).display !== "none").length);
    check(`${nom} · impression : toutes les sections ouvertes, sans chevron`, imprimees.every(Boolean) && chevrons === 0, `${imprimees.filter((x) => !x).length} pliée(s), ${chevrons} chevron(s)`);
    await page.emulateMedia({ media: "screen" });

    check(`${nom} · aucune erreur de navigateur`, erreurs.length === 0, erreurs.join(" | "));
  } catch (e) {
    check(`${nom} · passage complet`, false, String(e?.message ?? e).split("\n").slice(0, 3).join(" "));
    await capture("arret").catch(() => undefined);
  } finally {
    if (pid) await api("DELETE", `/projects/${pid}`).catch(() => undefined);
    await ctx.close();
  }
}

try {
  for (const largeur of [390, 1280]) for (const langue of ["fr", "en"]) await passage(largeur, langue);
} finally {
  await navigateur.close();
}
console.log(echecs === 0 ? "Sections pliables de la page d'étape : tout est vérifié." : `${echecs} vérification(s) en échec.`);
process.exit(echecs === 0 ? 0 : 1);
