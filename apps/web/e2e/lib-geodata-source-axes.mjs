import assert from "node:assert/strict";

// Jeu synthétique, réservé au test d'interface, indépendant de l'état du registre de la base cible.
const GEN = { revision: "fixture-regroupements", registreRevision: "fixture-registre", chargeLe: "2026-12-01T00:00:00Z" };
const SOURCE = [
  { id: "test-a", producteur: "Atlas, Maroc", jeu_ou_service: "Relief de test", taxonomie: ["C01.01"], niveau_preuve: "D",
    natures: [{ code: "N04", rang: 1, provenance: "Témoin principal" }, { code: "N07", rang: 2, provenance: "Témoin secondaire" }] },
  { id: "test-b", producteur: "Autre producteur", jeu_ou_service: "Surface de test", taxonomie: ["C01.02"], niveau_preuve: "R",
    natures: [{ code: "N04", rang: 1, provenance: "Témoin principal" }] },
  { id: "test-c", producteur: "Atlas, Maroc", jeu_ou_service: "Inventaire de test", taxonomie: ["C02.01"], niveau_preuve: "C",
    natures: [{ code: null, rang: 1, provenance: "Nature inconnue" }] },
].map((r) => ({ territoire_declare: "Maroc", preuve: "Témoin", acces: "Documentation", formats: "GeoJSON", licence_indicative: "Licence de test",
  couverture_effective: "non évaluée", verification_connecteur: "non testé", stockage_effectif: "aucun", droits: {}, politique_candidate: [],
  limites: "Témoin", url_documentaire: null, ...r }));
const CODES = ["D", "R", "C", "V", "X"];

export async function preparerSourceAxes(page) {
  const etat = { divergence: false, metierRetire: false, requetes: [] };
  const natures = [{ code: "N04", libelle: "Scientifiques et institutionnelles", references: 2, principales: 2 },
    { code: "N07", libelle: "Nature secondaire", references: 1, principales: 0 },
    { code: null, libelle: null, references: 1, principales: 1 }];
  const registre = { empreinte: GEN.registreRevision, total: SOURCE.length, sources: SOURCE,
    niveauxPreuve: CODES.map((code) => ({ code, libelle: "Preuve " + code })), domaines: [{ code: "C", nom: "Relief" }],
    familles: [{ code: "C01", nom: "Terrain", domaine: "C" }, { code: "C02", nom: "Inventaire", domaine: "C" }],
    sousFamilles: [{ code: "C01.01", nom: "Altitude", famille: "C01" }, { code: "C01.02", nom: "Surface", famille: "C01" },
      { code: "C02.01", nom: "Ouvrages", famille: "C02" }] };
  await page.route(/\/geodata\/api\/acquisitions\?source=test-a$/, (route) => {
    assert.equal(route.request().method(), "GET");
    return route.fulfill({ json: { plans: [], capacites: { preparer: false, autoriser: false } } });
  });
  await page.route(/\/geodata\/api\/registre(?:(?:-sources)(?:\/[^?]*)?|\/(?:natures|metier|referentiels|selection))(?:\?.*)?$/, async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.split("/").at(-1);
    const repondre = (json) => route.fulfill({ json });
    const metier = etat.metierRetire ? { statut: null, motif: "matrice_metier_non_disponible" } : { statut: "test" };
    if (path === "registre-sources") {
      // Le niveau de preuve est un filtre serveur du registre (#799) : le témoin l'applique comme l'API.
      const niveau = url.searchParams.get("niveau-preuve");
      return repondre({ registre: niveau ? { ...registre, sources: SOURCE.filter((s) => s.niveau_preuve === niveau) } : registre });
    }
    if (path === "natures") return repondre({ regroupements: GEN, natures });
    if (path === "metier") return repondre({ regroupements: GEN, domaines: [], ...metier });
    if (path === "referentiels") return repondre({ regroupements: GEN, referentiels: [] });
    if (path === "diagnostic") return repondre({ source: "test-a", execution: false, planEvalue: false, evaluations: [] });
    if (path !== "selection") return route.continue();
    etat.requetes.push(url);
    const f = url.searchParams;
    const correspond = (champ, condition) => !f.has(champ) || f.getAll(champ).some(condition);
    const lignes = SOURCE.filter((s) =>
      correspond("familles", (c) => s.taxonomie.some((code) => code.startsWith(c))) &&
      correspond("natures", (c) => s.natures.some((n) => (n.code ?? "inconnue") === c)) &&
      correspond("fournisseurs", (c) => s.producteur === c));
    return repondre({
      regroupements: etat.divergence ? { ...GEN, registreRevision: "autre-registre" } : GEN,
      metier, motifs: [], pairesRecouvrement: 0, territoireFiltre: null,
      references: lignes.map((s) => ({ id: s.id, jeuOuService: s.jeu_ou_service, producteur: s.producteur,
        territoireDeclare: s.territoire_declare, sousFamilles: s.taxonomie, domainesMetier: [],
        natures: s.natures, niveauPreuve: s.niveau_preuve, produitId: null, liensMetier: [] })),
      compteurs: { references: lignes.length, fournisseurs: null, produits: null,
        libellesProducteursDeclares: new Set(lignes.map((s) => s.producteur)).size, sousFamilles: lignes.length },
    });
  });
  return etat;
}

