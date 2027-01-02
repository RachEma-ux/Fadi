import { ouvrirVueSource } from "./lib-geodata-source-vues.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

/** Recette navigateur sur espace jetable. Seuls les deux diagnostics de jeu sont simulés. */
export async function verifierRefusSource(page, base, sortie) {
  const urlCatalogue = new URL("/geodata/api/fournisseurs", base);
  const routesCatalogue = (url) => url.pathname === urlCatalogue.pathname && url.origin === urlCatalogue.origin;
  const lire = async () => {
    const reponse = await page.request.get(urlCatalogue.href);
    assert.equal(reponse.status(), 200);
    const catalogue = await reponse.json();
    assert.equal(catalogue.modifiable, true, "Le compte de recette doit pouvoir modifier ses préférences.");
    return catalogue.categories.flatMap((c) => c.fournisseurs).find((f) => f.id === "opentopography");
  };

  const initial = await lire();
  assert.ok(initial?.types.length, "Fournisseur de recette importé avec au moins un type.");
  const type = initial.types[0];
  const typesInitiaux = initial.types.filter((t) => t.selectionne).map((t) => t.id);
  const motifs = ["Droit de téléchargement absent", "Couverture non vérifiée pour le territoire sélectionné"];
  const jeux = motifs.map((motif, index) => ({
    source: "source-synthetique-l8", type: "fiche-qualifiee", fiche: `fiche-synthetique-l8-${index + 1}`, motifs: [motif],
  }));
  const urlPreference = `${urlCatalogue.href}/${initial.id}/preference`;
  let revision = initial.revision;
  const acquisitions = [];
  const observer = (r) => {
    if (r.method() !== "GET" && new URL(r.url()).pathname.startsWith("/geodata/api/acquisitions")) acquisitions.push(r.method());
  };
  const fournirJeux = async (route) => {
    const reponse = await route.fetch();
    if (!reponse.ok()) return route.fulfill({ response: reponse });
    const catalogue = await reponse.json();
    const f = catalogue.categories.flatMap((c) => c.fournisseurs).find((x) => x.id === initial.id);
    f.types.find((t) => t.id === type.id).jeux = jeux;
    await route.fulfill({ response: reponse, json: catalogue });
  };
  const fournisseur = page.locator("fieldset.gd-source-fournisseur").filter({ has: page.locator("legend").filter({ hasText: initial.libelle }) });
  const caseFournisseur = fournisseur.locator("label").filter({ hasText: "Fournisseur actif" }).locator("input");
  const caseType = fournisseur.locator("label").filter({ hasText: type.libelle }).locator("input");
  // Deux états observables précèdent chaque appui sur Espace (E-16).
  // 1. Le pays courant est lu en asynchrone (GET /territoires) ; tant qu'il n'est pas posé, la zone change et SourcePanel
  //    remonte FournisseursSource (clé = zone) : un appui reçu par la case de l'ancien montage est perdu. On attend donc le
  //    GET du catalogue émis pour la zone définitive (paramètre pays présent dès que la base connaît un pays).
  // 2. Le panneau désactive le fieldset du fournisseur tant qu'un réglage s'enregistre (enCours) : la réponse PUT arrive
  //    avant le rendu qui le réactive. On attend la case active avant la touche, puis cochée et réactivée après la réponse.
  //    La case est relue à chaque essai (locator), jamais par une poignée qui pourrait viser un montage remplacé.
  const attendreCase = async (caseACocher, cochee) => {
    const limite = Date.now() + 30_000;
    for (;;) {
      const etat = await caseACocher.evaluate((el) => ({ active: !el.matches(":disabled"), cochee: el.checked })).catch(() => null);
      if (etat?.active && (cochee === null || etat.cochee === cochee)) return;
      if (Date.now() > limite) throw new Error(`Case « ${cochee === null ? "active" : "cochée et active"} » non observée : ${JSON.stringify(etat)}`);
      await page.waitForTimeout(100);
    }
  };
  let putsEmis = 0;
  const compterPut = (r) => { if (r.url() === urlPreference && r.method() === "PUT") putsEmis += 1; };
  const cocher = async (caseACocher) => {
    if (await caseACocher.isChecked()) return;
    await attendreCase(caseACocher, null);
    const avant = putsEmis;
    const [reponse] = await Promise.all([
      page.waitForResponse((r) => r.url() === urlPreference && r.request().method() === "PUT").catch((e) => {
        throw new Error(`${putsEmis > avant ? "Requête PUT émise, réponse non reçue" : "Aucune requête PUT émise après Espace"} : ${e.message}`);
      }),
      caseACocher.press("Space"),
    ]);
    assert.equal(reponse.status(), 200);
    revision = (await reponse.json()).preference.revision;
    await attendreCase(caseACocher, true);
  };
  const charger = async (action) => {
    const territoires = page.waitForResponse((r) => new URL(r.url()).pathname === "/geodata/api/territoires" && r.request().method() === "GET");
    await action();
    const reponse = await territoires;
    paysConnus = reponse.ok() ? ((await reponse.json()).pays ?? []).length > 0 : false;
  };
  let paysConnus = false;
  const ouvrir = async () => {
    const catalogue = page.waitForResponse((r) => {
      const url = new URL(r.url());
      return routesCatalogue(url) && r.request().method() === "GET" && (!paysConnus || !!url.searchParams.get("pays"));
    });
    await ouvrirVueSource(page, "fournisseurs");
    assert.equal((await catalogue).status(), 200);
  };

  await page.route(routesCatalogue, fournirJeux);
  page.on("request", observer);
  page.on("request", compterPut);
  try {
    await charger(() => page.goto(new URL("/geodata/source", base).href));
    await ouvrir();
    await cocher(caseFournisseur);
    await cocher(caseType);
    await charger(() => page.reload());
    await ouvrir();
    assert.ok(await caseFournisseur.isChecked());
    assert.ok(await caseType.isChecked());
    for (const jeu of jeux) {
      const ligne = fournisseur.locator(".gd-source-types-fournisseur > div > div").filter({ hasText: jeu.fiche });
      await ligne.waitFor();
      assert.equal(await ligne.locator("strong").innerText(), "Inutilisable");
      assert.deepEqual(await ligne.locator("li").allTextContents(), jeu.motifs);
    }
    await fournisseur.screenshot({ path: join(sortie, "source-fournisseur-refus-synthetiques.png") });
    assert.deepEqual(acquisitions, [], "Aucune écriture d’acquisition durant la consultation des deux refus.");
  } finally {
    page.off("request", observer);
    page.off("request", compterPut);
    await page.unroute(routesCatalogue, fournirJeux);
    if (revision !== initial.revision) {
      const retour = await page.request.put(urlPreference, { headers: { Origin: new URL(base).origin },
        data: { actif: initial.actif, types: typesInitiaux, revision } });
      assert.equal(retour.status(), 200, "Restauration de la révision écrite par la recette.");
      const confirme = await lire();
      assert.equal(confirme.actif, initial.actif);
      assert.deepEqual(confirme.types.filter((t) => t.selectionne).map((t) => t.id), typesInitiaux);
    }
  }
}

