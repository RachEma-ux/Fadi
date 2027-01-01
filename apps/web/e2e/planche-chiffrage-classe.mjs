/**
 * Raccord écran → contrat F11.4. API isolée, calcul natif (source TS via `node --import=tsx`).
 * La recette HTTP/DB-3 de l'application reste distincte. Aucune requête au serveur de production.
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { affectationsMetreClasse, calculerMetreClasse, chiffrer, lignesChiffrables } from "@parcours/sandbox-planche-model";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-chiffrage-classe";
mkdirSync(OUT, { recursive: true });
const dessin = JSON.parse(readFileSync(new URL("./donnees/planche-metres-modele.json", import.meta.url), "utf8"));
dessin.annotations.classementMetre = {
  version: 1, categories: [{ id: "classe-1", lot: "Bois", codeOuvrage: "Mur", libelle: "Dalle", unite: "m³" }],
  affectations: [{ chemin: ["o28"], categorieId: "classe-1" }, { chemin: ["o39"], categorieId: "classe-1" }], regles: [],
};
const planche = { id: "f114-chiffrage", nom: "Dessin témoin de chiffrage", version: 1, modifieLe: "2026-12-20T00:00:00Z",
  incarnation: "d0706165-f5e1-4ecc-8fa9-86886097b312", taille: 100 };
const prix = { revision: "12", date: "2026-12-20", devise: "CHF", sha256: "a".repeat(64), prix: [
  { code: "Mur", libelle: "Prix témoin", unite: "m³", prixUnitaire: "1.15", source: "Prix témoin" },
] };
const exact = { planche: planche.id, version: planche.version, incarnation: planche.incarnation, portee: "metre-classe" };
const classees = lignesChiffrables(dessin, "metre-classe");
const tableau = calculerMetreClasse(dessin, { portee: "tout" });
assert.equal(tableau.ok, true);
assert.equal(tableau.lots[0].sousTotaux[0].quantite, "120");
assert.deepEqual(classees.map(l => l.grandeurs[0].quantite), ["120", null]);
const args = (process.env.FADI_CHROMIUM_ARGS ?? "").split(/\s+/).filter(Boolean);
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args });
try {
  const langue = process.env.FADI_METRE_LANG === "en" ? "en" : "fr";
  const largeur = process.env.FADI_METRE_LARGEUR === "390" ? 390 : 1280;
  const context = await sectionsOuvertes(navigateur.newContext({ viewport: { width: largeur, height: 860 }, hasTouch: largeur === 390, isMobile: largeur === 390,
    locale: langue === "en" ? "en-GB" : "fr-FR", serviceWorkers: "block" }));
  await context.addInitScript(l => localStorage.setItem("fadi.langue", l), langue);
  const page = await context.newPage(), erreurs = [];
  page.on("pageerror", e => erreurs.push(e.message));
  let controle = 0, apercuCharge = null, previsualisations = 0, publication = 0;
  /** Le serveur dit si le partage est ouvert : fermé d'abord, comme livré, puis ouvert. */
  let ouvert = false, partages = [];
  const libelle = "Béton du rez";
  // Le métré se calcule à part sur le serveur : d'abord pris par le même compte, puis occupé, puis trop long, puis rendu quand la recette le permet.
  const refus = ["chiffrage_deja_en_cours", "chiffrage_occupe", "chiffrage_delai"];
  let rendre = () => {};
  const attendu = new Promise(ok => { rendre = ok; });
  const racine = "/projects/f114-estimation/sandbox/chiffrage";
  await page.route("**/*", route => route.abort("blockedbyclient"));
  await page.route(BASE + "/**", async route => {
    const r = route.request(), path = new URL(r.url()).pathname;
    const json = (v, status = 200) => route.fulfill({ status, json: v });
    if (path === "/auth/me") return json({ id: "f114", email: "f114@example.invalid", displayName: "F11", emailVerified: true });
    if (path === "/notifications") return json({ seenAt: null, items: [] });
    if (path === "/projects") return json([{ id: "f114-estimation", code: "F114", name: "Projet F11.4", role: "proprietaire" }]);
    if (path === "/sandbox/planches") return json({ planches: [planche] });
    if (path === "/sandbox/planches/" + planche.id) return json(r.method() === "GET" ? { ...planche, modele: dessin } : planche);
    if (path === racine + "/bordereaux") return json({ bordereaux: [prix], avant: null });
    if (path === racine + "/bordereaux/12") return json({ bordereau: prix });
    if (path === racine + "/estimatifs/lignes") {
      const p = r.postDataJSON();
      if (p.portee === "metres") return json({ error: "trop_de_lignes", nombre: 1421, limite: 300 }, 422);
      if (p.portee === "locaux") return json({ lignes: [] });
      if (p.portee !== "metre-classe") return json({ error: "portee_indisponible" }, 422);
      assert.deepEqual(p, exact);
      if (refus.length) return json({ error: refus.shift() }, 503);
      controle++;
      await attendu;
      return json({ lignes: classees.map(({ chemins, ...l }) => l) });
    }
    if (path === racine + "/estimatifs/apercu") {
      previsualisations++;
      apercuCharge = r.postDataJSON();
      assert.deepEqual(apercuCharge, { ...exact, bordereau: "12", coefficient: null,
        affectations: classees.map(({ id }, i) => ouvert && i === 0 ? { id, libellePartage: libelle } : { id }) });
      const affectations = affectationsMetreClasse(classees, apercuCharge.affectations);
      const calcul = chiffrer(classees, prix.prix, affectations, null);
      assert.equal(calcul.total, "138"); assert.equal(calcul.evalues, 1); assert.equal(calcul.nombre, 2);
      return json({ vue: { portee: "metre-classe", bordereau: "12", date: prix.date, devise: prix.devise, empreinteBordereau: prix.sha256, regleSurface: 2, calcul }, empreinteApercu: "a".repeat(64),
        partageOuvert: ouvert, horsBordereau: [], lecteurs: [{ nom: "Camille Exemple", role: "editeur" }, { nom: null, role: "lecteur" }] });
    }
    if (path === racine + "/estimatifs") {
      if (r.method() === "GET") return json({ estimatifs: partages });
      publication++;
      const envoi = r.postDataJSON();
      assert.deepEqual(envoi, { brouillon: apercuCharge, confirmation: true, empreinteApercu: "a".repeat(64) });
      const calcul = chiffrer(classees, prix.prix, affectationsMetreClasse(classees, envoi.brouillon.affectations), null);
      partages = [{ id: "4", partageLe: "2026-12-22T21:00:00Z", peutRetirer: true, portee: "metre-classe", bordereau: "12", date: prix.date, devise: prix.devise, empreinteBordereau: prix.sha256, regleSurface: 2, calcul }];
      return json({ estimation: partages[0] }, 201);
    }
    if (path === racine + "/estimatifs/4" && r.method() === "DELETE") { partages = []; return route.fulfill({ status: 204 }); }
    if (!path.startsWith("/assets/") && ["fetch", "xhr"].includes(r.resourceType())) return json({});
    return route.continue();
  });
  await page.goto(BASE + "/sandbox", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => typeof window.fadiPlanche?.modele === "function", undefined, { timeout: 60000 });
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator("[data-planche-menu-item='ouvrir']").click();
  await page.locator("[data-planche-ouvrir-compte='f114-chiffrage']").click();
  await page.waitForFunction(() => Boolean(window.fadiPlanche?.modele?.().annotations?.classementMetre));
  await page.locator("[data-planche-panneau-icone='chiffrage']").click();
  const panneau = page.locator("[data-planche-chiffrage]");
  await panneau.locator("[data-chiffrage-projet]").selectOption("f114-estimation");
  await panneau.locator("[data-chiffrage-bordereau]").selectOption("12");
  // Dessin trop grand pour la première portée : le panneau passe de lui-même au métré classé, sans s'ouvrir sur un refus.
  await page.waitForFunction(() => document.querySelector("[data-chiffrage-portee]")?.value === "metre-classe");
  // La date déclarée se lit dans le format de la langue, jamais sous sa forme technique.
  assert.match(await panneau.locator("[data-section-pliable='bordereau'] > summary").textContent(), /20\/12\/2026/);
  assert.ok(!(await panneau.textContent()).includes("2026-12-20"));
  const groupes = panneau.locator("[data-chiffrage-classe]");
  const refusee = panneau.locator("[data-chiffrage-mesure='refusee']");
  for (const [motif, texte] of [
    ["deja-en-cours", langue === "en" ? "A calculation or an import is already running on your account. Try again when it finishes. Quantities not evaluated."
      : "Un calcul ou un import est déjà en cours sur votre compte. Réessayez quand il est fini. Quantités non évaluées."],
    ["occupe", langue === "en" ? "The server is busy. Quantities not evaluated." : "Le serveur est occupé. Quantités non évaluées."],
    ["delai", langue === "en" ? "The quantity calculation exceeded the server limit. Quantities not evaluated." : "Le calcul du métré a dépassé la limite du serveur. Quantités non évaluées."],
  ]) {
    // La section en refus s'ouvre d'elle-même, sa cause et « non évaluées » dans la même phrase.
    await refusee.filter({ hasText: texte }).waitFor();
    assert.equal(await refusee.getAttribute("role"), "alert");
    assert.equal(await groupes.count(), 0);
    await refusee.scrollIntoViewIfNeeded();
    await page.screenshot({ path: resolve(OUT, `${langue}-${largeur}-${motif}.png`) });
    await refusee.getByRole("button").click();
  }
  await panneau.locator("[data-chiffrage-mesure='encours']").waitFor();
  assert.equal(await groupes.count(), 0);
  await page.screenshot({ path: resolve(OUT, `${langue}-${largeur}-calcul.png`) });
  rendre();
  await groupes.last().waitFor();
  assert.equal(await groupes.count(), 2);
  assert.deepEqual(await groupes.locator('legend[translate="no"]').allTextContents(), ["Dalle", "Dalle"]);
  assert.deepEqual(await groupes.locator('p > span[translate="no"]').allTextContents(), ["Bois / Mur", "Bois / Mur"]);
  const portee = panneau.locator("[data-chiffrage-portee]");
  // Trop de lignes : le nombre, la limite et le chemin vers le métré classé ; aucun local : dit en toutes lettres.
  await portee.selectOption("metres");
  await refusee.filter({ hasText: langue === "en" ? /1,421 lines, 300 at most: use the classified quantities\./ : /1\s421 lignes, 300 au plus : utilisez le métré classé\./ }).waitFor();
  await page.screenshot({ path: resolve(OUT, `${langue}-${largeur}-trop-de-lignes.png`) });
  await portee.selectOption("locaux");
  await panneau.locator("[data-chiffrage-sans-lignes]").filter({ hasText: langue === "en" ? "No room drawn." : "Aucun local dessiné." }).waitFor();
  await page.screenshot({ path: resolve(OUT, `${langue}-${largeur}-aucun-local.png`) });
  await portee.selectOption("metres");
  await panneau.locator("[data-chiffrage-ouvrir-classe]").click();
  await groupes.last().waitFor();
  assert.equal(await portee.inputValue(), "metre-classe");
  controle = 1;
  assert.equal(await groupes.getByRole("checkbox").count(), 1);
  // Le poste sans case dit pourquoi il ne se choisit pas seul.
  assert.equal(await groupes.last().locator("[data-chiffrage-suit-classement]").count(), 1);
  await groupes.getByRole("checkbox").check();
  await panneau.getByRole("button", { name: langue === "en" ? "Calculate preview" : "Calculer un aperçu", exact: true }).click();
  const apercu = panneau.locator("[data-chiffrage-apercu]");
  await apercu.getByText(/138[,.]00\s*CHF/).first().waitFor();
  const partager = apercu.getByRole("button", { name: langue === "en" ? "Share this estimate" : "Partager cet estimatif", exact: true });
  // Publication classée fermée de bout en bout (revue Codex C #835) : ni case de confirmation, bouton inactif, motif affiché.
  await apercu.locator("[data-chiffrage-classe-desactive]").waitFor();
  assert.equal((await apercu.locator("[data-chiffrage-classe-desactive]").textContent()).trim(), langue === "en"
    ? "Sharing a classified estimate is disabled until its activation is decided."
    : "Partage de l'estimatif classé désactivé, en attente de la décision d'activation.");
  assert.equal(await apercu.getByRole("checkbox").count(), 0);
  assert.equal(await partager.isDisabled(), true);
  await partager.click({ force: true }).catch(() => {});
  assert.deepEqual(await apercu.locator('dt[translate="no"]').allTextContents(), ["Bois"]);
  assert.deepEqual(await apercu.locator('strong > span[translate="no"]').allTextContents(), []);
  // Sans saisie, le libellé privé ne part pas : le lecteur verrait le code et le lot.
  assert.equal(await apercu.locator(".chiffrage-non-partage").count(), 2);
  assert.ok(!(await apercu.textContent()).includes("Dalle"));
  assert.equal(controle, 1); assert.equal(previsualisations, 1);
  assert.ok(apercuCharge); assert.equal(publication, 0);
  assert.deepEqual(erreurs, []);
  await page.screenshot({ path: resolve(OUT, `${langue}-${largeur}.png`) });
  console.log(`OK ${langue} ${largeur} : lignes 120/null, IDs seuls, catégorie liée, montant 138 CHF, aucune publication.`);

  // Interrupteur ouvert : l'auteur voit ce qui part et qui le lira, confirme lui-même, puis peut retirer.
  ouvert = true;
  const champs = groupes.locator("[data-chiffrage-libelle]");
  assert.deepEqual([await champs.count(), await champs.first().inputValue()], [2, ""]);
  await champs.first().fill(libelle);
  assert.equal(await apercu.count(), 0);
  await champs.first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: resolve(OUT, `${langue}-${largeur}-libelles.png`) });
  await panneau.getByRole("button", { name: langue === "en" ? "Calculate preview" : "Calculer un aperçu", exact: true }).click();
  await apercu.locator("[data-chiffrage-lecteurs]").waitFor();
  assert.deepEqual(await apercu.locator("[data-chiffrage-lecteurs] li").allTextContents(), langue === "en"
    ? ["Camille Exemple, editor", "Unnamed member, reader"] : ["Camille Exemple, éditeur", "Membre sans nom, lecteur"]);
  assert.ok(!(await apercu.textContent()).includes("Dalle"));
  assert.match(await apercu.locator(".chiffrage-total-final").textContent(), langue === "en" ? /Partial total1 item not evaluated/ : /Total partiel1 poste non évalué/);
  const confirmer = apercu.getByRole("checkbox");
  assert.equal(await confirmer.isChecked(), false);
  assert.equal(await partager.isDisabled(), true);
  // Une valeur et sa devise restent sur la même ligne.
  assert.equal(await apercu.locator(".chiffrage-total-final dd").evaluate(e => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size; }), 1);
  await apercu.locator("[data-chiffrage-lecteurs]").scrollIntoViewIfNeeded();
  await page.screenshot({ path: resolve(OUT, `${langue}-${largeur}-apercu.png`) });
  await apercu.screenshot({ path: resolve(OUT, `${langue}-${largeur}-apercu-entier.png`) });
  assert.equal(publication, 0);
  await confirmer.check();
  await partager.click();
  const partage = panneau.locator("[data-chiffrage-partage='4']");
  await partage.waitFor();
  assert.equal(publication, 1); assert.equal(await apercu.count(), 0);
  for (const pli of [panneau.locator("[data-section-pliable='partages']"), partage.locator("details")]) {
    if (!(await pli.evaluate(e => e.open))) await pli.locator("summary").first().click();
  }
  assert.match(await partage.locator("summary").textContent(), langue === "en" ? /138\.00\s*CHF, 1 of 2 items evaluated/ : /138,00\s*CHF, 1 poste évalué sur 2/);
  assert.ok((await partage.textContent()).includes(langue === "en" ? "Quantity: Not evaluated" : "Quantité : Non évaluée"));
  await partage.screenshot({ path: resolve(OUT, `${langue}-${largeur}-partage.png`) });
  assert.deepEqual(await partage.locator('strong > span[translate="no"]').allTextContents(), [libelle]);
  await partage.getByRole("button", { name: langue === "en" ? "Remove from project" : "Retirer du projet", exact: true }).click();
  await partage.screenshot({ path: resolve(OUT, `${langue}-${largeur}-retrait.png`) });
  await partage.getByRole("button", { name: langue === "en" ? "Confirm removal" : "Confirmer le retrait", exact: true }).click();
  await partage.waitFor({ state: "detached" });
  assert.deepEqual(erreurs, []);
  console.log(`OK ${langue} ${largeur} : partage ouvert, libellé saisi seul, confirmation, publication, retrait.`);
  await context.close();
} finally { await navigateur.close(); }
