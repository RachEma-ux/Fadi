// Recette ECO-L01 à ECO-L06 (Studio 06, onglets Cadrer, Données, Analyser et Comparer) sur l'interface construite, avec un serveur
// d'études simulé (sources et droits relus par le serveur, comme la route réelle).
// La preuve du serveur réel est dans apps/api/src/routes/analyse-economique-etudes.test.ts (DB-3).
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { ouvrirSectionsStudio06 } from "./lib-studio06-sections.mjs";

const base = new URL(process.env.BASE_URL ?? "http://localhost:3001");
const url = "/studio/analyse-economique";
const captures = process.env.STUDIO06_CAPTURES;
const L = {
  fr: {
    session: "Session temporaire : rien n’est enregistré", enregistree: (n) => `Étude enregistrée, révision ${n}`,
    echec: "Enregistrement impossible. Votre saisie est gardée.", remplacer: "Garder ma saisie", conflitSansLecture: "Une révision plus récente existe.",
    cadrer: "Cadrer", analyser: "Analyser", enregistrer: "Enregistrer l’étude", revision: "Enregistrer une révision", nouvelle: "Nouvelle étude",
    question: "Question étudiée", perimetre: "Périmètre de l’étude", devise: "Devise (code à trois lettres)", date: "Date de référence",
    taxes: "Traitement des taxes", montants: "Montants", aucune: "Aucune étude enregistrée pour ce compte.", ouvrir: "Ouvrir",
    motifCadre: "Renseignez la question et le périmètre pour enregistrer l’étude.", complet: "Toutes les conventions requises sont déclarées.",
    manquantes: "Conventions non déclarées :", conflit: "Une révision plus récente a été enregistrée entre-temps ; la vôtre ne l’est pas. Choisissez la version à garder.", reprendre: "Reprendre l’autre version",
    revisionN: (n) => `Révision ${n}`, dateSaisie: "20.12.2026", formatDate: "JJ.MM.AAAA",
    donnees: "Données", aucuneSource: "Aucune source retenue pour cette étude.", nonEvaluee: "Non évaluée", utiliser: "Utiliser dans l’étude",
    dejaUtilisee: "Déjà utilisée", retirer: "Retirer", retiree: "Non consultable : version retirée", lienGeo: "Retenir des données dans GeoData",
    indisponible: "Source devenue indisponible : version retirée. Retirez-la pour enregistrer une révision.",
    refus: "Enregistrement refusé : une source n’est pas disponible. Retirez-la pour enregistrer une révision.",
    stockage: "Stockage : autorisé", exportRefuse: "Export : refusé",
    ajouterScenario: "Ajouter un scénario", nomScenario: "Nom du scénario", scenarioA: "A", ajouterPoste: "Ajouter un poste",
    libelle: "Libellé", categorie: "Catégorie", mode: "Mode de valorisation", forfait: "Forfait", quantite: "Quantité", prix: "Prix unitaire",
    montant: "Montant", etat: "État", valeur: "Valeur", unite: "Unité", justification: "Justification", motif: "Motif", appliquer: "Appliquer au poste",
    origineRessaisie: "Quantité ressaisie × prix déclaré", partiel: "Total partiel : 1 poste valorisé sur 2. Non évalué : « Honoraires » (Montant manquant : devis non reçu).",
    revisionScenario: (n) => `Révision du scénario : ${n}`, refusMetre: "Ce document lie un poste à un métré de la Planche : ce raccordement n’est pas encore ouvert. Ressaisissez la quantité pour enregistrer une révision.",
    nonEvalueeF: "Non évaluée", motifManquant: "Montant manquant : devis non reçu", motifJustif: "Quantité : justifiez l’hypothèse.",
    comparer: "Comparer", unSeul: "Il faut au moins deux scénarios pour comparer. Ajoutez-en un dans l’onglet Analyser.",
    plusUn: "+1 poste valorisé", origineQ: "Quantité : de 1 200 à 1 080 m2", deuxCotes: "Montant manquant des deux côtés",
    seul: "Poste présent dans le scénario comparé seulement", hypothese: "Hypothèse", basse: "Borne basse", haute: "Borne haute",
    justifPlage: "Justification de la plage", plageServeur: "Bloquant : plage refusée à l’enregistrement · 1 plage", horsBornes: "La valeur actuelle (2\u202f000) doit être comprise entre les bornes.",
    plage: /de 2.160.000 à 2.640.000 XTS/, ecartTotal: /-90.000 XTS/, note: "Plage exploratoire déclarée par l’utilisateur, pas une probabilité.",
    justifTransformation: "Justification de la transformation", refusPeriodes: "Agrégation refusée : les indicateurs ne portent pas sur la même période.",
    pasPrevision: "Demande potentielle (scénario), pas une prévision de ventes",
    sansTaux: "Étape « Choix d’un logement neuf » sans taux : la chaîne s’arrête, la demande reste non évaluée.",
  },
  en: {
    session: "Temporary session: nothing is saved", enregistree: (n) => `Saved study, revision ${n}`,
    echec: "Saving not possible. Your input is kept.", remplacer: "Keep my input", conflitSansLecture: "A newer revision exists",
    cadrer: "Scope", analyser: "Analyse", enregistrer: "Save study", revision: "Save a revision", nouvelle: "New study",
    question: "Question studied", perimetre: "Study scope", devise: "Currency (three-letter code)", date: "Reference date",
    taxes: "Tax treatment", montants: "Amounts", aucune: "No saved study for this account.", ouvrir: "Open",
    motifCadre: "Enter the question and the scope to save the study.", complet: "All required conventions are declared.",
    manquantes: "Undeclared conventions:", conflit: "A newer revision was saved in the meantime; yours was not. Choose which version to keep.", reprendre: "Take the other version",
    revisionN: (n) => `Revision ${n}`, dateSaisie: "20/12/2026", formatDate: "DD/MM/YYYY",
    donnees: "Data", aucuneSource: "No source selected for this study.", nonEvaluee: "Not evaluated", utiliser: "Use in study",
    dejaUtilisee: "Already used", retirer: "Remove", retiree: "Not viewable: version withdrawn", lienGeo: "Select data in GeoData",
    indisponible: "Source no longer available: version withdrawn. Remove it to save a revision.",
    refus: "Save refused: a source is not available. Remove it to save a revision.",
    stockage: "Storage: authorised", exportRefuse: "Export: refused",
    ajouterScenario: "Add a scenario", nomScenario: "Scenario name", scenarioA: "A", ajouterPoste: "Add an item",
    libelle: "Label", categorie: "Category", mode: "Valuation mode", forfait: "Lump sum", quantite: "Quantity", prix: "Unit price",
    montant: "Amount", etat: "Status", valeur: "Value", unite: "Unit", justification: "Justification", motif: "Reason", appliquer: "Apply to item",
    origineRessaisie: "Re-entered quantity × declared price", partiel: "Partial total: 1 valued item out of 2. Not evaluated: “Honoraires” (Amount missing: devis non reçu).",
    revisionScenario: (n) => `Scenario revision: ${n}`, refusMetre: "This document links an item to a Planche take-off: this connection is not open yet. Re-enter the quantity to save a revision.",
    nonEvalueeF: "Not evaluated", motifManquant: "Amount missing: devis non reçu", motifJustif: "Quantity: justify the assumption.",
    comparer: "Compare", unSeul: "At least two scenarios are needed to compare. Add one in the Analyse tab.",
    plusUn: "+1 valued item", origineQ: "Quantity: from 1,200 to 1,080 m2", deuxCotes: "Amount missing on both sides",
    seul: "Item present in the compared scenario only", hypothese: "Assumption", basse: "Lower bound", haute: "Upper bound",
    justifPlage: "Justification of the range", plageServeur: "Blocking: range refused on saving · 1 range", horsBornes: "The current value (2,000) must lie between the bounds.",
    plage: /from 2,160,000 to 2,640,000 XTS/, ecartTotal: /-90,000 XTS/, note: "Exploratory range declared by the user, not a probability.",
    justifTransformation: "Justification of the transformation", refusPeriodes: "Aggregation refused: the indicators do not cover the same period.",
    pasPrevision: "Potential demand (scenario), not a sales forecast",
    sansTaux: "Step “Choix d’un logement neuf” without a rate: the chain stops, demand stays not evaluated.",
  },
};

