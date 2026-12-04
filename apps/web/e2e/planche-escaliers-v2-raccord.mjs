/**
 * Recette additionnelle de la carte Escaliers V2, appelée par planche-escalier.mjs.
 * Réutilise le vrai compte et les niveaux finis de cette recette et sert le vrai build sous test.
 * En CI, le dépôt auto est coupé : on insère le seul paquet livré exact si absent, sans import ni écrasement.
 * Ce secours DB ne s’applique qu’à fadi_e2e en local et en mode de recette explicitement déclaré.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { teteExtension } from "./lib-extensions-liste.mjs";
import { verifierEtudeEscalierV2 } from "./planche-escaliers-v2-etude.mjs";
import { verifierBimEscalierV2 } from "./planche-escaliers-v2-bim.mjs";
import { verifierReouvertureDroitNatif } from "./planche-escaliers-v2-rouvrir.mjs";

const PREF = "/sandbox/preferences/extensions";
const PREUVE = PREF + "/escaliers/preuve";
const PAQUET = JSON.parse(readFileSync(new URL("../extensions/escaliers/escaliers.fadi-addon.json", import.meta.url), "utf8"));
const canonique = (v) => Array.isArray(v) ? `[${v.map(canonique).join(",")}]`
  : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonique(v[k])}`).join(",")}}` : JSON.stringify(v ?? null);
const EMPREINTE = createHash("sha256").update(canonique(PAQUET), "utf8").digest("hex");
const BOUCLE = new Set(["localhost", "127.0.0.1", "[::1]"]);

async function avecPaquetLivré(base, page, verifier) {
  assert(BOUCLE.has(new URL(base).hostname), "La recette modifie exclusivement un compte de test sur boucle locale.");
  const url = (p) => new URL(p, base).href;
  const lireCatalogue = () => page.request.get(url(PREF + "/catalogue"));
  let catalogue = await lireCatalogue();
  assert.equal(catalogue.status(), 200, "la recette native a ouvert le vrai compte");
  let presente = (await catalogue.json()).paquets.some((e) => e.id === "escaliers");
  let sql;
  let estampille;
  const fichier = JSON.stringify(PAQUET);
  try {
    if (!presente) {
      const db = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : null;
      const lanceurAutorise = process.env.GITHUB_ACTIONS === "true" || process.env.FADI_RECETTE_ESCALIERS_BASE_JETABLE === "oui";
      assert(lanceurAutorise && process.env.EXTENSIONS_DEPOT_AUTO === "non" && process.env.FADI_EXTENSIONS_HORS_DEPOT === "essai" &&
        db && ["postgres:", "postgresql:"].includes(db.protocol) && BOUCLE.has(db.hostname) && db.pathname === "/fadi_e2e" && db.username === "fadi_app",
        "Paquet Escaliers absent : aucun accès DB hors de la base jetable locale fadi_e2e. Lancer avec le dépôt officiel actif ou la configuration du runner.");
      const { Client } = (await import("pg")).default;
      sql = new Client({ connectionString: process.env.DATABASE_URL });
      await sql.connect();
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
      if (estampille) await sql.query(
        "DELETE FROM addon_packages WHERE addon_id = $1 AND version = $2 AND package = $3::jsonb AND imported_at = $4::timestamptz AND imported_by IS NULL AND NOT default_active AND state = 'disponible'",
        ["escaliers", PAQUET.fiche.version, fichier, estampille],
      );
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
    assert.ok(Math.abs(Number((await arriveeX.inputValue()).replace(",", ".")) - 17 * 0.31) < 1e-9);
    await arriveeX.fill("4,50");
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
    // Les 4,50 m restent identiques ; décaler l'axe pour que l'empreinte entre dans la dalle existante [0,6]×[0,4].
    for (const [id, valeur] of Object.entries({ piedX: "0,50", arriveeX: "5,00", piedY: "2,00", arriveeY: "2,00" }))
      await dialogue.locator(`[data-saisie-champ="${id}"]`).fill(valeur);
    await dialogue.locator("[data-planche-saisie-valider]").click();
    await recap.waitFor();
    await page.waitForFunction(() => window.fadiPlanche.apercuEscalier() > 0);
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
    assert.ok(Math.abs(Math.hypot(native.b.x - native.a.x, native.b.y - native.a.y) - 4.5) < 1e-9);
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