/** Source et fiche du parcours : droits tous autorisés, données livrées avec le dépôt (aucune requête vers l'extérieur). */
const PARCOURS = { source: "GL-OSM", fiche: "osm-mar-marinas", octets: 100_000, requetes: 1 };
const MOTIF_ACTIVATION = "Recette du parcours d'un plan";
const MOTIFS_SANS_ACTIVATION = [
  "Source non activée pour l'exploitation", "Aucune version de données qualifiée",
  "Couverture effective non vérifiée", "Qualité non évaluée",
];

/** Relevé d'une page bloquée : chaque lecture est bornée à 5 s, pour qu'une page qui ne répond plus ne bloque pas le relevé. */
async function releverBlocage(page, sortie, nom) {
  const borne = (promesse) => Promise.race([promesse, new Promise((fin) => setTimeout(() => fin("sans réponse en 5 s"), 5000))]);
  const contextes = page.context().browser()?.contexts() ?? [page.context()];
  const pages = [];
  for (const [c, contexte] of contextes.entries()) {
    for (const autre of contexte.pages()) {
      pages.push({
        contexte: c, courante: autre === page, url: new URL(autre.url()).pathname,
        cartes: await borne(autre.evaluate(() => document.querySelectorAll(".maplibregl-canvas, canvas.maplibregl-canvas").length).catch((r) => r.message)),
      });
    }
  }
  const images = await borne(page.evaluate(() => new Promise((fin) => {
    const t = [];
    const pas = (h) => { t.push(h); if (t.length < 11) requestAnimationFrame(pas); else fin(t.slice(1).map((v, i) => Math.round(v - t[i]))); };
    requestAnimationFrame(pas);
  })).catch((r) => r.message));
  const capture = await borne(page.screenshot({ path: join(sortie, `${nom}.png`), timeout: 5000 }).then(() => `${nom}.png`).catch((r) => r.message));
  return { contextes: contextes.length, pages, msEntreImages: images, capture };
}

