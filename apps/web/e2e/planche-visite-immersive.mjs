/**
 * A12 et A16b : visites natives, préparation d'un parcours et sauvegarde de sa liste ordonnée.
 * Le témoin est enregistré dans la Planche du compte de recette par l'API publique,
 * puis ouvert depuis le menu normal. Aucun remplacement du graphe ou du rendu.
 * BASE_URL=http://localhost:3001 node apps/web/e2e/planche-visite-immersive.mjs
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-visite-immersive";
const ORIGINE = new URL(BASE).origin;
mkdirSync(OUT, { recursive: true });

const { ajouterNiveau, modifierSolFini, ajouterRectangle, creerLocal, modeleVide, poserMurs, poserBaie, poserEscalier, construireGrapheVisite, v3 } =
  await tsImport("@parcours/sandbox-planche-model", import.meta.url);
function valeur(resultat) {
  assert(resultat.ok, JSON.stringify(resultat));
  return resultat;
}

function temoin() {
  const niveau = valeur(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 }));
  let modele = valeur(modifierSolFini(niveau.modele, niveau.id, 0)).modele;
  function local(numero, nom, x, z = 0) {
    const sol = ajouterRectangle(modele, v3(x, 0, z), v3(4, 0, 0), v3(0, 4, 0)).modele;
    const face = Object.keys(sol.racine.faces).find((id) => !modele.racine.faces[id]);
    assert(face, "Face du local de recette");
    const l = valeur(creerLocal(sol, face, { numero, nom, hauteur: 3 }));
    modele = l.modele;
    return l.id;
  }
  const depart = local("A", "Hall", 0);
  const arrivee = local("B", "Atelier", 4.2);
  const isole = local("C", "Réserve", 24);
  const mur = valeur(poserMurs(modele, [[v3(4.1, 0, 0), v3(4.1, 4, 0)]], { epaisseur: 0.2, hauteur: 3, reference: "axe" }));
  modele = valeur(poserBaie(mur.modele, mur.ids[0], {
    genre: "porte", distance: 1, largeur: 1, hauteur: 2.1, allege: 0, vantaux: 1, main: "gauche", cote: "gauche",
  })).modele;
  const haut = valeur(ajouterNiveau(modele, { nom: "Étage de la recette", altitude: 3, hauteur: 3 }));
  modele = valeur(modifierSolFini(haut.modele, haut.id, 0)).modele;
  const galerie = local("D", "Galerie", 12.2, 3);
  modele = valeur(poserEscalier(modele, v3(8.2, 2, 0), v3(12.2, 2, 0), {
    depart: niveau.id, arrivee: haut.id, largeur: 1, contremarches: 15, paillasse: 0.2,
  })).modele;
  const graphe = construireGrapheVisite(modele);
  assert(graphe.liaisons.some((l) => l.genre === "escalier" && [l.de, l.vers].includes(galerie) && [l.de, l.vers].includes(arrivee)),
    "Le témoin comporte un escalier qualifié de l’atelier à la galerie");
  return { modele, niveau: niveau.id, depart, arrivee, isole, haut: haut.id, galerie };
}

const LANGUES = [
  {
    langue: "fr", titre: "Visite virtuelle", guidee: "Guidée", avancer: "Avancer",
    inaccessible: "La destination est inaccessible.", pause: "Mettre en pause", reprendre: "Reprendre",
    preparer: "Préparer un parcours", nomParcours: "Nom du parcours", aucuneEtape: "Aucune étape", troisieme: "Étape 3 sur 3, Galerie", sansLocal: /Aucun local dans cette Planche/, ajouter: "Ajouter le local", etapes: "Étapes du parcours",
    monter: "Monter cette étape", descendre: "Descendre cette étape", retirer: "Retirer cette étape",
    previsualiser: "Prévisualiser", revenir: "Retour à la préparation", suivant: "Étape suivante du parcours",
    precedent: "Étape précédente du parcours", enregistrer: "Enregistrer", enregistre: "Parcours enregistré.",
    conflit: "Ce parcours a été modifié par une autre personne.", garder: "Garder ma version", prendre: "Prendre la sienne",
    revision: "Le dessin a changé. Revérifiez les passages.", reverifier: "Revérifier les passages",
  },
  {
    langue: "en", titre: "Virtual tour", guidee: "Guided", avancer: "Move forward",
    inaccessible: "The destination cannot be reached.", pause: "Pause", reprendre: "Resume",
    preparer: "Prepare a route", nomParcours: "Route name", aucuneEtape: "No stops", troisieme: "Stop 3 of 3, Galerie", sansLocal: /This Planche has no rooms/, ajouter: "Add room", etapes: "Route stops",
    monter: "Move this stop up", descendre: "Move this stop down", retirer: "Remove this stop",
    previsualiser: "Preview", revenir: "Back to editing", suivant: "Next stop",
    precedent: "Previous stop", enregistrer: "Save", enregistre: "Route saved.",
    conflit: "This route was changed by someone else.", garder: "Keep my version", prendre: "Take theirs",
    revision: "The drawing changed. Check the connections again.", reverifier: "Check connections again",
  },
];
const ECRANS = [
  { nom: "bureau", width: 1280, height: 900, tactile: false },
  { nom: "telephone", width: 390, height: 844, tactile: true },
];
const PROFILS = ECRANS.flatMap((ecran) => LANGUES.map((langue) => ({ ...ecran, ...langue, nom: ecran.nom + "-" + langue.langue })));
const dessin = temoin();
const etat = (page) => page.evaluate(() => {
  const p = window.fadiPlanche;
  return { modele: p.modele(), selection: p.selection(), pas: p.pas(), camera: p.camera(), contexte: p.contexteTravail() };
});

async function recette(browser, profil) {
  const optionsContexte = {
    viewport: { width: profil.width, height: profil.height },
    deviceScaleFactor: 1, hasTouch: profil.tactile, isMobile: profil.tactile,
    locale: profil.langue === "en" ? "en-GB" : "fr-CH",
    reducedMotion: profil.tactile ? "reduce" : "no-preference",
  };
  const context = await browser.newContext(optionsContexte);
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.goto(BASE + "/inscription");
    if (profil.langue === "en") {
      await page.locator("[data-choix-langue]:visible").first().selectOption("en");
      await page.waitForFunction(() => document.documentElement.lang === "en");
    }
    await inscrireDansLaPage(page, "a12-" + randomUUID() + "@example.com", "planche-a12-ci-123", BASE, { dejaSurLaPage: true });
    await page.waitForURL(/\/(accueil|projets)$/);

    const id = randomUUID();
    const urlPlanche = BASE + "/sandbox/planches/" + id;
    const r = await context.request.put(urlPlanche, {
      headers: { origin: ORIGINE },
      data: { nom: "Témoin A12", modele: dessin.modele, versionBase: 0, operations: [] },
    });
    assert(r.ok(), "Enregistrement de la Planche témoin : " + r.status() + " " + await r.text());
    await page.goto(BASE + "/sandbox");
    const vue = page.locator("[data-planche-vue]");
    await vue.locator("canvas").waitFor();
    await page.waitForFunction(() => !!window.fadiPlanche);
    const ouvrirDessin = async (cible) => {
      await cible.locator("[data-planche-menu-ouvrir]").click();
      await cible.locator('[data-planche-menu-item="ouvrir"]').click();
      await cible.locator('[data-planche-ouvrir-compte="' + id + '"]').click();
      await cible.waitForFunction((ids) => ids.every((id) => window.fadiPlanche?.modele().annotations?.locaux?.[id]),
        [dessin.depart, dessin.arrivee, dessin.isole, dessin.galerie]);
    };
    await ouvrirDessin(page);

    const visite = page.locator("[data-planche-visite]");
    const raccourci = async (cible) => {
      await cible.keyboard.press("Control+Shift+Space");
      await cible.keyboard.press("Shift+KeyM");
      return cible.locator('[data-planche-deux-temps-commande="visite-virtuelle"]');
    };
    const ouvrir = async (cible) => {
      if (profil.tactile) {
        await cible.locator("[data-planche-loupe-bouton]").tap();
        const categorie = cible.locator('[data-outils-famille="matieres-rendu"]');
        if (await categorie.getAttribute("aria-expanded") === "false") await categorie.tap();
        await cible.locator('[data-outils-commande="visite-virtuelle"]').tap();
      } else {
        await cible.locator("[data-planche-vue]").focus();
        await (await raccourci(cible)).waitFor();
        await cible.keyboard.press("Shift+KeyZ");
      }
      const ouverte = cible.locator("[data-planche-visite]");
      await ouverte.waitFor();
      return ouverte;
    };
    const ouvrirVisiteCourante = async () => {
      const ouverte = await ouvrir(page);
      assert.equal(await ouverte.getByRole("heading", { name: profil.titre, exact: true }).count(), 1);
    };
    const activer = async (cible) => {
      await cible.locator("[data-planche-menu-ouvrir]").click();
      await cible.locator('[data-planche-menu-item="extensions"]').click();
      await cible.locator('[data-planche-extensions-etat="compte"]').waitFor();
      const inter = cible.locator('[data-planche-extension-interrupteur="visite-virtuelle"]');
      const active = await inter.getAttribute("aria-checked") === "true";
      if (cible === page) assert.equal(active, false);
      if (!active) await inter.click();
      await cible.waitForFunction(() => document.querySelector('[data-planche-extension-interrupteur="visite-virtuelle"]')?.getAttribute("aria-checked") === "true");
      await cible.locator("[data-planche-extensions-fermer]").click();
    };
    if (!profil.tactile) {
      await vue.focus();
      const commande = await raccourci(page);
      assert.equal(await commande.count(), 0, "Commande masquée avant l'activation");
      await page.keyboard.press("Shift+KeyZ");
      assert.equal(await visite.count(), 0);
    }
    await activer(page);
    if (!profil.tactile) {
      await vue.focus();
      await page.keyboard.press("Control+a");
      await page.waitForFunction(() => window.fadiPlanche.selection().length > 0);
    }

    await ouvrirVisiteCourante();
    const quitter = visite.locator("[data-planche-visite-quitter]");
    await page.waitForFunction(() => document.activeElement?.hasAttribute("data-planche-visite-quitter"));
    const cadre = await visite.locator(".planche-visite-panneau").boundingBox();
    assert(cadre && cadre.x >= 0 && cadre.y >= 0 && cadre.x + cadre.width <= profil.width + 1
      && cadre.y + cadre.height <= profil.height + 1, "Panneau entièrement visible");
    const niveauVisite = visite.locator("[data-planche-visite-niveau]");
    const departVisite = visite.locator("[data-planche-visite-depart]");
    assert.equal(await niveauVisite.inputValue(), dessin.haut, "La visite propose d’abord le niveau le plus haut");
    assert.equal(await departVisite.inputValue(), dessin.galerie);
    assert.equal(await departVisite.locator("option").count(), 1);
    await niveauVisite.selectOption(dessin.niveau);
    assert.equal(await departVisite.locator("option").count(), 3, "Le RDC propose les trois locaux du témoin");
    await departVisite.selectOption(dessin.depart);
    await page.screenshot({ path: OUT + "/" + profil.nom + "-preparation.png" });
    const avant = await etat(page);
    await visite.locator("[data-planche-visite-demarrer]").click();
    await page.locator('[data-planche-visite="libre"]').waitFor();
    await visite.locator('[data-planche-visite-local="' + dessin.depart + '"]').waitFor();
    const auDepart = (await etat(page)).camera;
    assert.notDeepEqual(auDepart, avant.camera);
    const avancer = visite.getByRole("button", { name: profil.avancer, exact: true });
    const commande = await avancer.boundingBox();
    assert(commande && commande.width >= 44 && commande.height >= 44, "Cible de marche d'au moins 44 px");
    if (profil.tactile) await avancer.tap();
    else {
      await page.keyboard.press("Delete");
      await page.keyboard.press("ArrowUp");
    }
    assert.notDeepEqual((await etat(page)).camera, auDepart);
    if (!profil.tactile) {
      const obstacle = visite.locator("[data-planche-visite-motif]");
      for (let pas = 0; pas < 150 && !await obstacle.isVisible(); pas++) await page.keyboard.press("ArrowUp");
      await obstacle.waitFor();
      const limite = (await etat(page)).camera;
      await page.keyboard.press("ArrowUp");
      assert.deepEqual((await etat(page)).camera, limite, "La caméra ne franchit pas la limite");
    }
    // Mini-plan et nom sur la porte : au doigt au téléphone, au clavier sur ordinateur.
    const plan = visite.locator("[data-visite-plan]");
    const lieu = (id) => visite.locator('[data-planche-visite-local="' + id + '"]');
    const libre = page.locator('[data-planche-visite="libre"]');
    await page.waitForFunction(() => document.querySelector("[data-visite-plan-visiteur]"));
    await page.screenshot({ path: OUT + "/" + profil.nom + "-mini-plan.png" });
    const piece = (id) => plan.locator('path[data-visite-plan-piece="' + id + '"]');
    if (profil.tactile) {
      await plan.locator("[data-visite-plan-foyer]").tap();
      await piece(dessin.isole).tap();
      await plan.locator("[data-visite-plan-raison]").waitFor();
      assert.equal(await plan.locator('[data-visite-plan-aller="aPied"]').count(), 0, "Pièce isolée : pas de trajet à pied");
      await page.screenshot({ path: OUT + "/" + profil.nom + "-plan.png" });
      await plan.locator('[data-visite-plan-aller="direct"]').tap();
      await lieu(dessin.isole).waitFor();
      await plan.locator("[data-visite-plan-foyer]").tap();
      await piece(dessin.depart).tap();
      await plan.locator('[data-visite-plan-aller="direct"]').tap();
      await lieu(dessin.depart).waitFor();
    } else {
      // Sous la souris, chaque bouton garde un texte lisible (contraste 4,5 au moins sur son propre fond).
      const lisibles = async () => {
        for (const bouton of await visite.locator("button:enabled").all()) {
          await bouton.hover();
          await page.waitForTimeout(250);
          const contraste = await bouton.evaluate((b) => {
            const toile = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d");
            const clarte = (couleur) => {
              toile.clearRect(0, 0, 1, 1);
              toile.fillStyle = couleur;
              toile.fillRect(0, 0, 1, 1);
              const [r, v, bleu] = [...toile.getImageData(0, 0, 1, 1).data].map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
              return 0.2126 * r + 0.7152 * v + 0.0722 * bleu;
            };
            const [a, c] = [clarte(getComputedStyle(b).color), clarte(getComputedStyle(b).backgroundColor)].sort((x, y) => y - x);
            return (a + 0.05) / (c + 0.05);
          });
          assert(contraste >= 4.5, "Bouton lisible au survol : " + (await bouton.innerText() || await bouton.getAttribute("aria-label")) + " " + contraste.toFixed(1));
        }
      };
      await lisibles();
      await page.keyboard.press("p");
      await piece(dessin.arrivee).click();
      await lisibles();
      await page.keyboard.press("Escape");
      await page.keyboard.press("p");
      const atteindre = async (selecteur) => {
        for (let i = 0; i < 20 && !await page.evaluate((s) => document.activeElement?.matches(s), selecteur); i++) await page.keyboard.press("Tab");
        assert(await page.evaluate((s) => document.activeElement?.matches(s), selecteur), "Atteint au clavier : " + selecteur);
      };
      await atteindre('path[data-visite-plan-piece="' + dessin.arrivee + '"]');
      await page.keyboard.press("Enter");
      await page.screenshot({ path: OUT + "/" + profil.nom + "-plan.png" });
      assert(await quitter.isVisible(), "Quitter reste visible à côté du plan");
      await atteindre('[data-visite-plan-aller="aPied"]');
      await page.keyboard.press("Enter");
      await lieu(dessin.arrivee).waitFor();
      await libre.waitFor();
      // Échap réduit le plan, puis quitte la visite.
      await page.keyboard.press("p");
      await page.locator('[data-visite-plan="ouvert"]').waitFor();
      await page.keyboard.press("Escape");
      await page.locator('[data-visite-plan="reduit"]').waitFor();
      assert.equal(await visite.count(), 1, "Échap sur le plan ne quitte pas la visite");
    }
    // Le nom de la pièce voisine se lit sur la porte ; le toucher y conduit.
    const voisine = profil.tactile ? dessin.arrivee : dessin.depart;
    const porte = visite.locator('[data-visite-porte="' + voisine + '"]');
    const rotation = await visite.locator(".planche-visite-rotation").boundingBox();
    const milieu = { x: rotation.x + rotation.width * 0.5, y: rotation.y + rotation.height * 0.35 };
    for (let i = 0; i < 40 && !await porte.count(); i++) {
      await page.mouse.move(milieu.x, milieu.y);
      await page.mouse.down();
      await page.mouse.move(milieu.x + 60, milieu.y, { steps: 2 });
      await page.mouse.up();
      await page.waitForTimeout(60);
    }
    await porte.waitFor();
    await page.screenshot({ path: OUT + "/" + profil.nom + "-porte.png" });
    await porte.click();
    await lieu(voisine).waitFor();
    await libre.waitFor();
    if (profil.tactile) await quitter.tap();
    else await page.keyboard.press("Escape");
    await visite.waitFor({ state: "detached" });
    const selecteurFocus = profil.tactile ? "[data-planche-loupe-bouton]" : "[data-planche-vue]";
    await page.waitForFunction((sel) => document.activeElement?.matches(sel), selecteurFocus);
    assert.deepEqual(await etat(page), avant, "Caméra, dessin, sélection, contexte et historique restaurés");

    await ouvrirVisiteCourante();
    await visite.getByRole("button", { name: profil.guidee, exact: true }).click();
    await niveauVisite.selectOption(dessin.niveau);
    await departVisite.selectOption(dessin.depart);
    const destination = visite.locator("[data-planche-visite-destination]");
    await destination.selectOption(dessin.isole);
    await visite.locator("[data-planche-visite-demarrer]").click();
    await visite.getByText(profil.inaccessible, { exact: true }).waitFor();
    assert.deepEqual(await etat(page), avant, "Destination inaccessible sans effet sur la caméra");
    await destination.selectOption(dessin.arrivee);
    await visite.locator("[data-planche-visite-demarrer]").click();
    const pause = visite.getByRole("button", { name: profil.pause, exact: true });
    await pause.click();
    const reprendre = visite.getByRole("button", { name: profil.reprendre, exact: true });
    assert.equal(await reprendre.getAttribute("aria-pressed"), "true");
    const figee = (await etat(page)).camera;
    await page.evaluate(() => new Promise((resoudre) => requestAnimationFrame(() => requestAnimationFrame(resoudre))));
    assert.deepEqual((await etat(page)).camera, figee);
    await reprendre.click();
    await visite.locator('[data-planche-visite-local="' + dessin.arrivee + '"]').waitFor();
    await page.waitForFunction(() => document.querySelector("[data-planche-visite-pause]")?.disabled);
    await page.screenshot({ path: OUT + "/" + profil.nom + "-arrivee.png" });
    await quitter.click();
    await visite.waitFor({ state: "detached" });
    assert.deepEqual(await etat(page), avant, "Sortie de la visite guidée sans mutation du dessin ni de l'historique");
    const relue = await context.request.get(urlPlanche);
    assert(relue.ok(), "Lecture de la Planche témoin");
    assert.equal((await relue.json()).version, 1, "Les visites A12 ne sont pas des éditions");

    await ouvrirVisiteCourante();
    await visite.getByRole("button", { name: profil.preparer, exact: true }).click();
    const designer = visite.locator("[data-planche-parcours]");
    const bouton = (name) => designer.getByRole("button", { name, exact: true });
    const rangees = designer.getByRole("list", { name: profil.etapes }).getByRole("listitem");
    const noms = () => rangees.locator("strong").allTextContents();
    const nom = designer.getByRole("textbox", { name: profil.nomParcours });
    const niveaux = designer.locator("select").nth(0);
    const locaux = designer.locator("select").nth(1);
    const ajouter = async (niveau, idLocal) => {
      await niveaux.selectOption(niveau);
      await locaux.selectOption(idLocal);
      await bouton(profil.ajouter).click();
    };
    const sectionEtapes = designer.locator('[data-section-pliable="parcours-etapes"]');
    assert.equal(await sectionEtapes.getAttribute("open"), null, "Étapes pliées à l'ouverture");
    assert.equal((await sectionEtapes.locator(".planche-section-resume").textContent()).trim(), profil.aucuneEtape);
    await nom.fill("Parcours témoin A16b");
    assert(await bouton(profil.previsualiser).isDisabled(), "Un parcours vide ne se joue pas");
    await ajouter(dessin.niveau, dessin.depart);
    await rangees.nth(0).getByRole("button", { name: profil.retirer, exact: true }).waitFor(); // la première étape ouvre la section
    assert.match(await page.evaluate(() => document.activeElement?.getAttribute("data-parcours-focus") ?? ""), /-retirer$/, "Le focus suit l'étape ajoutée");
    await ajouter(dessin.niveau, dessin.isole);
    await designer.getByText(profil.inaccessible, { exact: true }).waitFor();
    assert(await bouton(profil.previsualiser).isDisabled() && await bouton(profil.enregistrer).isDisabled());
    assert.equal(await rangees.nth(1).getAttribute("data-refuse"), "true");
    await rangees.nth(1).getByRole("button", { name: profil.retirer, exact: true }).click();
    await ajouter(dessin.haut, dessin.galerie);
    await ajouter(dessin.niveau, dessin.arrivee);
    await rangees.nth(2).getByRole("button", { name: profil.monter, exact: true }).click();
    assert.deepEqual(await noms(), ["Hall", "Atelier", "Galerie"]);
    await rangees.nth(1).getByRole("button", { name: profil.descendre, exact: true }).click();
    assert.deepEqual(await noms(), ["Hall", "Galerie", "Atelier"]);
    await rangees.nth(2).getByRole("button", { name: profil.monter, exact: true }).click();
    const panneau = await visite.locator(".planche-visite-panneau").boundingBox();
    assert(panneau && panneau.x >= 0 && panneau.x + panneau.width <= profil.width + 1
      && panneau.y >= 0 && panneau.y + panneau.height <= profil.height + 1, "Designer dans le viewport");
    const boutonAjout = await bouton(profil.ajouter).boundingBox();
    assert(boutonAjout && boutonAjout.width >= 44 && boutonAjout.height >= 44, "Cible tactile de 44 px");
    const pied = await designer.locator("footer button").evaluateAll((l) => l.map((b) => Math.round(b.getBoundingClientRect().top)));
    assert(pied.length === 3 && new Set(pied).size === 1, "Les trois boutons tiennent sur une ligne");
    await page.screenshot({ path: OUT + "/" + profil.nom + "-parcours-preparation.png" });

    await bouton(profil.previsualiser).click();
    await designer.locator('[data-planche-parcours-arret="0"]').waitFor();
    await bouton(profil.pause).click();
    const cameraPause = (await etat(page)).camera;
    await page.evaluate(() => new Promise((resoudre) => requestAnimationFrame(() => requestAnimationFrame(resoudre))));
    assert.deepEqual((await etat(page)).camera, cameraPause, "L’aperçu en pause ne déplace pas la caméra");
    await bouton(profil.suivant).click();
    await designer.locator('[data-planche-parcours-arret="1"]').waitFor();
    await bouton(profil.precedent).click();
    await designer.locator('[data-planche-parcours-arret="0"]').waitFor();
    assert.equal((await etat(page)).pas, avant.pas, "L’aperçu et les sauts sont sans effet sur l’historique");
    await bouton(profil.reprendre).click();
    await designer.locator('[data-planche-parcours-arret="2"]').waitFor();
    const z = (await etat(page)).camera.position.z;
    const oeil = await page.evaluate(() => window.fadiPlanche.hauteurOeil());
    assert(Math.abs(z - oeil - 3) < 1e-6, "La galerie est atteinte par le franchissement A12");
    const sectionLecture = designer.locator('[data-section-pliable="parcours-lecture"]');
    assert.equal(await sectionLecture.getAttribute("open"), null, "Aperçu : liste pliée, la vue reste visible");
    assert.equal((await sectionLecture.locator(".planche-section-resume").textContent()).trim(), profil.troisieme);
    await page.screenshot({ path: OUT + "/" + profil.nom + "-parcours-apercu.png" });
    await bouton(profil.revenir).click();
    assert.deepEqual(await etat(page), avant, "Le retour rend l’état initial de la vue et du document");
    await page.waitForFunction(() => document.activeElement?.textContent?.trim().match(/^(Prévisualiser|Preview)$/));

    const sauvegarde = page.waitForResponse((reponse) => reponse.url() === urlPlanche && reponse.request().method() === "PUT");
    await bouton(profil.enregistrer).click();
    await designer.getByText(profil.enregistre, { exact: true }).waitFor();
    assert((await sauvegarde).ok(), "Écriture du parcours par Planche");
    const sauvegardeRelue = await context.request.get(urlPlanche);
    assert(sauvegardeRelue.ok());
    const documentSauve = await sauvegardeRelue.json();
    const parcours = { nom: "Parcours témoin A16b", locaux: [dessin.depart, dessin.arrivee, dessin.galerie] };
    assert.deepEqual(documentSauve.modele.annotations.parcoursVisite, parcours);
    assert.equal(documentSauve.version, 2, "Une seule édition persistée");
    assert.equal((await etat(page)).pas, avant.pas + 1);
    if (!profil.tactile) {
      await bouton(profil.previsualiser).click();
      await designer.locator('[data-planche-parcours-arret="0"]').waitFor();
      // La commande réelle change la révision, comme le ferait une opération reçue pendant le dialogue modal.
      const actionHistorique = async (action) => {
        const ecriture = page.waitForResponse((reponse) => reponse.url() === urlPlanche && reponse.request().method() === "PUT");
        await page.locator("button[data-planche-" + action + "]").first().evaluate((b) => {
          if (b.disabled) throw new Error("Commande d’historique indisponible");
          b.click();
        });
        assert((await ecriture).ok());
      };
      await actionHistorique("annuler");
      const conflit = designer.getByText(profil.conflit, { exact: true });
      await conflit.waitFor();
      assert(await bouton(profil.previsualiser).isDisabled(), "La révision invalide l’aperçu");
      assert.deepEqual((await etat(page)).camera, avant.camera, "La révision restitue la caméra initiale");
      await actionHistorique("retablir");
      await designer.getByText(profil.revision, { exact: true }).waitFor();
      assert(await bouton(profil.previsualiser).isDisabled(), "Le rétablissement exige encore une revérification");
      await bouton(profil.reverifier).click();
      assert.equal(await bouton(profil.previsualiser).isEnabled(), true);

      // Le parcours enregistré change pendant la préparation : rien n'est remplacé sans choix.
      const enregistrePar = () => page.evaluate(() => window.fadiPlanche.modele().annotations.parcoursVisite.nom);
      const secondeEcriture = page.waitForResponse((reponse) => reponse.url() === urlPlanche && reponse.request().method() === "PUT");
      await nom.fill("Tour 2");
      await bouton(profil.enregistrer).click();
      assert((await secondeEcriture).ok());
      await nom.fill("Ma version");
      await actionHistorique("annuler");
      await conflit.waitFor();
      assert(await bouton(profil.enregistrer).isDisabled(), "Aucun enregistrement avant le choix");
      await page.screenshot({ path: OUT + "/" + profil.nom + "-parcours-modifie.png" });
      await bouton(profil.garder).click();
      await conflit.waitFor({ state: "detached" });
      assert.equal(await nom.inputValue(), "Ma version");
      assert(await bouton(profil.enregistrer).isEnabled());
      assert.equal(await enregistrePar(), "Parcours témoin A16b", "Garder sa version n'écrit rien");
      await actionHistorique("retablir");
      await conflit.waitFor();
      await bouton(profil.prendre).click();
      await conflit.waitFor({ state: "detached" });
      assert.equal(await nom.inputValue(), "Tour 2", "La version enregistrée remplace la préparation");
      await actionHistorique("annuler");
      await conflit.waitFor();
      await bouton(profil.prendre).click();
      assert.equal(await nom.inputValue(), "Parcours témoin A16b");
    }

    // Échap ferme d'abord l'aperçu, puis demande avant de perdre une préparation non enregistrée.
    const sortie = visite.locator("[data-planche-parcours-sortie-confirmation]");
    await nom.fill("Non enregistré");
    await bouton(profil.previsualiser).click();
    await designer.locator('[data-planche-parcours-arret="0"]').waitFor();
    await page.keyboard.press("Escape");
    await visite.locator('[data-planche-parcours="preparation"]').waitFor({ timeout: 5000 });
    assert.equal(await nom.inputValue(), "Non enregistré", "L'aperçu fermé rend la préparation");
    await page.keyboard.press("Escape");
    await sortie.waitFor();
    await page.screenshot({ path: OUT + "/" + profil.nom + "-parcours-sortie.png" });
    await page.keyboard.press("Escape");
    await sortie.waitFor({ state: "detached" });
    assert.equal(await nom.inputValue(), "Non enregistré", "Échap sur la question garde la préparation");
    await quitter.click();
    await visite.locator("[data-planche-parcours-sortie-confirmer]").click();
    await visite.waitFor({ state: "detached" });
    // Reconnexion avec les cookies de session uniquement, dans un contexte sans copie du dessin.
    const relecture = await browser.newContext({
      ...optionsContexte,
      storageState: { cookies: await context.cookies(BASE), origins: [] },
    });
    try {
      const reluePage = await relecture.newPage();
      reluePage.on("pageerror", (e) => erreurs.push(e.message));
      if (profil.langue === "en") {
        await reluePage.goto(BASE + "/accueil");
        await reluePage.evaluate(() => window.localStorage.setItem("fadi.langue", "en"));
      }
      await reluePage.goto(BASE + "/sandbox");
      await reluePage.locator("[data-planche-vue] canvas").waitFor();
      await reluePage.waitForFunction(() => !!window.fadiPlanche);
      // Planche neuve, sans local : le préparateur dit quoi faire.
      await activer(reluePage);
      const visiteVide = await ouvrir(reluePage);
      await visiteVide.locator("[data-planche-parcours-ouvrir]").click();
      assert.match(await visiteVide.locator('[data-planche-parcours="vide"]').textContent(), profil.sansLocal);
      await reluePage.screenshot({ path: OUT + "/" + profil.nom + "-parcours-sans-local.png" });
      await visiteVide.locator("[data-planche-visite-quitter]").click();
      await visiteVide.waitFor({ state: "detached" });
      const lectureServeur = reluePage.waitForResponse((r) => r.url() === urlPlanche && r.request().method() === "GET");
      await ouvrirDessin(reluePage);
      const reponse = await lectureServeur;
      assert(reponse.ok(), "Réouverture du dessin depuis le compte");
      assert.deepEqual((await reponse.json()).modele.annotations.parcoursVisite, parcours);

      await activer(reluePage);
      const visiteRelue = await ouvrir(reluePage);
      await visiteRelue.locator("[data-planche-parcours-ouvrir]").click();
      const preparationRelue = visiteRelue.locator('[data-planche-parcours="preparation"]');
      assert.equal(await preparationRelue.getByRole("textbox").inputValue(), parcours.nom);
      const etapesRelues = preparationRelue.locator('[data-section-pliable="parcours-etapes"]');
      assert.equal(await etapesRelues.getAttribute("open"), null, "Étapes d'un parcours enregistré pliées à l'ouverture");
      assert.equal((await etapesRelues.locator(".planche-section-resume").textContent()).trim(), "Hall · Atelier · Galerie");
      await reluePage.screenshot({ path: OUT + "/" + profil.nom + "-parcours-relu.png" });
      await etapesRelues.locator("summary").click();
      assert.deepEqual(await preparationRelue.getByRole("listitem").locator("strong").allTextContents(), ["Hall", "Atelier", "Galerie"]);
    } finally {
      await relecture.close();
    }
    assert.deepEqual(erreurs, []);
    console.log(profil.nom + " : extension, libre, mini-plan, porte nommée, refus, passage natif, parcours ordonné, pause, restauration et réouverture en base");
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  for (const profil of PROFILS) await recette(browser, profil);
} finally {
  await browser.close();
}
