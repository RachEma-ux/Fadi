/**
 * Recette additionnelle de la carte Escaliers V2, appelée par planche-escalier.mjs.
 * Réutilise le vrai compte et les niveaux finis de cette recette et sert le vrai build sous test.
 * En CI, le dépôt auto est coupé : on insère le seul paquet livré exact si absent, sans import ni écrasement.
 * Le catalogue est commun à la base : des recettes lancées ensemble partagent ce paquet, et celle qui l'a inséré attend
 * la fin des autres avant de le retirer (sinon leur preuve d'empreinte tombe en cours de route).
 * Ce secours DB ne s’applique qu’à fadi_e2e en local et en mode de recette explicitement déclaré.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { teteExtension } from "./lib-extensions-liste.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";
import { verifierCarte } from "./planche-escaliers-documents.mjs";
import { verifierPersistance } from "./planche-escaliers-persistance.mjs";
import { verifierFormesEscalierNatif } from "./planche-escaliers-f074.mjs";
import { verifierEtudeEscalierV2 } from "./planche-escaliers-v2-etude.mjs";
import { verifierBimEscalierV2 } from "./planche-escaliers-v2-bim.mjs";
import { verifierReouvertureDroitNatif } from "./planche-escaliers-v2-rouvrir.mjs";

const PREF = "/sandbox/preferences/extensions";
const PREUVE = PREF + "/escaliers/preuve";
const PAQUET = JSON.parse(readFileSync(new URL("../extensions/escaliers/escaliers.fadi-addon.json", import.meta.url), "utf8"));
const canonique = (v) => Array.isArray(v) ? `[${v.map(canonique).join(",")}]`
  : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonique(v[k])}`).join(",")}}` : JSON.stringify(v ?? null);
const EMPREINTE = createHash("sha256").update(canonique(PAQUET), "utf8").digest("hex");
/** Verrou consultatif PostgreSQL du paquet inséré : partagé pendant chaque recette, exclusif pour le retirer. */
const VERROU_PAQUET = 740_074;
const BOUCLE = new Set(["localhost", "127.0.0.1", "[::1]"]);

export async function avecPaquetLivré(base, page, verifier) {
  assert(BOUCLE.has(new URL(base).hostname), "La recette modifie exclusivement un compte de test sur boucle locale.");
  const url = (p) => new URL(p, base).href;
  const db = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : null;
  const lanceurAutorise = process.env.GITHUB_ACTIONS === "true" || process.env.FADI_RECETTE_ESCALIERS_BASE_JETABLE === "oui";
  const baseJetable = lanceurAutorise && process.env.EXTENSIONS_DEPOT_AUTO === "non" && process.env.FADI_EXTENSIONS_HORS_DEPOT === "essai" &&
    !!db && ["postgres:", "postgresql:"].includes(db.protocol) && BOUCLE.has(db.hostname) && db.pathname === "/fadi_e2e" && db.username === "fadi_app";
  const lireCatalogue = () => page.request.get(url(PREF + "/catalogue"));
  let sql;
  let estampille;
  const fichier = JSON.stringify(PAQUET);
  try {
    if (baseJetable) {
      const { Client } = (await import("pg")).default;
      sql = new Client({ connectionString: process.env.DATABASE_URL });
      await sql.connect();
      // Pris avant de lire le catalogue : le paquet vu présent ne peut plus être retiré pendant la recette.
      await sql.query("SELECT pg_advisory_lock_shared($1)", [VERROU_PAQUET]);
    }
    let catalogue = await lireCatalogue();
    assert.equal(catalogue.status(), 200, "la recette native a ouvert le vrai compte");
    let presente = (await catalogue.json()).paquets.some((e) => e.id === "escaliers");
    if (!presente) {
      assert(baseJetable,
        "Paquet Escaliers absent : aucun accès DB hors de la base jetable locale fadi_e2e. Lancer avec le dépôt officiel actif ou la configuration du runner.");
      const r = await sql.query(
        "INSERT INTO addon_packages (addon_id, version, package, state, default_active) VALUES ($1, $2, $3::jsonb, 'disponible', false) ON CONFLICT (addon_id) DO NOTHING RETURNING imported_at::text AS estampille",
        ["escaliers", PAQUET.fiche.version, fichier],
      );
      estampille = r.rows[0]?.estampille;
      catalogue = await lireCatalogue();
      assert.equal(catalogue.status(), 200);
      presente = (await catalogue.json()).paquets.some((e) => e.id === "escaliers");
    }
    assert(presente, "Le catalogue réel de ce compte doit contenir l’extension livrée.");
    const active = await page.request.put(url(PREF + "/escaliers"), { data: { installee: true } });
    assert.equal(active.status(), 200, "activation via l’API de préférences du vrai compte");
    const preuve = await page.request.get(url(PREUVE));
    assert.equal(preuve.status(), 200, "la vraie API doit vérifier l’empreinte système du paquet actif (aucun contournement par fixture)");
    assert.deepEqual(await preuve.json(), { empreinte: EMPREINTE });
    assert.match(preuve.headers()["cache-control"] ?? "", /no-store/);
    await verifier();
  } finally {
    try {
      if (sql) await sql.query("SELECT pg_advisory_unlock_shared($1)", [VERROU_PAQUET]);
      if (estampille) {
        // Attend les recettes en cours ; au-delà de cinq minutes, l'échec est dit plutôt que de leur retirer le paquet.
        await sql.query("SET lock_timeout = '5min'");
        await sql.query("SELECT pg_advisory_lock($1)", [VERROU_PAQUET]);
        await sql.query(
          "DELETE FROM addon_packages WHERE addon_id = $1 AND version = $2 AND package = $3::jsonb AND imported_at = $4::timestamptz AND imported_by IS NULL AND NOT default_active AND state = 'disponible'",
          ["escaliers", PAQUET.fiche.version, fichier, estampille],
        );
      }
    } finally {
      if (sql) await sql.end();
    }
  }
}

