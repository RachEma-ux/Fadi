/**
 * Recette « Dessiner à plusieurs » de la Planche (cas 4 du catalogue des extensions, lot C1, étape 6 : D1-F19-034 ;
 * option 11a ; maquettes `analyses/catalogue-extensions/cas-4/maquettes/c1-etape-6a-a-plusieurs.png` et
 * `c1-etape-6b-session.png`), deux navigateurs, API avec `FADI_TEMPS_REEL=1` :
 * - l'hôte (propriétaire d'un projet) et Léa (éditrice du projet) ; une dalle dessinée par l'hôte ;
 * - Ctrl+Maj+Espace, Maj+B, M ouvre « Session de dessin » ; l'hôte ouvre la session sur la Planche, rattachée au projet,
 *   et invite Léa (membre du projet) ; bandeau de présence ;
 * - Léa rejoint : le dessin de la session s'ouvre dans une Planche à part ; les deux se voient connectés ;
 * - le curseur de Léa, nommé, apparaît chez l'hôte avec ce qu'elle tape dans Mesures ; son tracé en cours aussi ;
 * - la dalle de Léa, terminée, arrive chez l'hôte (un pas d'historique à son nom) ;
 * - Annuler chez l'hôte ne retire rien de Léa ; Annuler chez Léa retire sa dalle partout, Rétablir la remet ;
 * - l'hôte passe la Gomme sur sa dalle, Léa modifie le dessin, le pointeur est retiré : rien n'est effacé ;
 * - ±0,00 (altitude, système vertical, statut) de l'hôte chez Léa, figé pour les deux ; même géoréférencement IFC ; l'hôte
 *   est prévenu avant d'ouvrir que la position est reçue ; sans elle, l'export de l'invitée dit pourquoi il n'est pas géoréférencé ;
 * - invitée en anglais, relief de l'hôte sans Emplacement : l'image exportée porte la phrase neutre, en anglais ;
 * - l'hôte met Léa en lecture : sa Planche passe en lecture seule ; l'hôte arrête la session ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-a-plusieurs node apps/web/e2e/planche-a-plusieurs.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium, errors } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { appelPlaywright, inviterEtAccepter } from "./lib-invitations.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { attendu as exiger } from "./lib-attente.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-a-plusieurs";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
const ouvrir = async (nom) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(`${nom} : ${e.message}`));
  const email = `a-plusieurs-${nom}-${Date.now()}@example.com`;
  await inscrireDansLaPage(page, email, `planche-a-plusieurs-${nom}-ci-123`, BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  return { page, email, appel: appelPlaywright(context.request, BASE), vue: page.locator("[data-planche-vue]") };
};
const hote = await ouvrir("hote");
const lea = await ouvrir("lea");
await hote.appel("PATCH", "/auth/me", { displayName: "Hôte" });
await lea.appel("PATCH", "/auth/me", { displayName: "Léa M." });

const projet = await hote.appel("POST", "/projects", { code: `AP-${Date.now().toString(36).slice(-5)}`, name: "Maison Morel" });
check("projet créé par l'hôte", projet.status === 201, String(projet.status));
const pid = projet.body?.id;
check("Léa éditrice du projet", (await inviterEtAccepter(hote.appel, lea.appel, pid, lea.email, "editeur")).ok);

for (const q of [hote, lea]) {
  await q.page.goto(`${BASE}/sandbox`);
  await q.page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await q.page.waitForFunction(() => !!window.fadiPlanche);
  await q.page.waitForTimeout(800);
}
const dalles = (q) => q.page.evaluate(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length);
const famille = async (q) => {
  await q.vue.focus();
  await q.page.keyboard.press("Control+Shift+Space");
  await q.page.keyboard.press("Shift+B");
};
/** Pose une dalle rectangulaire au plan z = 0 par l'outil Dalle (Maj+B, F) ; `fin` = false s'arrête avant le dernier point. */
const dalle = async (q, x, y, l, p, fin = true) => {
  await famille(q);
  await q.page.locator("[data-planche-deux-temps-commande='outil:dalle']").waitFor();
  await q.page.keyboard.press("f");
  await q.page.locator("[data-planche-dalle-barre]").waitFor();
  const coins = [{ x, y }, { x: x + l, y }, { x: x + l, y: y + p }, { x, y: y + p }];
  for (const c of fin ? coins : coins.slice(0, 3)) {
    const e = await pointVisiblePlanche(q.page, { ...c, z: 0 });
    await q.page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
    await q.page.mouse.move(e.x, e.y, { steps: 3 });
    await q.page.mouse.click(e.x, e.y);
  }
  if (!fin) return;
  await q.vue.focus();
  await q.page.keyboard.press("Enter");
  await q.page.keyboard.press("Escape");
  await q.page.keyboard.press("Space");
};
const commandeSession = async (q) => {
  // La commande ouvre le panneau, ou le ferme s'il est déjà ouvert.
  if ((await q.page.evaluate(() => window.fadiPlanche.panneau())) === "session-dessin") return;
  await famille(q);
  await q.page.locator("[data-planche-deux-temps-commande='session-dessin']").waitFor();
  await q.page.keyboard.press("m");
  await q.page.locator("[data-planche-session]").waitFor();
};

