/**
 * Recette « un champ vidé reste vide » : une valeur retirée est non évaluée partout (champ, totaux, export, relecture),
 * jamais remplacée par 0 ni par une valeur de référence ; un 0 saisi reste 0. Puis le panneau Harmonie de l'étape 01 en
 * anglais, sans toucher aux textes saisis.
 *
 * Joué à 1280 et 390, en français et en anglais, sur des projets de recette supprimés à la fin. Aucune attente fixe.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/champ-vide node apps/web/e2e/champ-vide.mjs
 */
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { ouvrirSectionsPliables } from "./lib-sections-pliables.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/champ-vide";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
/** Attend qu'une lecture rende la valeur voulue ; rend `false` au délai, sans lever. */
async function devient(lire, attendu, timeout = 15_000) {
  const fin = performance.now() + timeout;
  let v;
  while (performance.now() < fin) {
    v = await lire().catch(() => undefined);
    if (typeof attendu === "function" ? attendu(v) : JSON.stringify(v) === JSON.stringify(attendu)) return true;
    await new Promise((r) => setTimeout(r, 40));
  }
  console.log(`  (dernière valeur lue : ${JSON.stringify(v)})`);
  return false;
}

const TEXTES = {
  fr: { ne: "Non évalué", partiel: /partiel : 1 non évalué, .+ connus/, position: "Position non évaluée : une coordonnée manque.",
    attente: ["0 commande en attente", "1 commande en attente"], aides2d: ["X en m", "Y en m", "Largeur en m", "Hauteur en m"], manque2d: "Il manque : X, Y, Largeur, Hauteur", hauteur2d: "Il manque : Hauteur", ligne2d: "Il manque : X final, Y final",
    manqueCoupe: "Il manque : Cote du plan de coupe, X minimum, Y minimum, X maximum, Y maximum" },
  en: { ne: "Not evaluated", partiel: /partial: 1 not evaluated, .+ known/, position: "Position not evaluated: one coordinate is missing.",
    attente: ["0 pending commands", "1 pending command"], aides2d: ["X in m", "Y in m", "Width in m", "Height in m"], manque2d: "Missing: X, Y, Width, Height", hauteur2d: "Missing: Height", ligne2d: "Missing: End X, End Y",
    manqueCoupe: "Missing: Section plane level, X minimum, Y minimum, X maximum, Y maximum" },
};
/** Mots français courants : un texte d'interface qui en contient n'est pas traduit. */
const FRANCAIS = /[éèêàùçœ]|\b(le|la|les|des|du|une|un|et|ou|est|dans|pour|avec|sans|sur|aucune?|cette?|côté|enregistrer|données|site de|projet)\b/i;

/** Le message est juste sous la case, relié à elle pour un lecteur d'écran, et la case porte un contour d'erreur. */
const relie = (champ) => champ.evaluate((e) => {
  const avis = e.ownerDocument.getElementById(e.getAttribute("aria-describedby") ?? "");
  if (!avis || e.getAttribute("aria-invalid") !== "true" || avis.getAttribute("role") !== "alert") return false;
  const a = e.getBoundingClientRect(), b = avis.getBoundingClientRect(), v = e.ownerDocument.documentElement;
  return b.top >= a.bottom - 1 && b.top - a.bottom < 24 && b.right <= v.clientWidth + 1 && e.ownerDocument.defaultView.getComputedStyle(e).borderTopWidth === "2px";
});

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });

