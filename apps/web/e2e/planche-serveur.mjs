/**
 * Recette « Planches enregistrées sur le serveur » (lot 7, écart 7 de l'audit des extensions ; option A du 29.11.2026 ;
 * maquettes `analyses/conformite-extensions/enregistrement-serveur/maquette-srv-1-etat.png`, `-2-conflit.png`,
 * `-3-refus.png`, validées le 29.11.2026) :
 * - un dessin écrit dans ce navigateur part sur le serveur ; Informations › Gérer dit la version et la date ; Stockage
 *   dit « Ce navigateur et votre compte (serveur), privé » ;
 * - hors ligne : « envoi au serveur en attente », repris au retour de la connexion ;
 * - une version plus récente enregistrée ailleurs : le dialogue de conflit s'ouvre ; « Garder les deux » garde la vôtre
 *   en copie (envoyée comme nouvelle Planche) et ouvre celle du serveur ;
 * - (22.12.2026) navigateur neuf : la feuille vide jamais touchée prend la version du compte, sans dialogue ni écriture ;
 *   le dialogue dit ce que contient chaque version (« vide » compris) et leur date ; « Garder la mienne » et « Prendre celle
 *   du serveur » rangent d'abord l'autre version dans « Versions et jalons », d'où elle se rouvre ;
 * - (22.12.2026) page rechargée pendant l'envoi : le serveur a écrit, la réponse est perdue ; au retour la page reconnaît
 *   son dessin et reprend, sans dialogue ; si un autre appareil a écrit entre-temps, le dialogue s'ouvre ;
 * - un refus du serveur (opération d'extension non installée) : bandeau qui nomme l'opération, « Détails » ; le dessin
 *   suivant accepté retire le bandeau ; aucune erreur JavaScript. Captures dans OUT ;
 * - un dessin de 9 Mo est gardé sur le compte à l'identique, se met en consultation et ouvre une session de dessin ;
 * - un dessin de plus de 16 Mo : le bandeau dit sa taille et la limite, rien ne part ; rechargé, le dessin est toujours
 *   là, et son export .planche se rouvre à l'identique.
 *
 * Écrit dans la base (Planches du compte de la recette) :
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-serveur node apps/web/e2e/planche-serveur.mjs
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-serveur";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
const erreurs = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `serveur-${Date.now()}@example.com`, "planche-serveur-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(800);

  const vue = page.locator("[data-planche-vue]");
  const faces = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);
  /** Planches du compte sur le serveur (même session que la page). */
  const serveur = () => page.evaluate(async () => (await (await fetch("/sandbox/planches", { credentials: "include" })).json()).planches);
  const attendreServeur = async (condition, nom) => {
    const fin = Date.now() + 20000;
    for (;;) {
      const l = await serveur();
      if (condition(l)) return l;
      if (Date.now() > fin) throw new Error(`serveur : ${nom} — ${JSON.stringify(l)}`);
      await page.waitForTimeout(250);
    }
  };
  /** Rectangle de 2 × 1 m posé au point (fx, fy) de la vue. */
  const rectangle = async (fx, fy) => {
    const n = await faces();
    await vue.focus();
    await page.keyboard.press("r");
    const cadre = await page.locator("[data-planche-vue] canvas").boundingBox();
    const x = cadre.x + cadre.width * fx;
    const y = cadre.y + cadre.height * fy;
    await page.mouse.move(x, y, { steps: 4 });
    await page.mouse.click(x, y);
    await page.mouse.move(x + 40, y + 20, { steps: 4 });
    await page.keyboard.type("2;1");
    await page.keyboard.press("Enter");
    await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().racine.faces).length > k, n);
    await page.keyboard.press("Space");
    await page.keyboard.press("Escape");
  };
  const ouvrirInformations = async () => {
    await page.locator("[data-planche-menu-ouvrir]").click();
    await page.locator("[data-planche-menu-item='informations']").click();
    await page.locator("[data-planche-info-enregistrement]").waitFor();
  };
  const fermerMenu = async () => {
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await attendu(page.locator("[data-planche-info-enregistrement]").waitFor({ state: "detached" }), "menu Informations refermé");
  };

  // ——— 1. Enregistré dans ce navigateur et sur le serveur.
  await rectangle(0.35, 0.55);
  await attendreServeur((l) => l.some((p) => p.id === "brouillon" && p.version >= 1), "brouillon envoyé");
  await ouvrirInformations();
  // Les enregistrements se suivent (fin du tracé) : attendre que la carte et le serveur disent la même version.
  let carte = "";
  let v1 = 0;
  for (const fin = Date.now() + 20000; Date.now() < fin; await page.waitForTimeout(250)) {
    carte = (await page.locator("[data-planche-info-enregistrement]").textContent()) ?? "";
    v1 = (await serveur()).find((p) => p.id === "brouillon").version;
    if (carte.includes(`version ${v1},`)) break;
  }
  check("Informations › Gérer : version et date du serveur", new RegExp(`^Enregistré dans ce navigateur et sur le serveur · version ${v1}, le \\d\\d\\.\\d\\d\\.\\d{4} à \\d\\d:\\d\\d\\.$`).test(carte), carte);
  const stockage = await page.evaluate(() => [...document.querySelectorAll("dt")].find((d) => d.textContent.trim() === "Stockage")?.nextElementSibling?.textContent ?? "");
  check("Stockage : ce navigateur et votre compte (serveur), privé", stockage === "Ce navigateur et votre compte (serveur), privé", stockage);
  await page.screenshot({ path: `${OUT}/1-informations-serveur.png` });
  await fermerMenu();

  // ——— 2. Hors ligne : en attente, repris au retour de la connexion.
  await context.setOffline(true);
  await rectangle(0.55, 0.35);
  await ouvrirInformations();
  await page.waitForFunction(() => document.querySelector("[data-planche-info-enregistrement]")?.getAttribute("data-serveur") === "attente");
  check("hors ligne : envoi au serveur en attente", ((await page.locator("[data-planche-info-enregistrement]").textContent()) ?? "") === "Enregistré dans ce navigateur · envoi au serveur en attente");
  await page.screenshot({ path: `${OUT}/2-hors-ligne.png` });
  await context.setOffline(false);
  await page.waitForFunction(() => document.querySelector("[data-planche-info-enregistrement]")?.getAttribute("data-serveur") === "enregistre");
  const l2 = await serveur();
  const v2 = l2.find((p) => p.id === "brouillon").version;
  check("retour de la connexion : l'envoi reprend seul, version suivante", v2 > v1, `${v1} → ${v2}`);
  await fermerMenu();

  // ——— 3. Conflit : une version plus récente enregistrée ailleurs (autre onglet).
  const ailleurs = await page.evaluate(async (v) => {
    const g = await (await fetch("/sandbox/planches/brouillon", { credentials: "include" })).json();
    const r = await fetch("/sandbox/planches/brouillon", { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nom: "Version d'ailleurs", modele: g.modele, versionBase: v, operations: [] }) });
    return { status: r.status, corps: await r.json() };
  }, v2);
  check("autre onglet : version suivante écrite sur le serveur", ailleurs.status === 200 && ailleurs.corps.version === v2 + 1, JSON.stringify(ailleurs));
  const facesServeur = await faces();
  await rectangle(0.25, 0.3);
  const dialogue = page.locator("[data-planche-serveur-conflit] [role=alertdialog]");
  await dialogue.waitFor();
  const texte = ((await dialogue.textContent()) ?? "").replace(/\s+/g, " ");
  check("dialogue : « Cette Planche a changé sur le serveur », version d'ailleurs, version de départ", texte.includes("Cette Planche a changé sur le serveur") && texte.includes(`Enregistrée ailleurs : version ${v2 + 1} ; la vôtre part de la version ${v2}.`) && texte.includes("Rien n'est perdu : la version que vous ne gardez pas est d'abord rangée dans « Versions et jalons »."), texte);
  const choix = await dialogue.locator("[data-planche-serveur-choix]").evaluateAll((l) => l.map((b) => [b.querySelector("b").textContent, b.querySelector("span").textContent.replace(/\s/g, " ")]));
  check("trois choix, chacun avec son effet, « Garder les deux » en premier", JSON.stringify(choix) === JSON.stringify([["Garder les deux", "La vôtre devient « Brouillon Sandbox (copie de ce navigateur) », celle du serveur s'ouvre."], ["Garder la mienne", `Elle devient la version ${v2 + 2} sur le serveur.`], ["Prendre celle du serveur", "La vôtre est remplacée dans ce navigateur."]]), JSON.stringify(choix));
  check("le titre a le focus, puis Tab va au premier choix", (await dialogue.locator("h2").evaluate((b) => b === document.activeElement)) && (await page.keyboard.press("Tab"), await dialogue.locator("[data-planche-serveur-choix='deux']").evaluate((b) => b === document.activeElement)));
  await page.screenshot({ path: `${OUT}/3-conflit.png` });
  const facesLocales = await faces();
  // Écritures du brouillon par cette page : la version du serveur qu'elle rouvre n'y repart jamais sans geste.
  const envoisBrouillon = [];
  const noterEnvoiBrouillon = (r) => { if (r.method() === "PUT" && /\/sandbox\/planches\/brouillon$/.test(r.url())) envoisBrouillon.push(r.url()); };
  page.on("request", noterEnvoiBrouillon);
  await dialogue.locator("[data-planche-serveur-choix='deux']").click();
  await page.locator("[data-planche-serveur-conflit]").waitFor({ state: "detached" });
  await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().racine.faces).length === k, facesServeur);
  check("garder les deux : la version du serveur s'ouvre", (await faces()) === facesServeur, `${await faces()} faces`);
  const l3 = await attendreServeur((l) => l.length === 2, "copie envoyée comme nouvelle Planche");
  const copie = l3.find((p) => p.id !== "brouillon");
  check("garder les deux : la vôtre est une nouvelle Planche, envoyée au serveur", copie?.nom === "Brouillon Sandbox (copie de ce navigateur)" && l3.find((p) => p.id === "brouillon")?.version === v2 + 1, JSON.stringify(l3));
  const dessinCopie = await page.evaluate(async (id) => (await (await fetch(`/sandbox/planches/${id}`, { credentials: "include" })).json()).modele, copie.id);
  check("la copie garde votre dessin", Object.keys(dessinCopie.racine.faces).length === facesLocales, `${Object.keys(dessinCopie.racine.faces).length} faces`);
  check("la Planche ouverte prend le nom du serveur", ((await page.locator("body").textContent()) ?? "").includes("Version d'ailleurs"));
  await page.waitForTimeout(1000);
  page.off("request", noterEnvoiBrouillon);
  check("garder les deux : la version du serveur rouverte ne repart pas au serveur sans geste", envoisBrouillon.length === 0, `${envoisBrouillon.length} écriture(s)`);

  // ——— 4. Refus du serveur : opération d'une extension non installée.
  await page.route("**/sandbox/planches/*", (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({ status: 422, contentType: "application/json", body: JSON.stringify({ error: "operation_refusee", message: "Opération d'extension refusée.", operation: { extension: "escaliers", nom: "Escalier droit", motif: "extension-non-installee" } }) })
      : route.continue(),
  );
  await rectangle(0.6, 0.6);
  const bandeau = page.locator("[data-planche-serveur-refus]");
  await bandeau.waitFor();
  const tb = ((await bandeau.textContent()) ?? "").replace(/\s+/g, " ");
  check("bandeau : l'opération et le motif sont nommés", (await bandeau.getAttribute("role")) === "alert" && tb.includes("Le serveur a refusé ce dessin : l'opération « Escalier droit » vient d'une extension qui n'est pas installée pour votre compte. Il reste enregistré dans ce navigateur ; annulez cette opération ou exportez le dessin."), tb);
  await bandeau.locator("[data-planche-serveur-details]").click();
  const detail = (await bandeau.locator("[data-planche-serveur-detail]").textContent()) ?? "";
  check("Détails : extension, opération, règle de relecture", detail.includes("Extension « escaliers », opération « Escalier droit ».") && detail.includes("Rien n'a été écrit sur le serveur."), detail);
  await page.screenshot({ path: `${OUT}/4-refus.png` });
  await page.unroute("**/sandbox/planches/*");
  await rectangle(0.4, 0.25);
  await bandeau.waitFor({ state: "detached" });
  check("le dessin suivant accepté retire le bandeau", (await bandeau.count()) === 0);

  // ——— 5. Dessin de 9 Mo : gardé. Dessin de plus de 16 Mo : taille et limite dites, rien ne part, rien n'est perdu.
  const panneauNatif = async () => {
    if (await page.locator("[data-planche-natif-exporter]").count()) return;
    await vue.focus();
    await page.keyboard.press("Alt+F1");
    await page.locator("[data-planche-natif-exporter]").waitFor();
  };
  const exporter = async () => {
    await panneauNatif();
    const [d] = await Promise.all([page.waitForEvent("download"), page.locator("[data-planche-natif-exporter]").click()]);
    return JSON.parse(readFileSync(await d.path(), "utf8"));
  };
  const sha = (x) => createHash("sha256").update(x, "utf8").digest("hex");
  const leger = await exporter();
  const ouvrir = async (nom, modele) => {
    const [choix] = await Promise.all([page.waitForEvent("filechooser"), page.locator("[data-planche-natif-importer]").click()]);
    await choix.setFiles({ name: `${nom}.planche`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ ...leger, nom, empreinte: sha(modele), modele }), "utf8") });
  };
  const lourd = JSON.parse(leger.modele);
  const m = lourd.modele;
  // Le composant lourd est posé : un lien de consultation sert la forme d'un composant employé, jamais sa description.
  m.definitions = { ...m.definitions, releve: { id: "releve", nom: "Relevé", genre: "composant", contenu: { ...m.racine, occurrences: {} }, description: "x".repeat(9 * 1024 * 1024) } };
  m.racine = { ...m.racine, occurrences: { ...m.racine.occurrences, "o-releve": { id: "o-releve", definition: "releve", transformation: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } } };
  const montees = [];
  const peser = async (r) => { if (r.method() === "PUT" && /\/sandbox\/planches\/[^/]+$/.test(r.url())) montees.push([r.url(), (await r.allHeaders())["content-encoding"]]); };
  page.on("requestfinished", peser);
  await ouvrir("Relevé de 9 Mo", JSON.stringify(lourd));
  const neufMo = (await attendreServeur((l) => l.some((x) => x.nom === "Relevé de 9 Mo"), "dessin de 9 Mo")).find((x) => x.nom === "Relevé de 9 Mo");
  const suites = await page.evaluate(async ({ id, attendu }) => {
    const json = { "Content-Type": "application/json" }, poster = (url, corps) => fetch(url, { method: "POST", credentials: "include", headers: json, body: JSON.stringify(corps) });
    const { modele } = await (await fetch(`/sandbox/planches/${id}`, { credentials: "include" })).json();
    const lien = await poster("/sandbox/consultations", { nom: "Relevé", modele, echeance: null, mesure: false });
    const jeton = (await lien.json()).lien?.jeton, lu = jeton ? await (await fetch(`/consultation/api/${jeton}`)).json() : null;
    const projet = (await (await poster("/projects", { code: "P.9M", name: "Relevé lourd" })).json()).id;
    const session = await poster(`/projects/${projet}/sessions-dessin`, { plancheId: id, nom: "Relevé", modele, requestId: "lourd-1" });
    return { identique: modele.definitions.releve.description.length === attendu, lien: lien.status, lu: Object.keys(lu?.modele?.definitions?.releve?.contenu?.faces ?? {}).length, prive: "description" in (lu?.modele?.definitions?.releve ?? {}), session: session.status };
  }, { id: neufMo.id, attendu: 9 * 1024 * 1024 });
  page.off("requestfinished", peser);
  const montee = montees.find(([url]) => url.endsWith(`/${neufMo.id}`));
  check("dessin de 9 Mo : envoyé compressé", montee?.[1] === "gzip", JSON.stringify(montee));
  check("dessin de 9 Mo : gardé sur le compte et relu en entier, sans bandeau", neufMo.taille > 9 * 1024 * 1024 && suites.identique && (await page.locator("[data-planche-serveur-refus]").count()) === 0, `${(neufMo.taille / 1048576).toFixed(2)} Mo`);
  check("dessin de 9 Mo : lien de consultation ouvert et relu, session de dessin ouverte", suites.lien === 201 && suites.lu === Object.keys(m.racine.faces).length && suites.lu > 0 && !suites.prive && [201, 404].includes(suites.session), JSON.stringify(suites));
  await panneauNatif();
  m.definitions.releve.description = "x".repeat(17 * 1024 * 1024);
  const texteLourd = JSON.stringify(lourd);
  // Les Planches déjà connues peuvent encore finir un envoi : seul celui de la Planche lourde est en cause.
  const connues = new Set((await serveur()).map((x) => x.id));
  const envois = [];
  const noterEnvoi = (r) => { if (r.method() === "PUT" && /\/sandbox\/planches\/[^/]+$/.test(r.url()) && !connues.has(r.url().split("/").at(-1))) envois.push(r.url()); };
  page.on("request", noterEnvoi);
  await ouvrir("Relevé lourd", texteLourd);
  const bandeauTaille = page.locator("[data-planche-serveur-refus='taille']");
  await bandeauTaille.waitFor();
  const tt = ((await bandeauTaille.textContent()) ?? "").replace(/\s+/g, " ");
  check("dessin de plus de 16 Mo : sa taille, la limite, où il reste et comment le garder", /Ce dessin pèse 17(,\d+)? Mo et le serveur en accepte 16 : il n'y est pas enregistré\. Rien n'est perdu : il reste ouvert dans cet onglet et enregistré dans ce navigateur\. Gardez-en une copie avec « Exporter la Planche \(\.planche\) » ; en navigation privée, c'est la seule qui reste\./.test(tt), tt);
  await page.screenshot({ path: `${OUT}/8-trop-lourd.png` });
  check("rien n'est monté ni écrit sur le serveur pour ce dessin", (await serveur()).every((x) => connues.has(x.id)) && envois.length === 0, envois.join(" "));
  const facesLourd = await faces();
  await page.reload();
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.faces).length === n && window.fadiPlanche.modele().definitions.releve?.description?.length === 17 * 1024 * 1024, facesLourd);
  check("page rechargée : le dessin lourd est toujours là, en entier", true, `${facesLourd} faces`);
  const relu = await exporter();
  check("export .planche du dessin lourd : contenu identique, empreinte juste", sha(relu.modele) === relu.empreinte && JSON.stringify(JSON.parse(relu.modele).modele) === JSON.stringify(m), `${Math.round(relu.modele.length / 1048576)} Mo`);
  page.off("request", noterEnvoi);
  // Stockage du navigateur plein : ne plus dire que le dessin y est enregistré.
  await page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException("plein", "QuotaExceededError"); }; });
  await rectangle(0.45, 0.7);
  const echecLocal = page.locator("[data-planche-sauvegarde-erreur]");
  await echecLocal.waitFor();
  const te = (await echecLocal.textContent()) ?? "";
  check("stockage du navigateur plein : seule la copie exportée garde le dessin, plus aucune mention d'un enregistrement ici", te.includes("seule une copie exportée le garde") && (await bandeauTaille.count()) === 0, te);

  // ——— 6. Navigateur neuf, même compte : la feuille vide jamais touchée ne remplace jamais le dessin du compte.
  await page.waitForTimeout(800);
  const lireDuCompte = () => page.evaluate(async () => (await fetch("/sandbox/planches/brouillon", { credentials: "include" })).json());
  const avant = await lireDuCompte();
  const nbCompte = Object.keys(avant.modele.racine.faces).length;
  const neuf = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", storageState: { cookies: (await context.storageState()).cookies, origins: [] } });
  const p2 = await neuf.newPage();
  p2.setDefaultTimeout(30000);
  p2.on("pageerror", (e) => erreurs.push(e.message));
  const ecritures = [];
  p2.on("request", (r) => { if (r.method() === "PUT" && /\/sandbox\/planches\/[^/]+$/.test(r.url())) ecritures.push(r.url()); });
  await p2.goto(`${BASE}/sandbox`);
  await p2.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await p2.waitForFunction((k) => document.querySelector("[data-planche-serveur-conflit]") || (window.fadiPlanche && Object.keys(window.fadiPlanche.modele().racine.faces).length === k), nbCompte);
  await p2.waitForTimeout(1500);
  check("navigateur neuf : le dessin du compte s'ouvre, sans dialogue", (await p2.locator("[data-planche-serveur-conflit]").count()) === 0 && (await p2.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length)) === nbCompte, `${nbCompte} faces`);
  check("navigateur neuf : aucune écriture d'une feuille vide ; le nom suit", (await lireDuCompte()).version >= avant.version && Object.keys((await lireDuCompte()).modele.racine.faces).length === nbCompte && ecritures.length === 0 && (await p2.locator("[data-planche-menu-ouvrir]").getAttribute("data-planche-nom")) === avant.nom, `${ecritures.length} écriture(s)`);
  await p2.screenshot({ path: `${OUT}/5-navigateur-neuf.png` });

  // ——— 7. Contenu de chaque version ; celle qui n'est pas gardée se retrouve dans « Versions et jalons ».
  const VIDE = { racine: { sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: {} }, definitions: {}, prochainId: 1 };
  const ecrireAilleurs = async (modele) => page.evaluate(async (m) => {
    const g = await (await fetch("/sandbox/planches/brouillon", { credentials: "include" })).json();
    const r = await fetch("/sandbox/planches/brouillon", { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nom: g.nom, modele: m, versionBase: g.version, operations: [] }) });
    return (await r.json()).version;
  }, modele);
  const tracer = async (fx, fy) => {
    const n = await p2.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);
    await p2.locator("[data-planche-vue]").focus();
    await p2.keyboard.press("r");
    const journalTrace = [`après r : ${await p2.evaluate(() => window.fadiPlanche.outil())}`];
    const c = await p2.locator("[data-planche-vue] canvas").boundingBox();
    await p2.mouse.move(c.x + c.width * fx, c.y + c.height * fy, { steps: 4 });
    await p2.mouse.click(c.x + c.width * fx, c.y + c.height * fy);
    journalTrace.push(`après clic : ${await p2.evaluate(() => window.fadiPlanche.outil())}`);
    await p2.mouse.move(c.x + c.width * fx + 40, c.y + c.height * fy + 20, { steps: 4 });
    await p2.keyboard.type("2;1");
    await p2.keyboard.press("Enter");
    // Diagnostic du rouge de #914 (trait qui ne s'inscrit pas après « prendre celle du serveur ») : même attente,
    // mais en cas d'échec l'état de la page est relevé dans le journal (outil, faces, dialogue, focus, barre d'état).
    await p2.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().racine.faces).length > k, n).catch(async (e) => {
      const etat = await p2.evaluate(() => ({
        outil: window.fadiPlanche.outil(),
        faces: Object.keys(window.fadiPlanche.modele().racine.faces).length,
        conflit: !!document.querySelector("[data-planche-serveur-conflit]"),
        focus: document.activeElement?.outerHTML.slice(0, 160) ?? null,
        etat: document.querySelector(".planche-etat, [data-planche-etat]")?.textContent?.slice(0, 200) ?? null,
        dialogues: [...document.querySelectorAll("[role=dialog], [role=alertdialog], [role=menu]")].map((d) => d.getAttribute("aria-label") ?? d.textContent?.slice(0, 80)),
      })).catch((x) => ({ lecture: String(x) }));
      console.log(`diagnostic tracer (${fx}, ${fy}) : ${n} faces avant, ${journalTrace.join(" ; ")} ; ${JSON.stringify(etat)}`);
      await p2.screenshot({ path: `${OUT}/echec-tracer-${fx}.png` }).catch(() => undefined);
      throw e;
    });
    await p2.keyboard.press("Space");
    await p2.keyboard.press("Escape");
  };
  const d2 = p2.locator("[data-planche-serveur-conflit] [role=alertdialog]");
  const ligne = (cle) => d2.locator(`[data-planche-serveur-version='${cle}'] dd`).textContent();
  const contenuLu = () => p2.waitForFunction(() => { const x = document.querySelector("[data-planche-serveur-version='serveur'] dd b"); return x && x.textContent !== "lecture en cours"; });
  const jalons = async () => {
    await p2.waitForFunction(() => !document.querySelector("[data-planche-serveur-conflit]"));
    if (!(await p2.locator("[data-planche-versions-jalons]").count())) {
      await p2.locator("[data-planche-vue]").focus();
      for (const k of ["Control+Shift+Space", "v"]) await p2.keyboard.press(k);
    }
    await p2.locator("[data-planche-versions-jalon]").first().waitFor();
    return p2.locator("[data-planche-versions-jalons]").textContent();
  };
  await ecrireAilleurs(VIDE);
  await tracer(0.3, 0.3);
  await d2.waitFor();
  await contenuLu();
  check("version vide du serveur annoncée « vide », la vôtre par son contenu, chacune datée", /^vide, enregistrée le \d\d\.\d\d\.\d{4} à \d\d:\d\d$/.test(((await ligne("serveur")) ?? "").trim()) && /^\d+ faces? hors objet, enregistrée le /.test(((await ligne("ici")) ?? "").trim()), `${await ligne("ici")} | ${await ligne("serveur")}`);
  await p2.screenshot({ path: `${OUT}/6-conflit-vide.png` });
  const nbIci = await p2.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);
  // À chaque image, entre le choix et l'ouverture de la version du serveur : la Planche n'est jamais offerte au dessin
  // (dialogue fermé) tant que l'ancien dessin est encore là, sinon un trait posé dans l'intervalle serait remplacé.
  await p2.evaluate((k) => {
    window.__intervalle = [];
    const suivre = () => {
      const n = Object.keys(window.fadiPlanche.modele().racine.faces).length;
      window.__intervalle.push({ dialogue: !!document.querySelector("[data-planche-serveur-conflit]"), n });
      if (n !== 0) requestAnimationFrame(suivre);
    };
    requestAnimationFrame(suivre);
  }, nbIci);
  const envoisP2 = [];
  const noterEnvoiP2 = (r) => { if (r.method() === "PUT" && /\/sandbox\/planches\/brouillon$/.test(r.url())) envoisP2.push(r.url()); };
  p2.on("request", noterEnvoiP2);
  await d2.locator("[data-planche-serveur-choix='serveur']").click();
  await p2.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 0);
  const intervalle = await p2.evaluate(() => window.__intervalle);
  const offerte = intervalle.filter((x) => !x.dialogue && x.n !== 0).length;
  check("prendre celle du serveur : le dialogue reste ouvert, occupé, jusqu'à ce que la version du serveur soit posée", offerte === 0, `${intervalle.length} images, ${offerte} avec l'ancien dessin offert au trait`);
  const liste1 = (await jalons()) ?? "";
  check("prendre celle du serveur : la vôtre est rangée dans « Versions et jalons »", liste1.includes("Version de ce navigateur, mise de côté"), liste1);
  // Sans geste, le dessin rechargé ne repart pas : une écriture d'ailleurs arrivée entre-temps le ferait tomber en conflit
  // et rouvrirait le dialogue seul (rouge intermittent de #914). Le trait qui suit, lui, part (conflit attendu plus bas).
  await p2.waitForTimeout(1000);
  p2.off("request", noterEnvoiP2);
  check("prendre celle du serveur : la version reprise ne repart pas au serveur sans geste", envoisP2.length === 0, `${envoisP2.length} écriture(s)`);

  // Le choix fait ci-dessus s'enregistre encore : attendre qu'il soit parti, sinon le dialogue s'ouvre avant le tracé.
  for (let n = -1; n !== ecritures.length;) { n = ecritures.length; await p2.waitForTimeout(1500); }
  await ecrireAilleurs(avant.modele);
  await tracer(0.4, 0.4);
  await d2.waitFor();
  await contenuLu();
  check("le contenu du serveur est compté", ((await ligne("serveur")) ?? "").startsWith(`${nbCompte} face`), (await ligne("serveur")) ?? "");
  const versionAilleurs = (await lireDuCompte()).version;
  await d2.locator("[data-planche-serveur-choix='mienne']").click();
  const liste2 = (await jalons()) ?? "";
  check("garder la mienne : celle du serveur est rangée dans « Versions et jalons »", liste2.includes(`Version ${versionAilleurs} du serveur, mise de côté`), liste2);
  await p2.screenshot({ path: `${OUT}/7-versions-mises-de-cote.png` });
  // Elle se rouvre vraiment : une Planche dérivée de ce jalon porte le dessin d'avant.
  await p2.locator("[data-planche-versions-jalon]", { hasText: `Version ${versionAilleurs} du serveur` }).locator("button").click();
  await p2.locator("[data-planche-versions-deriver]").click();
  await p2.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().racine.faces).length === k, nbCompte);
  check("la version mise de côté se rouvre avec son dessin", true, `${nbCompte} faces, ${nbIci} ici avant`);
  await neuf.close();

  // ——— 7. Page rechargée pendant l'envoi : la réponse du serveur, retenue ici, n'arrive jamais à la page.
  const recharge = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-CH", storageState: await context.storageState() });
  const p3 = await recharge.newPage();
  p3.setDefaultTimeout(30000);
  p3.on("pageerror", (e) => erreurs.push(e.message));
  const ouverte = (faces) => p3.waitForFunction((k) => document.querySelector("[data-planche-serveur-conflit]") || (window.fadiPlanche && Object.keys(window.fadiPlanche.modele().racine.faces).length === k && document.querySelector("[data-planche-brouillon][data-sauvegarde]")?.getAttribute("data-serveur") === "enregistre"), faces);
  const facesP3 = () => p3.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);
  const duCompteP3 = () => p3.evaluate(async () => (await fetch("/sandbox/planches/brouillon", { credentials: "include" })).json());
  const conflitP3 = p3.locator("[data-planche-serveur-conflit]");
  const etatP3 = () => p3.locator("[data-planche-brouillon][data-sauvegarde]").getAttribute("data-serveur");
  /**
   * Un rectangle dont l'envoi est écrit par le serveur mais dont la réponse est retenue jusqu'au rechargement ; rend la
   * version écrite. L'interception reste posée : la lever rendrait l'envoi retenu à la page, qui apprendrait sa version.
   */
  const tracerSansReponse = async (fx, fy) => {
    let ecrite, retenu = false;
    const envoi = new Promise((ok) => { ecrite = ok; });
    await p3.route("**/sandbox/planches/brouillon", async (route) => {
      if (retenu || route.request().method() !== "PUT") return route.fallback();
      retenu = true;
      const r = await route.fetch();
      ecrite((await r.json()).version);
    });
    const c = await p3.locator("[data-planche-vue] canvas").boundingBox();
    await p3.locator("[data-planche-vue]").focus();
    await p3.keyboard.press("r");
    await p3.mouse.move(c.x + c.width * fx, c.y + c.height * fy, { steps: 4 });
    await p3.mouse.click(c.x + c.width * fx, c.y + c.height * fy);
    await p3.mouse.move(c.x + c.width * fx + 40, c.y + c.height * fy + 20, { steps: 4 });
    await p3.keyboard.type("2;1");
    await p3.keyboard.press("Enter");
    return envoi;
  };
  await p3.goto(`${BASE}/sandbox`);
  await p3.waitForFunction(() => !!window.fadiPlanche);
  await ouverte(Object.keys((await duCompteP3()).modele.racine.faces).length);
  const versionAvant = (await duCompteP3()).version;
  const versionEcrite = await tracerSansReponse(0.3, 0.3);
  check("rechargement pendant l'envoi : le serveur a écrit la version suivante, la page ne le sait pas", versionEcrite === versionAvant + 1 && (await etatP3()) === "envoi", `${versionAvant} → ${versionEcrite}`);
  const facesEcrites = Object.keys((await duCompteP3()).modele.racine.faces).length;
  await p3.reload();
  await ouverte(facesEcrites);
  check("rechargement pendant l'envoi : la page reconnaît son dessin, sans dialogue", (await conflitP3.count()) === 0 && (await facesP3()) === facesEcrites);
  check("rechargement pendant l'envoi : aucune version de plus", (await duCompteP3()).version === versionEcrite, String((await duCompteP3()).version));
  await tracerSansReponse(0.5, 0.3);
  const autre = await p3.evaluate(async (m) => {
    const g = await (await fetch("/sandbox/planches/brouillon", { credentials: "include" })).json();
    return (await fetch("/sandbox/planches/brouillon", { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nom: g.nom, modele: m, versionBase: g.version, operations: [] }) })).status;
  }, VIDE);
  check("rechargement pendant l'envoi : la réponse est toujours retenue quand l'autre appareil écrit", (await etatP3()) === "envoi", (await etatP3()) ?? "");
  await p3.reload();
  await conflitP3.waitFor();
  check("rechargement pendant l'envoi, puis écriture d'un autre appareil : le dialogue s'ouvre, rien n'est remplacé", autre === 200 && Object.keys((await duCompteP3()).modele.racine.faces).length === 0);
  await p3.screenshot({ path: `${OUT}/8-vrai-conflit-apres-rechargement.png` });
  await recharge.close();

  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} catch (e) {
  echecs++;
  console.error(e);
} finally {
  await browser.close();
}
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("recette planche-serveur : tout est vert");