/**
 * Parcours complet d'un plan d'acquisition, sans rien simuler : refus motivé avant activation, activation, brouillon
 * admissible, autorisation, lancement, exécution par le travailleur, puis annulation d'un second plan et refus après
 * révocation. Deux comptes distincts : `preparation` (gestionnaire de données) et `autorisation` (responsable de
 * publication). `travailler` lance le travailleur d'acquisition et rend sa sortie. Les plans restés ouverts et
 * l'activation sont retirés à la fin, même après un échec : la recette se rejoue sur la même base.
 */
export async function verifierParcoursPlan({ preparation, autorisation, base, sortie, travailler }) {
  const { source, fiche } = PARCOURS;
  const entetes = { Origin: new URL(base).origin };
  const urlActivation = new URL(`/geodata/api/registre-sources/${source}/activation`, base).href;
  const urlPlans = new URL("/geodata/api/acquisitions", base).href;
  const actions = (carte) => carte.locator("[data-gd-plan-action]").evaluateAll((l) => l.map((b) => b.dataset.gdPlanAction));
  const lirePlan = async (page, id) => {
    const r = await page.request.get(`${urlPlans}/${id}`);
    assert.equal(r.status(), 200);
    return r.json();
  };
  /** Ouvre la source dans le registre, puis ses plans relus en base. Passer par une autre vue referme la source sans recharger la carte. */
  const ouvrirPlans = async (page) => {
    // Diagnostic seulement (nuits des 30.12, 31.12 et 1.1 : clic bloqué 30 s après « scrolling into view ») : au blocage,
    // capture, contextes, pages et cartes ouvertes, et temps entre deux images ; l'erreur d'origine est relancée.
    const mode = (nom) => page.locator(`[data-gd-source-panel] [data-gd-source-mode=${nom}]`).click().catch(async (e) => {
      const releve = await releverBlocage(page, sortie, `source-plan-blocage-${nom}`).catch((r) => ({ releve: `impossible : ${r.message}` }));
      throw new Error(`${e.message}\n· relevé au blocage ${JSON.stringify(releve)}`, { cause: e });
    });
    if (new URL(page.url()).pathname === "/geodata/source") {
      await mode("fournisseurs");
      await page.locator(`[data-gd-source-id="${source}"]`).waitFor({ state: "detached" });
    } else await page.goto(new URL("/geodata/source", base).href);
    await mode("registre");
    const carte = page.locator(`[data-gd-source-id="${source}"]`);
    await carte.locator("summary").click();
    await carte.locator("[data-gd-plan-preparer]").click();
    const plans = carte.locator("[data-gd-plans]");
    await plans.getByText("La décision est prise par le serveur").waitFor();
    return plans;
  };
  const preparer = async (plans) => {
    await plans.locator("[data-gd-plan-formulaire] label").filter({ hasText: /^Fiche approuvée/ }).locator("select").selectOption("fiche-qualifiee");
    await plans.locator("[data-gd-plan-fiche]").fill(fiche);
    await plans.locator("[data-gd-plan-modalite]").selectOption("permanent");
    // « Donnée privée » est proposée d'abord (G1-015) : ces données vont au stockage commun, la portée se choisit.
    await plans.locator("[data-gd-plan-portee]").selectOption("commune");
    await plans.locator("[data-gd-plan-octets]").fill(String(PARCOURS.octets));
    await plans.locator("[data-gd-plan-requetes]").fill(String(PARCOURS.requetes));
    const [reponse] = await Promise.all([
      preparation.waitForResponse((r) => r.url() === urlPlans && r.request().method() === "POST"),
      plans.locator("[data-gd-plan-creer]").click(),
    ]);
    assert.equal(reponse.status(), 201);
    const { plan } = await reponse.json();
    crees.push(plan.id);
    return plan.id;
  };
  const enEtat = async (plans, id, etat) => {
    const carte = plans.locator(`[data-gd-plan="${id}"][data-gd-plan-etat="${etat}"]`);
    await carte.waitFor();
    return carte;
  };
  // Dessins du globe, comptés dans la page : une image toutes les deux secondes suffit à dire qu'il tourne encore.
  await preparation.addInitScript(() => {
    window.__dessinsGlobe = 0;
    for (const nom of ["drawElements", "drawArrays"]) {
      const dessiner = WebGL2RenderingContext.prototype[nom];
      WebGL2RenderingContext.prototype[nom] = function (...args) { window.__dessinsGlobe++; return dessiner.apply(this, args); };
    }
  });
  /** Attend que le globe tourne, ou qu'il reste immobile pendant plus de deux pas de sa rotation (un pas par seconde). */
  const attendreGlobe = async (tourne) => {
    const limite = Date.now() + 30_000;
    let avant = await preparation.evaluate(() => window.__dessinsGlobe);
    while (Date.now() < limite) {
      await preparation.waitForTimeout(2_500);
      const apres = await preparation.evaluate(() => window.__dessinsGlobe);
      if ((apres > avant) === tourne) return;
      avant = apres;
    }
    assert.fail(tourne ? "Le globe ne tourne plus après un appui hors de Source." : "Le globe tourne pendant que la personne travaille dans Source.");
  };
  const agir = (carte, action) => carte.locator(`[data-gd-plan-action="${action}"]`).click();
  const activer = () => autorisation.request.post(urlActivation, { headers: entetes, data: {
    cible: { type: "fiche-qualifiee", fiche }, motif: MOTIF_ACTIVATION,
    couverturePreuve: "Couverture décrite par la fiche approuvée", qualitePreuve: "Qualité décrite par la fiche approuvée",
  } });
  const revoquer = () => autorisation.request.delete(urlActivation, { headers: entetes, data: { motif: "Fin de la recette du parcours d'un plan" } });

  const crees = [];
  let activee = false;
  // Une recette interrompue (délai dépassé) a pu laisser sa propre activation ; celle de quelqu'un d'autre n'est pas touchée.
  const { activation: restante } = await (await autorisation.request.get(urlActivation)).json();
  if (restante?.motif === MOTIF_ACTIVATION) assert.equal((await revoquer()).status(), 200);
  else assert.equal(restante, null, "La source du parcours est déjà activée par une autre décision.");
  try {
    // 1. Source non activée : le plan est refusé, motifs en clair, aucune suite offerte que réévaluer ou annuler.
    let plans = await ouvrirPlans(preparation);
    const refuse = await preparer(plans);
    let carte = await enEtat(plans, refuse, "refuse");
    assert.deepEqual((await carte.locator("li").allTextContents()).sort(), [...MOTIFS_SANS_ACTIVATION].sort());
    assert.deepEqual(await actions(carte), ["evaluer", "annuler"]);
    await carte.screenshot({ path: join(sortie, "source-plan-refuse.png") });
    // Le bouton « Préparer le plan » a perdu le focus en se désactivant : le globe reste immobile tant que la personne
    // n'appuie pas ailleurs, puis de nouveau dès qu'elle revient au panneau.
    await attendreGlobe(false);
    await preparation.locator("h1").first().click();
    await attendreGlobe(true);
    await plans.getByRole("heading", { name: "Plans d’acquisition" }).click();
    await attendreGlobe(false);

    // 2. L'activation appartient au responsable de publication ; le plan refusé se réévalue ensuite sur la base.
    const interdite = await preparation.request.post(urlActivation, { headers: entetes, data: {} });
    assert.equal(interdite.status(), 403, "Le compte qui prépare n'active pas une source.");
    const activation = await activer();
    assert.equal(activation.status(), 201, await activation.text());
    activee = true;
    await agir(carte, "evaluer");
    carte = await enEtat(plans, refuse, "brouillon");
    assert.equal(await carte.locator("li").count(), 0);
    await carte.getByText("Plan admissible : il attend l’autorisation d’un responsable de publication.").waitFor();
    assert.deepEqual(await actions(carte), ["evaluer", "annuler"], "Préparer ne permet pas d'autoriser.");

    // 3. Le responsable autorise sans pouvoir préparer ni lancer.
    const plansResponsable = await ouvrirPlans(autorisation);
    assert.equal(await plansResponsable.locator("[data-gd-plan-formulaire]").count(), 0);
    await plansResponsable.getByText("Préparer un plan est réservé au rôle GeoData « gestionnaire de données ».").waitFor();
    await agir(await enEtat(plansResponsable, refuse, "brouillon"), "autoriser");
    assert.deepEqual(await actions(await enEtat(plansResponsable, refuse, "autorise")), ["annuler"]);

    // 4. Le lancement confie l'exécution au travailleur : le serveur web n'exécute rien lui-même.
    plans = await ouvrirPlans(preparation);
    await agir(await enEtat(plans, refuse, "autorise"), "lancer");
    carte = await enEtat(plans, refuse, "en-cours");
    await carte.getByText("Exécution confiée au travailleur d’acquisition.").waitFor();
    assert.deepEqual((await lirePlan(preparation, refuse)).executions.map((e) => e.etat), ["en-attente"]);
    const journal = travailler();
    assert.match(journal, /terminee/);
    plans = await ouvrirPlans(preparation);
    carte = await enEtat(plans, refuse, "termine");
    assert.deepEqual(await actions(carte), []);
    await carte.screenshot({ path: join(sortie, "source-plan-termine.png") });
    const fini = await lirePlan(preparation, refuse);
    assert.equal(fini.executions.length, 1);
    assert.equal(fini.executions[0].etat, "terminee");
    assert.ok(fini.executions[0].ressource, "L'exécution nomme la version préparée.");
    assert.equal(fini.executions[0].requetes, 0, "Fiche livrée : aucune requête extérieure.");

    // 5. Un second plan s'annule avant la prise par le travailleur : son exécution aussi.
    const annule = await preparer(plans);
    await enEtat(plans, annule, "brouillon");
    const plansAnnule = await ouvrirPlans(autorisation);
    await agir(await enEtat(plansAnnule, annule, "brouillon"), "autoriser");
    await enEtat(plansAnnule, annule, "autorise");
    plans = await ouvrirPlans(preparation);
    await agir(await enEtat(plans, annule, "autorise"), "lancer");
    await agir(await enEtat(plans, annule, "en-cours"), "annuler");
    assert.deepEqual(await actions(await enEtat(plans, annule, "annule")), []);
    assert.deepEqual((await lirePlan(preparation, annule)).executions.map((e) => e.etat), ["annulee"]);

    // 6. Activation révoquée : un plan déjà admissible est refusé à sa prochaine action.
    const perdu = await preparer(plans);
    await enEtat(plans, perdu, "brouillon");
    const plansPerdu = await ouvrirPlans(autorisation);
    const revocation = await revoquer();
    assert.equal(revocation.status(), 200);
    activee = false;
    await agir(await enEtat(plansPerdu, perdu, "brouillon"), "autoriser");
    carte = await enEtat(plansPerdu, perdu, "refuse");
    assert.ok((await carte.locator("li").allTextContents()).includes(MOTIFS_SANS_ACTIVATION[0]));
  } finally {
    for (const id of crees) {
      const { plan } = await lirePlan(preparation, id);
      if (!["termine", "annule"].includes(plan.etat)) await preparation.request.post(`${urlPlans}/${id}/annuler`, { headers: entetes, data: {} });
    }
    if (activee) await revoquer();
  }
}
