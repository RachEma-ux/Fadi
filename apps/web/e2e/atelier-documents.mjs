/**
 * Recette du lot 5 (documents dérivés, quantités, objets reportés) dans un vrai navigateur :
 * cote associative rattachée puis « à réparer » après scission du mur, toiture bipente, garde-corps, contrainte
 * d'esquisse, bloc créé puis placé, phase « à démolir » ; mode Documents : vues (plan, façade), feuille A1 avec
 * deux vues, PDF produit au catalogue à la révision courante, périmé après une commande ; tableaux et CSV.
 *
 *   BASE_URL=http://localhost:3001 node apps/web/e2e/atelier-documents.mjs
 */
import { createRequire } from "node:module";
import { allerEnPlan } from "./lib-barre.mjs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreOuvert, attendreRevisionSuivante } from "./lib-revision.mjs";
import { attendu } from "./lib-attente.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "docs/atelier/captures";
const AXE_SCRIPT = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
const mesures = [];
const mesurer = async (nom, fn) => {
  const t0 = Date.now();
  await fn();
  const ms = Date.now() - t0;
  mesures.push([nom, ms]);
  console.log(`⏱ ${nom} : ${ms} ms`);
};

const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
const erreursPage = [];
page.on("pageerror", (e) => erreursPage.push(e.message));

/** Attente nommée : non tenue, elle dit laquelle et arrête la recette, au lieu de laisser courir les suivantes. */
const attendre = (nom, promesse) => promesse.catch(async (err) => {
  console.log(`✗ attente non tenue : ${nom} — ${String(err.message).split("\n")[0]}`);
  await page.screenshot({ path: `${OUT}/echec-attente.png` }).catch(() => {});
  process.exit(1);
});

async function axe(nom) {
  await page.addScriptTag({ path: AXE_SCRIPT });
  const r = await page.evaluate(async () => {
    // eslint-disable-next-line no-undef
    const res = await axe.run(document.querySelector(".atelier-n") ?? document, { resultTypes: ["violations"] });
    return res.violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => `${v.id} (${v.nodes.length}) ${v.nodes[0]?.target}`);
  });
  check(`axe ${nom} : aucune violation critique ou sérieuse`, r.length === 0, r.join(" ; "));
}
/** Un lot par geste : attend la révision suivante, enregistrée sur le serveur ; un échec laisse une capture. */
const enregistre = () => attendreRevisionSuivante(page, { timeout: 20_000 }).catch(async (err) => {
  console.log("diagnostic enregistrement :", err.message, "|", await page.locator(".atelier-n-etat").textContent());
  await page.screenshot({ path: `${OUT}/echec-enregistrement.png` });
  throw err;
});
const outil = async (nom) => {
  // Échap deux fois : fin de l'outil courant, puis sélection vidée (l'inspecteur montre les paramètres de l'outil).
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await attendu(page.locator(".saisie-precision").waitFor({ state: "detached", timeout: 5000 }), "saisie de précision refermée");
  await page.locator("[data-palette-bouton]").click();
  await page.locator(".palette-champ").fill(nom);
  await page.keyboard.press("Enter");
  await page.locator(".palette-champ").waitFor({ state: "detached", timeout: 5000 });
};
const modele = async () => (await (await page.request.get(`${BASE}/projects/${pid()}/atelier/model`)).json()).modele;
let url = "";
/** Attend qu'un objet satisfaisant `f` existe sur le serveur (le lot peut être encore en file). */
const attendreObjet = async (f, nom) => {
  for (let k = 0; k < 40; k++) {
    const o = Object.values((await modele()).objets).find(f);
    if (o) return o;
    await page.waitForTimeout(250);
  }
  console.log(`diagnostic ${nom} :`, await page.locator(".atelier-n-etat").textContent(), await page.locator(".inspecteur h3").first().textContent().catch(() => "-"));
  await page.screenshot({ path: `${OUT}/echec-${nom}.png` });
  return undefined;
};
const pid = () => url.split("/").pop();

// Compte, exemple, copie de travail par un premier niveau d'essai.
await inscrireDansLaPage(page, `docs-${Date.now()}@example.com`, "documents-pass-123", BASE);
await page.waitForURL(/\/(projets|accueil)/);
await page.goto(`${BASE}/projets`);
await page.locator('.example-card button:has-text("Importer")').first().click();
await page.waitForURL(/\/projets\/proj_/, { timeout: 60000 });
const reference = page.url().split("?")[0];
await page.goto(`${reference}?module=atelier`);
await page.waitForSelector(".plan2d .plan-objets [data-objet]", { timeout: 30000 });
await page.locator(".nav-ajout").click();
await page.locator(".navigateur .nav-formulaire input").first().fill("Essai lot 5");
await page.locator(".navigateur .nav-formulaire input").nth(1).fill("30");
await page.locator('.navigateur .nav-formulaire button[type="submit"]').click();
await page.waitForURL((u) => /\/projets\/proj_/.test(u.toString()) && !u.toString().startsWith(reference), { timeout: 30000 });
url = page.url().split("?")[0];
await page.waitForFunction(() => [...document.querySelectorAll(".nav-niveaux li")].some((e) => e.textContent.includes("Essai lot 5")), null, { timeout: 30000 });
await page.locator('.nav-niveaux button:has-text("Essai lot 5")').click();
await attendreOuvert(page, { timeout: 20_000 });
await page.waitForTimeout(200);
const box = await page.locator(".plan2d").boundingBox();
const cx = box.x + box.width / 2;
const cy = box.y + box.height / 2;