async function capturer(page, nom) {
  if (!captures) return;
  await mkdir(captures, { recursive: true });
  // Le focus posé sur le titre à l'ouverture n'apparaît pas sur la capture (visa ECO-L02).
  await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
  await page.screenshot({ path: join(captures, `${nom}.png`), fullPage: true });
}

// Données retenues de recette : libellés fictifs, aucune licence ni période réelle.
const DROITS = { consultation: "autorise", stockage: "autorise", calcul: "autorise", export: "refuse" };
const RETENUES = [
  { cle: "k-a", titre: "Source de recette A", fournisseur: "Producteur de recette", version: "Édition de recette 1", periode: "Période de recette",
    licence: "Licence de recette", attribution: "Attribution de recette", droits: DROITS, etat: "consultable", motif: null, source: { id: "v-a", revision: "e-a" } },
  { cle: "k-b", titre: "Source de recette B", fournisseur: "Producteur de recette", version: "Édition de recette 2", periode: "Période de recette",
    licence: "Licence de recette", attribution: "Attribution de recette", droits: DROITS, etat: "consultable", motif: null, source: { id: "v-b", revision: "e-b" } },
  { cle: "k-c", titre: "Source de recette C", fournisseur: "Producteur de recette", version: "Édition de recette 1", periode: "Période de recette",
    licence: null, attribution: null, droits: null, etat: "indisponible", motif: "version_retiree", source: null },
];
/** État relu d'une source, comme lireSourcesEtude : une version retirée reste listée avec son motif. */
function sourceLue(etat, s) {
  const r = RETENUES.find((x) => x.source?.id === s.id);
  const retiree = etat.retirees.has(s.id);
  return { id: s.id, revision: s.revision, titre: r?.titre ?? null, fournisseur: r?.fournisseur ?? null, version: r?.version ?? null,
    periode: r?.periode ?? null, licence: r?.licence ?? null, attribution: r?.attribution ?? null, droits: r?.droits ?? null,
    disponible: !retiree, motif: retiree ? "version_retiree" : null, usage: null };
}

