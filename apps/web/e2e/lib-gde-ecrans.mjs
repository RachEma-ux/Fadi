/**
 * E66 : contrôles à l'écran des diagrammes de P.118 (jalon J6), appelés par `gde-p118.mjs`. Chaque fonction reçoit une
 * page déjà connectée et rend ses preuves, sans coordonnée ni cadrage du site.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const sha = (octets) => createHash("sha256").update(octets).digest("hex");
const bouton = (racine, nom) => racine.getByRole("button", { name: nom, exact: true });
const mode = (d, nom) => bouton(d.locator("[data-gd-modes-apercu]"), nom);
const canevas = (d) => d.locator("canvas.gd-diagramme-canevas");
/** Image du canevas après stabilisation du rendu : une empreinte, jamais les pixels. */
export async function imageDiagramme(page, d) {
  await page.evaluate(() => new Promise((terminer, echouer) => {
    let trame, dernieresMesures, derniersRendus = [], calmes = 0;
    const delai = setTimeout(() => {
      cancelAnimationFrame(trame);
      echouer(new Error("Le rendu du diagramme ne se stabilise pas."));
    }, 30_000);
    const suivre = () => {
      const mesures = window.fadiMesuresDiagramme;
      const rendus = mesures?.rendus ?? [];
      const change = mesures !== dernieresMesures || rendus.length !== derniersRendus.length ||
        rendus.some((ms, i) => ms !== derniersRendus[i]);
      if (change) {
        dernieresMesures = mesures;
        derniersRendus = rendus.slice();
      }
      calmes = change || !rendus.length ? 0 : calmes + 1;
      // Comme en L13, compter dix trames consécutives sans nouveau rendu.
      if (calmes === 10) {
        clearTimeout(delai);
        terminer();
      } else {
        trame = requestAnimationFrame(suivre);
      }
    };
    trame = requestAnimationFrame(suivre);
  }));
  // Le dessin seul, sans son cadre : le navigateur lisse les coins arrondis d'une teinte près selon ce qui a été repeint autour.
  const CADRE = 14;
  await canevas(d).scrollIntoViewIfNeeded();
  const { x, y, width, height } = await canevas(d).boundingBox();
  return sha(await page.screenshot({ animations: "disabled",
    clip: { x: x + CADRE, y: y + CADRE, width: width - 2 * CADRE, height: height - 2 * CADRE } }));
}

/** L09 et L06 : le catalogue thématique, à l'écran, adosse le brouillon au découpage ; il est enregistré puis vu en 3D. */
export async function brouillonAnalytique(d) {
  await bouton(d, "Catalogue thématique").click();
  const catalogue = d.locator(".gd-thematique");
  const famille = catalogue.locator("button[aria-pressed]").filter({ hasText: /Disponible$/ }).first();
  // Un catalogue absent ou illisible se dit tout de suite, avec le texte de l'écran (affiché hors du panneau).
  const refus = d.getByRole("alert").filter({ hasText: /catalogue/i }).first();
  await famille.or(refus).first().waitFor();
  if (!(await famille.isVisible())) assert.fail(`catalogue thématique : ${await refus.innerText()}`);
  const nom = (await famille.locator("span").innerText()).trim();
  await famille.click();
  await catalogue.locator("aside").last().getByRole("button", { name: "Utiliser ce gabarit" }).click();
  await catalogue.waitFor({ state: "detached" });
  await bouton(d, "Calques").click();
  await bouton(d, "Enregistrer le brouillon").click();
  await d.getByText("Brouillon enregistré", { exact: true }).waitFor();
  await mode(d, "Axonométrie").click();
  await canevas(d).waitFor();
  return { famille: nom };
}

/** L06 : navigateur sans WebGL2 dès l'ouverture. La raison est dite, le plan reste. */
export async function sansWebGl2(d) {
  const plan = d.locator("svg[role=img]").first();
  await plan.waitFor();
  assert.equal(await d.evaluate(() => document.createElement("canvas").getContext("webgl2")), null, "le témoin doit refuser WebGL2");
  await mode(d, "Axonométrie").click();
  await d.getByRole("status").filter({ hasText: "WebGL2 est indisponible. Le plan reste affiché." }).waitFor();
  assert.ok(await plan.isVisible(), "le plan reste affiché");
  assert.equal(await mode(d, "Plan").getAttribute("aria-pressed"), "true", "retour au plan");
  assert.equal(await canevas(d).count(), 0);
}

/** L11 : un calque de recette sans droit d'export, l'écran dit quel calque bloque et ne donne aucun fichier. */
export async function refusGlb(d, coucheId) {
  await mode(d, "Axonométrie").click();
  await canevas(d).waitFor();
  await d.locator("[data-gd-commande-glb]").click();
  await d.locator('[data-gd-export-verdict="refuse"]').waitFor();
  assert.deepEqual(await d.locator("[data-gd-export-refus]").evaluateAll((ls) => ls.map((l) => l.getAttribute("data-gd-export-refus"))), [coucheId]);
  assert.ok(await d.locator("[data-gd-export-telecharger]").isDisabled(), "aucun fichier à télécharger");
}
