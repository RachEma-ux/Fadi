/**
 * A12 : visite native de deux locaux raccordés par une porte et d'un local isolé.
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

const { ajouterNiveau, modifierSolFini, ajouterRectangle, creerLocal, modeleVide, poserMurs, poserBaie, v3 } =
  await tsImport("@parcours/sandbox-planche-model", import.meta.url);
function valeur(resultat) {
  assert(resultat.ok, JSON.stringify(resultat));
  return resultat;
}

function temoin() {
  const niveau = valeur(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 }));
  let modele = valeur(modifierSolFini(niveau.modele, niveau.id, 0)).modele;
  function local(numero, nom, x) {
    const sol = ajouterRectangle(modele, v3(x, 0, 0), v3(4, 0, 0), v3(0, 4, 0)).modele;
    const face = Object.keys(sol.racine.faces).find((id) => !modele.racine.faces[id]);
    assert(face, "Face du local de recette");
    const l = valeur(creerLocal(sol, face, { numero, nom, hauteur: 3 }));
    modele = l.modele;
    return l.id;
  }
  const depart = local("A", "Hall", 0);
  const arrivee = local("B", "Atelier", 4.2);
  const isole = local("C", "Réserve", 12);
  const mur = valeur(poserMurs(modele, [[v3(4.1, 0, 0), v3(4.1, 4, 0)]], { epaisseur: 0.2, hauteur: 3, reference: "axe" }));
  modele = valeur(poserBaie(mur.modele, mur.ids[0], {
    genre: "porte", distance: 1, largeur: 1, hauteur: 2.1, allege: 0, vantaux: 1, main: "gauche", cote: "gauche",
  })).modele;
  return { modele, niveau: niveau.id, depart, arrivee, isole };
}

const LANGUES = [
  {
    langue: "fr", titre: "Visite virtuelle", guidee: "Guidée", avancer: "Avancer",
    inaccessible: "La destination est inaccessible.", pause: "Mettre en pause", reprendre: "Reprendre",
  },
  {
    langue: "en", titre: "Virtual tour", guidee: "Guided", avancer: "Move forward",
    inaccessible: "The destination cannot be reached.", pause: "Pause", reprendre: "Resume",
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
  const context = await browser.newContext({
    viewport: { width: profil.width, height: profil.height },
    deviceScaleFactor: 1, hasTouch: profil.tactile, isMobile: profil.tactile,
    locale: profil.langue === "en" ? "en-GB" : "fr-CH",
    reducedMotion: profil.tactile ? "reduce" : "no-preference",
  });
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
    const menu = page.locator("[data-planche-menu-ouvrir]");
    await menu.click();
    await page.locator('[data-planche-menu-item="ouvrir"]').click();
    await page.locator('[data-planche-ouvrir-compte="' + id + '"]').click();
    await page.waitForFunction((ids) => ids.every((id) => window.fadiPlanche?.modele().annotations?.locaux?.[id]),
      [dessin.depart, dessin.arrivee, dessin.isole]);

    const visite = page.locator("[data-planche-visite]");
    const entree = page.locator('[data-outils-commande="visite-virtuelle"]');
    const outils = page.locator("[data-planche-loupe-bouton]");
    const categorie = page.locator('[data-outils-famille="matieres-rendu"]');
    const raccourci = async () => {
      await page.keyboard.press("Control+Shift+Space");
      await page.keyboard.press("Shift+KeyM");
      return page.locator('[data-planche-deux-temps-commande="visite-virtuelle"]');
    };
    const ouvrir = async () => {
      if (profil.tactile) {
        await outils.tap();
        if (await categorie.getAttribute("aria-expanded") === "false") await categorie.tap();
        await entree.tap();
      } else {
        await vue.focus();
        await (await raccourci()).waitFor();
        await page.keyboard.press("Shift+KeyZ");
      }
      await visite.waitFor();
      assert.equal(await visite.getByRole("heading", { name: profil.titre, exact: true }).count(), 1);
    };
    const activer = async () => {
      await menu.click();
      await page.locator('[data-planche-menu-item="extensions"]').click();
      await page.locator('[data-planche-extensions-etat="compte"]').waitFor();
      const inter = page.locator('[data-planche-extension-interrupteur="visite-virtuelle"]');
      assert.equal(await inter.getAttribute("aria-checked"), "false");
      await inter.click();
      await page.waitForFunction(() => document.querySelector('[data-planche-extension-interrupteur="visite-virtuelle"]')?.getAttribute("aria-checked") === "true");
      await page.locator("[data-planche-extensions-fermer]").click();
    };
    if (!profil.tactile) {
      await vue.focus();
      const commande = await raccourci();
      assert.equal(await commande.count(), 0, "Commande masquée avant l'activation");
      await page.keyboard.press("Shift+KeyZ");
      assert.equal(await visite.count(), 0);
    }
    await activer();
    if (!profil.tactile) {
      await vue.focus();
      await page.keyboard.press("Control+a");
      await page.waitForFunction(() => window.fadiPlanche.selection().length > 0);
    }

    await ouvrir();
    const quitter = visite.locator("[data-planche-visite-quitter]");
    await page.waitForFunction(() => document.activeElement?.hasAttribute("data-planche-visite-quitter"));
    const cadre = await visite.locator(".planche-visite-panneau").boundingBox();
    assert(cadre && cadre.x >= 0 && cadre.y >= 0 && cadre.x + cadre.width <= profil.width + 1
      && cadre.y + cadre.height <= profil.height + 1, "Panneau entièrement visible");
    assert.equal(await visite.locator("[data-planche-visite-niveau]").inputValue(), dessin.niveau);
    assert.equal(await visite.locator("[data-planche-visite-depart]").locator("option").count(), 3);
    await visite.locator("[data-planche-visite-depart]").selectOption(dessin.depart);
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

    await ouvrir();
    await visite.getByRole("button", { name: profil.guidee, exact: true }).click();
    await visite.locator("[data-planche-visite-depart]").selectOption(dessin.depart);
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
    assert.equal((await relue.json()).version, 1, "Aucun enregistrement de la visite");
    assert.deepEqual(erreurs, []);
    console.log(profil.nom + " : extension, libre, mini-plan, porte nommée, refus, passage natif, pause, sortie et restauration");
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