/** Serveur d'études en mémoire, propre au contexte : création, révision, lecture, conflit, sources. */
async function intercepter(context, appels, etat) {
  await context.route("**/*", async (route) => {
    const requete = route.request();
    const u = new URL(requete.url());
    if (u.origin !== base.origin) return route.abort();
    const { pathname } = u;
    const methode = requete.method();
    if (methode === "GET" && ((requete.isNavigationRequest() && /^\/studio(?:\/|$)/.test(pathname)) ||
      (/^(?:script|stylesheet|font|image|media|manifest)$/.test(requete.resourceType()) &&
        (/^\/(?:assets|polices|images|icons)\//.test(pathname) || /^\/[^/]+\.(?:ico|svg|png|webmanifest)$/.test(pathname))))) {
      return route.continue();
    }
    appels.push({ methode, pathname, creationId: methode === "POST" ? requete.postDataJSON()?.creationId : undefined });
    const json = (valeur, status = 200) => route.fulfill({ status, json: valeur });
    if (pathname === "/auth/me") return json({ id: "compte-recette-eco-l01", email: "studio@example.invalid", displayName: "Studio", emailVerified: true });
    if (pathname === "/notifications") return json({ seenAt: null, items: [] });
    if (pathname === "/notifications/invitations") return json({ invitations: [], emailVerified: true });
    if (pathname === "/health") return json({ ok: true });
    if (pathname === "/studio06/api/etudes/donnees-retenues" && methode === "GET") {
      return json({ donnees: RETENUES.map((r) => (r.source && etat.retirees.has(r.source.id) ? { ...r, etat: "indisponible", motif: "version_retiree", source: null } : r)) });
    }
    if (pathname === "/studio06/api/etudes" && methode === "GET") {
      return json({ etudes: etat.etudes.map((e) => ({ id: e.id, revision: e.versions.length, question: e.versions.at(-1).etude.question, enregistre_le: e.versions.at(-1).le })) });
    }
    if (pathname === "/studio06/api/etudes" && methode === "POST") {
      const corps = requete.postDataJSON();
      // Comme le serveur : une création rejouée rend la même réponse si le document est identique ; sinon le conflit
      // rend l'étude déjà créée et sa révision actuelle, sans en créer une seconde.
      const deja = etat.creations.get(corps.creationId);
      if (deja) {
        const cree = etat.etudes.find((x) => x.id === deja.id);
        if (JSON.stringify(corps.etude) === deja.document) return json({ id: deja.id, revision: 1 });
        return json({ error: "revision_conflict", message: "Cette création a déjà été utilisée.", id: deja.id, revision: cree.versions.length }, 409);
      }
      const e = { id: String(etat.etudes.length + 1), versions: [{ etude: { ...corps.etude, responsable: "compte-recette-eco-l01" }, le: "2026-12-20T21:30:00Z" }] };
      etat.etudes.push(e);
      etat.ecrits.push(corps.etude);
      etat.creations.set(corps.creationId, { id: e.id, document: JSON.stringify(corps.etude) });
      // Réponse perdue après la création : l'étude existe, l'écran ne le sait pas.
      if (etat.perdreCreation) { etat.perdreCreation = false; return route.abort("connectionreset"); }
      return json({ id: e.id, revision: 1 }, 201);
    }
    const m = /^\/studio06\/api\/etudes\/(\d+)$/.exec(pathname);
    const e = m && etat.etudes.find((x) => x.id === m[1]);
    if (e && methode === "GET") {
      if (etat.couperLecture) { etat.couperLecture = false; return route.abort("connectionreset"); }
      return json({ id: e.id, revision: e.versions.length, tete: e.versions.length, enregistreLe: e.versions.at(-1).le, etude: e.versions.at(-1).etude,
        revisions: e.versions.map((v, i) => ({ revision: i + 1, enregistre_le: v.le })).reverse(),
        sources: e.versions.at(-1).etude.sources.map((s) => sourceLue(etat, s)) });
    }
    if (e && methode === "PUT") {
      const corps = requete.postDataJSON();
      if (corps.expectedRevision !== e.versions.length || etat.conflit) return json({ error: "revision_conflict", message: "La révision attendue ne correspond plus.", revision: e.versions.length }, 409);
      // Plage refusée par le serveur seul (contrôle de recette) : aucun motif local, le refus vient de la réponse.
      if (etat.refuserPlage) {
        etat.refuserPlage = false;
        return json({ error: "sensitivity_refused", message: "Une plage de sensibilité est refusée.", refus: [{ index: 0 }] }, 422);
      }
      const refusees = corps.etude.sources.filter((s) => etat.retirees.has(s.id));
      if (refusees.length) {
        return json({ error: "source_reference_unavailable", message: "Une source de l’étude n’est pas disponible pour l’enregistrement.",
          sources: refusees.map((s) => ({ id: s.id, motif: "version_retiree", usage: null })) }, 422);
      }
      e.versions.push({ etude: { ...corps.etude, responsable: "compte-recette-eco-l01" }, le: "2026-12-20T21:41:00Z" });
      etat.ecrits.push(corps.etude);
      return json({ id: e.id, revision: e.versions.length });
    }
    return json({ error: "not_found" }, 404);
  });
}

async function verifier(page, appels, etat, langue) {
  const T = L[langue];
  await page.goto(new URL(url, base).href);
  await page.getByText(T.session, { exact: true }).waitFor();
  const cadrer = page.getByRole("tab", { name: T.cadrer, exact: true });
  const panneau = page.locator("#studio-economie-panneau-cadrer");
  assert.equal(await cadrer.getAttribute("aria-selected"), "true");
  await page.getByText(T.aucune, { exact: true }).waitFor();
  const avis = page.locator("[data-studio-cadre-avis]");
  assert.equal(await avis.getAttribute("data-etat"), "manquantes");
  assert.match(await avis.innerText(), new RegExp(T.manquantes.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  await capturer(page, `eco-l01-cadrer-nouvelle-${langue}-${page.viewportSize().width}`);

  // Aucune valeur par défaut, et un enregistrement incomplet est refusé sans requête.
  for (const champ of [T.question, T.perimetre, T.devise, T.date]) assert.equal(await panneau.getByLabel(champ, { exact: true }).inputValue(), "");
  await page.getByRole("button", { name: T.enregistrer, exact: true }).click();
  await page.getByRole("alert").filter({ hasText: T.motifCadre }).waitFor();
  assert.equal(appels.filter((a) => a.methode !== "GET").length, 0);

  await panneau.getByLabel(T.question, { exact: true }).fill("Comparer deux programmes sur le site de recette");
  await panneau.getByLabel(T.perimetre, { exact: true }).fill("Investissement initial, hors foncier");
  await panneau.getByLabel(T.devise, { exact: true }).fill("xts");
  assert.equal(await panneau.getByLabel(T.date, { exact: true }).getAttribute("placeholder"), T.formatDate);
  await panneau.getByLabel(T.date, { exact: true }).fill(T.dateSaisie);
  await panneau.getByLabel(T.taxes, { exact: true }).selectOption("hors-taxes");
  await panneau.getByLabel(T.montants, { exact: true }).selectOption("courants");
  await page.getByText(T.complet, { exact: true }).waitFor();
  await page.getByRole("button", { name: T.enregistrer, exact: true }).click();
  await page.getByText(T.enregistree(1), { exact: true }).waitFor();
  assert.deepEqual(etat.ecrits.at(-1).conventions, { devise: "XTS", dateReference: "2026-12-20", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: null, horizon: null });
  assert.deepEqual(etat.ecrits.at(-1).rattachement, { type: "autonome" });

  // Révision 2, puis réouverture depuis Mes études après une nouvelle étude vide.
  await panneau.getByLabel(T.perimetre, { exact: true }).fill("Investissement initial et exploitation");
  await page.getByRole("button", { name: T.revision, exact: true }).click();
  await page.getByText(T.enregistree(2), { exact: true }).waitFor();
  await page.getByText(T.revisionN(1), { exact: true }).waitFor();
  // La date relue du serveur s'affiche au format de la langue.
  assert.equal(await panneau.getByLabel(T.date, { exact: true }).inputValue(), T.dateSaisie);
  await capturer(page, `eco-l01-cadrer-enregistree-${langue}-${page.viewportSize().width}`);
  await page.getByRole("button", { name: T.nouvelle, exact: true }).click();
  await page.getByText(T.session, { exact: true }).waitFor();
  assert.equal(await panneau.getByLabel(T.question, { exact: true }).inputValue(), "");
  await page.getByRole("button", { name: T.ouvrir, exact: true }).click();
  await page.getByText(T.enregistree(2), { exact: true }).waitFor();
  assert.equal(await panneau.getByLabel(T.perimetre, { exact: true }).inputValue(), "Investissement initial et exploitation");

  // Conflit de révision : message, rien d'écrasé.
  etat.conflit = true;
  await page.getByRole("button", { name: T.revision, exact: true }).click();
  await page.getByRole("alert").filter({ hasText: T.conflit }).waitFor();
  assert.equal(etat.etudes[0].versions.length, 2);
  // Aucun enregistrement avant le choix : on reprend la version du serveur (rien n'est écrit).
  assert.equal(await page.getByRole("button", { name: T.revision, exact: true }).isDisabled(), true);
  await page.locator("[data-studio-etude-conflit]").getByRole("button", { name: T.reprendre, exact: true }).click();
  await page.locator("[data-studio-etude-conflit]").waitFor({ state: "detached" });
  assert.equal(etat.etudes[0].versions.length, 2);

  etat.conflit = false;

  // ECO-L02, onglet Données : rubriques non évaluées, sources reprises des données retenues dans GeoData.
  await page.getByRole("tab", { name: T.donnees, exact: true }).click();
  const donnees = page.locator("#studio-economie-panneau-donnees");
  await donnees.getByText(T.aucuneSource, { exact: true }).waitFor();
  assert.equal(await donnees.locator("[data-studio-etude-rubriques] dd strong").filter({ hasText: T.nonEvaluee }).count(), 4);
  await donnees.getByText(T.retiree, { exact: true }).waitFor();
  assert.equal(await donnees.locator('[data-studio-donnee-utiliser="k-c"]').isDisabled(), true);
  assert.equal(await donnees.getByRole("link", { name: T.lienGeo, exact: true }).getAttribute("href"), "/geodata/source");
  await donnees.locator('[data-studio-donnee-utiliser="k-a"]').click();
  await donnees.locator('[data-studio-etude-source="v-a"]').waitFor();
  assert.equal(await donnees.locator('[data-studio-donnee-utiliser="k-a"]').innerText(), T.dejaUtilisee);
  await donnees.getByText(T.stockage, { exact: true }).waitFor();
  await donnees.getByText(T.exportRefuse, { exact: true }).waitFor();
  await page.getByRole("button", { name: T.revision, exact: true }).click();
  await page.getByText(T.enregistree(3), { exact: true }).waitFor();
  assert.deepEqual(etat.ecrits.at(-1).sources, [{ id: "v-a", revision: "e-a", titre: "Source de recette A" }]);
  await capturer(page, `eco-l02-donnees-retenue-${langue}-${page.viewportSize().width}`);

  // Version retirée après l'enregistrement : à la réouverture, la source reste listée avec son motif, l'enregistrement
  // qui la garde est refusé, la retirer permet la révision suivante.
  etat.retirees.add("v-a");
  await page.getByRole("tab", { name: T.cadrer, exact: true }).click();
  await page.getByRole("button", { name: T.ouvrir, exact: true }).click();
  await page.getByRole("tab", { name: T.donnees, exact: true }).click();
  await donnees.getByRole("alert").filter({ hasText: T.indisponible }).waitFor();
  assert.equal(await donnees.locator('[data-studio-etude-source="v-a"]').getAttribute("data-disponible"), "non");
  await capturer(page, `eco-l02-donnees-retiree-${langue}-${page.viewportSize().width}`);
  await page.getByRole("button", { name: T.revision, exact: true }).click();
  await page.getByRole("alert").filter({ hasText: T.refus }).waitFor();
  assert.equal(etat.etudes[0].versions.length, 3);
  await donnees.getByRole("button", { name: T.retirer, exact: true }).click();
  await donnees.getByText(T.aucuneSource, { exact: true }).waitFor();
  await page.getByRole("button", { name: T.revision, exact: true }).click();
  await page.getByText(T.enregistree(4), { exact: true }).waitFor();
  assert.deepEqual(etat.ecrits.at(-1).sources, []);

  // ECO-L03, onglet Analyser : scénario, postes, « Non évaluée » avec motif, couverture n/m, enregistrement.
  await page.getByRole("tab", { name: T.analyser, exact: true }).click();
  const analyser = page.locator("#studio-economie-panneau-analyser");
  await analyser.getByRole("button", { name: T.ajouterScenario, exact: true }).click();
  assert.equal(await analyser.getByLabel(T.nomScenario, { exact: true }).inputValue(), T.scenarioA);
  const groupe = (nom) => analyser.getByRole("group", { name: nom, exact: true });
  await analyser.getByRole("button", { name: T.ajouterPoste, exact: true }).click();
  // Aucune valeur proposée : le formulaire part vide.
  assert.equal(await groupe(T.quantite).getByLabel(T.valeur, { exact: true }).inputValue(), "");
  assert.equal(await groupe(T.prix).getByLabel(T.unite, { exact: true }).inputValue(), "");
  await analyser.getByLabel(T.libelle, { exact: true }).fill("Travaux, ratio global");
  await analyser.getByLabel(T.categorie, { exact: true }).selectOption("investissement");
  await groupe(T.quantite).getByLabel(T.valeur, { exact: true }).fill("1200");
  await groupe(T.quantite).getByLabel(T.unite, { exact: true }).fill("m2");
  await analyser.getByRole("button", { name: T.appliquer, exact: true }).click();
  await analyser.getByRole("alert").filter({ hasText: T.motifJustif }).waitFor();
  await groupe(T.quantite).getByLabel(T.justification, { exact: true }).fill("Surface de recette");
  await groupe(T.prix).getByLabel(T.valeur, { exact: true }).fill("2000");
  await groupe(T.prix).getByLabel(T.unite, { exact: true }).fill("XTS/m2");
  await groupe(T.prix).getByLabel(T.justification, { exact: true }).fill("Ratio de recette");
  await analyser.getByRole("button", { name: T.appliquer, exact: true }).click();
  await analyser.locator('[data-studio-poste="p1"][data-etat="valorise"]').waitFor();
  await analyser.getByRole("button", { name: T.ajouterPoste, exact: true }).click();
  await analyser.getByLabel(T.libelle, { exact: true }).fill("Honoraires");
  await analyser.getByLabel(T.categorie, { exact: true }).selectOption("investissement");
  await analyser.getByLabel(T.mode, { exact: true }).selectOption("forfait");
  await groupe(T.montant).getByLabel(T.etat, { exact: true }).selectOption("manquante");
  await groupe(T.montant).getByLabel(T.motif, { exact: true }).fill("devis non reçu");
  await analyser.getByRole("button", { name: T.appliquer, exact: true }).click();
  const manquant = analyser.locator('[data-studio-poste="p2"] [data-studio-poste-montant]');
  await manquant.waitFor();
  assert.match(await manquant.innerText(), new RegExp(T.nonEvalueeF));
  // ECO-L04c : le motif passe dans l'origine du montant ; total partiel nommé ; quantité ressaisie annoncée.
  const espaces = (t) => t.replace(/\s+/g, " ").trim();
  assert.equal(espaces(await analyser.locator('[data-studio-poste="p2"] [data-studio-poste-origine]').innerText()).endsWith(T.motifManquant), true);
  assert.equal(espaces(await analyser.locator('[data-studio-poste="p1"] [data-studio-poste-origine-detail]').innerText()), T.origineRessaisie);
  assert.equal(espaces(await analyser.locator("[data-studio-total-partiel]").innerText()), T.partiel);
  await analyser.locator("[data-studio-aide-quantite]").waitFor();
  assert.equal((await analyser.locator("[data-studio-couverture] strong").innerText()).trim(), "1 / 2");
  assert.match(await analyser.locator('[data-studio-total="investissement"] strong').innerText(), /2.400.000 XTS/);
  await capturer(page, `eco-l03-estimation-${langue}-${page.viewportSize().width}`);
  await page.getByRole("button", { name: T.revision, exact: true }).click();
  await page.getByText(T.enregistree(5), { exact: true }).waitFor();
  const ecrit = etat.ecrits.at(-1).scenarios;
  assert.equal(ecrit.length, 1);
  assert.deepEqual(ecrit[0].postes.map((p) => [p.id, p.valorisation.mode]), [["p1", "unitaire"], ["p2", "forfait"]]);
  assert.deepEqual(ecrit[0].postes[1].valorisation.montant, { etat: "manquante", motif: "devis non reçu" });
  // ECO-L04c : origine du montant de « Travaux, ratio global », révision du scénario enregistrée.
  await analyser.locator('[data-studio-poste-origine-detail="p1"]').click();
  const detail = analyser.locator('[data-studio-origine="p1"]');
  assert.match(espaces(await detail.locator("[data-studio-origine-montant] strong").innerText()), /^2.400.000 XTS$/);
  assert.equal(espaces(await detail.locator("[data-studio-origine-revision]").innerText()), T.revisionScenario(ecrit[0].revision));
  await capturer(page, `eco-l04-postes-origine-${langue}-${page.viewportSize().width}`);
  await analyser.locator('[data-studio-poste-origine-detail="p1"]').click();
  await detail.waitFor({ state: "detached" });

  // ECO-L06, onglet Comparer : un seul scénario, comparaison indisponible avec son motif.
  await page.getByRole("tab", { name: T.comparer, exact: true }).click();
  const comparer = page.locator("#studio-economie-panneau-comparer");
  await comparer.getByText(T.unSeul, { exact: true }).waitFor();
  await capturer(page, `eco-l06-comparer-unscenario-${langue}-${page.viewportSize().width}`);
  // Scénario B : quantité réduite, honoraires toujours manquants, un poste propre à B.
  await page.getByRole("tab", { name: T.analyser, exact: true }).click();
  await analyser.getByRole("button", { name: T.ajouterScenario, exact: true }).click();
  const poste = async ({ libelle, quantite, forfait, manquant: motifManquant }) => {
    await analyser.getByRole("button", { name: T.ajouterPoste, exact: true }).click();
    await analyser.getByLabel(T.libelle, { exact: true }).fill(libelle);
    await analyser.getByLabel(T.categorie, { exact: true }).selectOption("investissement");
    if (quantite) {
      for (const [g, v, u, j] of [[T.quantite, quantite, "m2", "Surface de recette"], [T.prix, "2000", "XTS/m2", "Ratio de recette"]]) {
        await groupe(g).getByLabel(T.valeur, { exact: true }).fill(v);
        await groupe(g).getByLabel(T.unite, { exact: true }).fill(u);
        await groupe(g).getByLabel(T.justification, { exact: true }).fill(j);
      }
    } else {
      await analyser.getByLabel(T.mode, { exact: true }).selectOption("forfait");
      if (motifManquant) {
        await groupe(T.montant).getByLabel(T.etat, { exact: true }).selectOption("manquante");
        await groupe(T.montant).getByLabel(T.motif, { exact: true }).fill(motifManquant);
      } else {
        await groupe(T.montant).getByLabel(T.valeur, { exact: true }).fill(forfait);
        await groupe(T.montant).getByLabel(T.devise, { exact: true }).fill("XTS");
        await groupe(T.montant).getByLabel(T.justification, { exact: true }).fill("Forfait de recette");
      }
    }
    await analyser.getByRole("button", { name: T.appliquer, exact: true }).click();
  };
  await poste({ libelle: "Travaux, ratio global", quantite: "1080" });
  await poste({ libelle: "Honoraires", manquant: "devis non reçu" });
  await poste({ libelle: "Aménagements extérieurs", forfait: "150000" });
  await analyser.locator('[data-studio-poste="p3"]').waitFor();
  await page.getByRole("tab", { name: T.comparer, exact: true }).click();
  await comparer.locator('[data-studio-comparaison][data-etat="comparaison"]').waitFor();
  assert.match(await comparer.locator('[data-studio-comparaison-total="investissement"] [data-studio-comparaison-ecart]').innerText(), T.ecartTotal);
  assert.match(await comparer.locator("[data-studio-comparaison-couverture] [data-studio-comparaison-ecart]").innerText(), new RegExp(T.plusUn.replace("+", "\\+")));
  const origine = async (id) => (await comparer.locator(`[data-studio-comparaison-poste="${id}"] [data-studio-comparaison-origine]`).innerText()).replace(/\s/g, " ");
  assert.match(await origine("p1"), new RegExp(T.origineQ));
  assert.match(await origine("p2"), new RegExp(T.deuxCotes));
  assert.match(await origine("p3"), new RegExp(T.seul));
  // Sensibilité : aucune plage proposée ; hors bornes refusée avec son motif, puis plage valorisée aux deux bornes.
  await comparer.getByLabel(T.hypothese, { exact: true }).selectOption(JSON.stringify(["A", "p1", "prixUnitaire"]));
  assert.equal(await comparer.getByLabel(T.basse, { exact: true }).inputValue(), "");
  await comparer.getByLabel(T.basse, { exact: true }).fill("2100");
  await comparer.getByLabel(T.haute, { exact: true }).fill("2200");
  await comparer.getByLabel(T.justifPlage, { exact: true }).fill("Écart observé entre deux devis de recette");
  await comparer.getByRole("alert").filter({ hasText: T.horsBornes }).waitFor();
  assert.equal((await comparer.locator("[data-studio-sensibilite-resultat] strong").innerText()).trim(), T.nonEvalueeF);
  await capturer(page, `eco-l06-comparer-horsbornes-${langue}-${page.viewportSize().width}`);
  await comparer.getByLabel(T.basse, { exact: true }).fill("1800");
  await comparer.locator('[data-studio-sensibilite][data-etat="evaluee"]').waitFor();
  assert.match(await comparer.locator("[data-studio-sensibilite-resultat] strong").innerText(), T.plage);
  await comparer.getByText(T.note, { exact: true }).waitFor();
  await capturer(page, `eco-l06-comparer-comparaison-${langue}-${page.viewportSize().width}`);
  // Plage refusée par le serveur : le résumé plié de Sensibilité écrit « Bloquant », pas seulement par la couleur.
  etat.refuserPlage = true;
  await page.getByRole("button", { name: T.revision, exact: true }).click();
  const resumeSens = comparer.locator('details[data-section="comparer-sensibilite"] > summary');
  await resumeSens.filter({ hasText: T.plageServeur }).waitFor();
  await page.getByRole("button", { name: T.revision, exact: true }).click();
  await page.getByText(T.enregistree(6), { exact: true }).waitFor();
  assert.deepEqual(etat.ecrits.at(-1).sensibilites, [{
    scenario: "A", poste: "p1", valeur: "prixUnitaire", unite: "XTS/m2", basse: 1800, haute: 2200,
    justification: "Écart observé entre deux devis de recette", auteur: "compte-connecte",
  }]);
  assert.equal(etat.ecrits.at(-1).scenarios.length, 2);

  // ECO-L07 : pas et horizon déclarés dans Cadrer, taux justifié du scénario A enregistré avec l'étude.
  await page.getByRole("tab", { name: T.cadrer, exact: true }).click();
  await page.locator("[data-studio-cadre-pas]").selectOption("annee");
  await page.locator("[data-studio-cadre-horizon]").fill("1");
  await page.getByRole("tab", { name: T.analyser, exact: true }).click();
  await analyser.locator('[data-studio-scenario-onglet="A"]').click();
  const flux = analyser.locator("[data-studio-flux]");
  await flux.locator("[data-studio-flux-taux]").fill("5");
  await flux.locator("[data-studio-flux-justification]").fill("Taux de recette");
  // Postes sans échéancier : aucune période n'est évaluée, le motif nomme les postes.
  await flux.locator('[data-studio-flux-periode="0"] [data-studio-flux-solde]').filter({ hasText: T.nonEvalueeF }).waitFor();
  await page.getByRole("button", { name: T.revision, exact: true }).click();
  await page.getByText(T.enregistree(7), { exact: true }).waitFor();
  assert.deepEqual(etat.ecrits.at(-1).scenarios[0].actualisation, { tauxPourcent: 5, justification: "Taux de recette", auteur: "compte-connecte" });
  assert.deepEqual(etat.ecrits.at(-1).conventions.pas, "annee");

  // ECO-L05, onglet Données : territoires, indicateurs et agrégations déclarés (exemple fictif « Zone A / Zone B »).
  await page.getByRole("tab", { name: T.donnees, exact: true }).click();
  const diag = donnees.locator("[data-studio-diagnostic]");
  const formulaire = (cible) => diag.locator(`[data-studio-diagnostic-formulaire="${cible}"]`);
  for (const [nom, role] of [["Zone A", "zone-projet"], ["Zone B", "zone-chalandise"]]) {
    await diag.locator("[data-studio-territoire-ajouter]").click();
    await formulaire("territoire").locator("[data-studio-territoire-nom]").fill(nom);
    await formulaire("territoire").locator("[data-studio-territoire-role]").selectOption(role);
    await formulaire("territoire").locator("[data-studio-territoire-decoupage]").fill("Saisi par l’utilisateur");
    await formulaire("territoire").locator('[data-studio-diagnostic-appliquer="territoire"]').click();
  }
  for (const [territoire, periode, valeur] of [["t1", "2023", "1200"], ["t2", "2024", "800"]]) {
    await diag.locator("[data-studio-indicateur-ajouter]").click();
    const f = formulaire("indicateur");
    await f.locator("[data-studio-indicateur-definition]").fill("Ménages");
    await f.locator("[data-studio-indicateur-territoire]").selectOption(territoire);
    await f.locator("[data-studio-indicateur-periode]").fill(periode);
    await f.locator('input[inputmode="decimal"]').fill(valeur);
    await f.getByLabel(T.unite, { exact: true }).fill("ménages");
    await f.getByLabel(T.justification, { exact: true }).fill("Effectif de recette");
    await f.locator('[data-studio-diagnostic-appliquer="indicateur"]').click();
  }
  await diag.locator('[data-studio-indicateur="i2"]').waitFor();
  // Périodes différentes sans transformation : l'agrégation est refusée avec son motif (ECO-A11).
  const agreger = async (nom, transformation) => {
    await diag.locator("[data-studio-agregation-ajouter]").click();
    const f = formulaire("agregation");
    await f.locator("[data-studio-agregation-nom]").fill(nom);
    await f.locator("[data-studio-agregation-methode]").selectOption("somme");
    // Relecture ECO-L05 : la somme rappelle que les territoires sont supposés disjoints, sauf inclusion déclarée.
    await f.locator("[data-studio-agregation-aide]").waitFor();
    await f.locator('[data-studio-agregation-indicateur="i1"]').check();
    await f.locator('[data-studio-agregation-indicateur="i2"]').check();
    if (transformation) {
      await f.locator("[data-studio-agregation-transformation]").fill("Projection 2023 vers 2024");
      await f.getByLabel(T.justifTransformation, { exact: true }).fill("Hypothèse de recette");
    }
    await f.locator('[data-studio-diagnostic-appliquer="agregation"]').click();
  };
  await agreger("Ménages, zones A et B", false);
  await diag.locator('[data-studio-agregation="a1"][data-etat="refusee"]').waitFor();
  await diag.getByRole("alert").filter({ hasText: T.refusPeriodes }).waitFor();
  await capturer(page, `eco-l05-donnees-refus-${langue}-${page.viewportSize().width}`);
  await agreger("Ménages projetés, zones A et B", true);
  const projetee = diag.locator('[data-studio-agregation="a2"][data-etat="evaluee"] [data-studio-agregation-valeur]');
  await diag.locator('[data-studio-agregation="a2"] [data-studio-agregation-transformee]').waitFor();
  assert.match((await projetee.innerText()).replace(/\s/g, " "), /2.000 ménages/);
  await donnees.locator('[data-studio-rubrique="declaree"]').first().waitFor();
  await capturer(page, `eco-l05-donnees-diagnostic-${langue}-${page.viewportSize().width}`);

  // ECO-L05, onglet Analyser : chaîne de demande du scénario A, libellé fixe, étape sans taux puis chaîne complète.
  await page.getByRole("tab", { name: T.analyser, exact: true }).click();
  const demande = analyser.locator("[data-studio-demande]");
  await demande.getByText(T.pasPrevision, { exact: true }).waitFor();
  await demande.locator("[data-studio-demande-base]").selectOption("agregation:a2");
  const etape = async (nature, enonce, taux) => {
    await demande.locator("[data-studio-demande-ajouter]").click();
    const f = demande.locator("[data-studio-demande-formulaire]");
    await f.locator("[data-studio-demande-nature]").selectOption(nature);
    await f.locator("[data-studio-demande-enonce]").fill(enonce);
    if (taux === null) {
      await f.getByLabel(T.etat, { exact: true }).selectOption("manquante");
      await f.getByLabel(T.motif, { exact: true }).fill("Pas d’enquête de recette");
    } else {
      await f.locator('input[inputmode="decimal"]').fill(taux);
      await f.getByLabel(T.justification, { exact: true }).fill("Hypothèse de recette");
    }
    await f.locator("[data-studio-demande-appliquer]").click();
  };
  await etape("segment", "Ménages non propriétaires", "64");
  await etape("comportement", "Choix d’un logement neuf", null);
  await analyser.locator('[data-studio-demande][data-etat="non-evaluee"]').waitFor();
  await demande.getByRole("alert").filter({ hasText: T.sansTaux }).waitFor();
  await capturer(page, `eco-l05-analyser-incomplete-${langue}-${page.viewportSize().width}`);
  await demande.locator('[data-studio-demande-retirer="e2"]').click();
  await etape("besoin", "Projet de logement sous 3 ans", "15");
  await analyser.locator('[data-studio-demande][data-etat="evaluee"]').waitFor();
  assert.match((await demande.locator("[data-studio-demande-resultat] strong").innerText()).replace(/\s/g, " "), /^192 ménages$/);
  await capturer(page, `eco-l05-analyser-demande-${langue}-${page.viewportSize().width}`);
  await page.getByRole("button", { name: T.revision, exact: true }).click();
  await page.getByText(T.enregistree(8), { exact: true }).waitFor();
  const diagnosticEcrit = etat.ecrits.at(-1).diagnostic;
  assert.deepEqual(diagnosticEcrit.territoires.map((t) => [t.id, t.role]), [["t1", "zone-projet"], ["t2", "zone-chalandise"]]);
  assert.deepEqual(diagnosticEcrit.agregations[1].transformation, { enonce: "Projection 2023 vers 2024", justification: "Hypothèse de recette", auteur: "compte-connecte" });
  assert.deepEqual(diagnosticEcrit.demandes, [{ id: "demande-A", scenario: "A", base: { type: "agregation", id: "a2" }, etapes: [
    { id: "e1", nature: "segment", enonce: "Ménages non propriétaires", taux: { etat: "hypothese", valeur: 64, unite: "%", justification: "Hypothèse de recette", auteur: "compte-connecte" } },
    { id: "e2", nature: "besoin", enonce: "Projet de logement sous 3 ans", taux: { etat: "hypothese", valeur: 15, unite: "%", justification: "Hypothèse de recette", auteur: "compte-connecte" } },
  ] }]);

  // ECO-L07 : le bloc de session « Scénario local et rentabilité » a quitté la page ; aucune lecture de projet.
  await page.getByRole("tab", { name: T.analyser, exact: true }).click();
  await analyser.locator("[data-studio-flux]").waitFor();
  assert.equal(await page.locator("[data-studio-scenario-economique]").count(), 0);
  assert.deepEqual(appels.filter((a) => /^\/projects(?:\/|$)/.test(a.pathname)), [], "Aucun projet n'est lu.");

  // ECO-L04b/c : un document qui lie un poste à un métré de la Planche est annoncé et n'est pas réenregistré.
  const e1 = etat.etudes[0], derniere = e1.versions.at(-1).etude;
  const lie = { ...derniere, scenarios: derniere.scenarios.map((s, i) => (i > 0 ? s : { ...s, postes: s.postes.map((p, j) => (j > 0 ? p
    : { ...p, metre: { origine: "planche.f11", modele: { origine: "planche", id: "m1", revision: 1 }, ligne: "l1", grandeur: "faces" } })) })) };
  e1.versions.push({ etude: lie, le: "2026-12-21T14:00:00Z" });
  const versions = e1.versions.length;
  await page.getByRole("tab", { name: T.cadrer, exact: true }).click();
  await page.getByRole("button", { name: T.ouvrir, exact: true }).click();
  await page.getByRole("tab", { name: T.analyser, exact: true }).click();
  await analyser.getByRole("tab", { name: "A", exact: true }).click();
  await analyser.locator("[data-studio-metre-refus]").filter({ hasText: T.refusMetre }).waitFor();
  await capturer(page, `eco-l04-postes-refus-${langue}-${page.viewportSize().width}`);
  await page.getByRole("button", { name: T.revision, exact: true }).click();
  await page.getByRole("alert").filter({ hasText: T.refusMetre }).nth(1).waitFor();
  assert.equal(e1.versions.length, versions, "Aucune révision écrite avec un métré non raccordé.");

  // Création restée sans réponse, puis saisie changée : le même identifiant de création repart ; le serveur rend l'étude
  // déjà créée, montrée en conflit. Jamais une seconde étude en silence ; « Garder ma saisie » en écrit la révision 2.
  await page.getByRole("button", { name: T.nouvelle, exact: true }).click();
  await page.getByText(T.session, { exact: true }).waitFor();
  await page.getByRole("tab", { name: T.cadrer, exact: true }).click();
  await panneau.getByLabel(T.question, { exact: true }).fill("Création sans réponse");
  await panneau.getByLabel(T.perimetre, { exact: true }).fill("Première saisie");
  const etudesAvant = etat.etudes.length;
  const creationsAvant = appels.filter((a) => a.methode === "POST" && a.pathname === "/studio06/api/etudes").length;
  etat.perdreCreation = true;
  await page.getByRole("button", { name: T.enregistrer, exact: true }).click();
  await page.getByText(T.echec, { exact: true }).waitFor();
  assert.equal(etat.etudes.length, etudesAvant + 1, "La création a eu lieu ; seule la réponse est perdue.");
  await panneau.getByLabel(T.perimetre, { exact: true }).fill("Saisie changée après la perte");
  // Le conflit arrive, mais l'étude créée ne se relit pas : l'essai suivant la retrouve, sans en créer une seconde.
  etat.couperLecture = true;
  await page.getByRole("button", { name: T.enregistrer, exact: true }).click();
  await page.locator("[data-studio-etude-avis]").filter({ hasText: T.conflitSansLecture }).waitFor();
  assert.equal(etat.etudes.length, etudesAvant + 1, "Aucune seconde étude, relecture coupée.");
  await page.getByRole("button", { name: T.enregistrer, exact: true }).click();
  const creee = etat.etudes.at(-1);
  const conflitCreation = page.locator(`[data-studio-etude-conflit="1"]`);
  await conflitCreation.waitFor();
  assert.equal(etat.etudes.length, etudesAvant + 1, "Aucune seconde étude.");
  const posts = appels.filter((a) => a.methode === "POST" && a.pathname === "/studio06/api/etudes");
  assert.equal(posts.length, creationsAvant + 3);
  assert.equal(new Set(posts.slice(-3).map((a) => a.creationId)).size, 1, "Un seul identifiant de création.");
  assert.equal(await panneau.getByLabel(T.perimetre, { exact: true }).inputValue(), "Saisie changée après la perte", "La saisie reste.");
  await capturer(page, `eco-creation-perdue-conflit-${langue}-${page.viewportSize().width}`);
  await conflitCreation.getByRole("button", { name: T.remplacer, exact: true }).click();
  await page.getByText(T.enregistree(2), { exact: true }).waitFor();
  assert.equal(etat.etudes.length, etudesAvant + 1, "Toujours une seule étude.");
  assert.equal(creee.versions.length, 2);
  assert.equal(creee.versions.at(-1).etude.perimetre, "Saisie changée après la perte");

  // Création sans réponse, puis « Nouvelle étude » : la suivante est une autre étude, jamais une révision de la première.
  for (const [perimetre, perdre] of [["Étude quittée", true], ["Autre étude", false]]) {
    await page.getByRole("button", { name: T.nouvelle, exact: true }).click();
    // La création précédente est restée sans réponse : l'écran demande avant de quitter sa saisie.
    if (!perdre) await page.locator("dialog.confirm-dialog [data-alternative]").click();
    await page.getByText(T.session, { exact: true }).waitFor();
    await panneau.getByLabel(T.question, { exact: true }).fill(perimetre);
    await panneau.getByLabel(T.perimetre, { exact: true }).fill(perimetre);
    etat.perdreCreation = perdre;
    await page.getByRole("button", { name: T.enregistrer, exact: true }).click();
    await page.getByText(perdre ? T.echec : T.enregistree(1), { exact: true }).waitFor();
  }
  assert.equal(etat.etudes.length, etudesAvant + 3, "Deux études distinctes.");
  assert.deepEqual(etat.etudes.slice(-2).map((x) => [x.versions.length, x.versions[0].etude.perimetre]), [[1, "Étude quittée"], [1, "Autre étude"]]);
  assert.equal(await page.locator("[data-studio-etude-conflit]").count(), 0);
}

for (const [langue, width] of [["fr", 1280], ["en", 390]]) {
  const locale = langue === "fr" ? "fr-CH" : "en-GB";
  const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const contexte = await navigateur.newContext({
      viewport: { width, height: 900 }, locale, timezoneId: "Europe/Zurich", serviceWorkers: "block",
      storageState: { cookies: [], origins: [{ origin: base.origin, localStorage: [{ name: "fadi.langue", value: langue }] }] },
    });
    // Sections pliables : ouvertes avant d'agir (lib-studio06-sections.mjs).
    await ouvrirSectionsStudio06(contexte);
    const page = await contexte.newPage();
    const appels = [], incidents = [];
    page.on("pageerror", (error) => incidents.push(error.message));
    try {
      const etat = { etudes: [], ecrits: [], conflit: false, retirees: new Set(), refuserPlage: false, creations: new Map(), perdreCreation: false, couperLecture: false };
      await intercepter(contexte, appels, etat);
      await verifier(page, appels, etat, langue);
    } catch (cause) {
      if (incidents.length) console.error("Erreurs de navigateur :", incidents);
      throw cause;
    } finally {
      await contexte.close();
    }
    assert.deepEqual(incidents, [], "Aucune erreur de navigateur attendue.");
    console.log(`Studio 06, onglets Cadrer, Données, diagnostic, demande, estimation, comparaison et flux vérifiés (${langue}, ${width} px).`);
  } finally {
    await navigateur.close();
  }
}
