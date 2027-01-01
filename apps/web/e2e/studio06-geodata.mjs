// Recette Studio 06 · « Lire dans GeoData » (STU-369) sur l'interface construite, avec un serveur simulé : rien n'est coché
// ni qualifié d'avance, une valeur absente a une case inactive, « Reprendre » compte les lignes cochées et mène au champ
// manquant, l'indicateur repris montre sa source et sa date, le document enregistré porte la référence lue, une source sans
// droit de calcul ne donne rien. FR et EN, 1 280 px et 390 px.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { ouvrirSectionsStudio06 } from "./lib-studio06-sections.mjs";

const base = new URL(process.env.BASE_URL ?? "http://localhost:3001");
const captures = process.env.STUDIO06_CAPTURES;
const L = {
  fr: { donnees: "Données", creer: "Créer « Commune témoin »", un: "Reprendre 1 indicateur", deux: "Reprendre 2 indicateurs", vide: "Reprendre", nature: "Choisissez la nature : GeoData ne la publie pas.",
    periode: "Saisissez la période : la source n’en publie pas.", absente: "Valeur non publiée par le producteur", refus: "Cette source n’autorise pas le calcul.", repris: /^Repris de GeoData le \d\d\.\d\d\.\d{4}$/, enregistrer: "Enregistrer l’étude", cadrer: "Cadrer" },
  en: { donnees: "Data", creer: "Create “Commune témoin”", un: "Add 1 indicator", deux: "Add 2 indicators", vide: "Add", nature: "Choose the nature: GeoData does not publish it.",
    periode: "Enter the period: the source does not publish one.", absente: "Value not published by the producer", refus: "This source does not allow calculation.", repris: /^Taken from GeoData on \d\d\/\d\d\/\d{4}$/, enregistrer: "Save study", cadrer: "Scope" },
};
// Données synthétiques : aucun territoire ni chiffre réel.
const droits = { consultation: "autorise", stockage: "autorise", calcul: "autorise", export: "refuse" };
const retenue = (id, calcul = "autorise") => ({ cle: `couche:${id}`, titre: id === "v1" ? "Recensement témoin" : "Source sans calcul", fournisseur: "Producteur témoin", version: "2", periode: "2024",
  licence: "Licence témoin", attribution: "Attribution témoin", droits: { ...droits, calcul }, etat: "consultable", motif: null, source: { id, revision: `e-${id}` } });
const indicateur = (id, titre, unite, valeur, periode = "2024") => ({ id, titre, unite, periode, valeur, motifAbsence: valeur === null ? "non-publiee" : null });

async function intercepter(context, recu) {
  await context.route("**/*", async (route) => {
    const requete = route.request(), u = new URL(requete.url()), { pathname } = u, methode = requete.method();
    if (u.origin !== base.origin) return route.abort();
    if (methode === "GET" && ((requete.isNavigationRequest() && /^\/studio(?:\/|$)/.test(pathname)) ||
      (/^(?:script|stylesheet|font|image|media|manifest)$/.test(requete.resourceType()) && /^\/(?:(?:assets|polices|images|icons)\/|[^/]+\.(?:ico|svg|png|webmanifest)$)/.test(pathname)))) return route.continue();
    const json = (valeur, status = 200) => route.fulfill({ status, json: valeur });
    const api = "/studio06/api/etudes";
    if (pathname === "/auth/me") return json({ id: "compte-recette-geodata", email: "studio@example.invalid", displayName: "Studio", emailVerified: true });
    if (pathname === "/notifications") return json({ seenAt: null, items: [] });
    if (pathname === "/notifications/invitations") return json({ invitations: [], emailVerified: true });
    if (pathname === "/health") return json({ ok: true });
    if (pathname === `${api}/donnees-retenues`) return json({ donnees: [retenue("v1"), retenue("v2", "refuse")] });
    if (pathname.startsWith(`${api}/indicateurs-source`)) {
      if (u.searchParams.get("version") === "v2") return json({ error: "source_reference_unavailable", sources: [{ id: "v2", motif: "usage_refuse", usage: "calcul" }] }, 422);
      if (pathname.endsWith("/valeurs")) {
        assert.equal(u.searchParams.get("code"), "99.001");
        return json({ unite: { code: "99.001", nom: "Commune témoin", niveau: null }, publieeLe: "2026-11-12T00:00:00.000Z", indicateurs: [
          indicateur("a", "Population témoin", "personnes", 48210), indicateur("b", "Taille moyenne témoin", "personnes par ménage", 4.05, null), indicateur("c", "Taux témoin", "%", null)] });
      }
      const recherche = (u.searchParams.get("recherche") ?? "").toLowerCase();
      const unites = [{ code: "99.001", nom: "Commune témoin" }, { code: "99.002", nom: "Autre commune" }].filter((x) => x.nom.toLowerCase().includes(recherche));
      return json({ couches: [{ id: "c1", titre: "Communes témoins", niveau: null }], unites: u.searchParams.has("couche") ? unites : [], tronque: false });
    }
    if (pathname === api && methode === "POST") { recu.push(requete.postDataJSON().etude); return json({ id: "1", revision: 1 }, 201); }
    if (pathname === `${api}/1`) return json({ id: "1", revision: 1, tete: 1, etude: { ...recu.at(-1), responsable: "compte-recette-geodata" }, sources: recu.at(-1).sources.map((s) => ({ ...retenue(s.id), ...s, disponible: true, usage: null })), revisions: [{ revision: 1, enregistre_le: "2026-12-25T18:00:00.000Z", reprise_de: null }], enregistre_le: "2026-12-25T18:00:00.000Z", projet: null });
    if (pathname === api) return json({ etudes: [] });
    return json({ error: "not_found" }, 404);
  });
}

