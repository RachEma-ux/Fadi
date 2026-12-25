/**
 * Recette autonome du panneau Escaliers V2 dans Chromium, sans API ni base.
 * Le Worker Planche est remplacé par les états contractuels ci-dessous ; aucun dessin natif n'est simulé.
 * CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/planche-escaliers-v2-carte.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const pages = new URL("../extensions/escaliers/pages/", import.meta.url);
const dossier = "https://escaliers.test/";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  for (const [langue, largeur] of [["fr", 320], ["en", 230]]) {
    const page = await browser.newPage({ viewport: { width: largeur, height: 1000 } });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    const asset = async (route) => {
      const name = new URL(route.request().url()).pathname.slice(1);
      const types = { "panneau.html": "text/html", "panneau.js": "text/javascript", "panneau.css": "text/css" };
      if (!Object.hasOwn(types, name)) return route.abort();
      await route.fulfill({ contentType: types[name] + "; charset=utf-8", body: readFileSync(new URL(name, pages), "utf8") });
    };
    await page.route(dossier + "**", asset);
    await page.addInitScript((langue) => {
      const t = (fr, en) => langue === "en" ? en : fr;
      window.appels = [];
      const numero = (s) => Number(String(s).replace(",", "."));
      const types = [
        { valeur: "droit", libelle: t("Droit", "Straight") },
        { valeur: "l", libelle: t("Quart tournant", "Quarter-turn") },
        { valeur: "courbe", libelle: t("Courbe", "Curved") },
        { valeur: "helicoidal", libelle: t("Hélicoïdal", "Spiral"), motif: t("Pas disponible", "Unavailable") },
        { valeur: "divergent", libelle: t("Double volée divergente", "Bifurcating") },
      ];
      const etat = (onglet, valeurs = {}, carteBim) => ({
        onglet, note: "Note conservée", resultats: [{ libelle: "Giron", valeur: "0,28 m" }], encart: "Règle conservée",
        formulaire: onglet === "generer" ? [
          { id: "type", libelle: t("Type", "Type"), valeur: valeurs.type || "droit", choix: types },
          { id: "hauteur", libelle: t("Hauteur (m)", "Height (m)"), valeur: valeurs.hauteur || "2,8" },
          { id: "nombre", libelle: "Nombre", valeur: valeurs.nombre || "16" },
          { id: "giron", libelle: "Giron", valeur: valeurs.giron || "0,28" },
          { id: "largeur", libelle: "Largeur", valeur: valeurs.largeur || "1,1" },
          { id: "epaisseur", libelle: t("Épaisseur (m)", "Thickness (m)"), valeur: "0,2" },
          { id: "materiau", libelle: t("Matériau", "Material"), valeur: "bois", choix: [{ valeur: "bois", libelle: t("Bois", "Timber") }] },
        ] : [],
        simulation: {
          type: valeurs.type || "droit", largeur: numero(valeurs.largeur || "1,1"), nombre: numero(valeurs.nombre || 16), giron: numero(valeurs.giron || "0,28"),
          marches: [{ contour: [[0, 0], [1, 0], [1, 0.25], [0, 0.25]], dessus: 0.18 }],
          coupe: (valeurs.type || "droit") === "droit" ? [[[0, 0], [0, 0.18], [0.28, 0.18]]] : undefined,
          previsualisation: { libelle: "Voir dans la Planche", motif: "Outil natif requis" },
        },
        carteBim, lignes: [], colonnes: [], page: 0, pages: 1,
      });
      window.fadi = {
        langue,
        surDonnees(fn) { window.donnees = fn; },
        async action(nom, donnees) {
          window.appels.push({ nom, donnees });
          if (nom === "poser-droit-natif") return { annule: true };
          if (nom === "poser-etude-native" && donnees.mode === "simulation") return {
            type: donnees.type, coupeDeveloppee: true, voleesProfil: 2,
            coupe: [[[0, 0], [0, 0.2], [0.3, 0.2]]],
          };
          if (nom === "poser-etude-native") return new Promise((resolve, reject) => {
            window.terminerPoseEtude = (issue) => {
              if (issue === "refus") reject(new Error(t("Pose refusée", "Placement declined")));
              else resolve({ annule: issue === "annulation" });
            };
          });
          if (window.bloquerCalcul && nom === "etat") {
            window.bloquerCalcul = false;
            await new Promise((resolve) => { window.libererCalcul = resolve; });
          }
          if (nom === "lire-etude-native" && window.lireDroit) return {
            type: "droit", contremarches: 16, hauteurM: 3, geometrie: "intacte",
            contexteDroit: { depart: { id: "n0", nom: "RDC", solFiniM: 0.08 }, arrivee: { id: "n1", nom: "R+1", solFiniM: null },
              materiau: { id: "mt1", nom: "Chêne" }, usage: "bureaux", exposition: null },
          };
          if (nom === "lire-etude-native") return {
            type: "courbe", contremarches: 16, hauteurM: 3, geometrie: "intacte", materiau: "acier", contexte: "exterieur",
          };
          return etat(donnees.onglet, donnees.valeurs);
        },
      };
      window.etatEscaliers = etat;
    }, langue);
    await page.goto(dossier + "panneau.html");
    await page.locator("[data-typologie='droit']").waitFor();
    assert.equal(await page.getByRole("tab").count(), 5);
    assert.equal(await page.locator("[data-typologie='droit']").getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("[data-typologie='helicoidal']").isDisabled(), true);
    assert.equal(await page.locator("#schema-simulation polyline").count(), 1);
    assert.equal(await page.locator("#apercu-natif button").first().isDisabled(), true);
    assert.equal(await page.locator(".regulateur input[type=range]").count(), 4);
    assert.equal(await page.locator("[data-typologie='droit'] svg polygon").count() > 10, true);
    await page.locator("#regulateur-largeur").evaluate((input) => { input.value = "1.25"; input.dispatchEvent(new Event("input", { bubbles:true })); });
    await page.waitForFunction(() => window.appels.at(-1).donnees.valeurs.largeur === "1.25");
    assert.equal(await page.locator("#champ-largeur").inputValue(), "1.25");
    await page.locator(".regulateurs>button").click();
    await page.waitForFunction(() => window.appels.at(-1).donnees.valeurs.hauteur === "5.50");
    assert.equal(await page.locator("#champ-nombre").inputValue(), "32");
    assert.equal(await page.locator("#champ-giron").inputValue(), "0.28625");
    const maximumWorker = Number(readFileSync(new URL("../extensions/escaliers/code.js", import.meta.url), "utf8")
      .match(/var MAX_MARCHES = (\d+);/)?.[1]);
    const curseurNombre = page.locator("#regulateur-nombre");
    assert.equal(Number(await curseurNombre.getAttribute("max")), maximumWorker);
    await page.locator("#champ-nombre").fill("45");
    assert.equal(Number(await curseurNombre.getAttribute("max")), maximumWorker);
    await curseurNombre.press("Home");
    await curseurNombre.press("End");
    await page.waitForFunction((n) => window.appels.at(-1)?.donnees.valeurs.nombre === String(n), maximumWorker);
    assert.equal(await page.locator("#champ-nombre").inputValue(), String(maximumWorker));
    await page.locator(".regulateurs>button").click();
    await page.waitForFunction(() => window.appels.at(-1)?.donnees.valeurs.nombre === "32");
    // Saisie et clic le même tour : la temporisation d'affichage ne peut pas fournir l'ancien 1,10 / 16 / 0,28.
    await page.evaluate(() => {
      for (const [id, v] of Object.entries({ largeur: "1,35", nombre: "18", giron: "0,31" })) {
        const champ = document.getElementById("champ-" + id);
        champ.value = v;
        champ.dispatchEvent(new Event("input", { bubbles: true }));
      }
      document.querySelector("#apercu-natif button:last-of-type").click();
    });
    await page.waitForFunction(() => window.appels.some((a) => a.nom === "poser-droit-natif"));
    assert.deepEqual(await page.evaluate(() => window.appels.filter((a) => a.nom === "poser-droit-natif").map((a) => a.donnees)), [
      { largeur: 1.35, contremarches: 18, giron: 0.31 },
    ]);
    // Un vieux calcul bloqué ne peut pas passer après une nouvelle saisie, même avant le prochain debounce.
    await page.waitForFunction(() => !document.querySelector("[data-poser-droit]").disabled);
    await page.evaluate(() => {
      window.bloquerCalcul = true;
      document.querySelector("[data-poser-droit]").click();
    });
    await page.waitForFunction(() => typeof window.libererCalcul === "function");
    await page.evaluate(() => {
      const champ = document.getElementById("champ-largeur");
      champ.value = "1,45";
      champ.dispatchEvent(new Event("input", { bubbles: true }));
      window.libererCalcul();
    });
    await page.waitForFunction(() => /invalides ou modifiés|invalid or changed/.test(document.getElementById("etat-pose-droit").textContent));
    assert.equal(await page.evaluate(() => window.appels.filter((a) => a.nom === "poser-droit-natif").length), 1);
    assert.equal(await page.locator("#carte-bim").isVisible(), true);
    assert.equal(await page.locator("#carte-bim button:disabled").count(), 6);
    await page.locator("[data-vue-simulation='coupe']").click();
    assert.equal(await page.locator("#schema-simulation polyline").count(), 1);
    // Un état plus ancien que la saisie (mêmes champs, libellés d'une autre typologie) redessine le formulaire : la valeur
    // que le Worker n'a pas encore reçue reste, et la frappe en cours continue dans le même champ (rouges de #919 et #936).
    const avantCourse = await page.evaluate(() => ["nombre", "giron"].map((id) => document.getElementById("champ-" + id).value));
    await page.locator("#champ-giron").focus();
    await page.locator("#champ-giron").evaluate((c) => c.select());
    await page.evaluate(() => {
      const nombre = document.getElementById("champ-nombre");
      nombre.value = "21";
      nombre.dispatchEvent(new Event("input", { bubbles: true }));
      const ancien = window.etatEscaliers("generer");
      for (const c of ancien.formulaire) if (c.id === "nombre" || c.id === "giron") c.libelle += " *";
      window.donnees(ancien);
    });
    assert.equal(await page.locator("label[for=champ-giron]").textContent(), "Giron *", "le formulaire a bien été redessiné");
    assert.equal(await page.locator("#champ-nombre").inputValue(), "21", "la saisie pas encore reçue reste");
    await page.keyboard.insertText("0,33");
    assert.equal(await page.locator("#champ-giron").inputValue(), "0,33", "la frappe continue dans le champ redessiné");
    await page.waitForFunction(() => { const v = window.appels.at(-1).donnees.valeurs; return v?.nombre === "21" && v.giron === "0,33"; });
    // La pose d'un droit envoie aussi la provenance : une saisie n'est jamais gardée comme valeur d'exemple.
    assert.ok(await page.evaluate(() => {
      const pose = window.appels.findIndex((a) => a.nom === "poser-droit-natif");
      return Array.isArray(window.appels.slice(0, pose).findLast((a) => a.nom === "etat").donnees.exemples);
    }));
    // Une fois reçue, la valeur du Worker fait foi de nouveau.
    await page.waitForFunction(() => document.querySelector("label[for=champ-giron]").textContent === "Giron");
    await page.evaluate(() => {
      const recu = window.etatEscaliers("generer", { nombre: "20" });
      recu.formulaire.find((c) => c.id === "nombre").libelle += " *";
      window.donnees(recu);
    });
    assert.equal(await page.locator("#champ-nombre").inputValue(), "20");
    await page.locator("#champ-nombre").fill(avantCourse[0]);
    await page.locator("#champ-giron").fill(avantCourse[1]);
    await page.locator("#champ-hauteur").fill("3,1");
    await page.locator("[data-typologie='l']").click();
    await page.waitForFunction(() => window.appels.at(-1).donnees.valeurs.type === "l");
    assert.equal(await page.locator("[data-typologie='l']").getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("#champ-hauteur").inputValue(), "3,1");
    assert.equal(await page.locator("#schema-simulation polyline").count(), 0);
    const appel = await page.evaluate(() => window.appels.at(-1));
    assert.equal(appel.donnees.valeurs.hauteur, "3,1");
    assert.equal(appel.donnees.valeurs.materiau, "bois");
    await page.locator("[data-vue-simulation='indicateurs']").click();
    assert.equal(await page.locator("#schema-simulation dd").textContent(), "0,28 m");
    await page.evaluate(() => window.donnees(window.etatEscaliers("generer", { type: "l" }, { titre: "Carte BIM", commandes: [
      { id: "modele-3d", libelle: "Modèle 3D", action: "modele-natif" },
      { id: "tremies", libelle: "Trémies", motif: "Dalle d’arrivée absente" },
    ] })));
    assert.equal(await page.locator("[data-commande-bim='tremies']").isDisabled(), true);
    assert.equal(await page.locator("#actions-carte-bim small").textContent(), "Dalle d’arrivée absente");
    assert.equal(await page.locator("canvas,iframe").count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.locator("[data-commande-bim='modele-3d']").click();
    await page.waitForFunction(() => window.appels.at(-1).nom === "modele-natif");
    await page.getByRole("tab").nth(2).click();
    await page.locator("#simulation").waitFor({ state: "hidden" });
    assert.equal(await page.locator("#encart").textContent(), "Règle conservée");
    assert.equal(await page.locator("#note").textContent(), "Note conservée");
    await page.getByRole("tab").nth(4).click();
    await page.locator("#actions-etudes-natives button").click();
    const statut = page.locator("#etat-etudes-natives");
    await statut.waitFor();
    assert.match(await statut.textContent(), langue === "fr" ? /Matériau déclaré : Acier.*Contexte déclaré : Extérieur/ : /Declared material : Steel.*Declared context : Exterior/);
    assert.match(await statut.textContent(), langue === "fr" ? /ne modifient pas l’apparence/ : /do not change the model appearance/);
    await page.evaluate(() => { window.lireDroit = true; });
    await page.locator("#actions-etudes-natives button").click();
    await statut.waitFor();
    const droit = await statut.textContent();
    assert.match(droit, /RDC.*R\+1.*Chêne/);
    assert.match(droit, langue === "fr" ? /Bureaux.*Non renseigné/ : /Offices.*Not provided/);
    assert.match(droit, langue === "fr" ? /R\+1 \(Non évalué\)/ : /R\+1 \(Not assessed\)/);
    await page.getByRole("tab").first().click();
    await page.locator("[data-typologie='divergent']").click();
    await page.locator("[data-vue-simulation='coupe']").click();
    await page.locator("#schema-simulation polyline").waitFor();
    assert.match(await page.locator("#legende-simulation").textContent(),
      langue === "fr" ? /même profil pour les deux volées/ : /Both flights share the same profile/);
    assert.equal(await page.evaluate(() =>
      window.appels.filter(a => a.nom === "poser-etude-native").every(a => a.donnees.mode === "simulation")), true);
    // Un rafraîchissement du Worker pendant l’accord natif est différé (E-16, 3a4cac4e) : le bouton n’est pas
    // reconstruit, reste désactivé, et l’état reçu s’applique à la fin de la pose.
    const boutonEtude = page.locator("#actions-etudes-natives button");
    const lancerEtude = async () => {
      await page.evaluate(() => { window.terminerPoseEtude = null; });
      await boutonEtude.click();
      await page.waitForFunction(() => typeof window.terminerPoseEtude === "function");
    };
    const changerEtude = (type) => page.evaluate((type) => {
      document.getElementById("champ-type").value = type;
      window.donnees(window.etatEscaliers("generer", { type }));
    }, type);
    const verifierRecu = (mot) => page.waitForFunction((mot) =>
      document.getElementById("etat-etudes-natives").textContent === mot, mot);
    await lancerEtude();
    await page.evaluate(() => { window.ancienBoutonEtude = document.querySelector("#actions-etudes-natives button"); });
    await changerEtude("courbe");
    assert.equal(await page.evaluate(() => window.ancienBoutonEtude.isConnected), true, "rendu différé pendant la pose");
    assert.equal(await boutonEtude.isDisabled(), true, "pas de deuxième pose après le rafraîchissement");
    assert.equal(await page.evaluate(() => window.appels.filter((a) => a.nom === "poser-etude-native" && a.donnees.mode !== "simulation").length), 1);
    await changerEtude("droit");
    await page.evaluate(() => window.terminerPoseEtude("succès"));
    const succès = langue === "fr" ? "Étude implantée" : "Study placed";
    await verifierRecu(succès);
    assert.equal(await statut.isVisible(), true);
    assert.equal(await boutonEtude.isVisible(), false, "le reçu ne rend pas la pose native disponible pour un type historique");
    await changerEtude("divergent");
    assert.equal(await statut.textContent(), succès);
    await lancerEtude();
    await page.evaluate(() => window.terminerPoseEtude("annulation"));
    await verifierRecu(langue === "fr" ? "Pose annulée" : "Placement cancelled");
    await lancerEtude();
    await page.evaluate(() => window.terminerPoseEtude("refus"));
    await verifierRecu(langue === "fr" ? "Pose refusée" : "Placement declined");
    // Revue F2 (clavier) : les trois boutons de pose sont atteints au Tab et activés au clavier, sans raccourci dédié,
    // et un rafraîchissement du Worker pendant le focus rend le focus au bouton reconstruit.
    const atteindreAuTab = async (selecteur) => {
      await page.evaluate(() => document.activeElement?.blur());
      for (let i = 0; i < 150; i++) {
        await page.keyboard.press("Tab");
        if (await page.evaluate((s) => !!document.activeElement?.matches(s), selecteur)) return;
      }
      throw new Error("bouton non atteint au Tab : " + selecteur);
    };
    const focusSur = (selecteur) => page.evaluate((s) => !!document.activeElement?.matches(s), selecteur);
    const nombreAppels = (nom) => page.evaluate((nom) => window.appels.filter((a) => a.nom === nom && a.donnees.mode !== "simulation").length, nom);
    await changerEtude("divergent");
    await atteindreAuTab("[data-poser-etude]");
    await changerEtude("divergent");
    assert.equal(await focusSur("[data-poser-etude]"), true, "focus gardé sur Poser l’étude après rafraîchissement");
    await page.evaluate(() => { window.terminerPoseEtude = null; });
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => typeof window.terminerPoseEtude === "function");
    await page.evaluate(() => window.terminerPoseEtude("annulation"));
    await verifierRecu(langue === "fr" ? "Pose annulée" : "Placement cancelled");
    assert.equal(await focusSur("[data-poser-etude]"), true, "focus rendu au bouton après la pose");
    await changerEtude("droit");
    await page.locator("[data-poser-droit]:not(:disabled)").waitFor();
    await atteindreAuTab("[data-poser-droit]");
    const droitsAvant = await nombreAppels("poser-droit-natif");
    await changerEtude("droit");
    assert.equal(await focusSur("[data-poser-droit]"), true, "focus rendu au bouton Poser un droit reconstruit");
    await page.keyboard.press("Enter");
    await page.waitForFunction((n) => window.appels.filter((a) => a.nom === "poser-droit-natif").length > n, droitsAvant);
    await changerEtude("l");
    await page.locator("[data-poser-forme-native]").waitFor();
    await atteindreAuTab("[data-poser-forme-native]");
    await changerEtude("l");
    assert.equal(await focusSur("[data-poser-forme-native]"), true, "focus rendu au bouton de forme native reconstruit");
    await page.keyboard.press("Space");
    await page.waitForFunction(() => window.appels.some((a) => a.nom === "poser-forme-escalier-native"));
    assert.deepEqual(erreurs, []);
    await page.close();
    console.log("✓ " + langue + ", " + largeur + " px : typologies, paramètres, vues 2D, actions BIM conditionnelles");
  }
} finally {
  await browser.close();
}
