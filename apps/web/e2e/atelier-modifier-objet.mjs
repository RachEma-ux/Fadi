/**
 * Modifier un objet métier déjà posé (O62) : dans P.118 copié, poutre, tôle et pièce de bois témoins (valeurs
 * synthétiques) modifiées depuis leur fiche. Contrôlés : sections pliées à l'ouverture, saisie qui attend « Appliquer »,
 * objets liés nommés, champ facultatif vidé enregistré vide, champ exigé qui retient l'application, une seule entrée
 * d'annulation, saisie jamais perdue au changement d'objet, objet changé ailleurs sans rien écraser, objet verrouillé,
 * cibles de 44 px et aucun débordement au téléphone, français et anglais, axe-core.
 *
 *   PASSAGES=1280-fr,390-en BASE_URL=http://localhost:3001 node apps/web/e2e/atelier-modifier-objet.mjs
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "docs/atelier/captures";
const PASSAGES = (process.env.PASSAGES ?? "1280-fr,390-fr,1280-en,390-en").split(",");
const AXE_SCRIPT = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
mkdirSync(OUT, { recursive: true });
let echecs = 0, passage = "";
const check = (nom, ok, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${passage} · ${nom}${!ok && detail ? ` — ${detail}` : ""}`); if (!ok) echecs += 1; };

const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
const compte = await browser.newContext();
const accueil = await compte.newPage();
await inscrireDansLaPage(accueil, `modifier-${Date.now()}-${process.pid}@example.com`, "modifier-pass-123", BASE);
await accueil.waitForURL(/\/(projets|accueil)/);
const session = await compte.storageState();
const api = async (m, c, data) => { const r = await compte.request[m](`${BASE}${c}`, data === undefined ? undefined : { data, headers: { origin: BASE } }); return { status: r.status(), body: await r.json().catch(() => null) }; };
const ref = (await api("post", "/examples/p118-exemple-complet/import")).body.id;
const pt = (x, y) => ({ x, y, frame: "local", unit: "m" });
const m = (value) => ({ value, unit: "m" });

for (passage of PASSAGES) {
  const [largeur, langue] = passage.split("-");
  const mobile = largeur === "390", en = langue === "en", T = (fr, anglais) => (en ? anglais : fr);
  const pid = (await api("post", `/projects/${ref}/copies`, { name: `Modifier ${passage}` })).body.id;
  const lire = async () => (await api("get", `/projects/${pid}/atelier/model`)).body;
  let n = 0;
  const commandes = async (label, commands) => { const r = await api("post", `/projects/${pid}/atelier/commands`, { requestId: `mod-${passage}-${Date.now()}-${++n}`, baseRevision: (await lire()).revision, contract: "atelier-commands/3", label, commands }); if (r.status !== 200) throw new Error(`${label} : ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`); };
  /** Attend que le serveur porte ce qui est attendu : aucune attente fixe. */
  const jusqua = async (condition, delai = 15000) => { const fin = Date.now() + delai; let v; do { v = await lire(); if (condition(v.modele.objets, v)) return v; await new Promise((r) => setTimeout(r, 150)); } while (Date.now() < fin); return v; };
  const m0 = (await lire()).modele;
  const niveau = Object.values(m0.niveaux).find((x) => x.elevation === 0) ?? Object.values(m0.niveaux)[0];
  await commandes("Témoin", [
    ...["structure", "timber", "sheetmetal"].map((nom) => ({ type: "ontologie.activer", params: { nom } })),
    { type: "poutre.creer", params: { id: "zz-p1", niveauId: niveau.id, nom: "ZZ Poutre", a: pt(40, 0), b: pt(46, 0), za: 2.8, section: { forme: "rectangle", largeur: m(0.2), hauteur: m(0.3) }, materiau: "beton", materiauNom: "Nuance essai" } },
    { type: "plaque.creer", params: { id: "zz-pl", niveauId: niveau.id, nom: "ZZ Plaque", contour: [pt(40, 1), pt(41, 1), pt(41, 2), pt(40, 2)], epaisseur: m(0.02), z: 0, materiau: "acier" } },
    { type: "soudure.creer", params: { id: "zz-so", type: "angle", a: "zz-p1", b: "zz-pl", gorge: m(0.005), longueur: m(0.3), position: pt(40, 0), z: 2.8 } },
    { type: "coulage.creer", params: { id: "zz-co", niveauId: niveau.id, nom: "ZZ Coulage", elements: ["zz-p1"] } },
    { type: "tole.creer", params: { id: "zz-to", niveauId: niveau.id, nom: "ZZ Tôle", position: pt(40, 5), longueur: m(0.4), largeur: m(0.25), epaisseur: m(0.002), rayonInterieur: m(0.003), plis: [{ bord: "x1", angle: { value: 90, unit: "deg" }, longueur: m(0.03) }], pliage: { facteurK: 0.4, source: "essai" } } },
    { type: "elementBois.creer", params: { id: "zz-eb", niveauId: niveau.id, nom: "ZZ Montant", a: pt(40, 7), b: pt(43, 7), za: 0, section: { largeur: m(0.045), hauteur: m(0.145), essence: "essence essai" } } },
  ]);

  const ctx = await browser.newContext({ storageState: session, viewport: { width: Number(largeur), height: mobile ? 844 : 900 }, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: 2 });
  if (en) await ctx.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
  const page = await ctx.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("dialog", (d) => void d.accept());
  const onglet = async (nom) => { if (mobile) await page.locator(".atelier-n-onglets button", { hasText: nom }).click(); };
  const choisir = async (nom, classe) => {
    await onglet(T("Projet", "Project"));
    await page.locator(".nav-filtre").fill(nom);
    await page.locator(".nav-objets button", { hasText: nom }).first().click();
    await page.locator(".nav-filtre").fill("");
    await onglet(T("Inspecteur", "Inspector"));
    await page.locator(`[data-modifier="${classe}"]`).waitFor();
  };
  const ouvrir = async (id) => { const s = page.locator(`[data-section="${id}"]`); if (!(await s.evaluate((x) => x.open))) await s.locator("> summary").click(); };
  const champ = (cle) => page.locator(`[data-champ="${cle}"]`).locator("input, select").first();
  const appliquer = page.locator("[data-appliquer]"), abandonner = page.locator("[data-abandonner]"), attente = page.locator("[data-saisie-en-attente]");
  const texte = async (l) => ((await l.textContent()) ?? "").replace(/\s+/g, " ");
  const ecran = (nom) => page.screenshot({ path: `${OUT}/modifier-${nom}-${passage}.png` });

  await page.goto(`${BASE}/projets/${pid}?module=atelier`);
  await page.locator(".plan2d .plan-objets [data-objet]").first().waitFor({ timeout: 30000 });
  await onglet(T("Projet", "Project"));
  await page.locator(".nav-niveaux button", { hasText: niveau.nom }).first().click();

  // 1. Poutre : fiche pliée, sans identifiant technique, sans champ de saisie visible.
  await choisir("ZZ Poutre", "poutre");
  check("poutre : toutes les sections sont pliées à l'ouverture, aucun pied d'application", (await page.locator("[data-modifier] details[open]").count()) === 0 && (await page.locator("[data-modifier] details").count()) === 4 && !(await attente.count()));
  check("poutre : aucun identifiant technique ni classe IFC à l'écran", !/zz-p1|IfcBeam|IFC/i.test(await texte(page.locator(".inspecteur-tete").first())), await texte(page.locator(".inspecteur-tete").first()));

  // 2. Champ exigé vidé : il reste vide, ce qui en dépend est « Non évalué », l'application attend.
  await ouvrir("section");
  await champ("section.hauteur").fill("");
  check("hauteur vidée : le champ reste vide, le motif est dit, « Appliquer » attend", (await champ("section.hauteur").inputValue()) === "" && (await appliquer.isDisabled()) && (await page.locator("#modif-section\\.hauteur-refus").isVisible()));
  check("hauteur vidée : le volume devient « Non évalué »", new RegExp(T("Non évalué", "Not evaluated")).test(await texte(page.locator(".modif-resultats"))), await texte(page.locator(".modif-resultats")));

  // 3. Valeur changée : avant, résultats dérivés, objets liés nommés.
  await champ("section.hauteur").fill("360");
  check("hauteur 360 : « Avant : 300 mm », volume recalculé avec l'ancien rappelé", new RegExp(`${T("Avant :", "Before:")} 300 mm`).test(await texte(page.locator('[data-champ="section.hauteur"]'))) && new RegExp(T("0,432 m³ \\(avant 0,36", "0\\.432 m³ \\(before 0\\.36")).test(await texte(page.locator(".modif-resultats"))), await texte(page.locator(".modif-resultats")));
  const alerte = await texte(page.locator('[data-alerte="liens"]'));
  check("objets liés : la soudure et le coulage sont nommés, chacun avec « Voir »", new RegExp(T("2 objets liés à vérifier", "2 linked objects to check")).test(alerte) && /ZZ Coulage/.test(alerte) && (await page.locator("[data-voir]").count()) === 2, alerte);
  check("rien n'est parti tant que « Appliquer » n'est pas touché", (await lire()).modele.objets["zz-p1"].params.section.hauteur.value === 0.3);
  await ecran("poutre");

  // 4. Changer d'objet ne perd rien en silence.
  await choisir("ZZ Plaque", "plaque");
  const attentes = page.locator('[data-alerte="attentes"]');
  check("autre objet choisi : la saisie qui attend est annoncée avec son nom", (await attentes.isVisible()) && /ZZ Poutre/.test(await texte(attentes)), await texte(attentes));
  await ecran("attente");
  await page.locator('[data-reprendre="zz-p1"]').click();
  await page.locator('[data-modifier="poutre"]').waitFor();
  check("saisie reprise : le rappel du bas de l'écran s'efface", !/Saisie gardée|Input kept/.test(await texte(page.locator("footer.atelier-n-etat"))));
  check("saisie reprise telle quelle", (await champ("section.hauteur").inputValue()) === "360" && (await attente.isVisible()));

  // 5. Objet changé ailleurs pendant la saisie : rien d'écrasé, le choix est demandé.
  await commandes("Autre membre", [{ type: "poutre.modifier", params: { id: "zz-p1", params: { role: "longrine", section: { forme: "rectangle", largeur: m(0.2), hauteur: m(0.4) } } } }]);
  // L'écran ne le sait pas encore (relecture chaque minute) : « Appliquer » relit d'abord, et rien ne part.
  const autre = (await lire()).revision;
  await appliquer.click();
  await page.locator('[data-alerte="ailleurs"]').waitFor();
  check("objet changé ailleurs, écran pas encore relu : « Appliquer » n'écrase rien", (await lire()).revision === autre && (await lire()).modele.objets["zz-p1"].params.section.hauteur.value === 0.4);
  const ailleurs = await texte(page.locator('[data-alerte="ailleurs"]'));
  check("objet changé ailleurs : message clair, champ en conflit nommé, application retenue, saisie intacte", new RegExp(T("Hauteur", "Height")).test(ailleurs) && (await appliquer.isDisabled()) && (await champ("section.hauteur").inputValue()) === "360", ailleurs);
  await page.locator('[data-alerte="ailleurs"]').scrollIntoViewIfNeeded();
  await ecran("ailleurs");
  await page.locator("[data-garder-saisie]").click();
  check("saisie gardée : « Avant » montre la valeur de l'autre", /400 mm/.test(await texte(page.locator('[data-champ="section.hauteur"]'))));

  // 6. Facultatif vidé et application : une seule révision, le rôle de l'autre membre reste.
  await ouvrir("materiau");
  await champ("materiauNom").fill("");
  const avant = (await lire()).revision;
  await appliquer.click();
  let v = await jusqua((o, r) => o["zz-p1"].params.section.hauteur.value === 0.36 && r.revision > avant);
  check("appliqué : hauteur 360, nuance vide, rôle de l'autre membre conservé, une seule révision", v.modele.objets["zz-p1"].params.section.hauteur.value === 0.36 && v.modele.objets["zz-p1"].params.materiauNom === null && v.modele.objets["zz-p1"].params.role === "longrine" && v.revision === avant + 1, JSON.stringify([v.revision, avant, v.modele.objets["zz-p1"].params]).slice(0, 300));
  await attente.waitFor({ state: "detached" });
  check("appliqué : plus de pied d'application, la fiche montre la nouvelle valeur", (await champ("section.hauteur").inputValue()) === "360");

  // 7. Un seul pas d'annulation.
  if (!mobile) {
    await page.locator('[data-action="annuler"]').first().click();
    v = await jusqua((o) => o["zz-p1"].params.section.hauteur.value === 0.4);
    check("Annuler : hauteur et nuance reviennent ensemble", v.modele.objets["zz-p1"].params.section.hauteur.value === 0.4 && v.modele.objets["zz-p1"].params.materiauNom === "Nuance essai", JSON.stringify(v.modele.objets["zz-p1"].params.section));
  }

  // 7 ter. Hors ligne : appliquer, annuler, rétablir ; l'autre membre écrit entre-temps ; au retour du réseau, rien n'est écrasé.
  if (!mobile) {
    await ouvrir("section");
    await page.waitForFunction(() => document.querySelector('[data-champ="section.hauteur"] input')?.value === "400");
    await ctx.setOffline(true);
    await champ("section.hauteur").fill("450");
    await appliquer.click();
    await attente.waitFor({ state: "detached" });
    await page.locator('[data-action="annuler"]').click();
    await page.waitForFunction(() => document.querySelector('[data-champ="section.hauteur"] input')?.value === "400");
    await page.locator('[data-action="retablir"]').click();
    await page.waitForFunction(() => document.querySelector('[data-champ="section.hauteur"] input')?.value === "450");
    await commandes("Autre membre, pendant la coupure", [{ type: "poutre.modifier", params: { id: "zz-p1", params: { section: { forme: "rectangle", largeur: m(0.25), hauteur: m(0.55) } } } }]);
    await ctx.setOffline(false);
    await page.locator('.barre-sync[data-etat="conflit"]').waitFor({ timeout: 40000 });
    check("rétabli hors ligne puis réseau revenu : la valeur de l'autre reste, l'envoi attend une décision", (await lire()).modele.objets["zz-p1"].params.section.hauteur.value === 0.55);
    const conflit = page.locator("[data-conflict]");
    check("conflit : la ligne nomme l'objet", /ZZ Poutre/.test(await texte(conflit)), await texte(conflit));
    await page.locator("[data-reprendre-fiche]").click();
    const deux = page.locator('[data-alerte="ailleurs"]');
    await deux.waitFor();
    check("conflit repris dans la fiche : ma valeur et celle du projet sont montrées, rien n'est écrit", /450 mm/.test(await texte(deux)) && /550 mm/.test(await texte(deux)) && (await lire()).modele.objets["zz-p1"].params.section.hauteur.value === 0.55, await texte(deux));
    await page.waitForFunction(() => { const r = document.querySelector('[data-alerte="ailleurs"]').getBoundingClientRect(), c = document.querySelector(".atelier-n-droite").getBoundingClientRect(); return r.top >= c.top && r.bottom <= c.bottom; });
    await ecran("reprise");
    await conflit.waitFor({ state: "detached" });
    await page.locator("[data-garder-saisie]").click();
    await appliquer.click();
    v = await jusqua((o) => o["zz-p1"].params.section.hauteur.value === 0.45);
    check("ma hauteur gardée, la largeur de l'autre membre aussi, sans ressaisie", v.modele.objets["zz-p1"].params.section.hauteur.value === 0.45 && v.modele.objets["zz-p1"].params.section.largeur.value === 0.25, JSON.stringify(v.modele.objets["zz-p1"].params.section));
    await attente.waitFor({ state: "detached" });
    await champ("section.hauteur").fill("550");
    await champ("section.largeur").fill("200");
    await appliquer.click();
    await jusqua((o) => o["zz-p1"].params.section.hauteur.value === 0.55 && o["zz-p1"].params.section.largeur.value === 0.2);
  }

  // 7 bis. Un autre membre écrit entre la relecture et l'arrivée de l'envoi : le serveur refuse, l'envoi devient un conflit.
  await ouvrir("section");
  // La saisie ne commence qu'une fois l'annulation revenue à l'écran ; plus tôt, l'écran signalerait un objet changé.
  if (!mobile) await page.waitForFunction(() => document.querySelector('[data-champ="section.hauteur"] input')?.value === "550");
  await champ("section.hauteur").fill("450");
  let croise = false;
  await page.route("**/atelier/commands", async (route) => {
    if (!croise) { croise = true; await commandes("Autre membre, même instant", [{ type: "poutre.modifier", params: { id: "zz-p1", params: { section: { forme: "rectangle", largeur: m(0.2), hauteur: m(0.5) } } } }]); }
    await route.continue();
  });
  await appliquer.click();
  await page.locator('.barre-sync[data-etat="conflit"]').waitFor({ timeout: 20000 });
  v = await lire();
  check("deux envois au même instant : la valeur de l'autre reste, l'envoi attend une décision", croise && v.modele.objets["zz-p1"].params.section.hauteur.value === 0.5 && (await champ("section.hauteur").inputValue()) === "500", JSON.stringify(v.modele.objets["zz-p1"].params.section));
  await ecran("conflit");
  await page.unroute("**/atelier/commands");

  // 8. Tôle : un pli modifié, un pli sans aile retenu, puis abandon.
  await choisir("ZZ Tôle", "tole");
  await ouvrir("plis");
  await champ("plis.0.longueur").fill("35");
  check("tôle : le développé est recalculé avant d'appliquer", new RegExp(T("avant", "before")).test(await texte(page.locator("[data-tole-developpe]"))), await texte(page.locator("[data-tole-developpe]")));
  await page.locator('[data-ajouter="plis"]').click();
  check("tôle : un pli ajouté sans angle ni aile retient l'application, aucune valeur proposée", (await champ("plis.n1.angle").inputValue()) === "" && (await appliquer.isDisabled()));
  await ecran("tole");
  if (mobile) {
    const petites = await page.locator("[data-modifier] button, [data-modifier] summary, [data-modifier] select, [data-modifier] input:not([type=checkbox]), [data-modifier] .modif-coche").evaluateAll((l) => l.filter((e) => e.checkVisibility()).map((e) => ({ t: (e.textContent || e.id).slice(0, 30), h: (e.closest(".modif-case") ?? e).getBoundingClientRect().height, w: (e.closest(".modif-case") ?? e).getBoundingClientRect().width })).filter((r) => r.h < 43.5 || r.w < 43.5));
    check("téléphone : chaque cible fait au moins 44 px", petites.length === 0, JSON.stringify(petites));
  }
  const deborde = await page.locator(".droite-inspecteur").evaluate((r) => [...r.querySelectorAll("*")].filter((e) => e.checkVisibility() && !e.parentElement.closest(".modif-resume") /* résumé coupé par des points de suite */ && e.getBoundingClientRect().right > r.getBoundingClientRect().right + 1).map((e) => `${e.tagName}.${e.className} « ${e.textContent.slice(0, 40)} » dans ${e.parentElement.className}`).slice(0, 5));
  check("aucun élément ne sort de la fiche", deborde.length === 0, deborde.join(" "));
  await abandonner.click();
  check("abandon : les valeurs du projet reviennent, rien n'est parti", (await champ("plis.0.longueur").inputValue()) === "30" && !(await attente.count()) && (await lire()).modele.objets["zz-to"].params.plis[0].longueur.value === 0.03);

  // 8 bis. Objet supprimé ailleurs pendant la saisie : dit avec son nom, la saisie s'abandonne d'un bouton.
  await champ("plis.0.longueur").fill("40");
  await commandes("Suppression ailleurs", [{ type: "tole.supprimer", params: { id: "zz-to" } }]);
  await appliquer.click();
  const supprime = page.locator('[data-alerte="supprimes"]');
  await supprime.waitFor();
  check("objet supprimé ailleurs : la saisie perdue est annoncée avec son nom", /ZZ Tôle/.test(await texte(supprime)), await texte(supprime));
  await ecran("supprime");
  await page.locator('[data-oublier="zz-to"]').click();
  check("saisie abandonnée : plus d'annonce", (await supprime.count()) === 0);

  // 9. Pièce de bois : essence vidée, « non évaluée ».
  await choisir("ZZ Montant", "element-bois");
  await ouvrir("section");
  await champ("section.essence").fill("");
  await appliquer.click();
  v = await jusqua((o) => o["zz-eb"].params.section.essence === null);
  check("bois : essence vidée enregistrée vide, affichée « non évaluée »", v.modele.objets["zz-eb"].params.section.essence === null && new RegExp(T("non évaluée", "not evaluated")).test(await texte(page.locator(".modif-resultats"))));

  // 10. Objet verrouillé : la fiche se lit, rien ne se modifie.
  await commandes("Verrou", [{ type: "objet.verrouiller", params: { ids: ["zz-pl"], verrouille: true } }]);
  await page.reload();
  await page.locator(".plan2d .plan-objets [data-objet]").first().waitFor({ timeout: 30000 });
  await onglet(T("Projet", "Project"));
  await page.locator(".nav-niveaux button", { hasText: niveau.nom }).first().click();
  await choisir("ZZ Plaque", "plaque");
  await page.locator("[data-verrou-objet]").waitFor({ timeout: 30000 });
  await ouvrir("epaisseur");
  check("objet verrouillé : champs lisibles et inactifs", await champ("epaisseur").isDisabled());

  if (!mobile) {
    await page.addScriptTag({ path: AXE_SCRIPT });
    const graves = await page.evaluate(async () => (await window.axe.run(document.querySelector(".droite-inspecteur"), { runOnly: ["wcag2a", "wcag2aa"] })).violations.filter((x) => ["serious", "critical"].includes(x.impact)).map((x) => `${x.id} : ${x.nodes[0].target}`));
    check("axe-core : aucune violation grave dans l'inspecteur", graves.length === 0, graves.join(" · "));
  }
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" · "));
  await ctx.close();
}
await browser.close();
console.log(echecs ? `Modifier un objet posé : ${echecs} échec(s)` : "Modifier un objet posé : tout est vert");
process.exit(echecs ? 1 : 0);