async function verifier(page, recu, langue, largeur) {
  const T = L[langue];
  const capturer = async (nom) => {
    if (!captures) return;
    await mkdir(captures, { recursive: true });
    await page.locator("[data-studio-diagnostic]").screenshot({ path: join(captures, `geodata-${nom}-${langue}-${largeur}.png`) });
  };
  const bouton = page.locator('[data-studio-diagnostic-appliquer="geodata"]');
  const ligne = (id) => page.locator(`[data-geodata-ligne="${id}"]`);
  await page.goto(new URL("/studio/analyse-economique", base).href);
  await page.locator("[data-studio-cadre-question]").fill("Recette GeoData");
  await page.locator("[data-studio-cadre-perimetre]").fill("Recette");
  await page.getByRole("tab", { name: T.donnees, exact: true }).click();
  const lire = page.locator("[data-studio-indicateur-geodata-lire]");
  assert.ok(await lire.isDisabled(), "Sans source dans l'étude, rien à lire.");
  await page.locator('[data-studio-donnee-utiliser="couche:v1"]').click();
  await page.locator('[data-studio-donnee-utiliser="couche:v2"]').click();
  await lire.click();

  // Une source sans droit de calcul : aucune valeur, et le texte dit quoi faire.
  await page.locator("[data-geodata-source]").selectOption("v2");
  await page.locator("[data-geodata-refus]").getByText(T.refus).waitFor();
  assert.equal(await bouton.count(), 0);
  await capturer("refus");

  await page.locator("[data-geodata-source]").selectOption("v1");
  await page.locator("[data-geodata-unite]").fill("commune témoin");
  await page.locator('[data-geodata-choisir="99.002"]').waitFor({ state: "detached" });
  await page.locator('[data-geodata-choisir="99.001"]').click();
  await ligne("a").waitFor();
  assert.equal(await page.locator("[data-geodata-territoire] option:checked").textContent(), T.creer);
  assert.equal(await page.locator("[data-geodata-ligne] input:checked").count(), 0, "Rien n'est coché d'avance.");
  assert.ok(await bouton.isDisabled());
  assert.equal(await bouton.textContent(), T.vide);
  assert.ok(await ligne("c").locator('input[type="checkbox"]').isDisabled(), "Une valeur absente ne se coche pas.");
  await ligne("c").getByText(T.absente).waitFor();

  await ligne("a").locator('input[type="checkbox"]').check();
  assert.equal(await bouton.textContent(), T.un);
  await ligne("b").locator('input[type="checkbox"]').check();
  assert.equal(await bouton.textContent(), T.deux);
  assert.equal(await page.locator('[data-geodata-champ="nature-a"]').inputValue(), "", "La nature n'est jamais proposée.");
  await page.locator('[data-geodata-champ="nature-a"]').selectOption("effectif");
  // Nature et période manquantes : rien n'est repris, le curseur va au premier champ vide, puis au suivant.
  await bouton.click();
  const actif = () => page.evaluate(() => document.activeElement?.getAttribute("data-geodata-champ"));
  assert.equal(await actif(), "nature-b");
  await ligne("b").getByText(T.nature).waitFor();
  await capturer("a-completer");
  await page.locator('[data-geodata-champ="nature-b"]').selectOption("moyenne");
  await bouton.click();
  assert.equal(await actif(), "periode-b");
  await ligne("b").getByText(T.periode).waitFor();
  assert.equal(await page.locator("[data-studio-indicateur]").count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Rien ne déborde.");
  await page.locator('[data-geodata-champ="periode-b"]').fill("2023");
  await bouton.click();

  await page.locator('[data-studio-indicateur="i2"]').waitFor();
  assert.equal(await page.locator("[data-studio-territoire]").count(), 1);
  for (const texte of await page.locator("[data-studio-indicateur-geodata]").allTextContents()) assert.match(texte, T.repris);
  await capturer("repris");

  await page.getByRole("button", { name: T.enregistrer, exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[data-studio-economie-mode="enregistree"]'));
  const { indicateurs } = recu.at(-1).diagnostic;
  assert.deepEqual(indicateurs.map((i) => [i.definition, i.periode, i.nature, i.valeur.etat, i.valeur.valeur, i.valeur.source.id, i.geodata.indicateur, i.geodata.code]),
    [["Population témoin", "2024", "effectif", "observee", 48210, "v1", "a", "99.001"], ["Taille moyenne témoin", "2023", "moyenne", "observee", 4.05, "v1", "b", "99.001"]]);
}

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  await Promise.all([["fr", 1280], ["fr", 390], ["en", 390], ["en", 1280]].map(async ([langue, largeur]) => {
    const contexte = await navigateur.newContext({
      viewport: { width: largeur, height: 900 }, locale: langue === "fr" ? "fr-CH" : "en-GB", timezoneId: "Europe/Zurich", serviceWorkers: "block",
      ...(largeur === 390 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    });
    await contexte.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
    await ouvrirSectionsStudio06(contexte);
    const recu = [], page = await contexte.newPage(), erreurs = [];
    page.setDefaultTimeout(15_000);
    page.on("pageerror", (e) => erreurs.push(e.message));
    await intercepter(contexte, recu);
    try { await verifier(page, recu, langue, largeur); } catch (e) {
      if (captures) await page.screenshot({ path: join(captures, `echec-${langue}-${largeur}.png`), fullPage: true }).catch(() => undefined);
      throw e;
    }
    assert.deepEqual(erreurs, []);
    console.log(`Studio 06, lire dans GeoData : ${langue}, ${largeur} px, conforme.`);
  }));
} finally { await navigateur.close(); }
