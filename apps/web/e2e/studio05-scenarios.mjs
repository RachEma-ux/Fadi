// Parcours J4 (ASP-L11) dans le shell Studio 05 : rattacher un segment Sandbox ou Dessin à la révision enregistrée.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const INCARNATION = "7c0f3a52-6a55-4d0a-9d0c-6f1d6a1b2c3d";
const OUT = process.env.OUT;
if (OUT) mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const largeur of [1280, 390]) {
    const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: largeur, height: largeur === 390 ? 844 : 900 } });
    const requetes = [];
    page.on("request", req => requetes.push({ chemin: new URL(req.url()).pathname, methode: req.method() }));
    await page.route("**/auth/me", r => r.fulfill({
      json: { id: "recette-j4", email: "j4@example.invalid", displayName: "Studio", emailVerified: true },
    }));
    await page.route("**/notifications", r => r.fulfill({ json: { seenAt: null, items: [] } }));

    // Étude enregistrée par le panneau « Études » : une seule révision.
    let tete = 0;
    await page.route(u => u.pathname === "/studio05/api/studies", r => {
      if (r.request().method() === "GET") return r.fulfill({ json: { studies: tete ? [{ id: "41", revision: tete, nom: "Étude de recette" }] : [] } });
      tete = 1;
      return r.fulfill({ status: 201, json: { id: "41", revision: 1 } });
    });

    // Sources : une planche Sandbox à deux arêtes, une variante Dessin sans segment pris en charge.
    let revisionPlanche = "3";
    await page.route(u => u.pathname.startsWith("/studio05/api/scenarios/sources/"), r => {
      const chemin = new URL(r.request().url()).pathname.slice("/studio05/api/scenarios/sources/".length);
      if (chemin === "00") return r.fulfill({ json: { sources: [{ id: "planche-1", nom: "Planche d’essai", revision: revisionPlanche }] } });
      if (chemin === "01") return r.fulfill({ json: { sources: [{ id: "variante-1", nom: "Variante A", revision: "rev-7" }, { id: "variante-vide", nom: "Variante B", revision: "rev-1" }] } });
      if (chemin === "00/planche-1") return r.fulfill({ json: { revision: revisionPlanche, incarnation: INCARNATION, segments: [
        { id: "e1", repere: "local-3d", unite: "m", debut: { x: 0, y: 0, z: 0 }, fin: { x: 4.5, y: 0, z: 0 } },
        { id: "e2", repere: "local-3d", unite: "m", debut: { x: 4.5, y: 0, z: 0 }, fin: { x: 4.5, y: 3, z: 0 } },
      ] } });
      if (chemin === "01/variante-1") return r.fulfill({ json: { revision: "rev-7", incarnation: null, segments: [], ecartes: [
        { motif: "autre-geometrie", nombre: 2, exemples: ["cercle-1", "texte-1"] }, { motif: "longueur-nulle", nombre: 1, exemples: ["ligne-4"] },
      ] } });
      if (chemin === "01/variante-vide") return r.fulfill({ json: { revision: "rev-1", incarnation: null, segments: [], ecartes: [] } });
      return r.fulfill({ status: 404, json: { error: "not_found" } });
    });
    const recus = [];
    let auteurDisponible = true;
    let envoi;
    await page.route(u => u.pathname === "/studio05/api/studies/41/scenarios", r => {
      if (r.request().method() === "GET") return r.fulfill({ json: { scenarios: recus.map(x => ({ ...x, sourceNom: "Planche d’essai", sourceActuelle: x.revisionSource === revisionPlanche })) } });
      envoi = r.request().postDataJSON();
      if (envoi.revisionSource !== revisionPlanche) return r.fulfill({ status: 409, json: { error: "revision_conflict" } });
      const recu = { id: String(recus.length + 1), revisionEtude: envoi.revisionEtude, producteur: envoi.producteur, sourceId: envoi.sourceId,
        revisionSource: envoi.revisionSource, objetId: envoi.objetId, auteurDisponible,
        segment: { id: envoi.objetId, repere: "local-3d", unite: "m", debut: { x: 0, y: 0, z: 0 }, fin: { x: 4.5, y: 0, z: 0 } } };
      recus.push(recu);
      return r.fulfill({ status: 201, json: { id: recu.id, revisionEtude: 1, revisionSource: envoi.revisionSource, segment: recu.segment } });
    });

    await page.goto((process.env.BASE_URL ?? "http://localhost:3001") + "/studio/analyse-sites?onglet=cadrer");
    const studio = page.locator(".analyse-sites");
    const capture = async nom => {
      if (!OUT) return;
      await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
      await page.screenshot({ path: `${OUT}/${nom}-${largeur}.png`, fullPage: true });
    };
    await studio.getByLabel("Nom de l’étude", { exact: true }).fill("Étude de recette");
    await studio.getByRole("button", { name: "Enregistrer le cadrage", exact: true }).click();
    const panneau = studio.locator("summary").filter({ hasText: /^Études/ }).locator("xpath=..");
    await panneau.locator("summary").first().click();
    await panneau.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await panneau.getByRole("status").filter({ hasText: /^Enregistré$/ }).waitFor();
    // Le résumé du panneau dit aussi l'état du brouillon.
    await panneau.locator(":scope > summary .as-section-ligne").filter({ hasText: /^Enregistré$/ }).waitFor();

    // Section pliée par défaut, avec son résumé d'une ligne.
    const scenarios = panneau.locator("details.as-scenarios");
    await scenarios.getByText("Aucun segment rattaché à la révision 1", { exact: true }).waitFor();
    assert.equal(await scenarios.getAttribute("open"), null);
    await capture("scenarios-pliee");
    await scenarios.locator("summary").click();
    const groupe = scenarios.getByRole("group", { name: "Scénarios de site" });
    await groupe.getByText("Repère du site : non évalué. Le segment reste dans le repère et l’unité de sa source.", { exact: true }).waitFor();

    // Dessin sans segment pris en charge : non évalué, rattachement impossible.
    await groupe.getByLabel("Producteur").selectOption("01");
    await groupe.getByRole("combobox", { name: /^Source/ }).selectOption("variante-1");
    await groupe.getByText("Aucun segment pris en charge dans cette source : non évalué.", { exact: true }).waitFor();
    assert.equal(await groupe.getByRole("button", { name: /^Rattacher le segment/ }).isDisabled(), true);
    // Le reste de la source est compté et motivé, section pliée à cible de 44 px.
    const ecartes = groupe.locator("details.as-scenarios-ecartes");
    const resumeEcartes = ecartes.locator("summary").filter({ hasText: "3 éléments non proposés" });
    await resumeEcartes.waitFor();
    assert.equal(await ecartes.getAttribute("open"), null);
    assert.ok((await resumeEcartes.boundingBox()).height >= 44);
    await resumeEcartes.click();
    await ecartes.getByText("Autre objet qu’une ligne", { exact: true }).waitFor();
    await ecartes.getByText("Les deux extrémités sont au même point", { exact: true }).waitFor();
    await ecartes.getByText("cercle-1, texte-1", { exact: true }).waitFor();
    await capture("scenarios-ecartes");

    // Une source vide se distingue d'une source non prise en charge.
    await groupe.getByRole("combobox", { name: /^Source/ }).selectOption("variante-vide");
    await groupe.getByText("Cette source ne contient aucun segment.", { exact: true }).waitFor();
    assert.equal(await ecartes.count(), 0);

    // Sandbox : rattachement explicite, puis conflit après évolution de la planche.
    await groupe.getByLabel("Producteur").selectOption("00");
    await groupe.getByRole("combobox", { name: /^Source/ }).selectOption("planche-1");
    await groupe.getByLabel("Segment physique").selectOption("e1");
    assert.equal(await ecartes.count(), 0);
    assert.equal(recus.length, 0);
    await groupe.getByRole("button", { name: /^Rattacher le segment à la révision 1$/ }).click();
    await groupe.getByText("Segment rattaché à la révision enregistrée.", { exact: true }).waitFor();
    assert.deepEqual(envoi, { revisionEtude: 1, producteur: "00", sourceId: "planche-1", incarnationSource: INCARNATION, revisionSource: "3", objetId: "e1" });
    // La source par son nom et sa version ; les identifiants seulement dans « Références techniques ».
    await scenarios.getByRole("cell", { name: largeur <= 540 ? "Source Planche d’essai version 3" : "Planche d’essai version 3", exact: true }).waitFor();
    await scenarios.getByRole("cell", { name: largeur <= 540 ? "Repère et unité Local, 3D · m" : "Local, 3D · m", exact: true }).waitFor();
    assert.doesNotMatch(await scenarios.getByRole("table").innerText(), /planche-1|e1|local-3d/);
    assert.equal(await groupe.getByLabel("Segment physique").locator("option").nth(1).innerText(), "1 · (0 ; 0 ; 0) → (4,5 ; 0 ; 0) · m");
    const references = scenarios.locator("[data-scenarios-references]");
    await references.locator("summary").click();
    await references.getByText("planche-1 / 3 / e1", { exact: true }).waitFor();
    await scenarios.getByRole("table").getByText("(0 ; 0 ; 0) → (4,5 ; 0 ; 0)").waitFor();
    await scenarios.getByText("1 segment rattaché à la révision 1", { exact: true }).waitFor();
    assert.equal(await scenarios.getByText("L’auteur de la source n’est plus disponible.", { exact: true }).count(), 0);
    await capture("scenarios-depliee");
    await groupe.getByLabel("Segment physique").selectOption("e2");
    revisionPlanche = "4";
    await groupe.getByRole("button", { name: /^Rattacher le segment/ }).click();
    await groupe.getByText("Révision modifiée. Choisissez à nouveau la source et le segment.", { exact: true }).waitFor();
    assert.equal(recus.length, 1);
    // La planche a changé : son nom d'aujourd'hui n'est pas donné pour celui de la version rattachée.
    await scenarios.getByRole("cell", { name: largeur <= 540 ? "Source version 3 nom actuel : Planche d’essai" : "version 3 nom actuel : Planche d’essai", exact: true }).waitFor();
    await capture("scenarios-version-anterieure");

    // Compte de l'auteur supprimé : le reçu reste lisible et le dit.
    recus[0] = { ...recus[0], auteurDisponible: false };
    revisionPlanche = "3";
    auteurDisponible = false;
    await groupe.getByRole("combobox", { name: /^Source/ }).selectOption("");
    await groupe.getByRole("combobox", { name: /^Source/ }).selectOption("planche-1");
    await groupe.getByLabel("Segment physique").selectOption("e2");
    await groupe.getByRole("button", { name: /^Rattacher le segment/ }).click();
    await scenarios.getByText("L’auteur de la source n’est plus disponible.", { exact: true }).nth(1).waitFor();
    await capture("scenarios-auteur-indisponible");

    // Brouillon modifié après l'enregistrement : rattachement refusé tant qu'il n'est pas enregistré.
    await studio.getByLabel("Nom de l’étude", { exact: true }).fill("Étude modifiée");
    await studio.getByRole("button", { name: "Enregistrer le cadrage", exact: true }).click();
    await groupe.getByText("Enregistrez le brouillon avant de rattacher un scénario.", { exact: true }).waitFor();

    const largeurPage = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(largeurPage <= largeur, `débordement horizontal ${largeurPage} > ${largeur}`);
    assert.ok(!requetes.some(({ chemin }) => /^\/projects(?:\/|$)|^\/sandbox\/planches(?:\/|$)/.test(chemin)));
    const ecritures = requetes.filter(({ chemin, methode }) => /^\/studio05\/api\/scenarios|\/scenarios$/.test(chemin) && methode !== "GET" && methode !== "HEAD");
    assert.ok(ecritures.length === 3 && ecritures.every(({ chemin, methode }) => chemin === "/studio05/api/studies/41/scenarios" && methode === "POST"), JSON.stringify(ecritures));
    await page.close();
  }
  console.log("Studio 05 L11 : section pliée, segment Sandbox rattaché, Dessin non pris en charge, conflit de révision, brouillon modifié, 1 280 et 390 px.");
} finally {
  await browser.close();
}
