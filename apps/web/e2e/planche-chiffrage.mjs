/** Recette de l'enveloppe réelle de la Planche. Services F11 isolés ; le SQL/serveur réel est vérifié dans la recette DB-3. */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve, sep } from "node:path";
import { chromium } from "playwright";

const DIST = process.env.FADI_CHIFFRAGE_DIST ? resolve(process.env.FADI_CHIFFRAGE_DIST) : null;
const BASE = (DIST ? "http://localhost:31999" : process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-chiffrage";
mkdirSync(OUT, { recursive: true });
const dessin = JSON.parse(readFileSync(new URL("./donnees/planche-metres-modele.json", import.meta.url), "utf8"));
const planche = { id: "chiffrage-temoin", nom: "Dessin privé témoin", version: 1, modifieLe: "2026-12-20T00:00:00Z", incarnation: "972486e2-895a-463e-bbc1-fa03d08a38ae", taille: 100 };
const prix = { revision: "12", date: "2026-12-19", devise: "CHF", sha256: "a".repeat(64), prix: [
  { code: "A", libelle: "Profil", unite: "m", prixUnitaire: "12", source: "Offre témoin" },
  { code: "B", libelle: "Panneau", unite: "m²", prixUnitaire: "12", source: "Offre témoin" },
] };
const lignes = ["Panneau de socle", "Solive", "Chevron"].map((libelle, i) => ({
  id: `bois:${i}`, origine: "bois", libelle,
  grandeurs: [{ unite: "m", quantite: "12" }],
}));
const vue = { portee: "debit", bordereau: "12", date: prix.date, devise: prix.devise, empreinteBordereau: prix.sha256,
  calcul: { evalues: 1, nombre: 3, sousTotal: "144", total: "158.4", coefficient: { valeur: "1.1", motif: "Pose" },
    lots: [{ lot: "Menuiserie", montant: "144", evalues: 1, nombre: 3 }],
    postes: [
      { genre: "bois", libelle: "", lot: "Menuiserie", unite: "m", quantite: "12", code: "A", prixUnitaire: "12", sourcePrix: "Offre témoin", montant: "144", motif: null },
      { genre: "bois", libelle: "", lot: "Menuiserie", unite: "m", quantite: "12", code: null, prixUnitaire: null, sourcePrix: null, montant: null, motif: "prix" },
      { genre: "bois", libelle: "", lot: "Menuiserie", unite: "m", quantite: "12", code: "B", prixUnitaire: "12", sourcePrix: "Offre témoin", montant: null, motif: "unite" },
    ] },
};
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
let pageCourante;
try {
  for (const largeur of [1280, 390]) for (const langue of ["fr", "en"]) {
    const en = langue === "en";
    const context = await browser.newContext({ viewport: { width: largeur, height: 900 }, locale: en ? "en-GB" : "fr-FR",
      hasTouch: largeur === 390, isMobile: largeur === 390, serviceWorkers: "block" });
    await context.addInitScript(l => localStorage.setItem("fadi.langue", l), langue);
    const page = await context.newPage();
    pageCourante = page;
    const erreurs = [];
    page.on("pageerror", e => erreurs.push(e.message));
    let partage = null, demandesApercu = 0, demandesPartage = 0, demandesRetrait = 0;
    const racine = "/projects/f11-recette/sandbox/chiffrage";
    await page.route("**/*", route => route.abort("blockedbyclient"));
    await page.route(BASE + "/**", async route => {
      const req = route.request();
      const chemin = new URL(req.url()).pathname;
      const json = (v, status = 200) => route.fulfill({ status, json: v });
      if (chemin === "/auth/me") return json({ id: "f11-recette", email: "f11@example.invalid", displayName: "F11", emailVerified: true });
      if (chemin === "/notifications") return json({ seenAt: null, items: [] });
      if (chemin === "/projects") return json([{ id: "f11-recette", code: "CH01", name: "Projet explicite", role: "proprietaire" }]);
      if (chemin === "/sandbox/planches") return json({ planches: [planche] });
      if (chemin === "/sandbox/planches/" + planche.id) {
        if (req.method() === "GET") return json({ ...planche, modele: dessin });
        await new Promise(r => setTimeout(r, 300)); // envoi transitoire, aucun nouveau dessin/version
        return json(planche);
      }
      if (/^\/sandbox\/planches\/[^/]+$/.test(chemin) && req.method() === "PUT") return json({ ...planche, id: chemin.split("/").at(-1) });
      if (chemin === racine + "/bordereaux") return json({ bordereaux: [prix], avant: null });
      if (chemin === racine + "/bordereaux/12") return json({ bordereau: prix });
      if (chemin === racine + "/estimatifs/lignes") {
        assert.deepEqual(req.postDataJSON(), { planche: planche.id, version: 1, incarnation: planche.incarnation, portee: "debit" });
        return json({ lignes });
      }
      if (chemin === racine + "/estimatifs/apercu") {
        demandesApercu++;
        const v = req.postDataJSON();
        assert.equal(v.bordereau, "12"); assert.equal(v.coefficient.valeur, "1.1");
        assert.deepEqual(v.affectations.map(a => a.code), ["A", null, "B"]);
        assert.ok(v.affectations.every(a => a.lot === "Menuiserie" && a.unite === "m" && !Object.hasOwn(a, "quantite")));
        return json({ vue, empreinteApercu: "abcdef" });
      }
      if (chemin === racine + "/estimatifs") {
        if (req.method() === "GET") return json({ estimatifs: partage ? [partage] : [] });
        demandesPartage++;
        assert.equal(req.postDataJSON().confirmation, true);
        assert.equal(req.postDataJSON().empreinteApercu, "abcdef");
        partage = { ...vue, id: "5", partageLe: "2026-12-20T00:00:00Z", peutRetirer: true };
        return json({ estimation: partage }, 201);
      }
      if (chemin === racine + "/estimatifs/5" && req.method() === "DELETE") {
        demandesRetrait++; partage = null; return route.fulfill({ status: 204 });
      }
      // Les API hors scénario sont neutralisées ; aucune écriture de cette recette n'atteint le serveur.
      if (!chemin.startsWith("/assets/") && (req.resourceType() === "fetch" || req.resourceType() === "xhr")) return json(chemin.endsWith("/versions") ? { infos: null, registre: { jalons: [] }, jalons: [] } : {});
      if (!DIST) return route.continue();
      const fichier = req.resourceType() === "document" ? resolve(DIST, "index.html") : resolve(DIST, "." + chemin);
      if (!fichier.startsWith(DIST + sep) || !statSync(fichier, { throwIfNoEntry: false })?.isFile()) return route.fulfill({ status: 404 });
      return route.fulfill({ path: fichier });
    });
    await page.goto(BASE + "/sandbox");
    const canevas = page.locator("[data-planche-vue]");
    await canevas.locator("canvas").first().waitFor({ timeout: 60000 });
    await page.locator("[data-planche-menu-ouvrir]").click();
    await page.locator("[data-planche-menu-item='ouvrir']").click();
    await page.locator("[data-planche-ouvrir-compte='chiffrage-temoin']").click();
    await page.waitForFunction(() => !!window.fadiPlanche && Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 4);
    if (largeur === 1280) {
      await canevas.focus();
      await page.keyboard.press("Control+Shift+Space");
      await page.keyboard.press("Shift+B");
      await page.locator("[data-planche-deux-temps-commande='chiffrage']").waitFor();
      await page.keyboard.press("Shift+Digit4");
    } else {
      await page.locator("[data-planche-panneau-icone='chiffrage']").tap();
    }
    const panneau = page.locator("[data-planche-chiffrage]");
    await panneau.waitFor();
    await panneau.locator("[data-chiffrage-projet]").selectOption("f11-recette");
    await panneau.locator("[data-chiffrage-bordereau]").selectOption("12");
    const postes = panneau.locator("fieldset");
    await postes.nth(2).waitFor();
    for (const [i, code] of ["A", "", "B"].entries()) {
      const row = postes.nth(i);
      await row.getByRole("checkbox").check();
      await row.getByLabel(en ? "Native quantity" : "Quantité native").selectOption("m");
      await row.getByLabel(en ? "Imported unit price" : "Prix unitaire importé").fill(code);
      await row.getByLabel(en ? "Declared trade" : "Lot déclaré").fill("Menuiserie");
    }
    await panneau.getByLabel(en ? "Declared factor" : "Coefficient déclaré").fill(en ? "1.1" : "1,1");
    await panneau.getByLabel(en ? "Reason for the factor" : "Motif du coefficient").fill("Pose");
    await panneau.getByRole("button", { name: en ? "Calculate preview" : "Calculer un aperçu" }).click();
    const apercu = panneau.locator("[data-chiffrage-apercu]");
    await apercu.getByText(en ? "158.40 CHF" : "158,40 CHF", { exact: true }).waitFor();
    for (const texte of en ? ["Partial total", "Price missing", "Unit mismatch"] : ["Total partiel", "Prix absent", "Unité différente"]) await apercu.getByText(texte, { exact: true }).waitFor();
    assert.ok(!(await apercu.innerText()).includes("Panneau de socle"), "Le nom privé ne doit pas être présenté comme partagé.");
    assert.ok(await apercu.getByRole("button", { name: en ? "Share this estimate" : "Partager cet estimatif" }).isDisabled());
    assert.equal(demandesPartage, 0);
    assert.ok(await panneau.evaluate(el => el.scrollWidth <= el.clientWidth + 2), "Pas de débordement horizontal dans le panneau");
    await apercu.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/${langue}-${largeur}.png` });
    await apercu.getByRole("checkbox").check();
    await apercu.getByRole("button", { name: en ? "Share this estimate" : "Partager cet estimatif" }).click();
    const visible = panneau.locator("[data-chiffrage-partage]");
    await visible.locator("summary").click();
    await visible.getByRole("button", { name: en ? "Remove from project" : "Retirer du projet" }).click();
    await visible.getByRole("button", { name: en ? "Confirm removal" : "Confirmer le retrait" }).click();
    await visible.waitFor({ state: "detached" });
    assert.deepEqual([demandesApercu, demandesPartage, demandesRetrait], [1, 1, 1]);
    assert.deepEqual(erreurs, []);
    console.log(`Planche Chiffrage ${langue} ${largeur} px : ouverture, données non évaluées, locale, partage confirmé et retrait OK`);
    await context.close();
  }
} catch (e) {
  if (pageCourante) {
    await pageCourante.screenshot({ path: `${OUT}/echec.png` }).catch(() => undefined);
    const etat = await pageCourante.locator("[data-planche-chiffrage]").first().innerText({ timeout: 1000 }).catch(() => "panneau absent");
    console.error(etat.slice(0, 2400));
  }
  throw e;
} finally { await browser.close(); }