export async function verifierRaccordEscaliersV2({ base, page }) {
  await avecPaquetLivré(base, page, async () => {
    const vue = page.locator("[data-planche-vue]");
    const dialogue = page.locator("[data-planche-saisie-extension]");
    const etat = () => page.evaluate(() => ({
      natives: Object.values(window.fadiPlanche.modele().annotations?.escaliers ?? {}),
      racine: window.fadiPlanche.modele().racine,
      pas: window.fadiPlanche.pas(),
    }));
    const lancer = async (id) => {
      const commande = page.locator(`[data-outils-commande="extension:escaliers:${id}"]`);
      if (!(await commande.isVisible())) {
        if (!(await page.locator("[data-planche-outils-liste]").isVisible())) await page.locator("[data-planche-recherche]").first().click();
        const famille = await teteExtension(page, "escaliers");
        if ((await famille.getAttribute("aria-expanded")) !== "true") await famille.click();
      }
      await commande.click();
    };
    const ouvrir = async () => {
      await lancer("ouvrir-panneau");
      const carte = page.frameLocator("iframe[data-planche-panneau-cadre]");
      await carte.locator("#simulation").waitFor();
      const valeurs = { hauteur: "2,85", nombre: "16", giron: "0,28", largeur: "1,10" };
      for (const [id, valeur] of Object.entries(valeurs)) {
        const champ = carte.locator(`#champ-${id}`);
        await champ.fill(valeur);
        await champ.press("Tab");
      }
      const droit = carte.getByRole("button", { name: "Poser un droit lié aux niveaux" });
      await droit.waitFor();
      return { carte, droit };
    };
    await attendreSynchroAuRepos(page);
    await page.reload();
    await vue.locator("canvas").first().waitFor();
    await page.waitForFunction(() => Object.values(window.fadiPlanche?.modele().annotations?.niveaux ?? {}).filter((n) => n.solFini !== undefined).length >= 2);
    const { droit } = await ouvrir();
    const avant = await etat();

    // La simulation de la carte n’active ni n’affiche un nouvel outil de dessin.
    await page.frameLocator("iframe[data-planche-panneau-cadre]").locator("#schema-simulation svg").waitFor();
    assert.equal(await page.locator('[data-outils-commande="extension:escaliers:implanter-escalier"]').count(), 0);
    assert.equal(await page.locator('[data-planche-outil-extension="extension:escaliers:implanter-escalier"]').count(), 0);
    assert.deepEqual(await etat(), avant);
    console.log("✓ Escaliers V2 : simulation dans la carte, sans outil public ni pas.");
    await droit.click();
    await dialogue.waitFor();
    await dialogue.locator("[data-planche-saisie-annuler]").click();
    assert.deepEqual(await etat(), avant);
    // Une saisie suivie du clic sans attente vérifie les vraies valeurs sur le dialogue puis sur le solide natif.
    await droit.evaluate((bouton) => {
      for (const [id, valeur] of Object.entries({ largeur: "1,35", nombre: "18", giron: "0,31" })) {
        const champ = document.getElementById("champ-" + id);
        champ.value = valeur;
        champ.dispatchEvent(new Event("input", { bubbles: true }));
      }
      bouton.click();
    });
    await dialogue.waitFor();
    assert.equal(await page.evaluate(() => window.fadiPlanche.apercuEscalier()), 0);
    const arriveeX = dialogue.locator('[data-saisie-champ="arriveeX"]');
    const lireX = () => arriveeX.inputValue().then((x) => Number(x.replace(",", ".")));
    assert.ok(Math.abs(await lireX() - 17 * 0.31) < 1e-9);
    const choisirPoints = dialogue.locator("[data-planche-capture-escalier-demarrer]");
    const capture = page.locator("[data-planche-capture-escalier]");
    const outil = await page.evaluate(() => window.fadiPlanche.outil());
    const controlesPlanche = () => page.locator("[data-planche-recherche], [data-planche-outil], [data-planche-outil-extension], [data-planche-panneau-icone]").evaluateAll(
      (els) => els.map((e) => ["data-planche-recherche", "data-planche-outil", "data-planche-outil-extension", "data-planche-panneau-icone", "aria-label", "title"].map((a) => e.getAttribute(a))),
    );
    const controlesAvant = await controlesPlanche();
    assert(controlesAvant.length > 0, "les contrôles existants de la Planche sont présents");
    await choisirPoints.click();
    await capture.waitFor();
    assert.deepEqual(await controlesPlanche(), controlesAvant, "la capture n’ajoute aucune commande à la Planche");
    const pied = await pointVisiblePlanche(page, { x: 0.5, y: 2, z: 0.08 });
    await page.mouse.click(pied.x, pied.y);
    assert.deepEqual(await etat(), avant, "le premier clic est sans effet sur le modèle");
    await page.keyboard.press("Escape");
    await dialogue.waitFor();
    assert.ok(Math.abs(await lireX() - 17 * 0.31) < 1e-9, "Échap restaure les coordonnées éditables");
    assert.deepEqual(await etat(), avant);
    await page.waitForFunction(() => document.activeElement?.hasAttribute("data-planche-capture-escalier-demarrer"));
    const capturerDecalage = async () => {
      await choisirPoints.click();
      await capture.waitFor();
      const selection = await page.evaluate(() => window.fadiPlanche.selection());
      const points = [{ x: 0.5, y: 2, z: 0.08 }, { x: 5, y: 2, z: 2.93 }];
      for (const point of points) {
        const ecran = await pointVisiblePlanche(page, point);
        await page.mouse.click(ecran.x, ecran.y);
        assert.deepEqual(await etat(), avant, "un clic ne modifie ni le dessin ni son historique");
        assert.deepEqual(await page.evaluate(() => window.fadiPlanche.selection()), selection);
      }
      await dialogue.waitFor();
      await capture.waitFor({ state: "detached" });
      await page.waitForFunction(() => document.activeElement?.hasAttribute("data-planche-capture-escalier-demarrer"));
      assert.equal(await page.evaluate(() => window.fadiPlanche.outil()), outil);
      const coordonnees = {};
      for (const [id, attendu] of Object.entries({ piedX: 0.5, piedY: 2, arriveeX: 5, arriveeY: 2 })) {
        const valeur = await dialogue.locator(`[data-saisie-champ="${id}"]`).inputValue();
        coordonnees[id] = Number(valeur.replace(",", "."));
        assert.ok(Math.abs(coordonnees[id] - attendu) < 0.12, `Coordonnée capturée en mètres : ${id} (${valeur})`);
      }
      return coordonnees;
    };
    await arriveeX.fill("4,50");
    await dialogue.locator('[data-saisie-champ="piedX"]').fill("0");
    await dialogue.locator('[data-saisie-champ="piedY"]').fill("0");
    await dialogue.locator('[data-saisie-champ="arriveeY"]').fill("0");
    await dialogue.locator("[data-planche-saisie-valider]").click();
    const recap = dialogue.locator("[data-planche-recapitulatif-escalier]");
    await recap.waitFor();
    const texte = await recap.innerText();
    assert.match(texte, /Hauteur à franchir/);
    assert.match(texte, /Longueur de volée : 4,500 m/);
    assert.match(texte, /Hauteur de contremarche/);
    assert.match(texte, /Giron : 0,2647 m/);
    assert.match(texte, /Largeur : 1,350 m/);
    assert.match(texte, /2h \+ g/);
    await page.waitForFunction(() => window.fadiPlanche.apercuEscalier() > 0);
    assert.deepEqual(await etat(), avant);
    await dialogue.locator("[data-planche-saisie-annuler]").click();
    await page.waitForFunction(() => window.fadiPlanche.apercuEscalier() === 0);
    assert.deepEqual(await etat(), avant);
    await droit.click();
    // Reprendre depuis la carte et poser le décalage capturé, sans réécrire les coordonnées numériques.
    const coordonnees = await capturerDecalage();
    await dialogue.locator("[data-planche-saisie-valider]").click();
    await recap.waitFor();
    await page.waitForFunction(() => window.fadiPlanche.apercuEscalier() > 0);
    assert.deepEqual(await etat(), avant, "aperçu du décalage sans modification avant consentement");
    await dialogue.locator('[data-saisie-champ="confirme"]').check();
    await dialogue.locator("[data-planche-saisie-valider]").click();
    await page.waitForFunction((n) => Object.values(window.fadiPlanche.modele().annotations?.escaliers ?? {}).length === n + 1, avant.natives.length);
    assert.equal(await page.evaluate(() => window.fadiPlanche.apercuEscalier()), 0);
    const apres = await etat();
    const native = apres.natives.find((e) => !avant.natives.some((a) => a.id === e.id));
    assert(native);
    assert.equal(apres.pas, avant.pas + 1);
    assert.equal(native.largeur, 1.35);
    assert.equal(native.contremarches, 18);
    for (const [valeur, attendue] of [
      [native.a.x, coordonnees.piedX], [native.a.y, coordonnees.piedY],
      [native.b.x, coordonnees.arriveeX], [native.b.y, coordonnees.arriveeY],
    ]) assert.ok(Math.abs(valeur - attendue) < 1e-9, "géométrie native au décalage réellement capturé");
    assert.equal(await page.evaluate(() => window.fadiPlanche.outil()), outil);
    assert.deepEqual(await controlesPlanche(), controlesAvant);
    console.log("✓ Escaliers E06 : Échap/focus, implantation décalée en deux clics, aperçu et pose sur accord en un pas.");
    assert.deepEqual(apres.natives.filter((e) => e.id !== native.id), avant.natives);

    // L’objet annoté est rouvert via l’Info entité native existante (pas une promesse de conversion SDK).
    await page.evaluate((id) => window.fadiPlanche.choisir([id]), native.occurrence);
    const icone = page.locator('[data-planche-panneau-icone="info-entite"]');
    const info = page.locator('[data-planche-panneau="info-entite"]');
    if (!(await info.isVisible())) await icone.click();
    await info.locator('[data-planche-info-escalier="intact"]').waitFor({ state: "attached" });
    assert.equal(await info.locator("[data-planche-info-escalier-contremarches]").inputValue(), "18");
    assert.equal(await etat().then((e) => e.pas), avant.pas + 1);
    const iframe = page.locator("iframe[data-planche-panneau-cadre]");
    await verifierBimEscalierV2({ page, native, ouvrirCarte: async () => {
      if (!(await iframe.isVisible())) await lancer("ouvrir-panneau");
    } });
    await verifierReouvertureDroitNatif({ page, occurrence: native.occurrence });
    await vue.focus();
    await page.keyboard.press("Control+z");
    await page.waitForFunction((n) => window.fadiPlanche.pas() === n, avant.pas);
    assert.deepEqual(await etat(), avant);
    console.log("✓ Escaliers V2 : annulation du dialogue, pose annotée en un pas, réouverture native et Undo.");

    await lancer("ouvrir-panneau");
    await page.frameLocator("iframe[data-planche-panneau-cadre]").getByRole("tab", { name: "Générer" }).click();
    await verifierEtudeEscalierV2({ page });
    const angle = await verifierFormesEscalierNatif({ page });
    verifierCarte(await verifierPersistance({ page, base, angle, lancer }));

    // Ne jamais corrompre la base : seule la copie GET consommée par ce navigateur est altérée.
    const motif = `**${PREF}`;
    const intercepter = async (route) => {
      const reponse = await route.fetch();
      if (!reponse.ok()) return route.fulfill({ response: reponse });
      const data = await reponse.json();
      const extensions = data.extensions.map((p) => p.fiche.id === "escaliers" ? { ...p, code: p.code + "\n// modifié seulement pour cette recette" } : p);
      await route.fulfill({ response: reponse, json: { ...data, extensions } });
    };
    await page.route(motif, intercepter);
    try {
      await attendreSynchroAuRepos(page);
      await page.reload();
      await vue.locator("canvas").first().waitFor();
      await page.waitForFunction(() => !!window.fadiPlanche);
      const altere = await ouvrir();
      const avantRefus = await etat();
      const preuveServie = page.waitForResponse((r) => new URL(r.url()).pathname === PREUVE && r.status() === 200);
      await altere.droit.click();
      await preuveServie;
      await altere.carte.getByText(/paquet Escaliers officiel actif ne peut pas être vérifié/).waitFor();
      assert.equal(await dialogue.count(), 0);
      assert.deepEqual(await etat(), avantRefus);
      console.log("✓ Escaliers V2 : même ID mais code altéré au navigateur, preuve officielle reçue, aucun dialogue ni écriture.");
    } finally {
      await page.unroute(motif, intercepter);
    }
  });
}
