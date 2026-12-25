/**
 * Modifier un réseau, un terrain, un assemblage ou un graphe déjà posés (O62, O63) : dans P.118 copié, objets témoins aux
 * valeurs synthétiques. Contrôlés : tuyau (diamètre vidé, raccordement nommé, source du catalogue gardée au changement de
 * nom), raccord (nombre de ports), vanne, équipement, support, terrain (points collés, retirés), pièces existantes ajoutées
 * à un assemblage, graphe supprimé après confirmation, barre d'annulation au-dessus des onglets du téléphone, cibles de
 * 44 px, aucun débordement, français et anglais, axe-core.
 *
 *   PASSAGES=1280-fr,390-en BASE_URL=http://localhost:3001 node apps/web/e2e/atelier-modifier-reseaux.mjs
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "docs/atelier/captures";
const PASSAGES = (process.env.PASSAGES ?? "1280-fr,390-fr,1280-en,390-en").split(",");
const AXE_SCRIPT = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
mkdirSync(OUT, { recursive: true });
let echecs = 0, passage = "";
const check = (nom, ok, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${passage} · ${nom}${!ok && detail ? ` — ${detail}` : ""}`); if (!ok) echecs += 1; };

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const compte = await browser.newContext();
const accueil = await compte.newPage();
await inscrireDansLaPage(accueil, `reseaux-${Date.now()}-${process.pid}@example.com`, "modifier-pass-123", BASE);
await accueil.waitForURL(/\/(projets|accueil)/);
const session = await compte.storageState();
const api = async (m, c, data) => { const r = await compte.request[m](`${BASE}${c}`, data === undefined ? undefined : { data, headers: { origin: BASE } }); return { status: r.status(), body: await r.json().catch(() => null) }; };
const ref = (await api("post", "/examples/p118-exemple-complet/import")).body.id;
const pt = (x, y) => ({ x, y, frame: "local", unit: "m" });
const m = (value) => ({ value, unit: "m" });

for (passage of PASSAGES) {
  const [largeur, langue] = passage.split("-");
  const mobile = largeur === "390", en = langue === "en", T = (fr, anglais) => (en ? anglais : fr);
  const pid = (await api("post", `/projects/${ref}/copies`, { name: `Réseaux ${passage}` })).body.id;
  const lire = async () => (await api("get", `/projects/${pid}/atelier/model`)).body;
  let n = 0;
  const commandes = async (label, commands) => { const r = await api("post", `/projects/${pid}/atelier/commands`, { requestId: `mod-${passage}-${Date.now()}-${++n}`, baseRevision: (await lire()).revision, contract: "atelier-commands/3", label, commands }); if (r.status !== 200) throw new Error(`${label} : ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`); };
  /** Attend que le serveur porte ce qui est attendu : aucune attente fixe. */
  const jusqua = async (condition, delai = 15000) => { const fin = Date.now() + delai; let v; do { v = await lire(); if (condition(v.modele.objets, v)) return v; await new Promise((r) => setTimeout(r, 150)); } while (Date.now() < fin); return v; };
  const m0 = (await lire()).modele;
  const niveau = Object.values(m0.niveaux).find((x) => x.elevation === 0) ?? Object.values(m0.niveaux)[0];
  const rond = (d, e) => ({ forme: "circulaire", diametre: m(d), epaisseur: m(e) });
  await commandes("Témoin", [
    ...["mep", "mechanical"].map((nom) => ({ type: "ontologie.activer", params: { nom } })),
    { type: "catalogue.importer", params: { id: "zz-cat", nom: "ZZ Tubes", ontologie: "mep", csv: "designation;diametre_exterieur_mm;epaisseur_mm;diametre_nominal;fluide;materiau;source;edition;page\nTube essai;42.4;2.6;DN 32;;acier;Catalogue essai;1;p. 1\n" } },
    { type: "segmentReseau.creer", params: { id: "zz-se", niveauId: niveau.id, nom: "ZZ Tuyau", systeme: "tuyau", sommets: [{ x: 40, y: 0, z: 2 }, { x: 44, y: 0, z: 2 }], section: rond(0.032, 0.003), fluide: "eau", materiau: "cuivre" } },
    { type: "segmentReseau.creer", params: { id: "zz-cc", niveauId: niveau.id, nom: "ZZ Catalogue", systeme: "tuyau", sommets: [{ x: 40, y: 1, z: 2 }, { x: 44, y: 1, z: 2 }], section: { catalogueId: "zz-cat", designation: "Tube essai" } } },
    { type: "raccordReseau.creer", params: { id: "zz-ra", niveauId: niveau.id, nom: "ZZ Coude", type: "coude", systeme: "tuyau", position: pt(44.1, 0), z: 2, section: rond(0.032, 0.003), ports: [{ id: "1", dx: -0.1 }, { id: "2", dy: 0.1 }] } },
    { type: "reseau.connecter", params: { a: "zz-se", portA: "b", b: "zz-ra", portB: "1" } },
    { type: "vanne.creer", params: { id: "zz-va", niveauId: niveau.id, nom: "ZZ Vanne", type: "arret", position: pt(40, 3), z: 2, section: rond(0.032, 0.003), longueur: m(0.12) } },
    { type: "equipementReseau.creer", params: { id: "zz-eq", niveauId: niveau.id, nom: "ZZ Pompe", type: "pompe", categorie: "mouvement", position: pt(42, 3), longueur: m(0.5), largeur: m(0.4), hauteur: m(0.6), ports: [{ id: "asp", dx: -0.25, dz: 0.3, sens: "entree", systeme: "tuyau", section: rond(0.032, 0.003) }] } },
    { type: "supportReseau.creer", params: { id: "zz-su", nom: "ZZ Suspente", porteId: "zz-se", type: "suspente", position: pt(42, 0), z: 2, longueur: m(0.2) } },
    { type: "terrain.creer", params: { id: "zz-te", niveauId: niveau.id, nom: "ZZ Terrain", points: [{ x: 40, y: 10, z: 0 }, { x: 50, y: 10, z: 0.4 }, { x: 50, y: 20, z: 1.2 }, { x: 40, y: 20, z: 0.8 }], source: "Levé essai" } },
    ...[["zz-s1", 40], ["zz-s2", 42], ["zz-s3", 44]].map(([id, x]) => ({ type: "poteau.creer", params: { id, niveauId: niveau.id, nom: `ZZ source ${x}`, point: pt(x, 25), largeur: m(0.2), profondeur: m(0.2), hauteur: m(1), formeId: "rectangle" } })),
    { type: "assemblage.creer", params: { id: "zz-ve", niveauId: niveau.id, nom: "ZZ Vérin", position: pt(46, 25) } },
    { type: "assemblage.creer", params: { id: "zz-pa", niveauId: niveau.id, nom: "ZZ Palier", position: pt(40, 25) } },
    { type: "pieceMecanique.creer", params: { id: "zz-ba", sourceId: "zz-s1", nom: "ZZ Bague", assemblageId: "zz-pa" } },
    { type: "pieceMecanique.creer", params: { id: "zz-pc", sourceId: "zz-s2", nom: "ZZ Corps", assemblageId: "zz-pa", fixe: true } },
    { type: "pieceMecanique.creer", params: { id: "zz-ti", sourceId: "zz-s3", nom: "ZZ Tige" } },
    { type: "liaison.creer", params: { id: "zz-li", type: "glissiere", a: "zz-ba", b: "zz-pc" } },
    { type: "graphe.definir", params: { id: "zz-graphe", nom: "ZZ Rangée", description: "Graphe d'essai", noeuds: [{ id: "c1", type: "commande", commande: { type: "texte.creer", params: { niveauId: niveau.id, position: { x: 0, y: 0, frame: "local", unit: "m" }, texte: "Essai" } }, x: 0, y: 0 }], liens: [] } },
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

  const boite = (l) => l.evaluate((e) => { const r = e.getBoundingClientRect(); return { haut: r.top, bas: r.bottom, gauche: r.left, droite: r.right }; });
  const separes = (a, b) => a.bas <= b.haut || b.bas <= a.haut || a.droite <= b.gauche || b.droite <= a.gauche;
  const barre = page.locator("[data-barre-actions]"), onglets = page.locator(".atelier-n-onglets");
  const ciblesEtDebord = async (quoi) => {
    if (mobile) {
    const petites = await page.locator(".modifier-objet button, .modifier-objet summary, .modifier-objet select, .modifier-objet input:not([type=checkbox]), .modifier-objet .modif-coche").evaluateAll((l) => l.filter((e) => e.checkVisibility()).map((e) => ({ t: (e.textContent || e.id).slice(0, 30), h: (e.closest(".modif-case") ?? e).getBoundingClientRect().height, w: (e.closest(".modif-case") ?? e).getBoundingClientRect().width })).filter((r) => r.h < 43.5 || r.w < 43.5));
    check(`${quoi}, téléphone : chaque cible fait au moins 44 px`, petites.length === 0, JSON.stringify(petites));
    }
  const deborde = await page.locator(".droite-inspecteur").evaluate((r) => [...r.querySelectorAll("*")].filter((e) => e.checkVisibility() && !e.parentElement.closest(".modif-resume") /* résumé coupé par des points de suite */ && e.getBoundingClientRect().right > r.getBoundingClientRect().right + 1).map((e) => `${e.tagName}.${e.className} « ${e.textContent.slice(0, 40)} » dans ${e.parentElement.className}`).slice(0, 5));
  check(`${quoi} : aucun élément ne sort de la fiche`, deborde.length === 0, deborde.join(" "));
  };

  // 1. Tuyau : diamètre vidé, raccordement et support nommés, application en un pas.
  await choisir("ZZ Tuyau", "segment-reseau");
  check("tuyau : sections pliées, ports sous la fiche, aucun identifiant technique", (await page.locator("[data-modifier] details[open]").count()) === 0 && (await page.locator("[data-fiche-ports] [data-port]").count()) === 2 && !/zz-se|IFC/i.test(await texte(page.locator(".inspecteur-tete").first())));
  if (mobile) check("téléphone : la barre d'annulation est au-dessus des onglets", separes(await boite(barre), await boite(onglets)) && (await boite(barre)).bas <= (await boite(onglets)).haut, JSON.stringify([await boite(barre), await boite(onglets)]));
  if (mobile) check("téléphone : la barre garde sa rangée sous le panneau ouvert", (await barre.evaluate((e) => e.getBoundingClientRect().height)) < 60, JSON.stringify(await boite(barre)));
  await ouvrir("section");
  await champ("section.diametre").fill("");
  check("diamètre vidé : il reste vide, la section est « Non évalué », « Appliquer » attend", (await champ("section.diametre").inputValue()) === "" && (await appliquer.isDisabled()) && new RegExp(T("Non évalué", "Not evaluated")).test(await texte(page.locator(".modif-resultats"))), await texte(page.locator(".modif-resultats")));
  await champ("section.diametre").fill("40");
  await champ("section.epaisseur").fill("");
  const raccordement = await texte(page.locator('[data-alerte="liens"]').first());
  check("diamètre 40 : le raccordement est nommé", /ZZ Coude/.test(raccordement) && new RegExp(T("1 raccordement à vérifier", "1 connection to check")).test(raccordement), raccordement);
  if (mobile) check("téléphone : la barre d'annulation laisse libres « Abandonner » et « Appliquer »", separes(await boite(barre), await boite(attente)), JSON.stringify([await boite(barre), await boite(attente)]));
  await ecran("tuyau");
  await ciblesEtDebord("tuyau");
  let rev = (await lire()).revision;
  await appliquer.click();
  let v = await jusqua((o) => o["zz-se"].params.section.diametre.value === 0.04);
  check("tuyau appliqué : Ø 40, épaisseur vide jamais remplacée, une seule révision", v.modele.objets["zz-se"].params.section.diametre.value === 0.04 && v.modele.objets["zz-se"].params.section.epaisseur === null && v.revision === rev + 1, `${rev} → ${v.revision} · ${JSON.stringify(v.modele.objets["zz-se"].params.section)}`);
  await page.locator("[data-reseau-problemes]").waitFor();
  check("raccordement devenu incompatible : signalé sous la fiche, rien n'est corrigé", v.modele.objets["zz-ra"].params.section.diametre.value === 0.032);

  // 2. Tuyau de catalogue : renommer garde sa source.
  await choisir("ZZ Catalogue", "segment-reseau");
  await ouvrir("nom");
  await champ("nom").fill("ZZ Catalogue 2");
  await appliquer.click();
  v = await jusqua((o) => o["zz-cc"].params.nom === "ZZ Catalogue 2");
  check("tuyau de catalogue renommé : source et diamètre nominal gardés", v.modele.objets["zz-cc"].params.profil?.diametreNominal === "DN 32" && /Catalogue essai/.test(await texte(page.locator("[data-reseau-source]"))), JSON.stringify(v.modele.objets["zz-cc"].params.profil));

  // 3. Raccord, vanne, équipement, support.
  await choisir("ZZ Coude", "raccord-reseau");
  await ouvrir("nom");
  await champ("type").selectOption("te");
  await ouvrir("ports");
  check("coude changé en té : il manque un port, l'application attend", (await appliquer.isDisabled()) && (await page.locator("#modif-ports-refus").isVisible()));
  await page.locator('[data-ajouter="ports"]').click();
  check("port ajouté : aucune place proposée", (await champ("ports.n1.dx").inputValue()) === "" && (await appliquer.isDisabled()));
  await champ("ports.n1.dx").fill("0,1"); await champ("ports.n1.dy").fill("0"); await champ("ports.n1.dz").fill("0");
  await ecran("raccord");
  await ciblesEtDebord("raccord");
  await appliquer.click();
  v = await jusqua((o) => o["zz-ra"].params.type === "te");
  check("té appliqué avec ses trois ports", v.modele.objets["zz-ra"].params.ports.length === 3 && v.modele.objets["zz-ra"].params.ports[2].dx === 0.1, JSON.stringify(v.modele.objets["zz-ra"].params.ports));

  await choisir("ZZ Vanne", "vanne");
  await ouvrir("nom"); await ouvrir("section");
  await champ("type").selectOption("reglage"); await champ("longueur").fill("150");
  await appliquer.click();
  v = await jusqua((o) => o["zz-va"].params.type === "reglage");
  check("vanne : type et longueur changés ensemble", v.modele.objets["zz-va"].params.longueur.value === 0.15);

  await choisir("ZZ Pompe", "equipement-reseau");
  await ouvrir("boite"); await ouvrir("ports");
  await champ("boite.hauteur").fill("700"); await champ("ports.0.dz").fill("0,35");
  await ciblesEtDebord("équipement");
  await appliquer.click();
  v = await jusqua((o) => o["zz-eq"].params.hauteur.value === 0.7);
  check("équipement : hauteur et port changés, section du port intacte", v.modele.objets["zz-eq"].params.ports[0].dz === 0.35 && v.modele.objets["zz-eq"].params.ports[0].section.diametre.value === 0.032, JSON.stringify(v.modele.objets["zz-eq"].params.ports));

  await choisir("ZZ Suspente", "support-reseau");
  await ouvrir("suspente"); await ouvrir("nom");
  await champ("longueur").fill("");
  check("suspente sans longueur : l'application attend", await appliquer.isDisabled());
  await champ("type").selectOption("collier");
  await appliquer.click();
  v = await jusqua((o) => o["zz-su"].params.type === "collier");
  check("collier : longueur vide enregistrée vide", v.modele.objets["zz-su"].params.longueur === null);

  // 4. Terrain : point ajouté, points collés, ligne illisible refusée.
  await choisir("ZZ Terrain", "terrain");
  await ouvrir("points");
  await page.locator('[data-coller="points"]').click();
  await page.locator('[data-collage="points"]').fill("45 ; 15 ; 0,6\n46 ; 15");
  await page.locator('[data-ajouter-collage="points"]').click();
  check("collage : la ligne illisible est nommée, rien n'est ajouté", new RegExp(T("Ligne 2", "Line 2")).test(await texte(page.locator("#modif-points-collage-refus"))) && (await page.locator("[data-point]").count()) === 4);
  await page.locator('[data-collage="points"]').fill("45 ; 15 ; 0,6\n46 ; 16 ; 0,7");
  await page.locator('[data-ajouter-collage="points"]').click();
  await page.locator('[data-point="n2"]').waitFor();
  check("deux points collés : triangles recalculés avec l'ancien nombre rappelé", new RegExp(T("\\(avant 2\\)", "\\(before 2\\)")).test(await texte(page.locator(".modif-resultats"))), await texte(page.locator(".modif-resultats")));
  await champ("points.0.z").fill("0,1");
  await page.locator('[data-point="n2"] button').click();
  await page.locator('[data-champ="points"]').scrollIntoViewIfNeeded();
  await ecran("terrain");
  await ciblesEtDebord("terrain");
  await appliquer.click();
  v = await jusqua((o) => o["zz-te"].params.points.length === 5);
  check("terrain appliqué : cinq points, altitude corrigée, source gardée", v.modele.objets["zz-te"].params.points[0].z === 0.1 && v.modele.objets["zz-te"].params.points[4].z === 0.6 && v.modele.objets["zz-te"].params.source === "Levé essai", JSON.stringify(v.modele.objets["zz-te"].params));

  // 4 bis. Semis changé des deux côtés : l'alerte dit combien de points de l'autre membre « Garder ma saisie » enlève.
  await champ("points.1.z").fill("0,5");
  const semis = v.modele.objets["zz-te"].params.points;
  await commandes("Semis changé ailleurs", [{ type: "terrain.modifier", params: { id: "zz-te", params: { points: [...semis.slice(0, 2), { ...semis[2], z: 1.3 }, ...semis.slice(3), { x: 47, y: 12, z: 0.3 }] } } }]);
  await appliquer.click();
  const semisChange = page.locator('[data-alerte="ailleurs"]');
  await semisChange.waitFor();
  check("points changés des deux côtés : nombres et points perdus dits avant le choix", (await semisChange.locator('[data-liste-remplacee="2"]').count()) === 1 && T(/votre saisie 5 points, projet 6 points.*remplace toute la liste : 2 points/, /your input 5 points, project 6 points.*replaces the whole list: 2 points/).test(await texte(semisChange)) && (await lire()).modele.objets["zz-te"].params.points.length === 6, await texte(semisChange));
  await semisChange.scrollIntoViewIfNeeded();
  await ecran("liste-conflit");
  await page.locator("[data-prendre-modele]").click();
  await semisChange.waitFor({ state: "detached" });

  // 5. Pièces existantes ajoutées à un assemblage.
  await onglet(T("Projet", "Project"));
  await page.locator(".nav-filtre").fill("ZZ Vérin");
  await page.locator(".nav-objets button", { hasText: "ZZ Vérin" }).first().click();
  await page.locator(".nav-filtre").fill("");
  await onglet(T("Inspecteur", "Inspector"));
  await page.locator('[data-ajouter-pieces] [data-section="pieces"] > summary').click();
  check("assemblage : trois pièces proposées, rien de coché", (await page.locator("[data-piece]").count()) === 3 && (await page.locator("[data-rattacher]").isDisabled()));
  await page.locator('[data-piece="zz-ti"]').check(); await page.locator('[data-piece="zz-ba"]').check();
  const depart = await texte(page.locator('[data-alerte="depart"]'));
  check("la pièce qui quitte son assemblage est nommée, avec la liaison à réparer", /ZZ Bague/.test(depart) && /ZZ Palier/.test(depart) && new RegExp(T("1 liaison sera à réparer", "1 joint will need repair")).test(depart), depart);
  await page.locator("[data-ajouter-pieces]").scrollIntoViewIfNeeded();
  await ecran("assemblage");
  await ciblesEtDebord("assemblage");
  rev = (await lire()).revision;
  await page.locator("[data-rattacher]").click();
  v = await jusqua((o) => o["zz-ti"].params.assemblageId === "zz-ve" && o["zz-ba"].params.assemblageId === "zz-ve");
  check("deux pièces ajoutées en une seule révision", v.modele.objets["zz-ba"].params.assemblageId === "zz-ve" && v.revision === rev + 1, `${rev} → ${v.revision}`);

  // 6. Graphe du projet supprimé après confirmation, rétabli par « Annuler ».
  await onglet(T("Modifications", "Changes"));
  if (mobile) check("onglet Modifications : la barre d'annulation ne le couvre pas", separes(await boite(barre), await boite(onglets)), JSON.stringify([await boite(barre), await boite(onglets)]));
  await page.locator(".automatisation > summary").click();
  await page.locator('[data-graphe="choix"]').selectOption("zz-graphe");
  await page.locator('[data-graphe="supprimer"]').click();
  const question = await page.locator("[data-graphe-confirmer]").textContent();
  check("suppression du graphe : question avec son nom, espace insécable avant « ? »", en ? /Delete the graph “ZZ Rangée”\?/.test(question) : /«\u00a0ZZ Rangée\u00a0»\u00a0\?/.test(question), JSON.stringify(question.slice(0, 80)));
  await page.locator("[data-graphe-confirmer]").scrollIntoViewIfNeeded();
  await ecran("graphe");
  await page.locator('[data-graphe="garder"]').click();
  check("« Garder » : rien n'est supprimé", !!(await lire()).modele.definitions["zz-graphe"]);
  await page.locator('[data-graphe="supprimer"]').click();
  const { id: _id, nom: nomGraphe, params: grapheLu } = (await lire()).modele.definitions["zz-graphe"];
  await commandes("Graphe changé ailleurs", [{ type: "graphe.definir", params: { ...grapheLu, id: "zz-graphe", nom: nomGraphe, description: "Changé par l'autre membre" } }]);
  await page.locator('[data-graphe="confirmer"]').click();
  await page.locator("[data-graphe-change]").waitFor();
  check("graphe changé par un autre pendant la question : dit, rien n'est supprimé", (await lire()).modele.definitions["zz-graphe"]?.params.description === "Changé par l'autre membre");
  await page.locator('[data-graphe="supprimer"]').click();
  await page.locator('[data-graphe="confirmer"]').click();
  v = await jusqua((_o, r) => !r.modele.definitions["zz-graphe"]);
  check("graphe supprimé", !v.modele.definitions["zz-graphe"] && (await page.locator('[data-graphe="choix"] option[value="zz-graphe"]').count()) === 0);
  await page.locator('[data-action="annuler"]').first().click();
  v = await jusqua((_o, r) => !!r.modele.definitions["zz-graphe"]);
  check("« Annuler » rétablit le graphe", !!v.modele.definitions["zz-graphe"]);

  if (!mobile) {
    await page.addScriptTag({ path: AXE_SCRIPT });
    const graves = await page.evaluate(async () => (await window.axe.run(document.querySelector(".droite-inspecteur"), { runOnly: ["wcag2a", "wcag2aa"] })).violations.filter((x) => ["serious", "critical"].includes(x.impact)).map((x) => `${x.id} : ${x.nodes[0].target}`));
    check("axe-core : aucune violation grave dans l'inspecteur", graves.length === 0, graves.join(" · "));
  }
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" · "));
  await ctx.close();
}
await browser.close();
console.log(echecs ? `Modifier réseaux et terrain : ${echecs} échec(s)` : "Modifier réseaux et terrain : tout est vert");
process.exit(echecs ? 1 : 0);
