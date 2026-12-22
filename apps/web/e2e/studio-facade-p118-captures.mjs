#!/usr/bin/env node
/**
 * Captures « Façade P.118 » (1280 et 390) sur l'application réelle : plan du RDC cadré, façade EXT-0 du RDC
 * rapprochée (murs, baies et poteaux), et vue 3D de la variante RDC. Lancée avant puis après la reprise de la source
 * (projet retenu « Peau flottante »), avec un OUT différent, pour comparer. Contrôle que la variante s'ouvre et que le mur
 * EXT-0 est dessiné ; après la reprise (APRES=1), contrôle aussi la conversion 6, le rapport des façades et son volet
 * « Façades du projet retenu » à l'écran (capturé plié, ouvert, puis sous-sections ouvertes), puis le même volet en
 * anglais (désignations des baies traduites, sections pliées au départ), aux deux largeurs.
 *
 * BASE_URL=http://localhost:3001 OUT=/chemin [APRES=1] node apps/web/e2e/studio-facade-p118-captures.mjs
 */
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

/** Projet retenu versé au dépôt : le rapport doit en reprendre la proposition, la révision, le statut et les éléments. */
const retenu = JSON.parse(readFileSync(new URL("../../api/src/data/examples/p118-retenu-peau-flottante.json", import.meta.url), "utf8"));

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "";
const MUR = "EX118-rdc-EXT-0";
let echecs = 0;
function check(nom, ok, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${String(detail).slice(0, 400)}` : ""}`);
  if (!ok) echecs += 1;
}

