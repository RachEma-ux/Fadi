// SRC-2abc. Le panneau, les styles et la traduction sont ceux de l'application.
// La carte est un emplacement vide. Le contexte intercepte toute requête HTTP.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";
import { demandeDesReliefs } from "./lib-lecture-position.mjs";

const ici = dirname(fileURLToPath(import.meta.url));
const sortie = resolve(process.env.OUT || "atelier-captures/geodata-source-qualification");
mkdirSync(join(sortie, "captures"), { recursive: true });
const bundle = await build({
    entryPoints: [join(ici, "geodata-source-qualification-hote.tsx")],
    platform: "browser", loader: { ".md": "text", ".svg": "dataurl" }, format: "iife", write: false, bundle: true, jsx: "automatic", outdir: sortie,
    define: { "process.env.NODE_ENV": '"production"' }
});
const asset = suffix => bundle.outputFiles.find(f => f.path.endsWith(suffix)).text;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true });
const report = { chromium: browser.version(), scenarios: [] };
const base = "https://isolated.invalid/";
const origineAPI = base + "geodata/api/";
const famille = '[data-gd-source-axe="familles"]', pastille = '[data-gd-source-pastille="familles"]';
const selection = '[data-gd-source-selection-compteurs]', dispo = '[data-gd-dispo]', bloc = '[data-gd-source-bloc="qualification"]';
const ligne = '.gd-qualification li', produit = '.gd-qualification-produit', fiche = '.gd-qualification-fiches';
const donnee = '[data-gd-fiche-donnee]', fournisseur = '.gd-ff[data-gd-source-id]';
async function run(lang, mobile) {
    const cas = lang + "-" + (mobile ? "mobile" : "bureau");
    const r = { cas, tests: [], erreurs: [], captures: {}, requetes: [] };
    report.scenarios.push(r);
    function test(ok, libelle, detail = "") { r.tests.push(libelle); if (!ok)
        r.erreurs.push([libelle, detail]); }
    const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }, isMobile: mobile, hasTouch: mobile, serviceWorkers: "block", locale: lang === "en" ? "en-US" : "fr-FR" });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => r.erreurs.push(["page", String(error)]));
    let fixtures = {};
    await context.route("**/*", async (route) => {
        const req = route.request(), url = req.url();
        if (url === base && req.isNavigationRequest() && req.method() === "GET")
            return route.fulfill({ contentType: "text/html", body: '<!doctype html><html lang="' + lang + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>#app{width:min(100%,1347.826px);margin:0 auto}#app>main{height:100dvh}</style></head><body><div id="app"></div></body></html>' });
        const suffixe = url.startsWith(origineAPI) ? url.slice(origineAPI.length) : url;
        // Le mode Profil lit les reliefs publiés : cette recette n'en publie aucun. La zone part dans le corps d'un POST ;
        // c'est une lecture, elle ne compte pas comme une écriture.
        if (demandeDesReliefs(req) && /^MN[TS]$/.test(req.postDataJSON()?.produit)) return route.fulfill({ json: { jeux: [] } });
        r.requetes.push(req.method() + " " + suffixe);
        if (!Object.hasOwn(fixtures, suffixe) || req.method() !== "GET") {
            r.erreurs.push(["Requête inattendue", req.method() + " " + url]);
            return route.abort();
        }
        return route.fulfill({ json: fixtures[suffixe] });
    });
    const L = sel => page.locator(sel), visible = sel => L(sel).first().waitFor({ state: "visible" });
    const panel = L(".gd-source-panel");
    const stable = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))));
    const focus = async (selector, label) => {
        const el = L(selector).first();
        const profil = await el.evaluate(e => ({ actif: e === document.activeElement, visible: e.matches(":focus-visible"), anneau: getComputedStyle(e).outlineWidth }));
        test(profil.actif && profil.visible && parseFloat(profil.anneau) >= 3, label, profil);
    };
    // Entrer sur le contrôle par tabulation puis le déclencher avec Entrée.
    async function clavier(selector) {
        const cible = L(selector).first();
        await cible.focus();
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Tab");
        await focus(selector, "Clavier " + selector);
        await page.keyboard.press("Enter");
        await stable();
    }
    async function capture(nom, sel) {
        await L(sel).first().evaluate(e => e.scrollIntoView({ block: "start" }));
        await stable();
        const mesures = await panel.evaluate(p => {
            const b = p.getBoundingClientRect(), elements = [...p.querySelectorAll(".gd-qualification *, .gd-fiche-donnee *, .gd-ff *")].filter(e => e.getBoundingClientRect().width > 1);
            const hors = elements.filter(e => { const q = e.getBoundingClientRect(); return q.right > b.right + 1 || q.left < b.left - 1; }).map(e => e.tagName + "." + e.className);
            const cibles = elements.filter(e => e.matches("button, a, summary") && !e.disabled).map(e => ({ nom: e.textContent.trim().slice(0, 45), w: e.offsetWidth, h: e.offsetHeight }));
            return { largeur: b.width, debordement: p.scrollWidth - p.clientWidth, hors, cibles, texte: p.innerText };
        });
        r.captures[nom] = mesures;
        test(Math.round(mesures.largeur) === (mobile ? 390 : 620), nom + " largeur", mesures.largeur);
        test(mesures.debordement === 0 && !mesures.hors.length, nom + " sans débordement", mesures.hors);
        const minimum = mobile ? 44 : 36;
        test(mesures.cibles.every(c => c.h >= minimum && c.w >= minimum), nom + " cibles " + minimum + "px", mesures.cibles.filter(c => c.h < minimum || c.w < minimum));
        await panel.screenshot({ path: join(sortie, "captures", cas + "-" + nom + ".png"), animations: "disabled" });
    }
    async function retenir(sel) {
        if (sel === donnee) {
            // Une fiche de famille n'est pas une référence versionnée : « Retenir » y reste indisponible, avec son motif.
            const refus = await L(sel + " .gd-qualification-retenir button:visible").evaluateAll(b => b.map(e => ({ disabled: e.disabled, motif: document.getElementById(e.getAttribute("aria-describedby"))?.innerText })));
            test(refus.length && refus.every(x => x.disabled && x.motif?.trim()), "Retenir indisponible et motivé " + sel, refus);
            return;
        }
        // SRC-5b : la sélection est lue (vide) ; « Retenir » est disponible et non pressé, et la consultation n'écrit rien.
        const etats = await L(sel + " .gd-qualification-retenir button:visible").evaluateAll(b => b.map(e => ({ disabled: e.disabled, presse: e.getAttribute("aria-pressed") })));
        test(etats.length && etats.every(x => !x.disabled && x.presse === "false"), "Retenir disponible " + sel, etats);
        test(!r.requetes.some(q => !q.startsWith("GET ")), "Aucune écriture à la consultation " + sel, r.requetes.filter(q => !q.startsWith("GET ")));
    }
    async function choisir(code, n) {
        if (await L(famille).getAttribute("aria-expanded") !== "true")
            await clavier(famille);
        const option = '[data-gd-source-option="' + code + '"]';
        await visible(option);
        await clavier(option);
        await visible(pastille);
        await visible(selection);
        test(await L(option).getAttribute("aria-pressed") === "true", "Option active " + code);
        test((await L(selection).innerText()).startsWith(String(n) + " "), "Nombre sélection " + code, await L(selection).innerText());
        await clavier(famille);
    }
    // X-333 : la qualité vient de la version publiée, pliée au départ ; sans version, « Non évalué » et la raison, sans pli.
    async function qualite(etat, resume, declaration) {
        const section = L(donnee + " [data-gd-qualite]"), titre = donnee + " [data-gd-qualite] > summary";
        if (!declaration) {
            const texte = await section.innerText();
            test(texte.includes(resume) && !await L(titre).count(), "Qualité " + etat + " : raison lisible, rien à déplier", texte);
            return capture("qualite-" + etat, donnee + " [data-gd-qualite]");
        }
        test(await section.getAttribute("open") === null, "Qualité pliée au départ " + etat);
        const texte = await L(titre).innerText();
        test(texte.includes(resume), "Résumé de la qualité " + etat, texte);
        await capture("qualite-" + etat + "-pliee", donnee + " [data-gd-qualite]");
        await clavier(titre);
        test(await section.getAttribute("open") !== null, "Qualité ouverte au clavier " + etat);
        test((await section.innerText()).includes(declaration), "Déclaration de la source telle quelle", await section.innerText());
        await capture("qualite-" + etat + "-ouverte", donnee + " [data-gd-qualite]");
        await clavier(titre);
    }
    async function retirer() {
        await clavier(pastille);
        await visible(selection);
        await focus(famille, "Retour focus Familles");
        test(!await L(pastille).count() && (await L(selection).innerText()).startsWith("2 "), "Axe Familles vidé");
    }
    // Parcours existant de disponibilité, sans dépendance envers le bloc ajouté.
    async function su4() {
        await visible(dispo);
        test(await L("details[data-gd-source-vue][open]").count() === 0, "Autres vues pliées à l'arrivée");
        test(await L("[data-gd-dispo-total=publie]").innerText() === "1", "Publication SU-4");
        const d = '[data-gd-dispo-domaine="A"]', f = '[data-gd-dispo-famille="A01"]', cellule = '[data-gd-dispo-sous-famille="A01.01"]', detail = '[data-gd-dispo-fiche="A01.01"]';
        await clavier(d + " >summary");
        await clavier(f + " >summary");
        await clavier(cellule);
        await visible(detail);
        test(await L(detail + ' [data-gd-dispo-entree="ref-a"]').getAttribute("data-etat") === "candidat" && await L(detail + ' [data-gd-dispo-entree="ref-b"]').getAttribute("data-etat") === "verifie", "États originaux SU-4");
        await capture("disponibilite", detail);
        const ouvrir = detail + ' [data-gd-dispo-entree="ref-a"] button';
        await clavier(ouvrir);
        await visible('details[data-gd-source-vue="registre"][open]');
        await visible('details[data-gd-source-id="ref-a"][open]');
        test(await L(dispo).isVisible(), "Données toujours affichées en consultant le registre");
        const revenir = page.getByRole("button", { name: lang === "en" ? "Back to results" : "Revenir aux résultats", exact: true });
        test(await revenir.evaluate(e => document.activeElement === e), "Focus retour SU-4");
        await page.keyboard.press("Enter");
        await visible(detail);
        await stable();
        await focus(ouvrir, "Focus restauré au détail SU-4");
        test(await L(d + "[open]").count() === 1 && await L(f + "[open]").count() === 1, "Arbre SU-4 conservé");
        await clavier(detail + " >button");
    }
    try {
        await page.goto(base);
        await page.addStyleTag({ content: asset(".css") });
        await page.addScriptTag({ content: asset(".js") });
        fixtures = await page.evaluate(() => window.fixtures);
        await page.evaluate(() => window.monter());
        await visible(selection);
        await visible(dispo);
        await stable();
        test(await L('[data-gd-source-bloc]').count() === 4, "Quatre blocs");
        test(await L('[role="alert"]').count() === 0, "Lecture initiale cohérente");
        await capture("initial", "[data-gd-source-bloc=source]");
        await su4();
        await choisir("A01.01", 2);
        await visible(ligne);
        await capture("selection", ".gd-qualification");
        test(await L(bloc + " " + ligne + ":visible").count() === (mobile ? 1 : 2), "Premier résultat mobile, deux sur bureau");
        test(await L(fiche).first().innerText() === (lang === "en" ? "Details" : "Fiches"), "FR/EN qualification");
        await retenir(".gd-qualification");
        if (mobile) {
            await clavier(".gd-qualification-suite");
            test(await L(ligne + ":visible").count() === 2, "Dévoilement des résultats");
            await capture("deplie", ".gd-qualification");
        }
        const produitA = ligne + ':has-text("Premier produit témoin") ' + produit;
        const ficheA = ligne + ':has-text("Premier produit témoin") ' + fiche;
        test((await L(produitA).count()) === 1, "Produit sélectionné unique");
        const nb = r.requetes.length;
        await clavier(ficheA);
        await visible(donnee);
        await stable();
        await focus(donnee + " nav button", "Focus entrée donnée");
        test(await L(donnee).getAttribute("data-gd-fiche-donnee") === "A01.01", "Bonne sous-famille");
        test(await L(donnee).getAttribute("aria-label") === (lang === "en" ? "Data details" : "Fiche de donnée"), "FR/EN donnée");
        await retenir(donnee);
        await capture("donnee", donnee);
        await qualite("evaluee", lang === "en" ? "Accuracy and limits declared by the source" : "Précision et limites déclarées par la source",
            "Écart moyen de 4 m (déclaration témoin).");
        await clavier(donnee + " nav button");
        await visible(ficheA);
        await focus(ficheA, "Focus restauré sur Fiches");
        if (mobile)
            test(await L(ligne + ":visible").count() === 2, "Dévoilement conservé au retour");
        await clavier(produitA);
        await visible(fournisseur);
        await stable();
        await focus(fournisseur + " .gd-ff-retour", "Focus entrée fournisseur");
        test(await L(fournisseur).getAttribute("data-gd-source-id") === "ref-a", "Bon fournisseur");
        test(await L(fournisseur).getAttribute("aria-label") === (lang === "en" ? "Supplier and product qualification" : "Qualification du fournisseur et du produit"), "FR/EN fournisseur");
        await retenir(fournisseur);
        await capture("fournisseur", fournisseur);
        await clavier(".gd-ff-retour");
        await visible(produitA);
        await focus(produitA, "Focus restauré sur le produit");
        test(await L(pastille).count() === 1, "Filtre Familles conservé");
        test(r.requetes.length === nb, "Aucune requête lors de la navigation dans les fiches", r.requetes.slice(nb));
        await clavier(ficheA);
        await visible(donnee);
        await clavier('[data-gd-piste="ref-a"] button');
        await visible(fournisseur);
        test(await L(fournisseur).getAttribute("data-gd-source-id") === "ref-a", "Piste vers référence");
        await clavier('[data-gd-sous-famille="A01.01"]');
        await visible(donnee);
        await clavier(donnee + " nav button");
        await visible(ficheA);
        await focus(ficheA, "Focus restauré après deux transitions");
        test(r.requetes.length === nb, "Transitions entre fiches sans appel");
        await retirer();
        await choisir("B01.01", 1);
        test(await L(ligne).count() === 1 && await L(produitA).isVisible(), "Filtre vers un seul résultat");
        await clavier(ficheA);
        await visible(donnee);
        test(await L(donnee).getAttribute("data-gd-fiche-donnee") === "B01.01", "Respect de la sous-famille active du second domaine");
        await qualite("absente", lang === "en" ? "Not evaluated: no published version to view in this territory."
            : "Non évalué : aucune version publiée à consulter sur ce territoire.", null);
        const comptes = await L("[data-gd-dispo-comptes]").innerText();
        test(comptes.startsWith(lang === "en" ? "1 Reference ·" : "1 Référence ·"), "Compte d'une seule référence au singulier", comptes);
        await clavier(donnee + " nav button");
        await visible(ficheA);
        await retirer();
        await choisir("B01.02", 0);
        test(await L(ligne).count() === 0 && (await L(bloc).innerText()).includes(lang === "en" ? "No results for this selection." : "Aucun résultat pour cette sélection."), "Sélection vide explicite");
        await capture("vide", bloc);
        await retirer();
        await visible(dispo);
        test(await L("[data-gd-dispo-total=publie]").innerText() === "1", "Disponibilité rétablie");
        test(await page.evaluate(() => journal.every(([k]) => k === "emprises")), "Aucune action catalogue ou centrage");
        await choisir("A01.01", 2);
        if (mobile)
            await clavier(".gd-qualification-suite");
        await clavier(ficheA);
        await visible(donnee);
        const apercu = donnee + " footer button";
        test(await L(apercu).count() === 1, "Seule version consultable");
        await clavier(apercu);
        await visible('[data-gd-couche-publiee="c-test"][open]');
        test(r.requetes.filter(x => x.includes("catalogue")).join() === "GET catalogue?version=v-test", "Catalogue ciblé uniquement sur action");
        const retour = page.getByRole("button", { name: lang === "en" ? "Back to results" : "Revenir aux résultats", exact: true });
        test(await retour.evaluate(e => e === document.activeElement), "Retour depuis aperçu ciblé");
        await page.keyboard.press("Enter");
        await visible(donnee);
        await stable();
        await focus(apercu, "Focus aperçu restauré");
        await clavier(donnee + " nav button");
        await visible(ficheA);
        await focus(ficheA, "Focus du résultat après aperçu");
        // Conserver la révision du registre et décaler celle des regroupements des projections seulement.
        await page.reload();
        await page.addStyleTag({ content: asset(".css") });
        await page.addScriptTag({ content: asset(".js") });
        fixtures["registre/projections"].regroupements = { ...fixtures["registre/projections"].regroupements, revision: "ancien" };
        await page.evaluate(() => window.monter());
        await visible(selection);
        await visible(dispo);
        const erreur = bloc + ' [role="alert"] button';
        await visible(erreur);
        await stable();
        test(!await L(ligne).count(), "Révision des projections divergente écartée");
        await capture("revision", bloc);
        fixtures["registre/projections"].regroupements.revision = "r1";
        await L(erreur).click();
        await visible(selection);
        await visible(ligne);
        await stable();
        test(!await L(erreur).count(), "Réessai avec révision cohérente");
        test(r.requetes.every(req => req.startsWith("GET ") && !/acquisitions|diagnostic/.test(req)), "Aucune acquisition, diagnostic, écriture");
    }
    catch (e) {
        r.erreurs.push(["Interruption", String(e.stack)]);
        r.ecran = await panel.innerText({ timeout: 500 }).catch(() => "");
    }
    finally {
        await context.close();
    }
    console.log(cas, r.tests.length, "contrôles", r.erreurs.length, "erreurs");
    for (const [libelle, detail] of new Map(r.erreurs))
        console.error(libelle, detail);
}
try {
    for (const lang of ["fr", "en"])
        for (const mobile of [false, true])
            await run(lang, mobile);
}
finally {
    await browser.close();
    writeFileSync(join(sortie, "rapport.json"), JSON.stringify(report, null, 2));
}
if (report.scenarios.some(s => s.erreurs.length))
    process.exitCode = 1;
