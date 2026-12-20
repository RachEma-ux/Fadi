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
  // Le panneau désactive tout le fieldset du fournisseur tant qu'un réglage s'enregistre (enCours) : la réponse PUT arrive
  // avant le rendu qui le réactive. Une touche Espace envoyée sur la case encore désactivée ne déclenche rien. On attend
  // donc l'état observable (case active) avant la touche, puis la case cochée et réactivée après la réponse.
  const attendreCase = async (caseACocher, cochee) => page.waitForFunction(
    ([el, c]) => !el.matches(":disabled") && (c === null || el.checked === c),
    [await caseACocher.elementHandle(), cochee],
  );
  const cocher = async (caseACocher) => {
    if (await caseACocher.isChecked()) return;
    await attendreCase(caseACocher, null);
    const [reponse] = await Promise.all([
      page.waitForResponse((r) => r.url() === urlPreference && r.request().method() === "PUT"),
      caseACocher.press("Space"),
    ]);
    assert.equal(reponse.status(), 200);
    revision = (await reponse.json()).preference.revision;
    await attendreCase(caseACocher, true);
  };
  const ouvrir = () => page.locator("[data-gd-source-panel] [data-gd-source-mode=\"fournisseurs\"]").click();

  await page.route(routesCatalogue, fournirJeux);
  page.on("request", observer);
  try {
    await page.goto(new URL("/geodata/source", base).href);
    await ouvrir();
    await cocher(caseFournisseur);
    await cocher(caseType);
    await page.reload();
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