if (OUT) await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  await inscrireDansLaPage(page, `studio-facade-p118-${Date.now()}@example.com`, "studio-facade-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  const api = async (method, path, data) => {
    const r = await page.request[method](`${BASE}${path}`, data === undefined ? { timeout: 120000 } : { data, timeout: 120000 });
    return { status: r.status(), body: await r.json().catch(() => null) };
  };
  const studio = (pid) => `/projects/${pid}/studio`;
  const imp = await api("post", "/examples/p118-exemple-complet/import");
  check("import de l'exemple P.118", imp.status === 201, String(imp.status));
  const pid = imp.body.id;
  const installe = await api("post", `${studio(pid)}/exemple`);
  check("étude exemple installée", installe.status === 200 || installe.status === 201, `${installe.status} · version ${installe.body?.rapport?.version}`);
  const sid = installe.body.etude.study.id;
  // Après la reprise (APRES=1, projet retenu révision 1) : conversion 6, rapport des façades (source retenue, statut
  // « estimé », lus dans le fichier retenu versé ; 8 motifs écrits, 11 croisements signalés ; rampe contrôlée au rez,
  // aucune porte sur la trémie, la porte 12 près de la fosse en information ; 10 éléments non représentés, lus de la source).
  const APRES = Boolean(process.env.APRES);
  if (APRES) {
    const niveaux = installe.body?.rapport?.niveaux ?? [];
    const facades = niveaux.map((n) => n.rapport?.facade).filter(Boolean);
    check("conversion version 6", installe.body?.rapport?.version === 6, String(installe.body?.rapport?.version));
    check("rapport des façades : proposition, révision et statut du fichier retenu sur chaque niveau à baies",
      facades.length > 0 && facades.every((f) => f.statut === retenu.statut && f.source?.proposition === retenu.proposition && f.source?.revision === retenu.revision), String(facades.length));
    const motifs = facades.flatMap((f) => f.roles).length, croisements = facades.flatMap((f) => f.croisements).length;
    check("8 motifs écrits par la source, 11 baies croisées signalées", motifs === 8 && croisements === 11, `${motifs} · ${croisements}`);
    const etats = niveaux.filter((n) => n.rapport?.facade).map((n) => `${n.niveauId} ${n.rapport.facade.rampe?.etat}`).join(", ");
    check("rampe contrôlée au rez seulement (cote de départ, tolérance 1 cm), sans objet ailleurs", etats === "ss autre-niveau, rdc controle, mezz autre-niveau, r1 autre-niveau, r2 autre-niveau, r3 autre-niveau", etats);
    const conflits = facades.flatMap((f) => f.conflitsRampe ?? []).map((c) => c.baieId).join(", ");
    const proches = facades.flatMap((f) => f.prochesFosse ?? []).map((c) => `${c.baieId} ${c.distanceBord}`).join(", ");
    check("aucune porte sur la trémie de la rampe ; la porte 12 près de la fosse, en information", conflits === "" && proches === "EX118-rdc-doors-12 0.539", `${conflits} | ${proches}`);
    check("10 éléments non représentés lus de la source (8 éléments, socle, couronnement), le premier parement en tête",
      facades.every((f) => f.nonRepresentes?.length === retenu.elements.length + 2 && f.nonRepresentes.length === 10
        && f.nonRepresentes[0].rubrique === "element" && f.nonRepresentes[0].type === "parement" && f.nonRepresentes.at(-1).rubrique === "couronnement"));
  }
  const vRdc = (await api("get", `${studio(pid)}/studies/${sid}/variants`)).body.variants.find((v) => v.name === "RDC");
  const blur = (p) => p.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
  // Pas d'attente fixe : on attend un état observable. Plan 2D : le viewBox a changé et ne bouge plus (même valeur sur
  // 5 lectures de suite, toutes les 50 ms). Vue 3D : maillage terminé, puis deux images peintes.
  const PLANCHE = 'svg[aria-label="Planche de dessin 2D"]';
  const cadre = (p) => p.locator(PLANCHE).first().getAttribute("viewBox");
  const attendreCadre = (p, avant) => p.waitForFunction(({ sel, avant }) => {
    const v = document.querySelector(sel)?.getAttribute("viewBox") ?? null;
    const w = window;
    if (v === null || v === avant) { w.__cadreVu = undefined; return false; }
    if (w.__cadreVu === v) w.__cadreStable += 1; else { w.__cadreVu = v; w.__cadreStable = 0; }
    return w.__cadreStable >= 5;
  }, { sel: PLANCHE, avant }, { polling: 50 });
  const deuxImages = (p) => p.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(undefined)))));

  /** Même volet en anglais, sur sa propre copie : sections pliées au départ, désignations traduites partout, codes intacts. */
  const controlerEnAnglais = async (largeur, hauteur) => {
    const ctxEn = await browser.newContext({ viewport: { width: largeur, height: hauteur }, storageState: await context.storageState(),
      ...(largeur === 390 ? { deviceScaleFactor: 2, isMobile: true, hasTouch: true } : {}) });
    await ctxEn.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
    const p = await ctxEn.newPage();
    p.setDefaultTimeout(30000);
    const cid = (await api("post", `/projects/${pid}/copies`, {})).body.id;
    await p.goto(`${BASE}/studio/projets/${cid}`);
    await p.locator("[data-studio-charger-exemple]").click();
    await p.locator("[data-studio-ouvrir-exemple]").waitFor({ timeout: 120000 });
    if (OUT) await p.addStyleTag({ content: ".fadi-skip,.fd-barre-bas{visibility:hidden}" });
    const rapportUi = p.locator("[data-studio-exemple-rapport]");
    check(`${largeur} en anglais : rapport et toutes ses sections pliés au départ`,
      await rapportUi.evaluate((r) => !r.open && [...r.querySelectorAll("details")].every((d) => !d.open)));
    await rapportUi.locator(":scope > summary").click();
    const cadre = rapportUi.locator("[data-studio-facade-source]");
    const facadeUi = cadre.locator(":scope > details");
    await facadeUi.locator(":scope > summary").click();
    const sous = facadeUi.locator(".as-sections-pliees > div > details");
    // La traduction suit le rendu : on attend le titre anglais avant de lire.
    await sous.first().locator(":scope > summary .as-section-titre").filter({ hasText: "Crossed openings: 11" }).waitFor();
    const titres = (await sous.locator(":scope > summary .as-section-titre").allTextContents()).map((t) => t.trim());
    check(`${largeur} en anglais : quatre sous-sections pliées, titres traduits`,
      titres.join(" | ") === "Crossed openings: 11 | Doors onto the ramp: none | Doors near the pit: 1 | Not represented: 10"
      && (await facadeUi.locator("details").evaluateAll((ds) => ds.every((d) => !d.open))), titres.join(" | "));
    for (const s of await sous.all()) await s.locator(":scope > summary").click();
    for (const s of await facadeUi.locator("[data-studio-facade-references] > details > summary").all()) await s.click();
    const lire = async (sel) => (await facadeUi.locator(sel).allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
    const croises = await lire("[data-studio-facade-croisement]"), proches = await lire("[data-studio-facade-proche-fosse]");
    const references = await lire("[data-studio-facade-references] li");
    const designation = (t) => /(Window|Door) \d+ \([^)]+\)/.exec(t)?.[0];
    check(`${largeur} en anglais : baies nommées « Window » ou « Door » dans les listes et dans « Model references », mêmes désignations, codes intacts`,
      croises.length === 11 && proches.length === 1 && references.length === 12
      && references.every((t, i) => designation(t) !== undefined && designation(t) === designation([...croises, ...proches][i]) && / : EX118-/.test(t))
      && ![...croises, ...proches, ...references].some((t) => /Fenêtre|Porte /.test(t)), `${references[0]} | ${references.at(-1)}`);
    await blur(p);
    if (OUT) await cadre.screenshot({ path: `${OUT}/facade-rapport-detail-en-${largeur}.png` });
    await ctxEn.close();
  };

  for (const [largeur, hauteur] of [[1280, 900], [390, 844]]) {
    const ctx = largeur === 1280 ? context : await browser.newContext({ viewport: { width: largeur, height: hauteur }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, storageState: await context.storageState() });
    const p = largeur === 1280 ? page : await ctx.newPage();
    await p.goto(`${BASE}/studio/projets/${pid}/etudes/${sid}/variantes/${vRdc.id}?domaine=dessin&planche=2d`);
    const mur = p.locator(`[aria-label="Planche de dessin 2D"] [data-studio-architecture="${MUR}"]`);
    await mur.waitFor({ state: "attached" });
    check(`${largeur} : plan RDC, mur ${MUR} dessiné`, (await mur.count()) === 1);
    await p.locator('[aria-label="Planche de dessin 2D"]').first().focus().catch(() => undefined);
    const avantCadrage = await cadre(p);
    await p.keyboard.press("Shift+Z");
    await attendreCadre(p, avantCadrage);
    await blur(p);
    if (OUT) await p.screenshot({ path: `${OUT}/facade-plan-rdc-${largeur}.png` });
    // Façade EXT-0 rapprochée : molette sur le milieu du mur, puis la fenêtre entière (baies et poteaux du mur visibles).
    const b0 = await mur.boundingBox();
    await p.mouse.move(b0.x + b0.width / 2, b0.y + b0.height / 2);
    for (let i = 0; i < 3; i++) { const avant = await cadre(p); await p.mouse.wheel(0, -240); await attendreCadre(p, avant); }
    await blur(p);
    if (OUT) await p.screenshot({ path: `${OUT}/facade-ext0-rdc-${largeur}.png` });
    await p.goto(`${BASE}/studio/projets/${pid}/etudes/${sid}/variantes/${vRdc.id}?domaine=dessin&planche=3d`);
    await p.locator("[data-studio-vue3d-canvas]").first().waitFor({ state: "attached", timeout: 60000 });
    await p.locator('[data-studio-vue3d][data-studio-maillage="done"]').first().waitFor({ timeout: 60000 });
    await deuxImages(p);
    await blur(p);
    if (OUT) await p.screenshot({ path: `${OUT}/facade-3d-rdc-${largeur}.png` });
    if (APRES) {
      // Volet « Façades du projet retenu » du rapport de l'exemple, sur une copie du projet : plié, puis ouvert.
      const cid = (await api("post", `/projects/${pid}/copies`, {})).body.id;
      await p.goto(`${BASE}/studio/projets/${cid}`);
      await p.locator("[data-studio-charger-exemple]").click();
      await p.locator("[data-studio-ouvrir-exemple]").waitFor({ timeout: 120000 });
      // Liens d'évitement et barre du bas (position fixe) masqués pour la capture seulement : ils recouvriraient le volet.
      if (OUT) await p.addStyleTag({ content: ".fadi-skip,.fd-barre-bas{visibility:hidden}" });
      const rapportUi = p.locator("[data-studio-exemple-rapport]");
      await rapportUi.locator(":scope > summary").click();
      // Section pliée du Studio (SectionPliee), pliée par défaut, résumé sur sa propre ligne ; dedans, quatre sous-sections pliées.
      const cadre = rapportUi.locator("[data-studio-facade-source]");
      const facadeUi = cadre.locator(":scope > details");
      const resume = (await facadeUi.locator(":scope > summary .as-section-ligne").textContent())?.trim();
      check(`${largeur} : « Façades du projet retenu » plié, résumé « 11 croisements · 10 non représentés »`,
        !(await facadeUi.evaluate((d) => d.open)) && resume === "11 croisements · 10 non représentés", resume);
      await cadre.scrollIntoViewIfNeeded();
      await blur(p);
      if (OUT) await cadre.screenshot({ path: `${OUT}/facade-rapport-plie-${largeur}.png` });
      await facadeUi.locator(":scope > summary").click();
      const sous = facadeUi.locator(".as-sections-pliees > div > details");
      const titres = (await sous.locator(":scope > summary .as-section-titre").allTextContents()).map((t) => t.trim());
      check(`${largeur} : quatre sous-sections pliées « Baies croisées : 11 », « Portes sur la rampe : aucune », « Portes près de la fosse : 1 », « Non représentés : 10 »`,
        titres.join(" | ") === "Baies croisées : 11 | Portes sur la rampe : aucune | Portes près de la fosse : 1 | Non représentés : 10"
        && (await sous.evaluateAll((ds) => ds.every((d) => !d.open))), titres.join(" | "));
      await blur(p);
      if (OUT) await cadre.screenshot({ path: `${OUT}/facade-rapport-ouvert-${largeur}.png` });
      // Résumés pliés : aucun n'est coupé (texte entier visible sur sa ligne), à 1280 comme à 390.
      const coupes = await facadeUi.locator(".as-section-ligne").evaluateAll((ls) => ls.filter((l) => l.scrollWidth > l.clientWidth + 1).map((l) => l.textContent));
      check(`${largeur} : résumés pliés entiers, aucun coupé`, coupes.length === 0, coupes.join(" | "));
      for (const s of await sous.all()) await s.locator(":scope > summary").click();
      const texte = (await facadeUi.locator("[data-studio-facade-croisements] li[data-studio-facade-croisement]").allTextContents()).map((t) => t.replace(/\s+/g, " ").trim());
      check(`${largeur} : « Statut écrit dans la source » tel quel (non traduit), 11 croisements sur 4 étages, distances sans signe, porte 12 près de la fosse, parement en tête`,
        (await facadeUi.locator('[data-studio-facade-statut] [translate="no"]').textContent())?.trim() === retenu.statut
        && texte.length === 11 && (await facadeUi.locator("[data-studio-facade-croisements] h5").count()) === 4
        && texte.every((t) => /^(Fenêtre|Porte) \d+ .* croisée par .* · à \d+,\d+ m du centre$/.test(t))
        && (await facadeUi.locator("[data-studio-facade-conflit-rampe]").count()) === 0
        && (await facadeUi.locator("[data-studio-facade-proche-fosse]").count()) === 1
        && !texte.some((t) => t.includes(" × "))
        && ((await facadeUi.locator('[data-studio-facade-element] .as-section-titre').first().textContent()) ?? "").trim() === "Parement", texte[0]);
      // Non représentés : une section pliée par élément, libellés d'écran ; aucune clé ni valeur brute de la source,
      // aucune donnée laissée de côté pour ce projet. Codes du modèle repliés dans « Références du modèle ».
      const elements = facadeUi.locator("[data-studio-facade-element]");
      const nonRep = ((await facadeUi.locator("[data-studio-facade-non-representes]").textContent()) ?? "");
      const bruts = ["de_z", "a_z", "metal_perfore", "travee_toute_hauteur", "joints_", "acrotere_couleur", "lames_"].filter((b) => nonRep.includes(b));
      check(`${largeur} : 10 éléments non représentés en sections pliées, sans clé brute, aucune donnée non affichée`,
        (await elements.count()) === 10 && bruts.length === 0 && (await facadeUi.locator("[data-studio-facade-non-affichees]").count()) === 0
        && (await elements.evaluateAll((ds) => ds.every((d) => !d.querySelector("details").open))), `${await elements.count()} · ${bruts.join(", ")}`);
      const lignesElements = await elements.locator(".as-section-ligne").evaluateAll((ls) => ls.filter((l) => l.scrollWidth > l.clientWidth + 1).map((l) => l.textContent));
      check(`${largeur} : résumés des éléments entiers, aucun coupé`, lignesElements.length === 0, lignesElements.join(" | "));
      const croisTexte = (await facadeUi.locator("[data-studio-facade-croisements] li[data-studio-facade-croisement]").allTextContents()).join(" ");
      check(`${largeur} : codes du modèle hors du texte courant, dans « Références du modèle » replié`,
        !croisTexte.includes("EX118-") && (await facadeUi.locator("[data-studio-facade-references]").count()) === 2
        && (await facadeUi.locator("[data-studio-facade-references] > details").evaluateAll((ds) => ds.every((d) => !d.open))), croisTexte.slice(0, 80));
      await elements.first().locator("summary").click();
      await facadeUi.locator('[data-studio-facade-element="socle"] summary').click();
      await blur(p);
      if (OUT) await cadre.screenshot({ path: `${OUT}/facade-rapport-detail-${largeur}.png` });
      await controlerEnAnglais(largeur, hauteur);
    }
    if (p !== page) await ctx.close();
  }
} finally {
  await browser.close();
}
if (echecs) { console.error(`${echecs} contrôle(s) en échec`); process.exit(1); }
console.log("Captures Façade P.118 : prêtes.");