// Mur de 6 m, puis cote rattachée à ses deux extrémités.
await page.keyboard.press("m");
await page.mouse.move(cx - 150, cy);
await page.mouse.click(cx - 150, cy);
await page.mouse.move(cx, cy);
await page.keyboard.type("6;0");
await page.keyboard.press("Enter");
await page.keyboard.press("Escape");
await enregistre();
const ext = await page.evaluate(() => {
  const m = document.querySelector(".plan2d [data-objet^='mur-'] path")?.getBoundingClientRect();
  return m ? { x0: m.left, x1: m.right, y: m.top + m.height / 2 } : null;
});
await outil("Cotation");
await page.mouse.click(ext.x0 + 1, ext.y);
await page.mouse.click(ext.x1 - 1, ext.y);
await page.mouse.click((ext.x0 + ext.x1) / 2, ext.y - 50);
await enregistre();
const rattachees = await page.locator(".plan2d .obj-cotation").getAttribute("data-rattachees");
check("cotation : posée sur les extrémités du mur, rattachée aux deux (cote associative)", rattachees === "2", `rattachées : ${rattachees}`);
await outil("Scinder");
await page.mouse.click((ext.x0 + ext.x1) / 2 + 20, ext.y);
await enregistre();
await page.waitForFunction(() => document.querySelectorAll(".plan2d [data-objet^='mur-']").length === 2, null, { timeout: 5000 }).catch(async () => {
  console.log("diagnostic scission :", await page.locator(".atelier-n-etat").textContent(), JSON.stringify(ext));
  await page.screenshot({ path: `${OUT}/echec-scission.png` });
});
check("scission du mur : deux murs, la cote passe « à réparer » (tracé rouge et libellé)", (await page.locator(".plan2d [data-objet^='mur-']").count()) === 2 && (await page.locator(".plan2d .cotation-a-reparer").count()) === 1 && /à réparer/.test(await page.locator(".plan2d .obj-cotation text").textContent()));

// Toiture bipente à 30°.
await outil("Toiture");
await page.locator("#outil-penteToiture").fill("30");
await page.mouse.click(cx + 120, cy + 120);
for (const s of ["6;0", "0;4", "-6;0"]) {
  await page.keyboard.type(s);
  await page.keyboard.press("Enter");
}
await page.keyboard.press("Enter");
await enregistre();
const toit = await attendreObjet((o) => o.classe === "toiture" && o.params.type === "bipente", "toiture");
check("toiture : bipente à 30° enregistrée, faîtage dessiné en plan", !!toit && toit.params.pente.value === 30 && (await page.locator(`.plan2d [data-objet="${toit?.id}"] path`).count()) === 2, toit ? `${toit.id} · ${toit.params.type} ${toit.params.pente?.value}°` : "absente");

// Garde-corps (hauteur de l'outil, saisie visible).
await outil("Garde-corps");
await page.mouse.click(cx - 150, cy + 120);
for (const s of ["3;0", "0;2"]) {
  await page.keyboard.type(s);
  await page.keyboard.press("Enter");
}
await page.keyboard.press("Enter");
await enregistre();
const gc = await attendreObjet((o) => o.classe === "garde-corps", "garde-corps");
check("garde-corps : trois points, hauteur saisie 1,00 m, dessiné en plan", !!gc && gc.params.points.length === 3 && gc.params.hauteur.value === 1 && (await page.locator(`.plan2d [data-objet="${gc?.id}"]`).count()) === 1);

// Esquisse contrainte : horizontal sur le premier segment.
await outil("Polyligne");
await page.mouse.click(cx + 120, cy - 150);
for (const s of ["3;0,5", "0;2"]) {
  await page.keyboard.type(s);
  await page.keyboard.press("Enter");
}
await page.keyboard.press("Enter");
await enregistre();
await page.keyboard.press("Escape");
const esq = await attendreObjet((o) => o.classe === "esquisse" && o.params.forme === "polyligne", "polyligne");
await page.locator(`.nav-objets button[data-objet="${esq.id}"]`).click();
await page.locator(".inspecteur-contraintes > summary").click();
await page.locator(".ajout-contrainte select").first().selectOption("horizontal");
await page.locator('.ajout-contrainte button:has-text("Ajouter la contrainte")').click();
await enregistre();
const esqApres = (await modele()).objets[esq.id];
check("contrainte « horizontal » : premier segment rendu horizontal, contrainte listée avec les degrés de liberté", Math.abs(esqApres.params.points[0].y - esqApres.params.points[1].y) < 1e-6 && (await page.locator(".liste-contraintes li").count()) === 1 && /(degré|degrés) de liberté/.test(await page.locator(".inspecteur-contraintes > summary").textContent()), JSON.stringify(esqApres.params.points.slice(0, 2).map((p) => [p.x, p.y])));
// Angle (D-051) : 90° du premier au second segment, saisi dans l'inspecteur.
await page.locator(".ajout-contrainte select").first().selectOption("angle");
await page.locator(".ajout-contrainte select").nth(2).selectOption({ label: "2" });
await page.locator(".ajout-contrainte input").first().fill("90");
await page.locator('.ajout-contrainte button:has-text("Ajouter la contrainte")').click();
await enregistre();
const esqAngle = (await modele()).objets[esq.id].params.points;
const prodScal = (esqAngle[1].x - esqAngle[0].x) * (esqAngle[2].x - esqAngle[1].x) + (esqAngle[1].y - esqAngle[0].y) * (esqAngle[2].y - esqAngle[1].y);
check("contrainte « angle » 90° : second segment perpendiculaire au premier, deux contraintes listées", Math.abs(prodScal) < 1e-4 && (await page.locator(".liste-contraintes li").count()) === 2, JSON.stringify(esqAngle.map((p) => [p.x, p.y])));