// --- Une dalle dessinée par l'hôte, puis la session ---------------------------------------------------------------------
await dalle(hote, 0, 0, 6, 4);
await hote.page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length === 1);
// ±0,00 et point de base déclarés avant la session : transmis à l'ouverture, les mêmes pour tous, puis figés.
const referenceZero = (q) => q.page.locator("[data-planche-niveaux-reference]");
const zeroDe = (q) => q.page.evaluate(() => {
  const x = (s) => document.querySelector(s);
  return { valeur: x("[data-planche-zero]")?.getAttribute("data-planche-zero"), systeme: x("[data-planche-zero-systeme]")?.value, statut: x("[data-planche-zero-statut]")?.value, fige: [...document.querySelectorAll("[data-planche-zero-valeur], [data-planche-zero-systeme], [data-planche-zero-statut]")].every((e) => e.disabled) };
});
const ouvrirEmplacement = async (q) => {
  if ((await q.page.evaluate(() => window.fadiPlanche.panneau())) !== "emplacement") {
    await q.vue.focus();
    await q.page.keyboard.press("Control+Shift+B");
  }
  const section = q.page.locator("[data-section-pliable='zero']");
  await section.waitFor();
  if (!(await section.evaluate((e) => e.open))) await section.locator("summary").click();
  await q.page.locator("[data-planche-zero-systeme]").waitFor();
};
/** Contrôle avant émission IFC (U, puis Maj+K) : constats, dont `attendu`, et texte du géoréférencement. */
const controleIfc = async (q, attendu) => {
  for (const touche of ["u", "Shift+K"]) {
    await q.vue.focus();
    await q.page.keyboard.press("Control+Shift+Space");
    await q.page.locator("[data-planche-deux-temps]").waitFor();
    await q.page.keyboard.press(touche);
    await q.page.locator("[data-planche-deux-temps]").waitFor({ state: "detached" });
    await q.page.locator("[data-planche-ifc]").waitFor();
  }
  await exiger(q.page.waitForFunction((a) => (document.querySelector("[data-planche-ifc-constats]")?.getAttribute("data-planche-ifc-constats") ?? "").includes(a), attendu, { timeout: 10000 }), "contrôle avant IFC : le constat attendu");
  return q.page.evaluate(() => ({ constats: document.querySelector("[data-planche-ifc-constats]").getAttribute("data-planche-ifc-constats").split(/[ ,]+/), georef: document.querySelector("[data-planche-ifc-georef-texte]")?.textContent ?? "" }));
};
// Extension « Emplacement » (désactivée par défaut) activée chez chacun.
for (const q of [hote, lea]) {
  await q.page.locator("[data-planche-menu-ouvrir]").click();
  await q.page.locator('[data-planche-menu-item="extensions"]').click();
  const interrupteur = q.page.locator('[data-planche-extensions] [data-planche-extension-interrupteur="emplacement"]');
  await interrupteur.click();
  await q.page.locator("[data-planche-panneau-icone='emplacement']").waitFor({ state: "attached" });
  await q.page.keyboard.press("Escape");
  await q.page.keyboard.press("Escape");
}
await ouvrirEmplacement(hote);
const champ = (c) => hote.page.locator(`[data-planche-point-de-base-champ='${c}']`);
for (const [c, v] of [["e", "2 600 120"], ["n", "1 199 870"], ["systeme", "EPSG:2056"], ["rotation", "0"]]) await champ(c).fill(v);
await champ("rotation").press("Enter");
await hote.page.waitForFunction(() => window.fadiPlanche.modele().annotations?.reglages?.pointDeBase?.systeme === "EPSG:2056");
await hote.page.locator("[data-planche-zero-valeur]").click();
await hote.page.locator("[data-planche-zero-saisie]").fill("42,84");
await hote.page.locator("[data-planche-zero-saisie]").press("Enter");
await hote.page.locator("[data-planche-zero='42.84']").waitFor();
await hote.page.locator("[data-planche-zero-systeme]").fill("EGM2008");
await hote.page.locator("[data-planche-zero-systeme]").press("Enter");
await hote.page.waitForFunction(() => window.fadiPlanche.modele().annotations?.reglages?.pointDeBase?.systemeVertical === "EGM2008");
await hote.page.locator("[data-planche-zero-statut]").selectOption("estimee");
await hote.page.waitForFunction(() => document.querySelector("[data-planche-zero-statut]")?.value === "estimee");
await commandeSession(hote);
check("commande Maj+B, M : panneau « Session de dessin »", (await hote.page.evaluate(() => window.fadiPlanche.panneau())) === "session-dessin");
await hote.page.locator("[data-planche-session='hors-session']").waitFor();
const annonce = hote.page.locator("[data-planche-session-position]");
check("avant d'ouvrir : l'hôte est prévenu, sans rien déplier, que la position du terrain sera reçue", (await annonce.isVisible()) && (await annonce.innerText()) === "Les invités recevront la position du terrain (point de base)." && (await annonce.evaluate((e) => !e.closest("details"))), await annonce.innerText());
await hote.page.locator("[data-planche-session='hors-session']").screenshot({ path: `${OUT}/annonce-position.png` });
await hote.page.locator("[data-planche-session-projet]").selectOption(pid);
await hote.page.locator("[data-planche-session-ouvrir]").click();
await hote.page.locator("[data-planche-session-bandeau='connecte']").waitFor();
check("session ouverte : bandeau de présence connecté", true);
await hote.page.waitForFunction((email) => [...document.querySelectorAll("[data-planche-session-membre] option")].some((o) => o.textContent.startsWith(email)), lea.email);
const optionLea = await hote.page.locator("[data-planche-session-membre] option", { hasText: lea.email }).getAttribute("value");
await hote.page.locator("[data-planche-session-membre]").selectOption(optionLea);
await hote.page.locator("[data-planche-session-inviter]").click();
await hote.page.locator(`[data-planche-session-participant='${optionLea}']`).waitFor();
check("Léa invitée (membre du projet, droit de dessiner)", (await hote.page.locator(`[data-planche-session-participant='${optionLea}']`).getAttribute("data-planche-session-droit")) === "dessine");

