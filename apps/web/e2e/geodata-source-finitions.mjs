// E31 : finitions de Source. Panneau réel, données synthétiques de l'hôte de qualification, aucun appel hors de la page.
// GWS-369 : trois sections pliées à la place de la barre ; C05-221 : réglages réservés aux comptes habilités ;
// LIV-029 : domaines métier, choix qui s'ajoutent ; G5-001 : l'avis attend la fin de la relecture.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";
import { ouvrirVueSource } from "./lib-geodata-source-vues.mjs";

const ici = dirname(fileURLToPath(import.meta.url));
const sortie = resolve(process.env.OUT || "atelier-captures/geodata-source-finitions");
await mkdir(sortie, { recursive: true });
const bundle = await build({
  entryPoints: [join(ici, "geodata-source-qualification-hote.tsx")], outdir: sortie, bundle: true, write: false,
  platform: "browser", format: "iife", jsx: "automatic", loader: { ".md": "text", ".svg": "dataurl" },
  define: { "process.env.NODE_ENV": '"production"' },
});
const ressource = (suffixe) => bundle.outputFiles.find((f) => f.path.endsWith(suffixe)).text;
const base = "https://isolated.invalid/", api = base + "geodata/api/";
const textes = {
  fr: { sections: ["Registre des sources", "Couches publiées", "Réglages des fournisseurs", "Population"], lecture: "Fournisseurs\nListe en lecture seule", accord: /^1 référence · 1 fournisseur · \d+ sous-familles? — /, metier: "Domaines métier",
    ajoutent: "Les choix s’ajoutent : une source est gardée si elle répond à l’un ou l’autre, famille ou domaine métier.",
    enCours: "La sélection a changé ailleurs. Relecture en cours.", avis: "La sélection a changé ailleurs. Elle a été relue" },
  en: { sections: ["Source registry", "Published layers", "Provider settings", "Population"], lecture: "Providers\nRead-only list", accord: /^1 reference · 1 supplier · \d+ subfamil(y|ies) — /, metier: "Business domains",
    ajoutent: null, enCours: null, avis: null },
};
const domaine = (code, nom, rang, sousFamille) => ({ code, nom, rang,
  rattachements: [{ sousFamille, famille: sousFamille.slice(0, 3), regle: "témoin", etat: "retenu" }] });

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true });
try {
  for (const lang of ["fr", "en"]) for (const largeur of [1280, 390]) {
    const m = textes[lang], mobile = largeur === 390;
    const contexte = await navigateur.newContext({ viewport: { width: largeur, height: mobile ? 844 : 900 }, deviceScaleFactor: mobile ? 2 : 1,
      isMobile: mobile, hasTouch: mobile, locale: lang === "en" ? "en-US" : "fr-FR", serviceWorkers: "block" });
    const page = await contexte.newPage(), erreurs = [], selections = [], ecritures = [];
    let reponses = {}, liberer = null, retenir409 = false, modifiable = true;
    page.on("pageerror", (e) => erreurs.push(e.message));
    await contexte.route("**/*", async (route) => {
      const req = route.request(), url = new URL(req.url());
      if (req.url() === base) return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0}#app>main{height:100dvh}</style></head><body><div id="app"></div></body></html>` });
      if (!req.url().startsWith(api)) { erreurs.push("Requête inattendue " + req.url()); return route.abort(); }
      const chemin = url.pathname.slice("/geodata/api/".length), cle = chemin + url.search;
      if (chemin === "terrain/jeux") return route.fulfill({ json: { jeux: [] } });
      if (chemin === "fournisseurs") return route.fulfill({ json: { modifiable, categories: [{ id: "c", libelle: "Catégorie témoin", fournisseurs: [{ id: "f", libelle: "Fournisseur témoin", actif: true, revision: 1, types: [] }] }] } });
      if (chemin === "registre/selection" && url.search) {
        selections.push(url.searchParams.getAll("familles"));
        // Le serveur joint familles et domaines métier par « ou » ; M01 ne rattache ici que B01.01 (une seule source).
        const large = selections.at(-1).includes("A01.01");
        return route.fulfill({ json: reponses["registre/selection?familles=" + (large ? "A01.01" : "B01.01")] });
      }
      if (chemin === "source/retenues" && req.method() === "PUT") {
        ecritures.push(req.postDataJSON());
        retenir409 = true;
        return route.fulfill({ status: 409, json: { error: "revision_perimee" } });
      }
      if (chemin === "source/retenues" && retenir409) {
        await new Promise((r) => { liberer = r; });
        return route.fulfill({ json: { revision: 5, retenues: [] } });
      }
      if (chemin === "registre-sources" && url.search === "?sous-famille=B01.01") {
        const { registre } = reponses["registre-sources"];
        return route.fulfill({ json: { registre: { ...registre, sources: registre.sources.filter((s) => s.taxonomie.includes("B01.01")) } } });
      }
      if (req.method() === "GET" && Object.hasOwn(reponses, cle)) return route.fulfill({ json: reponses[cle] });
      erreurs.push(`Appel inattendu ${req.method()} ${cle}`);
      return route.fulfill({ status: 404, json: {} });
    });
    const panneau = page.locator(".gd-source-panel"), sections = panneau.locator("details[data-gd-source-vue]");
    const monter = async (options) => {
      await page.goto(base);
      await page.addStyleTag({ content: ressource(".css") });
      await page.addScriptTag({ content: ressource(".js") });
      reponses = await page.evaluate(() => window.fixtures);
      const { regroupements } = reponses["registre/metier"];
      reponses["registre/metier"] = { regroupements, statut: "valide", domaines: [domaine("M01", "Logement témoin", 1, "B01.01"), domaine("M02", "Commerce témoin", 2, "A01.01")] };
      for (const [cle, r] of Object.entries(reponses)) if (/^registre\/(selection|projections)/.test(cle)) r.metier = { ...r.metier, statut: "valide" };
      await page.evaluate((o) => window.monter(o), options);
      await panneau.locator("[data-gd-dispo]").waitFor();
      await panneau.locator("[data-gd-source-selection-compteurs]").waitFor();
    };
    const capture = async (nom, cible) => { await cible.evaluate((t) => { t.scrollIntoView({ block: "center" }); window.scrollTo(0, 0); });
      await page.screenshot({ path: join(sortie, `${nom}-${lang}-${largeur}.png`), animations: "disabled" }); };
    const sansDebordement = async (nom) => assert.equal(await panneau.evaluate((p) => p.scrollWidth - p.clientWidth), 0, nom + " élargit le panneau");

    // 1. Compte sans gestion : la liste des fournisseurs reste lisible, sous son nom, et rien ne s'y règle.
    modifiable = false;
    await monter({});
    assert.equal(await sections.count(), 4);
    assert.equal((await sections.nth(2).locator("summary").first().innerText()).replace(/\s*\n\s*/g, "\n").trim(), m.lecture);
    await ouvrirVueSource(panneau, "fournisseurs");
    await panneau.getByText("Fournisseur témoin", { exact: true }).waitFor();
    assert.equal(await sections.nth(2).locator("input:enabled").count(), 0, "Réglage possible sans habilitation");
    await capture("0-lecture-seule", sections.nth(2));
    modifiable = true;
    // 2. Compte gestionnaire : quatre sections pliées en bas, une seule ouverte à la fois, les données restent affichées.
    await monter({ reglerFournisseurs: true });
    assert.equal(await sections.count(), 4);
    assert.equal(await panneau.locator("button[data-gd-source-mode]").count(), 0, "La barre est encore là");
    assert.equal(await panneau.locator("details[data-gd-source-vue][open]").count(), 0, "Sections non pliées au départ");
    for (const [i, titre] of m.sections.entries()) {
      const s = sections.nth(i).locator("summary").first(), texte = await s.innerText();
      assert.ok(texte.includes(titre) && texte.replace(titre, "").trim(), `Section ${i + 1} sans titre ou sans résumé : ${texte}`);
      assert.ok((await s.boundingBox()).height >= 44, "Section trop basse pour le doigt");
    }
    await capture("1-sections", sections.nth(1));
    await sansDebordement("Sections pliées");
    for (const vue of ["registre", "publie", "fournisseurs"]) {
      await ouvrirVueSource(panneau, vue);
      assert.deepEqual(await panneau.locator("details[data-gd-source-vue][open]").evaluateAll((d) => d.map((x) => x.dataset.gdSourceVue)), [vue]);
      assert.ok(await panneau.locator("[data-gd-dispo]").isVisible(), "Données cachées par une section");
      if (vue === "registre") {
        const [liste, section] = await Promise.all([sections.first().locator("select").first(), sections.first()].map((l) => l.boundingBox()));
        assert.ok(liste.width >= section.width - 2, `Liste des sous-familles coupée : ${liste.width} px sur ${section.width}`);
      }
      if (vue === "registre") {
        // La sous-famille choisie vaut pour toutes les données montrées, puis s'efface avec la section.
        const cellules = panneau.locator("[data-gd-dispo-sous-famille]"), avant = await cellules.count();
        await sections.first().locator("select").first().selectOption("B01.01");
        await page.waitForFunction(() => [...document.querySelectorAll("[data-gd-dispo-sous-famille]")].every((c) => c.dataset.gdDispoSousFamille === "B01.01"));
        assert.ok(await cellules.count() <= 1, "La matrice garde d'autres sous-familles");
        await sections.first().locator("select").first().selectOption("");
        await page.waitForFunction((n) => document.querySelectorAll("[data-gd-dispo-sous-famille]").length === n, avant);
      }
      if (vue === "registre") await capture("2-registre", panneau.locator('summary[data-gd-source-mode="registre"]'));
      await sansDebordement(vue);
    }
    await ouvrirVueSource(panneau, "disponibilite");

    // 3. Domaines métier : section pliée, nom d'abord, effet des choix dit à l'écran.
    await panneau.locator('[data-gd-source-axe="familles"]').click();
    const metier = panneau.locator("[data-gd-source-domaines-metier]"), option = (code) => panneau.locator(`[data-gd-source-option="${code}"]`);
    assert.equal(await metier.evaluate((d) => d.open), false, "Domaines métier ouverts au départ");
    assert.ok((await metier.locator("summary").innerText()).includes(m.metier));
    await metier.locator("summary").click();
    assert.ok((await option("M01").innerText()).startsWith("Logement témoin"), "Code avant le nom");
    if (m.ajoutent) assert.ok((await metier.innerText()).includes(m.ajoutent));
    else assert.doesNotMatch(await metier.innerText(), /choix|ajoutent|métier/, "Section non traduite");
    await option("M01").click();
    const compte = (n) => page.waitForFunction((x) => document.querySelector("[data-gd-source-selection-compteurs]")?.innerText.startsWith(x + " "), n);
    await compte(1);
    assert.deepEqual(selections.at(-1), ["M01"]);
    assert.match(await panneau.locator("[data-gd-source-selection-compteurs]").innerText(), m.accord);
    assert.match(await panneau.locator('[data-gd-source-pastille="familles"]').innerText(), /^Logement témoin/);
    assert.equal(...await option("M01").evaluate((b) => [getComputedStyle(b.querySelector("small")).color, getComputedStyle(b).color]), "Détail illisible sur le choix pressé");
    await capture("3-domaines-metier", metier);
    await sansDebordement("Domaines métier");
    // Retirer le dernier choix laisse la section ouverte, et le focus sur l'option.
    await option("M01").focus(); await page.keyboard.press("Enter");
    await compte(2);
    assert.equal(await metier.evaluate((d) => d.open), true, "Domaines métier refermés au retrait du dernier choix");
    assert.equal(await option("M01").evaluate((b) => b === document.activeElement), true, "Focus perdu au retrait");
    await option("M01").click();
    await compte(1);
    await option("A01.01").click();
    await compte(2);
    assert.deepEqual([...selections.at(-1)].sort(), ["A01.01", "M01"], "Les choix ne s'ajoutent pas");
    await panneau.locator('[data-gd-source-axe="familles"]').click();

    // 4. Sélection changée ailleurs : rien n'est annoncé relu avant la réponse, et aucune seconde écriture ne part.
    const bouton = panneau.locator(".gd-qualification-retenir button:visible").first();
    await bouton.click();
    const enCours = panneau.locator("[data-gd-source-retenues-relecture-en-cours]"), avis = panneau.locator("[data-gd-source-retenues-avis]");
    await enCours.waitFor();
    if (m.enCours) assert.equal(await enCours.innerText(), m.enCours); else assert.doesNotMatch(await enCours.innerText(), /sélection|Relecture/);
    assert.equal(await avis.count(), 0, "Avis donné avant la relecture");
    await bouton.click({ force: true });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    assert.equal(ecritures.length, 1, "Seconde écriture pendant la relecture");
    await capture("4-relecture", enCours);
    assert.ok(liberer, "Aucune relecture demandée");
    retenir409 = false; liberer();
    await avis.waitFor();
    assert.equal(await enCours.count(), 0);
    if (m.avis) assert.ok((await avis.innerText()).startsWith(m.avis));
    await capture("5-relue", avis);
    await sansDebordement("Avis de relecture");
    // 5. Valeur absente dans les graphiques du tableau de bord et de la fiche : « Non évaluée », sans recouvrir une barre.
    await page.goto(base);
    await page.addStyleTag({ content: ressource(".css") });
    await page.addScriptTag({ content: ressource(".js") });
    await page.evaluate(() => window.monterGraphiques());
    await page.locator(".gd-pyramide svg").waitFor();
    await page.evaluate(() => new Promise((r) => setTimeout(r, 300)));
    const absences = await page.locator("svg .gd-txt-nd").evaluateAll((t) => t.map((x) => x.textContent));
    assert.equal(absences.length, 9);
    assert.ok(absences.every((x) => x === (lang === "fr" ? "Non évaluée" : "Not evaluated")), absences.join(" | "));
    const recouvre = await page.locator("svg").evaluateAll((svgs) => svgs.flatMap((svg, i) => {
      const boite = svg.getBoundingClientRect(), r = (e) => e.getBoundingClientRect();
      const croise = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      const textes = [...svg.querySelectorAll(".gd-txt-nd")], autres = [...svg.querySelectorAll("rect, text")];
      return textes.flatMap((t) => (r(t).left < boite.left - 1 || r(t).right > boite.right + 1 || autres.some((a) => a !== t && croise(r(t), r(a))) ? [`${i} : ${r(t).left},${r(t).top}`] : []));
    }));
    assert.deepEqual(recouvre, [], "« Non évaluée » recouvre une barre ou sort du graphique");
    await page.screenshot({ path: join(sortie, `6-absences-${lang}-${largeur}.png`), animations: "disabled" });
    assert.deepEqual(erreurs, []);
    console.log(`OK finitions de Source, ${lang}, ${largeur} px`);
    await contexte.close();
  }
} finally { await navigateur.close(); }