// Bloc : depuis l'esquisse (remplacée par une occurrence), puis une seconde occurrence placée.
await page.locator(".inspecteur-bloc > summary").click();
await page.locator('.inspecteur-bloc input').first().fill("Banc");
await page.locator('.inspecteur-bloc button[type="submit"]').click();
await enregistre();
await outil("Placer un bloc");
await page.locator('input[name="definition-bloc"]').first().check();
await page.mouse.click(cx + 250, cy - 150);
await enregistre();
const m1 = await modele();
const occ = Object.values(m1.objets).filter((o) => o.classe === "bloc-occurrence");
check("bloc « Banc » : définition au catalogue, esquisse remplacée par une occurrence, seconde occurrence placée", Object.values(m1.definitions).some((d) => d.classe === "bloc" && d.nom === "Banc") && occ.length === 2 && !m1.objets[esq.id] && (await page.locator(".plan2d .obj-bloc").count()) === 2);

// Phase : le garde-corps passe « à démolir ».
await page.keyboard.press("Escape");
await page.locator(`.nav-objets button[data-objet="${gc.id}"]`).click();
await page.locator("#phase-objet").selectOption("a-demolir");
await enregistre();
check("phase : garde-corps « à démolir », dessiné en tirets", (await modele()).objets[gc.id].phase === "a-demolir" && (await page.locator('.plan2d [data-phase="a-demolir"]').count()) === 1);
await page.screenshot({ path: `${OUT}/5-objets-plan.png` });

/**
 * La génération échoue (réponse du fil remplacée) : le dernier dessin reste, l'avis s'affiche au-dessus sans rien
 * couvrir, « Réessayer » redemande le dessin, y compris après un second échec.
 */