// --- Léa rejoint ------------------------------------------------------------------------------------------------------
await commandeSession(lea);
await lea.page.locator("[data-planche-session-rejoindre]").first().click();
await lea.page.locator("[data-planche-session-bandeau='connecte']").waitFor();
await lea.page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length === 1);
check("Léa rejoint : le dessin de la session s'ouvre chez elle", (await dalles(lea)) === 1);
await hote.page.waitForFunction(() => document.querySelector("[data-planche-session-bandeau]")?.getAttribute("data-planche-session-presents") === "2");
check("présence : deux participants connectés chez l'hôte", true);
const attendu = JSON.stringify({ valeur: "42.84", systeme: "EGM2008", statut: "estimee", fige: true });
const georefs = [];
for (const [q, nom] of [[hote, "hote"], [lea, "invitee"]]) {
  await ouvrirEmplacement(q);
  const lu = JSON.stringify(await zeroDe(q));
  const motif = await q.page.locator("[data-planche-zero-session]").innerText();
  check(`session : ±0,00, système et statut de l'hôte, en lecture seule (${nom})`, lu === attendu && motif === (q === hote ? "Quittez la session partagée pour modifier le ±0,00. Tous les participants voient la même valeur." : "Valeur de l’hôte, en lecture seule."), `${lu} · ${motif}`);
  await q.page.locator("[data-planche-zero]").screenshot({ path: `${OUT}/zero-session-${nom}.png` });
  await q.page.locator("[data-planche-panneau-icone='niveaux']").click();
  await referenceZero(q).waitFor();
  check(`session : niveau de référence identique et figé (${nom})`, (await referenceZero(q).isDisabled()) && (await referenceZero(q).inputValue()) === "42,84", await referenceZero(q).inputValue());
  const c = await controleIfc(q, "georef-declare");
  georefs.push(c.georef);
  check(`session : contrôle avant export géoréférencé (${nom})`, c.constats.includes("georef-declare"), JSON.stringify(c));
}
check("l'hôte et l'invitée exporteraient le même géoréférencement", georefs[0] === georefs[1] && georefs[0].includes("EGM2008"), georefs.join(" | "));
// La position est celle de l'hôte : champs en lecture seule chez l'invitée, et refus du serveur si la route est appelée.
await ouvrirEmplacement(lea);
check("chez l'invitée, le point de base se lit sans se modifier ni se retirer", (await lea.page.locator("[data-planche-point-de-base-champ='e']").isDisabled()) && !(await lea.page.locator("[data-planche-point-de-base-retirer]:enabled").count()));
await lea.page.locator("[data-planche-panneau-icone='niveaux']").click();
const adresseSessions = `/projects/${pid}/sessions-dessin`;
const idSession = (await lea.appel("GET", adresseSessions)).body.sessions[0].id;
const reglagesHote = await hote.page.evaluate(() => window.fadiPlanche.modele().annotations.reglages);
const { pointDeBase: pointHote, ...sansPoint } = reglagesHote;
for (const [quoi, reglages] of [["modifier", { ...reglagesHote, pointDeBase: { ...pointHote, e: 1 } }], ["retirer", sansPoint], ["poser un Emplacement", { ...reglagesHote, emplacement: { latitude: 1, longitude: 1, nord: 0 } }]]) {
  const r = await lea.appel("POST", `${adresseSessions}/${idSession}/operations`, { baseSeq: 0, delta: { annotations: { reglages } }, libelle: "Position", requestId: `recette-position-${quoi.slice(0, 5)}` });
  check(`serveur : une invitée ne peut pas ${quoi} (position de l'hôte)`, r.status === 403 && r.body?.error === "position_hote", `${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
}
check("après ces refus, aucune opération n'est enregistrée", (await lea.appel("GET", `${adresseSessions}/${idSession}`)).body.operations.length === 0);
await commandeSession(hote);
await lea.page.locator("[data-planche-panneau-icone='niveaux']").click();
await lea.page.keyboard.press("Escape");

// --- Curseur nommé, saisie de Mesures et tracé en cours de Léa, chez l'hôte -------------------------------------------
// Le panneau de l'hôte se ferme (même commande) : la vue est dégagée.
await famille(hote);
await hote.page.locator("[data-planche-deux-temps-commande='session-dessin']").waitFor();
await hote.page.keyboard.press("m");
await hote.page.waitForFunction(() => window.fadiPlanche.panneau() !== "session-dessin");
await dalle(lea, -5, -4, 3, 3, false);
await lea.page.keyboard.type("4,20");
const p = await pointVisiblePlanche(lea.page, { x: -4, y: 0, z: 0 });
await lea.page.mouse.move(p.x, p.y, { steps: 4 });
await exiger(hote.page.waitForFunction(() => window.fadiPlanche.participants().curseurs.some((c) => c.includes("Léa M.")), null, { timeout: 15000 }), "avant « le curseur de Léa, nommé, apparaît chez l'hôte »");
const vus = await hote.page.evaluate(() => window.fadiPlanche.participants());
check("le curseur de Léa, nommé, apparaît chez l'hôte", vus.curseurs.some((c) => c.includes("Léa M.")), JSON.stringify(vus));
check("ce qu'elle tape dans Mesures aussi", vus.curseurs.some((c) => c.includes("4,20")), JSON.stringify(vus.curseurs));
check("son tracé en cours aussi", vus.traces >= 1, String(vus.traces));
await hote.page.screenshot({ path: `${OUT}/a-plusieurs-6a-hote.png` });
await lea.page.keyboard.press("Escape");
await lea.page.keyboard.press("Escape");

// --- Dalle de Léa : enregistrée, arrivée chez l'hôte à son nom ------------------------------------------------------------
await dalle(lea, -5, -4, 3, 3);
await lea.page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length === 2);
await exiger(hote.page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length === 2, null, { timeout: 15000 }), "avant « la dalle de Léa arrive chez l'hôte »");
check("la dalle de Léa arrive chez l'hôte", (await dalles(hote)) === 2, String(await dalles(hote)));
const op = await hote.page.evaluate(() => window.fadiPlanche.derniereOperation());
check("un pas d'historique à son nom", (op ?? "").startsWith("Léa M."), op ?? "");

// --- Annuler : chacun les siennes -----------------------------------------------------------------------------------
await hote.vue.focus();
await hote.page.keyboard.press("Control+z");
await hote.page.waitForTimeout(500);
check("Annuler chez l'hôte ne retire pas la dalle de Léa", (await dalles(hote)) === 2 && (await dalles(lea)) === 2);
await lea.vue.focus();
await lea.page.keyboard.press("Control+z");
for (const cote of [hote, lea]) await exiger(cote.page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length === 1, null, { timeout: 15000 }), "avant « Annuler chez Léa retire sa dalle partout »");
check("Annuler chez Léa retire sa dalle partout", (await dalles(hote)) === 1 && (await dalles(lea)) === 1, `${await dalles(hote)} / ${await dalles(lea)}`);
await lea.vue.focus();
await lea.page.keyboard.press("Control+y");
// Attendre l'état observable des deux côtés : chez l'hôte (diffusion) et chez Léa (son historique local).
for (const cote of [hote, lea]) await exiger(cote.page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length === 2, null, { timeout: 15000 }), "avant « Rétablir chez Léa la remet partout »");
check("Rétablir chez Léa la remet partout", (await dalles(hote)) === 2 && (await dalles(lea)) === 2, `${await dalles(hote)} / ${await dalles(lea)}`);

// --- Geste abandonné chez l'hôte pendant que Léa modifie le dessin ----------------------------------------------------------
/** Dalles encore posées dans le dessin (la description d'une dalle effacée reste, sans objet). */
const posees = (q) => q.page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length);
/** Gomme de l'hôte passée sur le bord de sa dalle ; `pendant` a lieu bouton enfoncé. Rend le nombre d'objets marqués. */
const gommer = async (pendant) => {
  await hote.vue.focus();
  await hote.page.keyboard.press("Escape");
  await hote.page.keyboard.press("e");
  const bord = await pointVisiblePlanche(hote.page, { x: 3, y: 0, z: 0 });
  await hote.page.mouse.move(bord.x, bord.y + 25);
  await hote.page.mouse.down();
  await hote.page.mouse.move(bord.x, bord.y - 25, { steps: 20 });
  const marques = await hote.page.evaluate(() => window.fadiPlanche.etatOutil()?.marques?.length ?? 0);
  await pendant?.();
  await hote.page.mouse.move(bord.x, bord.y - 26);
  await hote.page.mouse.up();
  await hote.page.waitForTimeout(200);
  return marques;
};
const marquees = await gommer(async () => {
  await lea.vue.focus();
  await lea.page.keyboard.press("Control+z");
  await hote.page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 1, null, { timeout: 15000 });
  await hote.page.evaluate(() => {
    const c = document.querySelector("[data-planche-vue] canvas");
    for (let id = 0; id < 50; id++) if (c.hasPointerCapture(id)) c.releasePointerCapture(id);
  });
});
const apresAbandon = await hote.page.evaluate(() => window.fadiPlanche.etatOutil());
check("Gomme de l'hôte abandonnée pendant un envoi de Léa : rien n'est effacé, rien ne reste marqué", marquees > 0 && (await posees(hote)) === 1 && (await posees(lea)) === 1 && apresAbandon.marques.length === 0 && !apresAbandon.appui, JSON.stringify({ marquees, hote: await posees(hote), lea: await posees(lea), marques: apresAbandon.marques }));
await gommer();
// Le zéro local est optimiste et Léa peut voir l’effacement avant la réponse à l’hôte.
// Annuler n’est accepté qu’une fois le POST et les relectures terminés.
await hote.page.waitForFunction(() => window.fadiPlanche.envoiSessionTermine()
  && Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 0, null, { timeout: 15000 });
check("le même geste mené au bout efface la dalle", (await posees(hote)) === 0, String(await posees(hote)));
await hote.page.keyboard.press("Control+z");
await hote.page.keyboard.press("Space");
await lea.vue.focus();
await lea.page.keyboard.press("Control+y");
for (const cote of [hote, lea]) {
  try {
    await cote.page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 2, null, { timeout: 15000 });
  } catch (cause) {
    if (!(cause instanceof errors.TimeoutError)) throw cause;
    // Une page peut se fermer après le délai. Conserver la cause et les comptes encore lisibles.
    const lectures = await Promise.allSettled([posees(hote), posees(lea)]);
    const [chezHote, chezLea] = lectures.map(lecture => lecture.status === "fulfilled" ? lecture.value : "illisible");
    const retard = cote === hote ? "chez l’hôte" : "chez Léa";
    throw new Error(`Délai de 15 s dépassé ${retard} pour le retour des deux dalles (hôte = ${chezHote}, Léa = ${chezLea}).`, { cause });
  }
}
check("les deux dalles sont de retour chez chacun", (await posees(hote)) === 2 && (await posees(lea)) === 2, `${await posees(hote)} / ${await posees(lea)}`);

// --- Droit de dessiner retiré, puis session arrêtée -----------------------------------------------------------------------
await commandeSession(hote);
await hote.page.locator(`[data-planche-session-changer-droit='${optionLea}']`).click();
await exiger(lea.page.waitForFunction(() => document.querySelector("[data-planche-session-bandeau]")?.textContent?.includes("lecture seule"), null, { timeout: 15000 }), "avant « Léa mise en lecture : sa Planche passe en lecture seule »");
check("Léa mise en lecture : sa Planche passe en lecture seule", (await lea.page.locator("[data-planche-session-bandeau]").textContent())?.includes("lecture seule") ?? false);
await hote.page.screenshot({ path: `${OUT}/a-plusieurs-6b-panneau.png` });
await hote.page.locator("[data-planche-session-arreter]").click();
// Attendre l'état observable des deux côtés : l'hôte retire son bandeau à la réponse de l'arrêt, Léa à la diffusion.
for (const cote of [hote, lea]) await exiger(cote.page.waitForFunction(() => !document.querySelector("[data-planche-session-bandeau]"), null, { timeout: 15000 }), "avant « session arrêtée : le bandeau disparaît chez chacun »");
const bandeaux = [await hote.page.locator("[data-planche-session-bandeau]").count(), await lea.page.locator("[data-planche-session-bandeau]").count()];
check("session arrêtée : le bandeau disparaît chez chacun", bandeaux[0] === 0 && bandeaux[1] === 0, `hôte ${bandeaux[0]} / Léa ${bandeaux[1]}`);
check("la Planche de Léa reste à elle, avec le dessin de la session", (await dalles(lea)) === 2);

// --- Seconde session, sans point de base ni ±0,00 : rien n'est inventé chez l'invitée, l'export le dit --------------------
await ouvrirEmplacement(hote);
await hote.page.locator("[data-planche-zero-valeur]").click();
await hote.page.locator("[data-planche-zero-saisie]").fill("");
await hote.page.locator("[data-planche-zero-saisie]").press("Enter");
await hote.page.locator("[data-planche-zero='non-declare']").waitFor();
await hote.page.locator("[data-planche-point-de-base-retirer]").click();
await hote.page.waitForFunction(() => !window.fadiPlanche.modele().annotations?.reglages?.pointDeBase);
await commandeSession(hote);
await hote.page.locator("[data-planche-session='hors-session']").waitFor();
check("sans position dans le dessin : aucune annonce", (await annonce.count()) === 0);
await hote.page.locator("[data-planche-session-projet]").selectOption(pid);
await hote.page.locator("[data-planche-session-ouvrir]").click();
await hote.page.locator("[data-planche-session-bandeau='connecte']").waitFor();
await hote.page.locator(`[data-planche-session-membre] option[value='${optionLea}']`).waitFor({ state: "attached" });
await hote.page.locator("[data-planche-session-membre]").selectOption(optionLea);
await hote.page.locator("[data-planche-session-inviter]").click();
await hote.page.locator(`[data-planche-session-participant='${optionLea}']`).waitFor();
await commandeSession(lea);
// Le panneau était ouvert : refermé puis rouvert, il relit les invitations.
if (!(await lea.page.locator("[data-planche-session-rejoindre]").count())) {
  await famille(lea);
  await lea.page.keyboard.press("m");
  await lea.page.waitForFunction(() => window.fadiPlanche.panneau() !== "session-dessin");
  await commandeSession(lea);
}
await lea.page.locator("[data-planche-session-rejoindre]").first().click();
await lea.page.locator("[data-planche-session-bandeau='connecte']").waitFor();
await ouvrirEmplacement(lea);
const motifVide = await lea.page.locator("[data-planche-zero-session]").innerText();
check("±0,00 non déclaré chez l'hôte : « Non évalué » chez l'invitée, jamais 0", (await zeroDe(lea)).valeur === "non-declare" && motifVide.includes("Non évalué"), motifVide);
const sansPosition = await controleIfc(lea, "position-non-transmise");
check("contrôle avant export : non géoréférencé, position non transmise", sansPosition.constats.includes("position-non-transmise") && sansPosition.georef.includes("n’est pas transmise aux invités"), JSON.stringify(sansPosition));
await lea.page.locator("[data-planche-ifc]").screenshot({ path: `${OUT}/export-invitee-sans-position.png` });

// --- Ce que l'hôte garde pour lui : jamais rendu à une invitée, quel que soit le client --------------------------------
const reserve = await hote.page.evaluate(() => {
  const m = structuredClone(window.fadiPlanche.modele()), r = m.annotations.reglages;
  m.annotations.reglages = { ...r, ficheProjet: { maitreOuvrage: "Client visible", adresse: "ADRESSE-TEMOIN", parcelle: "PARCELLE-TEMOIN" }, emplacement: { latitude: 1, longitude: 2, nord: 0, lieu: "LIEU-TEMOIN" }, donneesExtensions: { tierce: { note: "EXTENSION-TEMOIN" } } };
  return m;
});
const adresseReserve = await hote.appel("POST", adresseSessions, { plancheId: "recette-reserve", nom: "Réserve", modele: reserve, requestId: "recette-reserve" });
const urlReserve = `${adresseSessions}/${adresseReserve.body?.session?.id}`;
await hote.appel("POST", `${urlReserve}/participants`, { userId: optionLea });
await hote.appel("POST", `${urlReserve}/operations`, { baseSeq: 0, delta: { annotations: { reglages: { ...reserve.annotations.reglages, ficheProjet: { maitreOuvrage: "Client visible", adresse: "ADRESSE-TEMOIN-2" } } } }, libelle: "Fiche", requestId: "recette-reserve-op" });
const vuReserve = await lea.appel("GET", urlReserve), texteReserve = JSON.stringify(vuReserve.body);
check("serveur : adresse, parcelle, lieu et données d'extension ne sont jamais rendus à une invitée", vuReserve.status === 200 && vuReserve.body.operations.length === 1 && texteReserve.includes("Client visible") && !texteReserve.includes("-TEMOIN"), `${adresseReserve.status} ${vuReserve.status} ${(texteReserve.match(/[A-Z]+-TEMOIN/g) ?? []).join(" ")}`);

// Hôte d'une version antérieure : il n'annonce rien. Position, fond calé et emprise du site ne sont ni gardés ni rendus.
const situe = await hote.page.evaluate(() => {
  const m = structuredClone(window.fadiPlanche.modele()), id = Object.keys(m.racine.occurrences)[0];
  m.racine.occurrences[id].donnees = { "contexte-site": { emprise: [-7.76543, 33.61234, -7.76, 33.62] } };
  m.annotations.reglages = { ...m.annotations.reglages, ficheProjet: { maitreOuvrage: "Client visible" }, pointDeBase: { e: 2611111.5, n: 1222222.5, systeme: "EPSG:2056", rotation: 0 } };
  m.annotations.fonds = { j9001: { id: "j9001", nom: "ortho", image: "data:image/png;base64,iVBORw0KGgo=", largeurPx: 10, hauteurPx: 10, altitude: 0, pose: { echelle: 0.1, rotation: 0, x: 0, y: 0 }, cale: true, verrouille: false, opacite: 1, methode: "paires", longueur: null, points: [], geo: { fichier: "ortho.jgw", systeme: "EPSG:2056", coefficients: [0.1, 0, 0, -0.1, 2611111.5, 1222222.5] } } };
  return m;
});
const traces = ["2611111.5", "1222222.5", "33.61234", "-7.76543", "ortho.jgw"];
for (const [quoi, annonceEnvoyee, attendues] of [["sans annonce", {}, []], ["point de base annoncé", { position: "point" }, ["2611111.5", "1222222.5", "ortho.jgw"]]]) {
  const cle = attendues.length ? "annonce" : "ancien";
  const o = await hote.appel("POST", adresseSessions, { plancheId: "recette-situe", nom: cle, modele: situe, requestId: `recette-situe-${cle}`, ...annonceEnvoyee });
  const url = `${adresseSessions}/${o.body?.session?.id}`;
  await hote.appel("POST", `${url}/participants`, { userId: optionLea });
  const vu = await lea.appel("GET", url), texte = JSON.stringify(vu.body);
  const lues = traces.filter((x) => texte.includes(x));
  check(`serveur, hôte ${quoi} : ${attendues.length ? "le point de base et le fond calé partent, pas l'emprise du site" : "rien ne situe le terrain chez l'invitée"}`, o.status === 201 && vu.status === 200 && texte.includes("Client visible") && lues.join() === attendues.join(), `${o.status} ${JSON.stringify(o.body).slice(0, 120)} ${vu.status} ${lues.join(" ")}`);
}

// Session ouverte sans annonce : un point de base posé ensuite par l'hôte reste chez lui.
await ouvrirEmplacement(hote);
for (const [c, v] of [["e", "2 600 120"], ["n", "1 199 870"], ["systeme", "EPSG:2056"], ["rotation", "0"]]) await champ(c).fill(v);
await champ("rotation").press("Enter");
await hote.page.waitForFunction(() => window.fadiPlanche.modele().annotations?.reglages?.pointDeBase?.systeme === "EPSG:2056");
const avantDalle = await dalles(lea);
await hote.page.locator("[data-planche-panneau-icone='niveaux']").click();
await hote.page.keyboard.press("Escape");
await dalle(hote, -5, 1, 2, 2);
await exiger(lea.page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length > n, avantDalle, { timeout: 15000 }), "avant « point de base posé après une ouverture sans annonce : gardé chez l'hôte, jamais reçu par … »");
const pointChez = (q) => q.page.evaluate(() => window.fadiPlanche.modele().annotations?.reglages?.pointDeBase?.e ?? null);
const points = [await pointChez(hote), await pointChez(lea)], dalleArrivee = (await dalles(lea)) > avantDalle;
check("point de base posé après une ouverture sans annonce : gardé chez l'hôte, jamais reçu par l'invitée ; le reste passe", points[0] === 2600120 && points[1] === null && dalleArrivee, `${points.join(" / ")} · dalle ${dalleArrivee}`);

// --- Invitée en anglais, relief de l'hôte sans Emplacement transmis : son image exportée porte la phrase neutre traduite ---
// Le bandeau de l'image est écrit par `fillText` sur la copie exportée : c'est lui qu'on relève, puis l'image est gardée.
const CREDIT_TEMOIN = "Crédit de recette du relief", SOURCE_TEMOIN = "Source de recette du relief";
const avecRelief = await hote.page.evaluate(({ credit, source }) => {
  const m = structuredClone(window.fadiPlanche.modele()), v = (x, y, z) => ({ x, y, z });
  const s = [v(-12, -10, -2), v(14, -10, -1), v(14, 12, 0.5), v(-12, 12, -0.5), v(1, 1, -0.3)];
  const triangles = [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]], aretes = {}, faces = {};
  const arete = (a, b) => {
    const id = `ra${Math.min(a, b)}-${Math.max(a, b)}`;
    aretes[id] ??= { id, a: `rs${Math.min(a, b)}`, b: `rs${Math.max(a, b)}` };
    return id;
  };
  triangles.forEach((t, i) => {
    const [a, b, c] = t.map((k) => s[k]), u = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }, w = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z };
    const n = v(u.y * w.z - u.z * w.y, u.z * w.x - u.x * w.z, u.x * w.y - u.y * w.x), l = Math.hypot(n.x, n.y, n.z);
    faces[`rf${i}`] = { id: `rf${i}`, exterieur: t.map((k) => `rs${k}`), trous: [], normale: v(n.x / l, n.y / l, n.z / l) };
    t.forEach((k, j) => arete(k, t[(j + 1) % 3]));
  });
  const contenu = { sommets: Object.fromEntries(s.map((position, i) => [`rs${i}`, { id: `rs${i}`, position }])), aretes, faces, courbes: {}, occurrences: {} };
  m.definitions["def-relief-recette"] = { id: "def-relief-recette", nom: "Relief de recette", genre: "groupe", contenu };
  m.racine.occurrences["relief-recette"] = { id: "relief-recette", definition: "def-relief-recette", transformation: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    donnees: { "terrain-site": { cotes: [], zero: 0, sources: [{ nom: source, attribution: credit }] } } };
  return m;
}, { credit: CREDIT_TEMOIN, source: SOURCE_TEMOIN });
const reliefOuvert = await hote.appel("POST", adresseSessions, { plancheId: "recette-relief", nom: "Relief", modele: avecRelief, requestId: "recette-relief" });
const idRelief = reliefOuvert.body?.session?.id;
const invitee = await hote.appel("POST", `${adresseSessions}/${idRelief}/participants`, { userId: optionLea });
check("session avec un relief, sans annonce d'Emplacement", reliefOuvert.status === 201 && invitee.status < 300, `${reliefOuvert.status} / ${invitee.status}`);
await lea.page.addInitScript(() => {
  localStorage.setItem("fadi.langue", "en");
  window.textesDeRecette = [];
  const ecrire = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (texte, ...suite) {
    window.textesDeRecette.push(String(texte));
    return ecrire.call(this, texte, ...suite);
  };
});
await lea.page.reload();
await lea.page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await lea.page.waitForFunction(() => !!window.fadiPlanche);
await commandeSession(lea);
await lea.page.locator(`[data-planche-session-rejoindre='${idRelief}']`).click();
await lea.page.locator("[data-planche-session-bandeau='connecte']").waitFor();
await lea.page.waitForFunction(() => !!window.fadiPlanche.modele().racine.occurrences["relief-recette"]);
const recuRelief = await lea.page.evaluate(() => JSON.stringify(window.fadiPlanche.modele()));
check("l'invitée reçoit le relief, ni son crédit ni sa source", !recuRelief.includes(CREDIT_TEMOIN) && !recuRelief.includes(SOURCE_TEMOIN));
await lea.vue.focus();
await lea.page.keyboard.press("Shift+z");
await lea.page.keyboard.press("Alt+F1");
await lea.page.locator("[data-planche-image-exporter]").waitFor();
await lea.page.evaluate(() => { window.textesDeRecette.length = 0; });
const [imageAnglaise] = await Promise.all([lea.page.waitForEvent("download"), lea.page.locator("[data-planche-image-exporter]").click()]);
await imageAnglaise.saveAs(`${OUT}/image-invitee-anglais.png`);
const mention = (await lea.page.evaluate(() => window.textesDeRecette)).filter((x) => /credit|crédit/i.test(x));
check("image exportée par une invitée en anglais : la phrase neutre, en anglais", mention.length === 1 && mention[0] === "Terrain credit: ask the session host.", JSON.stringify(mention));

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`${echecs} échec(s)`);
  process.exit(1);
}
console.log("Recette « Dessiner à plusieurs » : tout est vert.");