export async function verifierSourceAxes(page, etat) {
  const panneau = page.locator("[data-gd-source-panel]");
  const axe = (nom) => panneau.locator(`[data-gd-source-axe="${nom}"]`);
  const choix = (code) => panneau.locator(`[data-gd-source-option=${JSON.stringify(code)}]`);
  const attendreCompte = (n) => page.waitForFunction((n) =>
    document.querySelector("[data-gd-source-compte]")?.textContent?.includes(n + " / 3"), n);
  await panneau.waitFor();
  // Le registre se lit dans la vue « Sources (registre) » du bloc Qualification (#799 conservée).
  await panneau.locator("[data-gd-source-mode='registre']").click();
  await attendreCompte(3);
  assert.deepEqual(await panneau.locator("[data-gd-source-bloc]").evaluateAll((nodes) => nodes.map((el) => el.dataset.gdSourceBloc)),
    ["source", "qualification", "retenues", "presentation"]);
  assert.equal(await panneau.getByRole("button", { name: /^(Registre documentaire|Disponibilité|Données publiées)$/ }).count(), 0);
  await axe("familles").click();
  await choix("C01.01").click();
  await choix("C01.02").click();
  await attendreCompte(2);
  await axe("natures").click();
  assert.match(await choix("N07").innerText(), /1 références.*0 au premier rang/s);
  await choix("N07").click();
  await axe("fournisseurs").click();
  await choix("Atlas, Maroc").click();
  await attendreCompte(1);
  const derniere = etat.requetes.at(-1).searchParams;
  assert.deepEqual(derniere.getAll("familles"), ["C01.01", "C01.02"]);
  assert.deepEqual(derniere.getAll("fournisseurs"), ["Atlas, Maroc"]);
  assert.deepEqual(derniere.getAll("natures"), ["N07"]);
  const preuve = panneau.locator("[data-gd-source-preuve]");
  const appels = etat.requetes.length;
  await preuve.selectOption("R");
  await attendreCompte(0);
  assert.equal(etat.requetes.length, appels, "La preuve ne relance pas le contrat de sélection");
  await preuve.selectOption("");
  await attendreCompte(1);
  assert.match(await panneau.locator("[data-gd-source-selection-compteurs]").innerText(), /^\d+ références · \d+ fournisseurs · \d+ sous-familles — résultats non qualifiés$/);
  // Maquette V4.2, écran 1 : axe filtré cerclé, axe sans sélection « tous », bloc 4 en grille 3 × 2 sans mode actif.
  assert.equal(await axe("familles").getAttribute("data-gd-source-axe-filtre"), "true");
  assert.match(await axe("fournisseurs").innerText(), /Fournisseurs\s+1/);
  assert.equal(await panneau.locator("[data-gd-source-presentation]:disabled").count(), 6);
  await panneau.locator("[data-gd-source-pastille='natures']").click();
  assert.equal(await axe("natures").evaluate((el) => document.activeElement === el), true);
  await panneau.locator("[data-gd-source-id='test-a'] summary").click();
  await panneau.locator("[data-gd-source-id='test-a'] [data-gd-source-diagnostic]").click();
  await panneau.locator("[data-gd-source-diagnostic-resultat]").waitFor();
  assert.match(await panneau.locator("[data-gd-source-diagnostic-resultat]").innerText(), /aucune exécution/);
  await panneau.locator("[data-gd-source-id='test-a'] [data-gd-plan-preparer]").click();
  await panneau.locator("[data-gd-plans]").getByText("Aucun plan d’acquisition pour cette source.", { exact: true }).waitFor();
  assert.equal(await panneau.locator("[data-gd-plan-formulaire]").count(), 0);
  await panneau.locator("[data-gd-source-mode='publie']").click();
  await panneau.locator("[data-gd-source-mode='publie'][aria-pressed='true']").waitFor();
  await panneau.locator("[data-gd-source-mode='disponibilite']").click();
  await panneau.locator("[data-gd-dispo], [data-gd-dispo-vide], [data-gd-dispo-sans-territoire]").first().waitFor();
  await panneau.locator("[data-gd-source-mode='registre']").click();
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await panneau.evaluate((el) => el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth), true);
  assert.equal(await axe("familles").evaluate((el) => el.getBoundingClientRect().height >= 44), true);
  if (viewport) await page.setViewportSize(viewport);
  etat.divergence = true;
  await panneau.locator("[data-gd-source-pastille='fournisseurs']").click();
  await panneau.getByText("Les révisions de la sélection divergent.", { exact: false }).waitFor();
  assert.equal(await panneau.locator("[data-gd-source-selection-compteurs]").count(), 0);
  await attendreCompte(2);
  etat.divergence = false;
  etat.metierRetire = true;
  await panneau.getByRole("button", { name: "Réessayer" }).first().click();
  await panneau.getByText("Matrice métier non disponible.", { exact: false }).waitFor();
  await attendreCompte(2);
  console.log("✓ Source : quatre blocs, trois axes croisés, preuve locale, focus et mobile, refus de génération mixte, retrait métier");
}
