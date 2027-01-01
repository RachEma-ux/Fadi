// STU-274 (Studio 05, QA-26) : le rapport d'une publication, imprimé en PDF puis relu, depuis « Imprimer » et depuis le
// fichier de « Exporter en HTML ». Services HTTP de recette isolés, rapport fictif et volontairement long.
// Contrôles sur le PDF : chaque texte y est en entier, rien n'est coupé, plusieurs pages, aucune page vide, rien de
// l'écran autour du rapport. FR 1280 puis EN 390.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { lirePdf, passagesCoupes, serrer, texteSerre } from "./lib-pdf-texte.mjs";
import { ouvrirSection } from "./lib-sections-pliees.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const SORTIE = process.env.CAPTURES;
if (SORTIE) await mkdir(SORTIE, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

const ETUDE = { id: "7", revision: 3 }, PROJET = "p-recette", empreinte = (c) => c.repeat(64), SOURCE = { id: "v-recette", revision: empreinte("c") };
const phrase = (sujet, n) => `${sujet} ${n} : texte fictif de recette, assez long pour passer à la ligne plusieurs fois dans la page imprimée, avec « guillemets », accents éàüç, signes & < > et une valeur de 1 234,5 m².`;
// Mots sans espace, plus larges que la page : ils doivent passer à la ligne, jamais sortir du cadre.
const long = (prefixe, n) => (prefixe + "-" + String(n).padStart(3, "0") + "-").padEnd(118, "abcdefghij") + "z";
const RAPPORT = {
  cadre: { nom: "Étude fictive de recette", question: phrase("Question", 1), territoire: "Territoire fictif", phase: "Faisabilité", scenario: "Scénario fictif" },
  sources: Array.from({ length: 14 }, (_, i) => ({ id: long("source", i), empreinte: "0123456789abcdef".repeat(4).slice(i) + "f".repeat(i), titre: i % 3 ? `Source fictive ${i}, licence fictive ${i}` : null })),
  recit: Array.from({ length: 24 }, (_, i) => ({ id: "c" + i, titre: i % 4 ? `Carte fictive ${i}` : "", legende: phrase("Légende", i), reference: { genre: "situation" } })),
  limites: {
    obligatoires: [{ code: "resultats-non-cites", texte: "Résultats analytiques non cités : le récit ne cite aucun résultat de calcul enregistré" }],
    declarees: Array.from({ length: 12 }, (_, i) => (i % 5 === 4 ? long("limite", i) : phrase("Limite", i))),
  },
  conclusion: Array.from({ length: 9 }, (_, i) => phrase("Conclusion", i)).join(" "),
};
const PUBLICATION = { id: "31", publieLe: "2026-12-21T15:00:00.000Z", situation: "a-jour",
  publication: { etudeRevision: ETUDE.revision, projet: PROJET, empreinte: empreinte("a"), rapport: RAPPORT } };

async function services(page, journal) {
  const vide = { "**/projects": [], "**/notifications": { seenAt: null, items: [] }, "**/geodata/api/territoires": { pays: [] }, "**/geodata/api/registre-sources": { registre: null }, "**/studio05/api/catalogues/actif": { catalogue: null } };
  for (const [adresse, json] of Object.entries(vide)) await page.route(adresse, (r) => r.fulfill({ json }));
  await page.route("**/auth/me", (r) => r.fulfill({ json: { id: "recette-05", email: "studio@example.invalid", displayName: "Studio", emailVerified: true } }));
  const chemins = { "/sites/api/sites": { sites: [] }, "/geodata/api/zones": { zones: [] }, "/geodata/api/colorgram/palettes": { palettes: [], limite: 200 }, "/geodata/api/catalogue": { couches: [], suivant: null } };
  for (const [chemin, json] of Object.entries(chemins)) await page.route((url) => url.pathname === chemin, (r) => r.fulfill({ json }));
  const racine = `/studio05/api/studies/${ETUDE.id}`;
  await page.route((url) => /^\/studio05\/api\/(?:studies|scenarios)(?:\/|$)/.test(url.pathname), (r) => {
    const chemin = new URL(r.request().url()).pathname;
    const json = chemin === "/studio05/api/studies" ? { studies: journal.etude ? [{ ...ETUDE, nom: RAPPORT.cadre.nom }] : [] }
      : chemin.startsWith("/studio05/api/scenarios/sources/") ? { sources: [] }
      : chemin.endsWith("/scenarios") ? { scenarios: [] }
      : chemin === racine && journal.etude ? journal.etude
      : chemin === racine + "/rattachement" ? { projet: PROJET, rattachee: true, lecture: true, ecriture: true, diffusion: true, projetCode: "FIC", projetNom: "Fictif" }
      : chemin === racine + "/publications" ? { revisionCourante: 3, publications: [{ id: PUBLICATION.id, revision: 3, empreinte: empreinte("a"), publieLe: PUBLICATION.publieLe }] }
      : chemin === racine + `/publications/${PUBLICATION.id}` ? PUBLICATION
      : chemin.endsWith("/transmissions") ? { transmissions: [] } : null;
    return json ? r.fulfill({ json }) : r.fulfill({ status: 404, json: { error: "not_found" } });
  });
}

const FR = { langue: "fr", largeur: 1280, revision: "Publication, révision 3", obligatoire: RAPPORT.limites.obligatoires[0].texte, statuts: "Non examiné · non diffusé. Seule une remise approuvée par l’administrateur de Fadi vaut validation.", exporterJson: "Exporter le brouillon JSON", choisir: "Choisir une étude", ouvrir: "Ouvrir", imprimer: "Imprimer", html: "Exporter en HTML", dehors: ["Destinataires", "Vos droits", "Publier la révision"] };
const EN = { langue: "en", largeur: 390, revision: "Publication, revision 3", obligatoire: "Analytical results not cited: the story cites no saved calculation result", statuts: "Not reviewed · not distributed. Only a handoff approved by the Fadi administrator counts as validation.", exporterJson: "Export draft as JSON", choisir: "Choose a study", ouvrir: "Open", imprimer: "Print", html: "Export HTML", dehors: ["Recipients", "Your rights", "Publish revision"] };

function controler(nom, pdf, { dehors, revision, statuts, obligatoire }) {
  const pages = lirePdf(pdf), texte = texteSerre(pages);
  const attendus = [
    RAPPORT.cadre.nom, RAPPORT.cadre.question, RAPPORT.cadre.territoire, RAPPORT.cadre.phase, RAPPORT.cadre.scenario, RAPPORT.conclusion, "STUDIO05", revision, statuts, obligatoire,
    ...RAPPORT.sources.flatMap((s) => [s.id, s.empreinte, s.titre].filter(Boolean)), ...RAPPORT.recit.flatMap((c) => [c.titre, c.legende].filter(Boolean)), ...RAPPORT.limites.declarees,
  ];
  assert.deepEqual(attendus.filter((a) => !texte.includes(serrer(a))).map((a) => a.slice(0, 60)), [], `${nom} : textes absents du PDF`);
  assert.deepEqual(passagesCoupes(pages), [], `${nom} : textes coupés`);
  // Un contenu plus large que la page fait réduire tout le rapport par le navigateur : le plus petit texte le montre.
  const petit = Math.min(...pages.flatMap((p) => p.passages.map((x) => x.taille)));
  assert.ok(petit >= 7, `${nom} : texte de ${petit.toFixed(1)} points, rapport réduit`);
  assert.ok(pages.length > 1, `${nom} : ${pages.length} page`);
  assert.deepEqual(pages.flatMap((p, i) => p.passages.some((x) => x.texte.trim()) ? [] : [i + 1]), [], `${nom} : pages vides sur ${pages.length}`);
  for (const p of pages) assert.ok(Math.abs(p.boite[2] - 595) < 1.5 && Math.abs(p.boite[3] - 842) < 1.5, `${nom} : page A4 attendue, ${p.boite}`);
  assert.deepEqual(dehors.filter((d) => texte.includes(serrer(d))), [], `${nom} : écran imprimé avec le rapport`);
  console.log(`OK · ${nom} : ${pages.length} pages A4, ${attendus.length} textes entiers, rien de coupé`);
}

try {
  for (const t of [FR, EN]) {
    const contexte = await browser.newContext({ viewport: { width: t.largeur, height: 900 }, serviceWorkers: "block" });
    const page = await contexte.newPage(), journal = { etude: null };
    await page.addInitScript((langue) => { localStorage.setItem("fadi.langue", langue); window.print = () => { window.__impressions = (window.__impressions ?? 0) + 1; }; }, t.langue);
    await services(page, journal);
    await page.goto(BASE + "/studio/analyse-sites?onglet=livrer");
    const module = page.locator(".analyse-sites");
    const [brouillon] = await Promise.all([page.waitForEvent("download"), module.getByRole("button", { name: t.exporterJson, exact: true }).click()]);
    let json = ""; for await (const m of await brouillon.createReadStream()) json += m;
    const lu = JSON.parse(json);
    journal.etude = { ...ETUDE, sources: [SOURCE], configuration: { ...lu, schema: "studio05-brouillon/2", cadre: { ...lu.cadre, nom: RAPPORT.cadre.nom },
      references: [{ id: SOURCE.id, titre: "Source fictive", empreinte: SOURCE.revision }], contexteSite: { format: "fadi.site-context/1", site: { id: "s-recette", revision: "1" }, perimetres: [], transformations: [] } } };
    await module.locator('nav a[href*="onglet=cadrer"]').click();
    const panneau = module.locator("[data-etudes-section]");
    await ouvrirSection(panneau);
    const choix = panneau.getByLabel(t.choisir, { exact: true });
    await choix.locator(`option[value="${ETUDE.id}"]`).waitFor({ state: "attached" });
    await choix.selectOption(ETUDE.id);
    await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === `/studio05/api/studies/${ETUDE.id}`),
      panneau.getByRole("button", { name: t.ouvrir, exact: true }).first().click(),
    ]);
    await panneau.locator("p", { hasText: RAPPORT.cadre.nom }).first().waitFor();
    await module.locator('nav a[href*="onglet=livrer"]').click();
    const publications = module.locator(".as-publications");
    await ouvrirSection(module.locator('details[data-livrer-section="publications"]'));
    await publications.waitFor();

    await publications.getByRole("button", { name: t.imprimer, exact: true }).click();
    await module.locator(".as-paper[data-impression-revision]").waitFor();
    assert.equal(await page.evaluate(() => window.__impressions), 1);
    const imprime = await page.pdf({ preferCSSPageSize: true });
    if (SORTIE) await writeFile(`${SORTIE}/imprimer-${t.langue}.pdf`, imprime);
    controler(`Imprimer ${t.langue} ${t.largeur}`, imprime, t);

    if (t === FR) {
      const [fichier] = await Promise.all([page.waitForEvent("download"), publications.getByRole("button", { name: t.html, exact: true }).click()]);
      let html = ""; for await (const m of await fichier.createReadStream()) html += m.toString("utf8");
      const lecteur = await contexte.newPage();
      await lecteur.setContent(html);
      const exporte = await lecteur.pdf({ preferCSSPageSize: true, format: "A4" });
      if (SORTIE) await writeFile(`${SORTIE}/exporter-html.pdf`, exporte);
      controler("Exporter en HTML, imprimé", exporte, t);
    }
    await contexte.close();
  }
  console.log("STU-274 OK · rapport imprimé et exporté, relu en PDF");
} finally { await browser.close(); }
