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
/** Image du canevas : une empreinte, jamais les pixels. */
const image = async (d) => sha(await canevas(d).screenshot({ animations: "disabled" }));

/** Relève tout calcul ou export demandé au serveur pendant `geste` : l'aperçu ne doit en demander aucun. */
async function sansCalcul(page, geste) {
  const calculs = [];
  const relever = (r) => {
    if (r.method() !== "GET" && r.url().includes("/geodata/api/")) calculs.push(`${r.method()} ${new URL(r.url()).pathname}`);
  };
  page.on("request", relever);
  try { await geste(); } finally { page.off("request", relever); }
  assert.deepEqual(calculs, [], "aucun calcul ni écriture pendant l'aperçu");
}

export async function rouvrir(d, nom) {
  await bouton(d, "Révisions").click();
  await bouton(d, "Rouvrir").click();
  await d.locator(".gd-choix-revision").filter({ hasText: nom }).first().click();
  await d.getByText("Révision ouverte", { exact: true }).waitFor();
}

/** L09 et L06 : le catalogue thématique, à l'écran, adosse le brouillon au découpage ; il est enregistré puis vu en 3D. */
export async function brouillonAnalytique(page, d) {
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
export async function sansWebGl2(d, nom) {
  await rouvrir(d, nom);
  const plan = d.locator("svg[role=img]").first();
  await plan.waitFor();
  assert.equal(await d.evaluate(() => document.createElement("canvas").getContext("webgl2")), null, "le témoin doit refuser WebGL2");
  await mode(d, "Axonométrie").click();
  await d.getByRole("status").filter({ hasText: "WebGL2 est indisponible. Le plan reste affiché." }).waitFor();
  assert.ok(await plan.isVisible(), "le plan reste affiché");
  assert.equal(await mode(d, "Plan").getAttribute("aria-pressed"), "true", "retour au plan");
  assert.equal(await canevas(d).count(), 0);
}

/** L07 : réglage de l'éclaté à l'écran, borne haute de l'aperçu, puis GLB demandé avec l'espacement affiché. */
export async function reglerEclate(page, d, nom, espacementM) {
  await rouvrir(d, nom);
  await mode(d, "Axonométrie").click();
  await canevas(d).waitFor();
  const cadre = d.locator("[data-gd-eclatement]");
  const champ = cadre.getByRole("spinbutton");
  const etat = cadre.getByRole("status");
  await sansCalcul(page, async () => {
    const rassemble = await image(d);
    await champ.fill(String(espacementM));
    await bouton(cadre, "Éclater").click();
    await etat.filter({ hasText: "Calques écartés" }).waitFor();
    await page.waitForTimeout(600);
    const ecarte = await image(d);
    assert.notEqual(ecarte, rassemble, "les calques s'écartent à l'image");
    // Borne haute : l'aperçu la dit, il garde la dernière image et n'invente aucun écart.
    await champ.fill("1e39");
    await etat.filter({ hasText: "Cet espacement dépasse la capacité de rendu de l’aperçu." }).waitFor();
    assert.equal(await image(d), ecarte, "au-delà de la borne, la dernière image reste");
    await champ.fill("-1");
    await etat.filter({ hasText: "Saisissez un espacement positif ou nul." }).waitFor();
    await champ.fill(String(espacementM));
    await etat.filter({ hasText: "Calques écartés" }).waitFor();
    await bouton(cadre, "Rassembler").click();
    await etat.filter({ hasText: "Calques rassemblés" }).waitFor();
    await page.waitForTimeout(600);
    assert.equal(await image(d), rassemble, "rassemblés : même image qu'au départ");
    await bouton(cadre, "Éclater").click();
    await etat.filter({ hasText: "Calques écartés" }).waitFor();
  });
  const demande = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/exports"));
  await d.locator("[data-gd-commande-glb]").click();
  assert.deepEqual((await demande).postDataJSON(), { format: "glb", espacementM }, "le GLB reprend l'espacement affiché");
  await d.locator('[data-gd-export-verdict="autorise"]').waitFor();
  const [fichier] = await Promise.all([page.waitForEvent("download"), d.locator("[data-gd-export-telecharger]").click()]);
  return fichier.path();
}

/** L10b : récit enregistré, relu à l'écran, conduit au clavier puis joué. Aucun calcul pendant la lecture. */
export async function lireRecit(page, d, nom, chapitres) {
  await rouvrir(d, nom);
  await mode(d, "Axonométrie").click();
  const recit = d.locator("[data-gd-recit]");
  await recit.waitFor();
  const curseur = recit.getByRole("slider"), compteur = recit.locator("[data-gd-compteur]");
  const boutons = recit.locator(".gd-chapitres button");
  assert.deepEqual(await boutons.locator("span").allInnerTexts(), chapitres, "chapitres relus tels qu'enregistrés");
  const total = chapitres.length;
  await sansCalcul(page, async () => {
    await compteur.filter({ hasText: `Chapitre 1 sur ${total}` }).waitFor();
    const debut = await image(d);
    await bouton(recit, "Suivant").focus();
    await page.keyboard.press("Enter");
    await compteur.filter({ hasText: `Chapitre 2 sur ${total}` }).waitFor();
    const second = await image(d);
    assert.notEqual(second, debut, "caméra, calques et éclaté suivent le chapitre");
    await boutons.first().focus();
    await page.keyboard.press("Space");
    await compteur.filter({ hasText: `Chapitre 1 sur ${total}` }).waitFor();
    assert.equal(await image(d), debut, "retour au premier chapitre : même image");
    // Le curseur se règle aux flèches ; la lecture part de là, se suspend, puis va à son terme.
    await curseur.focus();
    await page.keyboard.press("ArrowRight");
    assert.equal(await curseur.inputValue(), "0.001", "un pas de curseur à la flèche");
    const lecture = recit.locator("[data-gd-lecture]");
    await lecture.focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction((el) => Number(el.value) > 0.05, await curseur.elementHandle());
    await page.keyboard.press("Enter");
    await lecture.filter({ hasText: "Lire" }).waitFor();
    const suspendue = await curseur.inputValue();
    assert.ok(Number(suspendue) < 1, "lecture suspendue en route");
    assert.notEqual(await image(d), debut, "l'image a bougé pendant la lecture");
    assert.equal(await curseur.inputValue(), suspendue, "en pause, rien n'avance");
    await curseur.fill("0.95");
    await lecture.click();
    await page.waitForFunction((el) => el.value === "1", await curseur.elementHandle());
    await compteur.filter({ hasText: `Chapitre ${total} sur ${total}` }).waitFor();
  });
}

/** L10b, téléphone et mouvement réduit : chapitre touché, lecture sans transition. */
export async function toucherRecit(page, d, nom) {
  await rouvrir(d, nom);
  await mode(d, "Axonométrie").click();
  const recit = d.locator("[data-gd-recit]");
  await recit.waitFor();
  await recit.getByText("Mouvement réduit. Accès direct sans transition.", { exact: true }).waitFor();
  await sansCalcul(page, async () => {
    await recit.locator(".gd-chapitres button").nth(1).tap();
    await recit.locator("[data-gd-compteur]").filter({ hasText: "Chapitre 2 sur" }).waitFor();
    await bouton(recit, "Début").tap();
    await recit.locator("[data-gd-lecture]").tap();
    assert.equal(await recit.getByRole("slider").inputValue(), "1", "mouvement réduit : saut direct au terme");
  });
  assert.equal(await d.evaluate((el) => el.scrollWidth <= el.clientWidth), true, "aucun débordement à 390 px");
}

/** L11 : le droit d'export retiré à une version, l'écran dit quel calque bloque et ne donne aucun fichier. */
export async function refusGlb(page, d, nom, coucheId) {
  await rouvrir(d, nom);
  await mode(d, "Axonométrie").click();
  await canevas(d).waitFor();
  await d.locator("[data-gd-commande-glb]").click();
  await d.locator('[data-gd-export-verdict="refuse"]').waitFor();
  assert.deepEqual(await d.locator("[data-gd-export-refus]").evaluateAll((ls) => ls.map((l) => l.getAttribute("data-gd-export-refus"))), [coucheId]);
  assert.ok(await d.locator("[data-gd-export-telecharger]").isDisabled(), "aucun fichier à télécharger");
}
