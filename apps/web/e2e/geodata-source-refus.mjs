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
    await page.locator("[data-gd-source-panel] [data-gd-source-mode=\"fournisseurs\"]").click();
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