async function passage(largeur, langue) {
  const nom = `${largeur} ${langue}`, t = TEXTES[langue];
  const ctx = await navigateur.newContext({ viewport: { width: largeur, height: 900 }, deviceScaleFactor: Number(process.env.ECHELLE ?? 1) });
  await ouvrirSectionsPliables(ctx);
  await ctx.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("dialog", (d) => void d.accept());
  const api = async (m, chemin, data) => {
    const r = await ctx.request.fetch(`${BASE}${chemin}`, { method: m, headers: { origin: BASE }, ...(data === undefined ? {} : { data }) });
    const texte = await r.text();
    let body = texte;
    try { body = JSON.parse(texte); } catch { /* fichier texte */ }
    return { status: r.status(), body };
  };
  const projets = [];
  const captures = (cible, n) => cible.screenshot({ path: `${OUT}/${n}-${largeur}-${langue}.png` });
  const etape = async (titre, faire) => {
    try { await faire(); } catch (e) {
      check(`${nom} · ${titre} : étape complète`, false, String(e?.message ?? e).split("\n").slice(0, 3).join(" "));
      await captures(page, `arret-${titre.replace(/\W+/g, "-")}`).catch(() => undefined);
    }
  };
  /** Rien ne dépasse de la page, et le texte indicatif d'une case vide se lit en entier. */
  const tient = async (titre, selecteur) => {
    const mesure = await page.evaluate((s) => {
      const largeurs = [];
      const coupes = [...document.querySelectorAll(s)].filter((e) => e.value === "" && e.placeholder).filter((e) => {
        const c = document.createElement("canvas").getContext("2d"), st = getComputedStyle(e);
        c.font = getComputedStyle(e, "::placeholder").font;
        const texte = c.measureText(e.placeholder).width, place = e.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
        largeurs.push(`${Math.round(texte)}/${Math.round(place)}`);
        return texte > place + 1;
      }).length;
      return { deborde: document.documentElement.scrollWidth - innerWidth, coupes, largeurs };
    }, selecteur);
    check(`${nom} · ${titre} : la page ne déborde pas, « ${t.ne} » se lit en entier`, mesure.deborde <= 0 && mesure.coupes === 0, JSON.stringify(mesure));
  };
  try {
    await inscrireAvecContexte(ctx.request, BASE, { email: `champ-vide-${largeur}-${langue}-${Date.now()}@example.com`, password: randomBytes(18).toString("hex") });
    const creer = async (n) => { const r = await api("POST", "/projects", { code: "CV", name: n }); projets.push(r.body.id); return r.body.id; };
    const programme = async (p) => (await api("GET", `/projects/${p}/programme`)).body;

    await etape("Répartition", async () => {
      const pid = await creer("Essai de champ vide");
      const servi = async () => { const p = await programme(pid); return [p.repartition.baseArea, p.rows[0].ratio, p.rows[1].ratio, p.totals.supportPercent, p.totals.netArea]; };
      const neuf = await programme(pid);
      check(`${nom} · Répartition : un nouveau projet n'a aucune surface, ni aucune surface calculée`, neuf.repartition.baseArea === null && neuf.totals.supportArea === null && neuf.rows.every((r) => r.area === null));
      await page.goto(`${BASE}/projets/${pid}?module=parcours&etape=6`);
      const surface = page.locator("#programme-area"), ratios = page.locator(".programme-table input[type=number]"), kpi = page.locator(".programme-kpi b");
      await surface.waitFor();
      check(`${nom} · Répartition : le champ est vide et le dit`, (await surface.inputValue()) === "" && (await devient(() => surface.getAttribute("placeholder"), t.ne)));
      const remplir = async (champ, v) => { await champ.fill(v); await champ.press("Tab"); };
      // Un nombre n'est converti qu'une fois : « 1 000.5 » ou « 1,000.5 » en anglais, jamais « 1.000.5 ».
      for (const [saisi, fr] of [["345678", "345 678,0 m²"], ["1000.5", "1 000,5 m²"]]) {
        await remplir(surface, saisi);
        const voulu = langue === "en" ? fr.replace(",", ".") : fr;
        check(`${nom} · Répartition : ${saisi} se lit « ${voulu} »`, await devient(async () => (await kpi.nth(0).innerText()).replace(langue === "en" ? /(\d),(?=\d{3})/g : /$^/, "$1 ").replace(/\s/g, " "), voulu));
      }
      const unite = await ratios.nth(0).evaluate((e) => { const r = document.createRange(), b = e.getBoundingClientRect(); r.selectNode([...e.parentElement.childNodes].filter((n) => n.nodeType === 3 && n.nodeValue.includes("%")).at(-1)); const u = r.getBoundingClientRect(); return { memeLigne: u.top < b.bottom && u.bottom > b.top && u.left >= b.right, dedans: u.right <= e.closest(".table-scroll").getBoundingClientRect().right }; });
      check(`${nom} · Répartition : le « % » est à côté de sa case, dans l'écran`, unite.memeLigne && unite.dedans, JSON.stringify(unite));
      // Une surface hors limite reste dans la case, dite non enregistrée avec sa limite ; elle part de l'écran dès qu'elle est corrigée.
      const refus = page.locator("[role=alert]").filter({ hasText: langue === "en" ? "Area from 0 to 1,000,000 m² expected" : /Surface de 0 à 1\s000\s000 m² attendue/ });
      for (const hors of ["2000000", "-5"]) {
        await remplir(surface, hors);
        await refus.waitFor();
        check(`${nom} · Répartition : ${hors} est refusé, la limite est dite sous la case et la saisie reste`, (await surface.inputValue()) === hors && (await relie(surface)) && (await programme(pid)).repartition.baseArea === 1000.5);
      }
      await captures(page.locator(".biz-card").filter({ has: surface }), "repartition-surface-refusee");
      await remplir(surface, "1000");
      check(`${nom} · Répartition : la surface corrigée retire l'avis`, await devient(() => refus.count(), 0));
      await remplir(ratios.nth(0), "10");
      await remplir(ratios.nth(1), "0");
      check(`${nom} · Répartition : un 0 saisi reste 0`, await devient(servi, (v) => v?.[0] === 1000 && v[1] === 10 && v[2] === 0 && v[3] !== null && v[4] !== null));
      await remplir(ratios.nth(0), "");
      check(`${nom} · Répartition : un ratio vidé rend le support et le solde non évalués`, await devient(servi, [1000, null, 0, null, null]));
      check(`${nom} · Répartition : la somme connue est nommée partielle, à part du total`, await devient(() => kpi.nth(1).innerText(), t.ne) && await devient(() => page.locator("[data-partiel]").innerText(), (v) => t.partiel.test(v ?? "")));
      await tient("Répartition", ".programme-table input, #programme-area");
      await captures(page.locator(".biz-card").filter({ has: surface }), "repartition-ratio-vide");
      await remplir(surface, "");
      check(`${nom} · Répartition : la surface vidée est enregistrée vide`, await devient(servi, [null, null, 0, null, null]));
      await page.reload();
      await surface.waitFor();
      check(`${nom} · Répartition : après rechargement, vide reste vide et 0 reste 0`, (await surface.inputValue()) === "" && (await ratios.nth(0).inputValue()) === "" && (await ratios.nth(1).inputValue()) === "0");
      check(`${nom} · Répartition : les totaux affichent « ${t.ne} »`, await devient(() => kpi.allInnerTexts(), [t.ne, t.ne, t.ne, t.ne]));
    });

    await etape("Studio", async () => {
      const pid = await creer("Essai de dessin vide");
      const et = (await api("POST", `/projects/${pid}/studio/studies`, { name: "Étude vide" })).body;
      const adresse = `${BASE}/studio/projets/${pid}/etudes/${et.study.id}/variantes/${et.variant.id}`;
      await page.goto(`${adresse}?domaine=dessin`);
      const prendre = async (id) => {
        const outil = page.locator(`[data-studio-outil="${id}"]`).first();
        await outil.waitFor({ state: "attached" });
        if (!(await outil.isVisible())) {
          const menu = await outil.evaluate((e) => e.closest("[data-studio-menu-liste]")?.id ?? null);
          if (menu) await page.locator(`[aria-controls="${menu}"]`).first().click();
        }
        // Rouge de nuit du 30.12.2026 (1 280 en, outil jamais visible), non reproduit en local : à l'échec, l'état de la barre
        // est relevé avec le message ; la capture « arret-Studio » de l'étape montre l'écran.
        await outil.click().catch(async (e) => {
          const releve = await outil.evaluate((el) => {
            const liste = el.closest("[data-studio-menu-liste]"), barre = el.closest("[role=toolbar]");
            const bouton = liste && document.querySelector(`[aria-controls="${liste.id}"]`);
            return { menu: liste?.getAttribute("data-studio-menu-liste") ?? null, menuCache: liste?.hidden ?? null, boutonOuvert: bouton?.getAttribute("aria-expanded") ?? null,
              menusOuverts: [...document.querySelectorAll("[data-studio-menu-liste]")].filter((m) => !m.hidden).map((m) => m.getAttribute("data-studio-menu-liste")),
              largeurBarre: barre?.clientWidth ?? null, focus: document.activeElement?.outerHTML.slice(0, 120) ?? null };
          }).catch((x) => ({ releveImpossible: String(x?.message ?? x).split("\n")[0] }));
          throw new Error(`${String(e?.message ?? e).split("\n")[0]} · barre ${JSON.stringify(releve)}`);
        });
        const f = page.locator(`[data-studio-formulaire="${id}"]`);
        await f.waitFor({ state: "attached" });
        if (!(await f.isVisible())) await f.evaluate((e) => { for (let d = e.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true; });
        return f;
      };
      const form = await prendre("studio.dessin.rectangle");
      const cases = form.locator("input[type=number]"), manque = form.locator("[data-studio-manque]"), ajouter = form.locator("button[type=submit]");
      const aides = () => cases.evaluateAll((l) => l.map((e) => e.placeholder));
      check(`${nom} · Studio 2D : les dimensions s'ouvrent vides, avec une aide sans valeur`, (await cases.evaluateAll((l) => l.map((e) => e.value).join(""))) === "" && await devient(aides, t.aides2d));
      check(`${nom} · Studio 2D : le bouton est inactif et dit ce qui manque`, (await ajouter.isDisabled()) && await devient(async () => (await manque.innerText()).replace(/\s+/g, " "), t.manque2d));
      await tient("Studio 2D", "[data-studio-formulaire] input[type=number]");
      await captures(form, "studio-2d-vide");
      for (const [i, v] of ["0", "0", "2"].entries()) await cases.nth(i).fill(v);
      check(`${nom} · Studio 2D : un 0 saisi compte, seule la hauteur manque encore`, (await ajouter.isDisabled()) && await devient(async () => (await manque.innerText()).replace(/\s+/g, " "), t.hauteur2d));
      await cases.nth(3).fill("1");
      const attente = () => page.locator("[data-studio-annuler-portee]").textContent();
      check(`${nom} · Studio 2D : aucune commande en attente, au singulier en français`, await devient(attente, t.attente[0]));
      await ajouter.click();
      check(`${nom} · Studio 2D : une commande en attente`, await devient(attente, t.attente[1]));
      check(`${nom} · Studio 2D : complet, le rectangle est ajouté`, await devient(() => page.locator('svg [data-studio-objet]').count(), 1));
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press("Control+s");
      const objets = async () => (await api("GET", `/projects/${pid}/studio/studies/${et.study.id}/variants/${et.variant.id}`)).body.revision.document.objects.map((o) => [o.origin.x, o.origin.y, o.width, o.height]);
      check(`${nom} · Studio 2D : seules les valeurs saisies sont enregistrées`, await devient(objets, [[0, 0, 2, 1]]));
      const ligne = await prendre("studio.dessin.ligne");
      check(`${nom} · Studio 2D : la largeur du rectangle ne devient pas l'extrémité d'une ligne`, (await ligne.locator("button[type=submit]").isDisabled())
        && await devient(async () => (await ligne.locator("[data-studio-manque]").innerText()).replace(/\s+/g, " "), t.ligne2d));

      await page.goto(`${adresse}?domaine=documentation`);
      await page.locator('[data-studio-palette-outils="documentation"] button[data-studio-commande="dossier"]').first().waitFor({ state: "attached" });
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press("Control+Shift+D");
      const coupe = page.locator("[data-studio-vue-coupe-nouvelle]");
      await coupe.waitFor();
      const nombres = coupe.locator("input[inputmode=decimal]"), creerVue = coupe.locator("[data-studio-vue-coupe-creer]");
      check(`${nom} · Vue de coupe : cote et cadrage s'ouvrent vides, le bouton est inactif et le dit`, (await nombres.evaluateAll((l) => l.map((e) => e.value).join(""))) === "" && (await creerVue.isDisabled())
        && await devient(async () => (await coupe.locator("[data-studio-vue-coupe-manque]").innerText()).replace(/\s+/g, " "), t.manqueCoupe));
      await tient("Vue de coupe", "[data-studio-vue-coupe-nouvelle] input[inputmode=decimal]");
      await captures(coupe, "studio-coupe-vide");
      await nombres.nth(0).fill("1");
      await coupe.locator("[data-studio-vue-coupe-etendue]").click();
      check(`${nom} · Vue de coupe : l'étendue du dessin est reprise à la demande`, await devient(() => nombres.evaluateAll((l) => l.map((e) => e.value)), ["1", "0", "0", "2", "1"]));
      check(`${nom} · Vue de coupe : remplie, elle peut être enregistrée`, await devient(() => creerVue.isEnabled(), true));
      await creerVue.click();
      check(`${nom} · Vue de coupe : elle porte les valeurs saisies`, await devient(() => page.locator("[data-studio-vue-coupe][data-actualite]").count(), 1));
    });

    await etape("Programme", async () => {
      const pid = await creer("Essai de ligne vide");
      const cas = (await api("GET", "/library/buildings/office")).body.case;
      check(`${nom} · Programme : un cas de la bibliothèque est appliqué`, (await api("POST", `/projects/${pid}/programme/case`, { caseId: "office", scenarioId: cas.scenarios[0].id, jurisdiction: "Maroc" })).status < 300);
      await page.goto(`${BASE}/projets/${pid}?module=parcours&etape=7`);
      const cases = page.locator(".programme-case-editor .bl-spaces input[type=number]");
      await cases.first().waitFor();
      const lignes = (await programme(pid)).programmeCase.spaces;
      const ligne = async (i) => { const s = (await programme(pid)).programmeCase.spaces[i]; return [s.quantity, s.unitArea]; };
      const total = async () => (await programme(pid)).programmeCase.sums.total;
      const avant = await total();
      await cases.nth(1).fill("0");
      await cases.nth(1).press("Tab");
      check(`${nom} · Programme : une surface saisie à 0 reste 0, le total reste calculé`, await devient(() => ligne(0), [lignes[0].quantity, 0]) && Math.abs((await total()) - (avant - lignes[0].quantity * lignes[0].unitArea)) < 1e-6);
      await cases.nth(1).fill("");
      await cases.nth(1).press("Tab");
      check(`${nom} · Programme : une surface vidée est enregistrée vide, le total n'est plus évalué`, await devient(() => ligne(0), [lignes[0].quantity, null]) && (await total()) === null);
      const editeur = page.locator(".programme-case-editor");
      check(`${nom} · Programme : l'écran dit le total non évalué et la part connue`, await devient(() => editeur.innerText(), (v) => v?.includes(t.ne) && t.partiel.test(v)));
      await tient("Programme", ".programme-case-editor .bl-spaces input");
      await captures(editeur, "programme-surface-vide");
      await page.reload();
      await cases.first().waitFor();
      check(`${nom} · Programme : après rechargement, la case reste vide`, (await cases.nth(1).inputValue()) === "");
      const rep = (await programme(pid)).repartition;
      check(`${nom} · Programme : la répartition liée ne reçoit aucun total partiel`, rep.baseArea === null, JSON.stringify(rep.baseArea));
      const csv = await api("GET", `/projects/${pid}/documents/programme`);
      const premiere = String(csv.body).split(/\r?\n/).find((l) => l.includes(lignes[0].name)) ?? "";
      check(`${nom} · Programme : l'export écrit « Non évalué », jamais 0`, csv.status === 200 && premiere.includes("Non évalué"), csv.status === 200 ? premiere.slice(0, 160) : String(csv.status));
      const autre = lignes.findIndex((s, i) => i > 0 && s.quantity > 0 && s.unitArea > 1);
      const refus = await api("POST", `/projects/${pid}/programme/case/transfer/preview`, { from: lignes[0].id, to: lignes[autre].id, amount: 1, reason: "Essai de transfert refusé" });
      check(`${nom} · Programme : un transfert depuis une ligne vide est refusé`, refus.status >= 400 && refus.status < 500, `${refus.status}`);
    });

    await etape("Étape 01", async () => {
      const reference = (await api("POST", "/examples/p118-exemple-complet/import")).body.id;
      projets.push(reference);
      const site = (await api("POST", `/projects/${reference}/copies`, { name: "Essai de position vide" })).body.id;
      projets.push(site);
      const lire = async () => (await api("GET", `/projects/${site}/steps`)).body.find((s) => s.number === 1).site;
      const chemin = `/projects/${site}/steps/1/site`;
      const saisie = "Les données du site : « Aucune parcelle » (Non évalué)";
      const { geographic: _repere, ...observations } = (await lire()).observations;
      const ecrit = await api("PUT", chemin, { ...observations, note: saisie, source: "Relevé du site", geographic: { longitude: 1.5, latitude: 2.5, source: "Point de recette" } });
      check(`${nom} · Étape 01 : une position fictive est enregistrée`, ecrit.status === 200, `${ecrit.status}`);
      await page.goto(`${BASE}/projets/${site}?module=parcours&etape=1`);
      const cadre = page.frameLocator(".parcelle-tool iframe");
      await page.waitForFunction(() => document.querySelector(".parcelle-tool iframe")?.contentWindow?.ParcoursParcel?.ready && !!document.querySelector(".parcelle-tool iframe").contentDocument.querySelector("#fadi-harmonie-slot .h7-panel"));
      const panneau = cadre.locator("#fadi-harmonie-slot .h7-panel");
      await panneau.evaluate((e) => { e.open = true; });
      await panneau.locator("details.h7-fold > summary").first().click();
      const reperes = panneau.locator("details.h7-fold details.h7-fold").filter({ has: cadre.locator("input[type=number]") }).last();
      await reperes.locator("summary").click();
      const [lon, lat] = [reperes.locator("input[type=number]").nth(0), reperes.locator("input[type=number]").nth(1)];
      check(`${nom} · Étape 01 : la position enregistrée est relue`, await devient(() => lon.inputValue(), "1.5") && (await lat.inputValue()) === "2.5");
      await lat.fill("");
      check(`${nom} · Étape 01 : une coordonnée vidée rend la position non évaluée, et le dit`, await devient(() => reperes.locator("[role=status]").innerText(), t.position));
      await reperes.scrollIntoViewIfNeeded();
      await captures(reperes, "etape-01-position");
      await reperes.locator("button").click();
      check(`${nom} · Étape 01 : la position entière est retirée, jamais une moitié à 0`, await devient(async () => (await lire()).observations.geographic ?? null, null));
      check(`${nom} · Étape 01 : les textes saisis ne changent pas`, (await lire()).observations.note === saisie && (await panneau.locator("form textarea").first().inputValue()) === saisie);
      if (langue === "en") {
        await panneau.evaluate((e) => { for (const d of e.querySelectorAll("details")) d.open = true; });
        // Le texte d'une proposition retenue est une donnée du projet, comme la note du site.
        const retenus = (await api("GET", `/projects/${site}/steps`)).body.find((s) => s.number === 1).proposals.filter((q) => q.retained).map((q) => q.text);
        const restes = async () => panneau.evaluate((e, { source, retenus }) => {
          const fr = new RegExp(source, "i"), vus = new Set();
          const garder = (v) => { const s = (v ?? "").replace(/\s+/g, " ").trim(); if (s.length > 3 && fr.test(s) && !retenus.includes(s)) vus.add(s); };
          const exclu = (x) => x.closest('[translate="no"],style,script,textarea');
          const w = e.ownerDocument.createTreeWalker(e, NodeFilter.SHOW_TEXT);
          for (let n = w.nextNode(); n; n = w.nextNode()) if (n.parentElement && !exclu(n.parentElement)) garder(n.nodeValue);
          for (const x of e.querySelectorAll("*")) if (!exclu(x)) for (const a of ["title", "aria-label", "placeholder", "alt"]) garder(x.getAttribute(a));
          return [...vus];
        }, { source: FRANCAIS.source, retenus });
        const sansReste = await devient(restes, (v) => Array.isArray(v) && v.length === 0, 5000);
        check(`${nom} · Étape 01 : aucun texte du panneau ne reste en français`, sansReste, sansReste ? "" : (await restes()).join(" | ").slice(0, 6000));
      }
      await page.evaluate(() => document.activeElement?.blur());
      await captures(panneau, "etape-01-panneau");
    });
    check(`${nom} · aucune erreur de page`, erreurs.length === 0, erreurs.join(" ; "));
  } catch (e) {
    check(`${nom} · passage complet`, false, String(e?.message ?? e).split("\n").slice(0, 3).join(" "));
  } finally {
    for (const p of projets) await api("DELETE", `/projects/${p}`).catch(() => undefined);
    await ctx.close();
  }
}

const PASSAGES = (process.env.PASSAGES ?? "1280-fr,390-fr,1280-en,390-en").split(",").map((p) => p.split("-"));
for (const [largeur, langue] of PASSAGES) await passage(Number(largeur), langue);
await navigateur.close();
console.log(echecs ? `\n${echecs} échec(s)` : "\nRecette « champ vide » verte");
process.exit(echecs ? 1 : 0);