async function essayerPanne(nature, texte) {
  const detail = page.locator(`[data-detail="${nature}"]`);
  const titre = detail.locator(".docs-reglages input").first();
  const svg = detail.locator(".docs-svg svg");
  const libre = () => attendre(`${nature} : génération terminée`, page.waitForFunction((n) => !document.querySelector(`[data-detail="${n}"] [aria-busy="true"]`), nature, { timeout: 60000 }));
  const appliquer = async (t) => { await titre.fill(t); await detail.locator('.docs-reglages button[type="submit"]').click(); };
  await libre();
  const [ancien, avant, poignees] = [await titre.inputValue(), await svg.innerHTML(), await detail.locator(".feuille-poignee").count()];
  await page.evaluate((n) => {
    const envoyer = Worker.prototype.postMessage;
    window.__panne = { refus: 0, fin: () => { Worker.prototype.postMessage = envoyer; } };
    Worker.prototype.postMessage = function (d, ...r) {
      if (d?.nature !== `atelier.documents.${n}`) return envoyer.call(this, d, ...r);
      window.__panne.refus++;
      setTimeout(() => this.dispatchEvent(new MessageEvent("message", { data: { id: d.id, erreur: "panne de recette" } })));
    };
  }, nature);
  const refus = async (n) => { await attendre(`${nature} : ${n} génération(s) refusée(s)`, page.waitForFunction((k) => window.__panne.refus >= k, n, { timeout: 30000 })); await libre(); };
  const etat = async () => {
    const [avis, dessin] = [await detail.locator(".docs-echec").boundingBox().catch(() => null), await detail.locator(".docs-apercu").boundingBox()];
    return {
      message: await detail.getByRole("alert").filter({ hasText: texte }).count(),
      garde: (await svg.count()) === 1 && (await svg.innerHTML()) === avant,
      poignees: (await detail.locator(".feuille-poignee").count()) === poignees,
      auDessus: avis !== null && avis.y + avis.height <= dessin.y,
    };
  };
  const reessayer = detail.getByRole("button", { name: "Réessayer", exact: true });
  await appliquer("Dessin repris");
  // L'enregistrement change la révision, qui peut relancer la génération : l'état se lit une fois tout refusé.
  await enregistre();
  await refus(1);
  const panne = await etat();
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await detail.locator(".docs-echec").evaluate((e) => e.scrollIntoView({ block: "start" }), null, { timeout: 2000 }).catch(() => {});
    panne[`auDessus${width}`] = (await etat()).auDessus;
    await page.screenshot({ path: `${OUT}/5-documents-${nature}-echec-${width}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  let encore = null;
  if (await reessayer.count()) {
    const n = await page.evaluate(() => window.__panne.refus);
    await reessayer.click();
    await refus(n + 1);
    encore = await etat();
  }
  await page.evaluate(() => window.__panne.fin());
  if (await reessayer.count()) await reessayer.click();
  await attendu(attendre(`${nature} : dessin repris après « Réessayer »`, page.waitForFunction((n) => /Dessin repris/.test(document.querySelector(`[data-detail="${n}"] .docs-svg svg`)?.textContent ?? ""), nature, { timeout: 30000 })), `${nature} : dessin repris après « Réessayer »`);
  const fin = await etat();
  check(`${nature} en échec : le dernier dessin reste, l'avis et « Réessayer » s'affichent au-dessus, puis le dessin est repris`, panne.message === 1 && panne.garde && panne.poignees && panne.auDessus && panne.auDessus1280 && panne.auDessus390 && encore?.message === 1 && encore.garde && fin.message === 0 && !fin.garde && fin.poignees, JSON.stringify({ panne, encore, fin }));
  await appliquer(ancien);
  await enregistre();
  await libre();
}

// Mode Documents : vues du niveau d'essai et façade, feuille A1.
await page.keyboard.press("Escape");
await page.locator('.barre-mode button:has-text("Documents")').click();
await page.waitForSelector(".atelier-docs");
await mesurer("nouvelle vue en plan → aperçu généré", async () => {
  await page.locator(".docs-nouvelle > summary").click();
  await page.locator('[data-nouvelle="plan"]').click();
  await page.waitForSelector('[data-detail="vue"] .docs-svg svg', { timeout: 30000 });
});
const apercuPlan = await page.locator('[data-detail="vue"] .docs-svg').innerHTML();
check("plan du niveau : murs coupés en poché, cote « à réparer » signalée dans le dessin, convention des portes non requise (aucune porte)", /fill="#404040"/.test(apercuPlan) && /à réparer/.test(apercuPlan));
// Sections pliées à l'ouverture, avec leur résumé ; dépliées, elles le restent d'une vue à l'autre.
for (const s of ["reglages", "annotations"]) await page.locator(`[data-section-docs="${s}"] > summary`).click();
await page.locator('[data-detail="vue"] .docs-reglages select').first().selectOption("100");
await page.locator('[data-detail="vue"] .docs-reglages button[type="submit"]').click();
await enregistre();
await mesurer("nouvelle façade sud → aperçu (visibilité par faces, modèle complet)", async () => {
  await page.locator(".docs-nouvelle > summary").click();
  await page.locator('[data-nouvelle="facade-sud"]').click();
  await page.waitForFunction(() => document.querySelectorAll("[data-vue]").length === 2, null, { timeout: 30000 });
  await page.waitForSelector('[data-detail="vue"] .docs-svg svg', { timeout: 60000 });
});
await page.locator('[data-detail="vue"] .docs-reglages select').first().selectOption("200");
await page.locator('[data-detail="vue"] .docs-reglages button[type="submit"]').click();
await enregistre();
// Annotation propre à la façade : une cote de hauteur dans le repère du dessin (altitude en ordonnée).
await page.locator('[data-annoter="type"]').selectOption("cote");
await page.locator('[data-annoter="a"]').fill("0 ; 0");
await page.locator('[data-annoter="b"]').fill("0 ; 3");
await page.locator('[data-annoter="ok"]').click();
await attendre("cote de façade dans la liste des annotations", page.waitForSelector('[data-annotation="cote"]', { timeout: 30000 }));
await attendre("cote 3,00 dessinée sur la façade", page.waitForFunction(() => /3,00/.test(document.querySelector('[data-detail="vue"] .docs-svg svg')?.textContent ?? ""), null, { timeout: 60000 }));
check("façade : cote propre à la vue ajoutée et dessinée (3,00)", (await page.locator('[data-annotation="cote"]').count()) === 1 && /3,00/.test((await page.locator('[data-detail="vue"] .docs-svg svg').textContent()) ?? ""));
// La révision est écrite sous le dessin : sa confirmation, encore en route, changerait le dessin relevé comme référence.
await enregistre();
await essayerPanne("vue", "Cette vue n'a pas pu être générée.");
await page.locator(".docs-contenu").evaluate((e) => e.scrollTo(0, 0));
await page.screenshot({ path: `${OUT}/5-documents-facade.png` });
await page.locator('[data-nouvelle="feuille"]').click();
await page.waitForSelector('[data-detail="feuille"]', { timeout: 30000 });
await page.locator('[data-detail="feuille"] .docs-reglages select').first().selectOption("A1");
await page.locator('[data-detail="feuille"] .docs-reglages button[type="submit"]').click();
await page.waitForFunction(() => /A1 paysage/.test(document.querySelector("[data-feuille]")?.textContent || ""), null, { timeout: 30000 });
for (const n of [1, 2]) {
  // « Placer » attend la composition à jour de la feuille ; sur un banc chargé, elle peut prendre du temps.
  await page.locator('[data-placer="vue"]').selectOption({ index: 1 });
  await attendre(`bouton « Placer » actif, vue ${n}`, page.waitForFunction(() => { const b = document.querySelector('[data-placer="ok"]'); return !!b && !b.disabled; }, null, { timeout: 60000 }));
  await page.locator('[data-placer="ok"]').click();
  await page.waitForFunction((k) => document.querySelectorAll(".docs-placements li").length === k, n, { timeout: 30000 }).catch(async (err) => {
    console.log("diagnostic placement :", await page.locator(".docs-contenu").textContent());
    await page.screenshot({ path: `${OUT}/echec-placement.png` });
    (await import("node:fs")).writeFileSync(`${OUT}/modele-echec.json`, JSON.stringify(await modele()));
    throw err;
  });
}
await page.waitForSelector('[data-detail="feuille"] .docs-svg svg', { timeout: 60000 });
check("feuille A1 : deux vues placées sans dépassement du cadre", (await page.locator(".docs-placements li").count()) === 2 && !/dépasse le cadre/.test(await page.locator('[data-detail="feuille"]').textContent()));
// Historique des indices (D-061) : une ligne ajoutée, dessinée au-dessus du cartouche.
await page.locator('[data-histo="indice"]').fill("A");
await page.locator('[data-histo="date"]').fill("2026-10-05");
await page.locator('[data-histo="objet"]').fill("Première diffusion");
await page.locator('[data-histo="ajouter"]').click();
await attendre("historique des indices : une ligne enregistrée", page.waitForFunction(() => document.querySelector("[data-historique-indices]")?.getAttribute("data-historique-indices") === "1", null, { timeout: 30000 }));
await attendre("historique des indices dessiné sur la feuille", page.waitForFunction(() => /Première diffusion/.test(document.querySelector('[data-detail="feuille"] .docs-svg svg')?.textContent ?? ""), null, { timeout: 60000 }));
check("feuille : historique des indices saisi et dessiné au-dessus du cartouche", (await page.locator("[data-historique-indices]").getAttribute("data-historique-indices")) === "1" && /Première diffusion/.test((await page.locator('[data-detail="feuille"] .docs-svg svg').first().textContent()) ?? ""), `${await page.locator("[data-historique-indices]").getAttribute("data-historique-indices")}`);
// Déplacer une vue sur la feuille à la souris : glisser son cadre, relâcher = un lot « feuille.placer ».
const champCentre = page.locator("[data-centre-vue]").first();
const nomVue = await champCentre.getAttribute("data-centre-vue");
const centreAvant = await champCentre.inputValue();
const poignee = page.locator(`[data-detail="feuille"] .feuille-poignee[data-poignee-vue="${nomVue}"]`);
// La composition de la feuille est recalculée après chaque placement : attendre celle qui porte les deux vues.
await page.waitForFunction(() => document.querySelectorAll('[data-detail="feuille"] .feuille-poignee[data-poignee-vue]').length === 2 && !document.querySelector('[data-detail="feuille"] [aria-busy="true"]'), null, { timeout: 60000 });
await page.waitForTimeout(300);
await poignee.waitFor({ timeout: 60000 });
// Un recalcul de la composition peut remplacer la poignée entre l'attente et le défilement : le localisateur est relu.
await poignee.scrollIntoViewIfNeeded().catch(async () => { await page.waitForTimeout(500); await poignee.waitFor({ timeout: 60000 }); await poignee.scrollIntoViewIfNeeded(); });
const bp = await poignee.boundingBox();
await page.mouse.move(bp.x + bp.width / 2, bp.y + bp.height / 2);
const sousPointeur = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return `${e?.tagName}.${e?.getAttribute("class")} ${e?.getAttribute("data-poignee-vue") ?? e?.getAttribute("data-tableau") ?? ""}`; }, [bp.x + bp.width / 2, bp.y + bp.height / 2]);
await page.mouse.down();
for (let k = 1; k <= 8; k++) await page.mouse.move(bp.x + bp.width / 2 + k * 5, bp.y + bp.height / 2 + k * 2);
await page.mouse.up();
await attendre("centre de la vue changé après le glissement", page.waitForFunction(([nom, avant]) => [...document.querySelectorAll("[data-centre-vue]")].find((e) => e.getAttribute("data-centre-vue") === nom)?.value !== avant, [nomVue, centreAvant], { timeout: 30000 }));
const centreApres = await page.locator(`[data-centre-vue="${nomVue}"]`).inputValue();
const [xa, ya] = centreAvant.split(";").map((t) => Number(t.trim().replace(",", ".")));
const [xb, yb] = centreApres.split(";").map((t) => Number(t.trim().replace(",", ".")));
check("vue glissée sur la feuille : centre déplacé vers la droite et vers le bas (environ 40 × 16 px), enregistré", xb > xa && yb < ya && xb - xa < 120 && (xb - xa) / Math.max(1, ya - yb) > 1.5, `${nomVue} : ${centreAvant} → ${centreApres} ; boîte ${JSON.stringify(bp)} ; sous le pointeur ${sousPointeur}`);
// Nomenclature placée sur la feuille : le tableau des portes, à une place libre, dessiné en grille.
// Le glissement précédent enregistre un lot et recompose la feuille : placer le tableau une fois la composition posée.
const feuilleLibre = () => attendre("composition de la feuille terminée", page.waitForFunction(() => !document.querySelector('[data-detail="feuille"] [aria-busy="true"]'), null, { timeout: 60000 }));
await feuilleLibre();
await page.locator('[data-placer="tableau"]').selectOption("portes");
await page.locator('[data-placer="tableau-ok"]').click();
await attendre("tableau des portes dans la liste des tableaux placés", page.waitForSelector('[data-tableau-place="portes"]', { timeout: 30000 }));
await attendre("tableau des portes dessiné sur la feuille", page.waitForFunction(() => /Tableau des portes/.test(document.querySelector('[data-detail="feuille"] .docs-svg svg')?.textContent ?? ""), null, { timeout: 60000 }));
await attendre("poignée du tableau des portes", page.waitForFunction(() => document.querySelectorAll('.feuille-poignee[data-tableau="portes"]').length === 1, null, { timeout: 60000 }));
{
  const places = await page.locator('[data-tableau-place="portes"]').count();
  const dessine = /Tableau des portes/.test((await page.locator('[data-detail="feuille"] .docs-svg svg').textContent()) ?? "");
  const poignees = await page.locator('.feuille-poignee[data-tableau="portes"]').count();
  check("nomenclature sur la feuille : tableau des portes placé et dessiné, déplaçable", places === 1 && dessine && poignees === 1, `placé ${places}, dessiné ${dessine}, poignées ${poignees}`);
}
// Le serveur confirme un geste après que la feuille l'a dessiné, au milieu du geste suivant : rien ne se retire.
// Le premier enregistrement est retenu jusqu'au glissement ; l'ordre ne dépend plus de la vitesse du banc.
{
  const coin = async () => (/(\d+) ; (\d+) mm/.exec((await page.locator('[data-tableau-place="portes"]').textContent()) ?? "") ?? []).slice(1).map(Number);
  const attendreCoin = (avant) => page.waitForFunction((a) => { const m = /(\d+) ; (\d+) mm/.exec(document.querySelector('[data-tableau-place="portes"]')?.textContent ?? ""); return !!m && `${m[1]};${m[2]}` !== a; }, avant.join(";"), { timeout: 30000 });
  await feuilleLibre();
  await page.waitForFunction(() => /^Enregistré · r/.test(document.querySelector(".barre-sync")?.textContent ?? ""), null, { timeout: 30000 });
  let liberer;
  const retenue = new Promise((r) => { liberer = r; });
  const commandes = /\/atelier\/commands$/;
  await page.route(commandes, async (r) => { await retenue; await r.continue(); });
  await page.evaluate(() => {
    const e = { sansFeuille: 0, sansPoignee: 0 };
    const lire = () => {
      const d = document.querySelector('[data-detail="feuille"]');
      if (!d?.querySelector(".docs-svg svg")) e.sansFeuille++;
      if (d?.querySelectorAll('.feuille-poignee[data-tableau="portes"]').length !== 1) e.sansPoignee++;
    };
    const o = new MutationObserver(lire);
    o.observe(document.querySelector('[data-detail="feuille"]'), { subtree: true, childList: true });
    window.__feuille = { e, o };
  });
  const c0 = await coin();
  const p = page.locator('.feuille-poignee[data-tableau="portes"]');
  await p.focus();
  await page.keyboard.press("ArrowLeft");
  await attendreCoin(c0);
  const c1 = await coin();
  await feuilleLibre();
  await p.scrollIntoViewIfNeeded();
  const b = await p.boundingBox();
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 20, y, { steps: 4 });
  const tenue = await p.getAttribute("transform");
  const r0 = await page.locator(".barre-sync").textContent();
  liberer();
  await page.waitForFunction(() => /^Enregistré · r/.test(document.querySelector(".barre-sync")?.textContent ?? ""), null, { timeout: 30000 });
  await feuilleLibre();
  const suit = await p.getAttribute("transform");
  await page.mouse.move(x - 40, y, { steps: 4 });
  await page.mouse.up();
  await attendre("coin du tableau changé au bout du glissement", attendreCoin(c1));
  const c2 = await coin();
  await feuilleLibre();
  const vu = await page.evaluate(() => { window.__feuille.o.disconnect(); return window.__feuille.e; });
  await page.unroute(commandes);
  check("confirmation du serveur pendant un glissement : la feuille et la poignée restent, le glissement va au bout", vu.sansFeuille === 0 && vu.sansPoignee === 0 && !!tenue && !!suit && c1[0] === c0[0] - 5 && c2[0] < c1[0] - 5 && Math.abs(c2[1] - c1[1]) <= 1, `${JSON.stringify(vu)} ; décalage tenu ${tenue}, repris ${suit} ; coin ${c0} → ${c1} → ${c2} ; avant « ${r0} »`);
  await page.waitForFunction(() => /^Enregistré · r/.test(document.querySelector(".barre-sync")?.textContent ?? ""), null, { timeout: 30000 });
}
// Des gestes enchaînés plus vite que la recomposition partent de la position courante du modèle, un envoi par geste.
{
  const coin = async () => (/(\d+) ; (\d+) mm/.exec((await page.locator('[data-tableau-place="portes"]').textContent()) ?? "") ?? []).slice(1).map(Number);
  const p = page.locator('.feuille-poignee[data-tableau="portes"]');
  let envois = 0;
  const compter = (r) => { if (r.method() === "POST" && /\/atelier\/commands$/.test(r.url())) envois++; };
  page.on("request", compter);
  const jouer = async (geste) => {
    await feuilleLibre();
    const [avant, n] = [await coin(), envois];
    await geste();
    await attendre("gestes enchaînés enregistrés", page.waitForFunction(() => /^Enregistré · r/.test(document.querySelector(".barre-sync")?.textContent ?? ""), null, { timeout: 30000 }));
    return { dx: (await coin())[0] - avant[0], envois: envois - n };
  };
  const fleches = await jouer(async () => { await p.focus(); for (let k = 0; k < 3; k++) await page.keyboard.press("ArrowLeft"); });
  const tenue = await jouer(async () => { await p.focus(); for (let k = 0; k < 4; k++) await page.keyboard.down("ArrowRight"); await page.keyboard.up("ArrowRight"); });
  const glisser = async () => {
    const b = await p.boundingBox();
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 10, y, { steps: 2 });
    await page.mouse.up();
  };
  const un = await jouer(glisser);
  const deux = await jouer(async () => { await glisser(); await glisser(); });
  page.off("request", compter);
  check("gestes enchaînés : trois flèches = 15 mm en trois envois, flèche tenue = un envoi, deux glissements = le double d'un", fleches.dx === -15 && fleches.envois === 3 && tenue.dx === 20 && tenue.envois === 1 && un.dx < 0 && un.envois === 1 && Math.abs(deux.dx - 2 * un.dx) <= 2 && deux.envois === 2, JSON.stringify({ fleches, tenue, un, deux }));
}
await essayerPanne("feuille", "Cette feuille n'a pas pu être recomposée.");
await page.waitForSelector('[data-detail="feuille"] .docs-svg svg', { timeout: 60000 });
await page.locator(".docs-contenu").evaluate((e) => e.scrollTo(0, 0));
await page.screenshot({ path: `${OUT}/5-documents-feuille.png` });
await axe("mode Documents");

// PDF de la feuille, produit par le serveur à la révision courante et inscrit au catalogue.
const feuilleId = await page.locator("[data-feuille]").first().getAttribute("data-feuille");
const href = await page.locator('[data-detail="feuille"] [data-format="pdf"]').getAttribute("href");
let telechargement;
await mesurer("PDF de la feuille A1 (2 vues) produit par le serveur", async () => {
  [telechargement] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), page.locator('[data-detail="feuille"] [data-format="pdf"]').click()]);
  await telechargement.path();
});
const octets = (await import("node:fs")).readFileSync(await telechargement.path());
const pdf = await page.request.get(`${BASE}${href}`);
const revision = Number(pdf.headers()["x-model-revision"]);
const cat = async () => (await (await page.request.get(`${BASE}/projects/${pid()}/documents`)).json()).documents;
const docFeuille = (await cat()).find((d) => d.kind === `atelier-feuille-${feuilleId}-pdf`);
check("PDF de la feuille : application/pdf, %PDF-1.4, inscrit au catalogue « à jour » à la révision courante", pdf.status() === 200 && pdf.headers()["content-type"] === "application/pdf" && telechargement.suggestedFilename().endsWith(".pdf") && octets.subarray(0, 8).toString("latin1") === "%PDF-1.4" && docFeuille?.freshness === "a-jour" && docFeuille.produced.modelRevision === revision, `${octets.length} octets · révision ${revision}`);
const pdf2 = await pdf.body();
check("PDF reproductible : deux productions à la même révision, mêmes octets", Buffer.compare(octets, pdf2) === 0);
await attendre("feuille affichée « À jour »", page.waitForFunction(() => document.querySelector('[data-detail="feuille"] [data-fraicheur]')?.getAttribute("data-fraicheur") === "a-jour", null, { timeout: 15000 }));
check("Atelier : la feuille affiche « À jour » après production", (await page.locator('[data-detail="feuille"] [data-fraicheur]').getAttribute("data-fraicheur")) === "a-jour");
// Un fichier plus long à produire que la première relecture du catalogue : elle reçoit l'état d'avant la production.
{
  const catalogue = (u) => u.pathname === `/projects/${pid()}/documents`;
  const avant = await (await page.request.get(`${BASE}/projects/${pid()}/documents`)).text();
  let relectures = 0;
  await page.route(catalogue, (r) => (relectures++ === 0 ? r.fulfill({ status: 200, contentType: "application/json", body: avant }) : r.continue()));
  await Promise.all([attendre("DXF de la feuille reçu", page.waitForEvent("download", { timeout: 60000 })), page.locator('[data-detail="feuille"] [data-format="dxf"]').click()]);
  await attendre("production du DXF affichée sans rechargement", page.waitForFunction(() => /À jour · DXF/.test(document.querySelector('[data-detail="feuille"] [data-fraicheur]')?.textContent ?? ""), null, { timeout: 30000 }));
  await page.unroute(catalogue);
  check("Atelier : un fichier produit après la première relecture du catalogue est affiché « À jour »", relectures >= 2, `${relectures} relectures`);
}
// Un fichier court puis un long, demandés de suite : le court paraît au catalogue bien avant le long.
{
  const catalogue = (u) => u.pathname === `/projects/${pid()}/documents`;
  const genre = (f) => `atelier-feuille-${feuilleId}-${f}`;
  const avant = await (await page.request.get(`${BASE}/projects/${pid()}/documents`)).json();
  let longDemande = false;
  let courtSeul = 0;
  await page.route(catalogue, async (r) => {
    const reponse = await r.fetch();
    const corps = await reponse.json();
    const caches = !longDemande ? [genre("svg"), genre("pdf")] : courtSeul++ < 2 ? [genre("pdf")] : [];
    corps.documents = corps.documents.map((d) => (caches.includes(d.kind) ? avant.documents.find((x) => x.kind === d.kind) ?? d : d));
    await r.fulfill({ response: reponse, json: corps });
  });
  for (const f of ["svg", "pdf"]) {
    longDemande = f === "pdf";
    await Promise.all([attendre(`${f.toUpperCase()} de la feuille reçu`, page.waitForEvent("download", { timeout: 60000 })), page.locator(`[data-detail="feuille"] [data-format="${f}"]`).click()]);
  }
  await attendre("production du fichier long affichée après celle du court", page.waitForFunction(() => /À jour · PDF/.test(document.querySelector('[data-detail="feuille"] [data-fraicheur]')?.textContent ?? ""), null, { timeout: 30000 }));
  await page.unroute(catalogue);
  check("Atelier : deux fichiers demandés de suite, le second produit plus tard, sont suivis chacun", courtSeul >= 3, `${courtSeul} relectures`);
}

// Une commande qui change le dessin : la feuille devient périmée (dessin modifié).
await allerEnPlan(page);
await page.locator(`.nav-objets button[data-objet="${gc.id}"]`).click();
await page.locator("#phase-objet").selectOption("");
await enregistre();
await page.locator('.barre-mode button:has-text("Documents")').click();
await page.locator('[data-feuille]').first().click();
await attendre("feuille affichée « périmée »", page.waitForFunction(() => document.querySelector('[data-detail="feuille"] [data-fraicheur]')?.getAttribute("data-fraicheur") === "perime", null, { timeout: 15000 }));
check("après une commande : la feuille est « périmée » (dessin changé), au catalogue comme dans l'Atelier", (await page.locator('[data-detail="feuille"] [data-fraicheur]').getAttribute("data-fraicheur")) === "perime" && (await cat()).find((d) => d.kind === `atelier-feuille-${feuilleId}-pdf`)?.freshness === "perime");

// Tableaux et quantités.
await page.locator('[data-tableau="murs"]').click();
check("tableau des murs : les deux murs du niveau d'essai y figurent (après scission)", (await page.locator('.docs-tableau tbody tr:has-text("Essai lot 5")').count()) === 2);
const csv1 = await (await page.request.get(`${BASE}/projects/${pid()}/documents/atelier/tableaux/pieces.csv`)).text();
const csv2 = await (await page.request.get(`${BASE}/projects/${pid()}/documents/atelier/tableaux/pieces.csv`)).text();
check("tableau des pièces (CSV) : identique entre deux générations, 74 pièces du P.118", csv1 === csv2 && csv1.trim().split("\r\n").length === 76);
await page.screenshot({ path: `${OUT}/5-documents-tableau.png` });

// Téléphone : le mode Documents reste utilisable.
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);
check("390 px : mode Documents sans défilement horizontal", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
await page.screenshot({ path: `${OUT}/5-documents-mobile.png` });
// Contre-revue D (LOD-4c) : une vue au nom long ne pousse plus la liste « Placer une vue » hors du panneau à 390 px.
// La largeur du document reste à 390 px même quand le panneau déborde : on mesure le panneau et la liste eux-mêmes.
await page.locator("[data-feuille]").first().click();
await page.waitForSelector('[data-detail="feuille"]', { timeout: 30000 });
// Toutes les vues sont déjà placées à ce stade : la liste « Placer une vue » n'apparaît qu'après le retrait de l'une d'elles.
if (await page.locator('[data-detail="feuille"] [data-placer="vue"]').count() === 0) {
  await page.locator('[data-detail="feuille"] li button', { hasText: "Retirer" }).first().click();
}
await page.waitForSelector('[data-detail="feuille"] [data-placer="vue"]', { timeout: 30000 });
{
  const mesure = await page.evaluate(() => {
    const liste = document.querySelector('[data-detail="feuille"] [data-placer="vue"]');
    const option = document.createElement("option");
    option.textContent = "Coupe longitudinale de l’aile nord, de l’entrée principale jusqu’au jardin d’hiver, niveau 2";
    liste.appendChild(option);
    const panneau = document.querySelector('[data-detail="feuille"]');
    const p = panneau.getBoundingClientRect(), l = liste.getBoundingClientRect();
    const bouton = document.querySelector('[data-detail="feuille"] [data-placer="ok"]').getBoundingClientRect();
    const r = { panneau: [p.left, p.right, panneau.scrollWidth, panneau.clientWidth], liste: [l.left, l.right], bouton: bouton.right };
    option.remove();
    return r;
  });
  check("390 px : liste « Placer une vue » au nom long et bouton « Placer » dans le panneau",
    mesure.liste[1] <= mesure.panneau[1] + 1 && mesure.bouton <= mesure.panneau[1] + 1 && mesure.panneau[2] <= mesure.panneau[3] + 1, JSON.stringify(mesure));
}

check("aucune erreur JavaScript", erreursPage.length === 0, erreursPage.join(" | "));
console.log(JSON.stringify({ mesures }));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette documents : tout est vert");
process.exit(echecs ? 1 : 0);
