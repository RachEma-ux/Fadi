#!/usr/bin/env node
/**
 * Recette LOD-S2 : dalles de P.118 reprises dans Studio, par l'API et l'interface réelles (même origine, base migrée).
 * Toutes les attentes sont DÉRIVÉES du corpus à l'exécution (identités, vides, aires de Gauss) : rien n'est figé.
 *   1. import de l'exemple : chaque variante porte une dalle par tracé floor-slab de son niveau, avec ses vides, statut
 *      d'épaisseur « representation », base = altitude + baseOffset ; aucune polyligne en double ; rapport version 4,
 *      bilan des dalles, aires nettes = corpus, valeur thickness rapportée non reprise ; poteaux S1 inchangés ;
 *   2. relecture : le document en tête se relit identique (GET deux fois) ; installation idempotente (200, rien écrit) ;
 *   3. interface (1280 puis 390) : sur une copie sans étude, « Charger l'exemple » → rapport ; « Dalles de source » et
 *      « Dalles par niveau » repliés par défaut, résumé d'une ligne, puis ouverts ; variante RDC : dalle percée en plan
 *      (surface nette en pair-impair, un bord tireté par vide) ; fiche de la dalle (vides, épaisseur structurelle et
 *      matériau non évalués). Captures dans OUT si fourni.
 *
 * BASE_URL=http://localhost:3001 OUT=/chemin node apps/web/e2e/studio-exemple-p118-dalles.mjs
 */
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { mkdir, readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { deplierObjet } from "./lib-architecture.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "";
const corpus = JSON.parse(await readFile(new URL("../../api/src/data/examples/p118-native-model.json", import.meta.url), "utf8"));
const aire = (pts) => Math.abs(pts.reduce((s, a, i) => { const b = pts[(i + 1) % pts.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2);
const attendues = new Map(corpus.domains.levels.map(({ id }) => {
  const n = corpus.domains.floorDesign.levels[id];
  return [id, n.paths.filter((p) => p.role === "floor-slab").map((p) => ({
    id: p.id, elevation: n.elevation, p, vides: (p.holes ?? []).map((h) => h.id),
    repetes: p.points.filter((q, i) => i > 0 && q[0] === p.points[i - 1][0] && q[1] === p.points[i - 1][1]).length,
    nette: aire(p.points) - (p.holes ?? []).reduce((s, h) => s + aire(h.poly), 0),
  }))];
}));
const totalDalles = [...attendues.values()].flat().length;
/** Sommets répétés à la suite dans la source : le contour est signalé, jamais corrigé (FA-106). */
const totalAnormales = [...attendues.values()].flat().filter((d) => d.repetes > 0).length;
const totalVides = [...attendues.values()].flat().reduce((s, d) => s + d.vides.length, 0);
const nomRdc = corpus.domains.floorDesign.levels.rdc.name;
const nomRdcStep = nomRdc.replace(/'/g, "''"); // nom ASCII dans le corpus ; un caractère non ASCII serait encodé \X2\
const niveauxAvecDalle = [...attendues.values()].filter((d) => d.length > 0).length;
const totalPoteaux = corpus.domains.levels.reduce((s, { id }) => s + (corpus.domains.floorDesign.levels[id].columns ?? []).length, 0);
const proche = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
const erreurs = [];
let echecs = 0;
function check(nom, ok, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${String(detail).slice(0, 400)}` : ""}`);
  if (!ok) echecs += 1;
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `studio-dalles-p118-${Date.now()}@example.com`, `Dalles-${randomUUID()}`, BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  const api = async (method, path, data) => {
    const r = await page.request[method](`${BASE}${path}`, data === undefined ? { timeout: 120000 } : { data, timeout: 120000 });
    return { status: r.status(), body: await r.json().catch(() => null) };
  };
  const studio = (pid) => `/projects/${pid}/studio`;

  // 1. Import : dalles par niveau = corpus.
  const imp = await api("post", "/examples/p118-exemple-complet/import");
  check("import de l'exemple P.118 : étude installée", imp.status === 201 && imp.body?.studio?.installe === true, String(imp.status));
  const pid = imp.body.id;
  const sid = (await api("get", `${studio(pid)}/studies`)).body.studies[0].id;
  const installe = await api("post", `${studio(pid)}/exemple`);
  const rapport = installe.body?.rapport;
  check("rapport de conversion version 7", rapport?.version === 7, String(rapport?.version));
  check(`corpus : ${totalDalles} dalles et ${totalVides} vides attendus (dérivés)`, totalDalles > 0, `${totalDalles} / ${totalVides}`);
  let dallesLues = 0, videsLus = 0;
  for (const n of rapport.niveaux) {
    const att = attendues.get(n.niveauId) ?? [];
    const ctx = (await api("get", `${studio(pid)}/studies/${sid}/variants/${n.variantId}`)).body;
    const doc = ctx.revision.document;
    const dalles = (doc.architecture ?? []).filter((x) => x.type === "slab");
    // LOD-S3 : niveau du document = niveau de la source (clé, nom, cote) ; murs et dalles rattachés, aucun poteau dans le document.
    const source = corpus.domains.floorDesign.levels[n.niveauId];
    check(`${n.niveauId} : niveau du document « ${source.name} » à ${source.elevation} m, murs et dalles rattachés`,
      isDeepStrictEqual(doc.niveaux, [{ id: n.niveauId, nom: source.name, cote: source.elevation }])
      && (doc.architecture ?? []).filter((x) => x.type === "wall" || x.type === "slab").every((x) => x.niveauId === n.niveauId)
      && !(doc.architecture ?? []).some((x) => x.type === "column"));
    check(`${n.niveauId} : rapport, « Niveau de référence » déclaré vide et étranger à P.118`, n.rapport.conventions.some((c) => c.nom === "IFC · Niveau de référence"));
    dallesLues += dalles.length;
    videsLus += dalles.reduce((s, d) => s + (d.holes?.length ?? 0), 0);
    check(`${n.niveauId} : dalles = tracés floor-slab du corpus, mêmes identités`, isDeepStrictEqual(dalles.map((d) => d.id), att.map((a) => a.id)), dalles.map((d) => d.id).join(","));
    for (const a of att) {
      const d = dalles.find((x) => x.id === a.id);
      check(`${a.id} : ${a.vides.length} vides, épaisseur de représentation ${a.p.height} m, base ${a.elevation + a.p.baseOffset} m`,
        d && (d.holes?.length ?? 0) === a.vides.length && d.statutEpaisseur === "representation" && d.thickness === a.p.height && d.base === a.elevation + a.p.baseOffset);
      const ids = new Set([a.id, ...a.vides]);
      check(`${a.id} : ni contour ni vide doublé en polyligne`, doc.objects.every((o) => !ids.has(o.id)));
      const ligne = n.rapport.dalles?.dalles.find((x) => x.id === a.id);
      check(`${a.id} : aire nette en plan = corpus (${a.nette.toFixed(3)} m²)`, ligne && proche(ligne.aireNette, a.nette), String(ligne?.aireNette));
      check(`${a.id} : thickness ${a.p.thickness} m rapportée non reprise`, ligne?.epaisseurDeclaree === (a.p.thickness ?? null)
        && n.rapport.absents.some((x) => x.famille === "paths · floor-slab · thickness" && x.raison.includes("non reprise")));
    }
    check(`${n.niveauId} : poteaux de source inchangés (20, aucun refus)`, n.rapport.poteaux?.convertis === 20 && n.rapport.poteaux?.refuses === 0);
    const relu = (await api("get", `${studio(pid)}/studies/${sid}/variants/${n.variantId}`)).body.revision.document;
    check(`${n.niveauId} : relecture identique`, isDeepStrictEqual(relu, doc));
  }
  check(`total : ${totalDalles} dalles, ${totalVides} vides, aucun refus de dalle`, dallesLues === totalDalles && videsLus === totalVides
    && rapport.niveaux.every((n) => n.rapport.refus.every((r) => !r.famille.startsWith("paths · floor-slab"))), `${dallesLues} / ${videsLus}`);
  const encore = await api("post", `${studio(pid)}/exemple`);
  check("installation idempotente : 200, created false, même empreinte", encore.status === 200 && encore.body?.created === false && encore.body?.rapport?.empreinte === rapport.empreinte);

  // 3. Interface, à 1280 puis à 390.
  if (OUT) await mkdir(OUT, { recursive: true });
  // Capture de l'élément observé (le rapport entier dépasse 20 000 px), ou de la fenêtre.
  const capture = async (p, nom, element) => { if (!OUT) return; await p.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined)); await (element ?? p).screenshot({ path: `${OUT}/${nom}.png` }); };
  /** Du haut du bloc « Exemple Studio » au bas de la section des dalles (le reste du rapport est hors sujet). */
  const captureRapport = async (p, nom, dalles) => {
    if (!OUT) return;
    await p.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
    const haut = await p.locator("[data-studio-exemple-p118]").boundingBox(), bas = await dalles.boundingBox();
    const y = haut.y + (await p.evaluate(() => window.scrollY)), fin = bas.y + bas.height + (await p.evaluate(() => window.scrollY));
    await p.screenshot({ path: `${OUT}/${nom}.png`, fullPage: true, clip: { x: Math.max(0, haut.x - 8), y: Math.max(0, y - 8), width: Math.min(haut.width + 16, p.viewportSize().width), height: fin - y + 24 } });
  };
  for (const [largeur, hauteur] of [[1280, 900], [390, 844]]) {
    const ctx = largeur === 1280 ? context : await browser.newContext({ viewport: { width: largeur, height: hauteur }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, storageState: await context.storageState() });
    const p = largeur === 1280 ? page : await ctx.newPage();
    if (p !== page) p.on("pageerror", (e) => erreurs.push(e.message));
    const cid = (await api("post", `/projects/${pid}/copies`, {})).body.id;
    await p.goto(`${BASE}/studio/projets/${cid}`);
    await p.locator("[data-studio-charger-exemple]").click();
    await p.locator("[data-studio-ouvrir-exemple]").waitFor({ timeout: 120000 });
    // Les liens d'évitement (position fixe) apparaissent au milieu d'une capture pleine page : masqués pour la capture seulement.
    if (OUT) await p.addStyleTag({ content: ".fadi-skip{visibility:hidden}" });
    const rapportUi = p.locator("[data-studio-exemple-rapport]");
    await rapportUi.locator(":scope > summary").click();
    const dallesUi = rapportUi.locator("[data-studio-dalles-source]");
    const parNiveau = dallesUi.locator("[data-studio-dalles-par-niveau]");
    const poteauxUi = rapportUi.locator("[data-studio-poteaux-source]");
    check(`${largeur} : « Poteaux de source » replié par défaut, résumé « ${totalPoteaux} poteaux · 0 refusé »`, !(await poteauxUi.evaluate((d) => d.open))
      && (await poteauxUi.locator("[data-studio-poteaux-resume]").textContent())?.trim() === `${totalPoteaux} poteaux · 0 refusé`);
    check(`${largeur} : « Dalles de source » et « Dalles par niveau » repliés par défaut`, !(await dallesUi.evaluate((d) => d.open)) && !(await parNiveau.evaluate((d) => d.open)));
    const resume = (await dallesUi.locator("[data-studio-dalles-resume]").textContent())?.trim();
    const resumeAttendu = `${totalDalles} dalles · ${totalVides} vides · 0 refusée · ${totalAnormales} contour en anomalie`;
    check(`${largeur} : résumé d'une ligne « ${resumeAttendu} »`, resume === resumeAttendu, resume);
    await dallesUi.scrollIntoViewIfNeeded();
    await captureRapport(p, `lod-s2-rapport-plie-${largeur}`, dallesUi);
    await dallesUi.locator(":scope > summary").click();
    await parNiveau.locator(":scope > summary").click();
    check(`${largeur} : bilan ouvert, épaisseur structurelle, matériau et quantités « Non évalué »`,
      (await dallesUi.locator("dd").filter({ hasText: /^Non évalué$/ }).count()) === 3 && (await dallesUi.locator("[data-studio-dalles-converties]").textContent())?.trim() === String(totalDalles));
    const anomalies = dallesUi.locator("[data-studio-dalles-anomalies]"), anomaliesTexte = await anomalies.innerText();
    check(`${largeur} : contour en anomalie nommé, avec son sommet répété, sans correction`, (await anomalies.getAttribute("data-studio-dalles-anomalies")) === String(totalAnormales)
      && [...attendues.values()].flat().filter((d) => d.repetes > 0).every((d) => anomaliesTexte.includes(d.id)) && anomaliesTexte.includes("sommet répété"), anomaliesTexte);
    check(`${largeur} : écart d'épaisseur montré (valeur non reprise et motif)`, await dallesUi.locator("[data-studio-dalles-epaisseur-declaree]").isVisible());
    check(`${largeur} : résumé « ${niveauxAvecDalle} niveaux » de « Dalles par niveau »`, (await parNiveau.locator("[data-studio-dalles-par-niveau-resume]").textContent())?.trim() === `${niveauxAvecDalle} niveaux`);
    check(`${largeur} : une ligne par dalle dans « Dalles par niveau »`, (await parNiveau.locator("[data-studio-dalle]").count()) === totalDalles);
    await dallesUi.scrollIntoViewIfNeeded();
    await captureRapport(p, `lod-s2-rapport-ouvert-${largeur}`, dallesUi);

    // Variante RDC : plan percé, puis fiche de la dalle.
    await p.locator("[data-studio-ouvrir-exemple]").click();
    await p.waitForURL(/\/etudes\/studio_study_/, { timeout: 120000 });
    const sidCopie = decodeURIComponent(p.url().split("/etudes/")[1].split(/[/?]/)[0]);
    const vRdc = ((await api("get", `${studio(cid)}/studies/${sidCopie}/variants`)).body.variants).find((v) => v.name === "RDC");
    await p.goto(`${BASE}/studio/projets/${cid}/etudes/${sidCopie}/variantes/${vRdc.id}?domaine=dessin&planche=2d`);
    const rdcAtt = attendues.get("rdc")[0];
    if (largeur === 1280) {
      // LOD-S3 : l'IFC exporté par l'API place murs, ouvertures et dalle dans l'étage « RDC », à sa cote ; « Niveau de
      // référence » reste sans contenu ; aucun poteau (ceux de source sont hors document).
      const r = await page.request.get(`${BASE}${studio(cid)}/studies/${sidCopie}/variants/${vRdc.id}/export?format=ifc`, { timeout: 120000 });
      const ifc = await r.text();
      const lignes = new Map([...ifc.matchAll(/^#(\d+)=(.*);$/gm)].map((m) => [m[1], m[2]]));
      const etage = [...lignes].find(([, l]) => l.startsWith("IFCBUILDINGSTOREY(") && l.includes(`,$,'${nomRdcStep}',`));
      const contenance = [...lignes.values()].filter((l) => l.startsWith("IFCRELCONTAINEDINSPATIALSTRUCTURE("));
      const dalleIfc = [...lignes].find(([, l]) => l.startsWith("IFCSLAB(") && l.includes(`'${rdcAtt.id}'`));
      const contenus = new Set(contenance.length === 1 ? contenance[0].match(/\(([^()]*)\),#\d+\)$/)[1].split(",") : []);
      check("IFC exporté : étage « RDC » à sa cote, seul contenant, avec la dalle ; aucun poteau",
        r.status() === 200 && !!etage && !!dalleIfc && proche(Number(etage[1].match(/,([^,]*)\)$/)[1]), rdcAtt.elevation)
        && contenance.length === 1 && contenance[0].endsWith(`#${etage[0]})`) && contenus.has(`#${dalleIfc[0]}`)
        && ![...lignes.values()].some((l) => l.startsWith("IFCCOLUMN(")), String(r.status()));
    }
    const dalle2d = p.locator(`[aria-label="Planche de dessin 2D"] [data-studio-architecture="${rdcAtt.id}"]`);
    await dalle2d.waitFor({ state: "attached" });
    check(`${largeur} : plan RDC, dalle percée en pair-impair et ${rdcAtt.vides.length} bords de vide`,
      (await dalle2d.locator('path[fill-rule="evenodd"]').count()) === 1 && (await dalle2d.locator("[data-studio-dalle-vide]").count()) === rdcAtt.vides.length);
    // Vue cadrée sur tout le niveau (Cadrer, Maj+Z, raccourci existant) pour que les vides soient dans le champ.
    await p.locator('[aria-label="Planche de dessin 2D"]').first().focus().catch(() => undefined);
    await p.keyboard.press("Shift+Z");
    // Cadrage fini : la dalle entière est dans la planche.
    await p.waitForFunction((id) => {
      const svg = document.querySelector('[aria-label="Planche de dessin 2D"]'), dalle = svg?.querySelector(`[data-studio-architecture="${id}"]`);
      if (!svg || !dalle) return false;
      const a = svg.getBoundingClientRect(), b = dalle.getBoundingClientRect();
      return b.left >= a.left && b.right <= a.right && b.top >= a.top && b.bottom <= a.bottom;
    }, rdcAtt.id);
    await capture(p, `lod-s2-plan-perce-${largeur}`);
    if (largeur === 1280 && OUT) {
      // Vue rapprochée d'une trémie du RDC : molette sur le centre du premier vide, puis découpe autour de lui.
      const vide = dalle2d.locator("[data-studio-dalle-vide]").first();
      const b0 = await vide.boundingBox();
      await p.mouse.move(b0.x + b0.width / 2, b0.y + b0.height / 2);
      const cadre = () => p.locator('[aria-label="Planche de dessin 2D"]').first().getAttribute("viewBox");
      for (let i = 0; i < 6; i++) {
        const avant = await cadre();
        await p.mouse.wheel(0, -240);
        await p.waitForFunction((v) => document.querySelector('[aria-label="Planche de dessin 2D"]')?.getAttribute("viewBox") !== v, avant);
      }
      const b = await vide.boundingBox(), vp = p.viewportSize();
      const marge = Math.max(b.width, b.height) * 0.6;
      const x = Math.max(0, b.x - marge), y = Math.max(0, b.y - marge);
      await p.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
      await p.screenshot({ path: `${OUT}/lod-s2-tremie-rdc-${largeur}.png`, clip: { x, y, width: Math.min(vp.width - x, b.width + 2 * marge), height: Math.min(vp.height - y, b.height + 2 * marge) } });
      await p.locator('[aria-label="Planche de dessin 2D"]').first().focus().catch(() => undefined);
      await p.keyboard.press("Shift+Z");
    }
    const choisir = p.locator(`[data-studio-architecture-choisir="${rdcAtt.id}"]`);
    // Les panneaux ne s'ouvrent que s'ils sont repliés : la liste, elle, est pliée d'office, et son bouton caché ne dit rien d'eux.
    const replies = p.locator('[data-studio-replier-panneaux][aria-expanded="false"]');
    if (await replies.count()) await replies.click();
    await deplierObjet(choisir);
    await choisir.scrollIntoViewIfNeeded().catch(() => undefined);
    await choisir.click();
    const fiche = p.locator("[data-studio-dalle-fiche]");
    await fiche.waitFor();
    check(`${largeur} : fiche de la dalle, ${rdcAtt.vides.length} vides, statut de représentation`, (await fiche.getAttribute("data-studio-vides")) === String(rdcAtt.vides.length)
      && (await fiche.getAttribute("data-studio-statut-epaisseur")) === "representation" && (await fiche.locator("dd").filter({ hasText: /^Non évalué$/ }).count()) === 2);
    const fiche2 = p.locator(`[data-studio-architecture-choisi="${rdcAtt.id}"]`);
    // LOD-S3 : la dalle est rattachée au niveau « RDC » du document ; la ligne de rattachement par feuille disparaît.
    const menuNiveau = fiche2.locator(`[data-studio-rattacher-niveau="${rdcAtt.id}"]`);
    check(`${largeur} : titre « Dalle sélectionnée », niveau de rattachement « ${nomRdc} » (niveau du document), sans ligne de feuille`, ((await fiche2.locator("h3").textContent()) ?? "").trim() === "Dalle sélectionnée"
      && (await menuNiveau.inputValue()) === "rdc" && ((await menuNiveau.locator("option:checked").textContent()) ?? "").trim() === nomRdc
      && (await fiche2.locator("[data-studio-rattachement-feuille]").count()) === 0);
    await fiche.scrollIntoViewIfNeeded();
    await capture(p, `lod-s3-fiche-dalle-${largeur}`, p.locator("[data-studio-dalle-fiche]").locator("xpath=.."));
    if (p !== page) await ctx.close();
  }
  check("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
} finally {
  await browser.close();
}
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette LOD-S2 (dalles P.118) : tous les contrôles passent.");
