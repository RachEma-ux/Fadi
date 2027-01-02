/**
 * Recette du lot 6 (échanges) dans un vrai navigateur : maquette IFC 4.3 du P.118 exportée depuis l'Atelier (fichier
 * au catalogue, à jour, rapport de fidélité affiché), réimportée dans un autre projet en représentations (rapport,
 * plan, 3D), plan DXF 2D importé (unités, calques, groupe, rapport) ; exemple protégé : import désactivé ; téléphone ;
 * axe-core ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 node apps/web/e2e/atelier-echanges.mjs
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { allerEnPlan, fermerMenus, ouvrirExports, ouvrirImports } from "./lib-barre.mjs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendu } from "./lib-attente.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "docs/atelier/captures";
const AXE_SCRIPT = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const TMP = mkdtempSync(join(tmpdir(), "fadi-echanges-"));
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
const mesures = [];
const mesurer = async (nom, fn) => {
  const t0 = Date.now();
  const r = await fn();
  const ms = Date.now() - t0;
  mesures.push([nom, ms]);
  console.log(`⏱ ${nom} : ${ms} ms`);
  return r;
};

const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
// Interception du sélecteur de fichier active dès la création de la page : sans cet écouteur, Playwright ne l'active
// qu'à l'appel de waitForEvent, et sous charge le raccourci part avant (sélecteur jamais reçu, planche-fonds sur main 5713a28).
page.on("filechooser", () => {});
const erreursPage = [];
page.on("pageerror", (e) => erreursPage.push(e.message));

async function axe(nom, selecteur = ".atelier-n") {
  await page.addScriptTag({ path: AXE_SCRIPT });
  const r = await page.evaluate(async (sel) => {
    // eslint-disable-next-line no-undef
    const res = await axe.run(document.querySelector(sel) ?? document, { resultTypes: ["violations"] });
    return res.violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => `${v.id} (${v.nodes.length}) ${v.nodes[0]?.target}`);
  }, selecteur);
  check(`axe ${nom} : aucune violation critique ou sérieuse`, r.length === 0, r.join(" ; "));
}
const enregistre = () => page.waitForFunction(() => /^Enregistré · r\d+/.test(document.querySelector(".barre-sync")?.textContent ?? ""), null, { timeout: 30000 });
const modele = async (id) => (await (await page.request.get(`${BASE}/projects/${id}/atelier/model`)).json()).modele;
const catalogue = async (id) => (await (await page.request.get(`${BASE}/projects/${id}/documents`)).json()).documents;
const fermerRapport = async () => {
  await page.locator(".echanges-rapport .dialogue-actions button").click();
  await page.locator(".echanges-rapport").waitFor({ state: "detached", timeout: 5000 });
};

// Compte, exemple P.118 (référence protégée), copie de travail.
await inscrireDansLaPage(page, `echanges-${Date.now()}@example.com`, "echanges-pass-123", BASE);
await page.waitForURL(/\/(projets|accueil)/);
await page.goto(`${BASE}/projets`);
await page.locator('.example-card button:has-text("Importer")').first().click();
await page.waitForURL(/\/projets\/proj_/, { timeout: 60000 });
const reference = page.url().split("?")[0];
await page.goto(`${reference}?module=atelier`);
await page.waitForSelector(".plan2d .plan-objets [data-objet]", { timeout: 30000 });
await ouvrirImports(page);
check("exemple protégé : import IFC et DXF désactivés (à faire dans une copie de travail)", (await page.locator('[data-import="ifc"]').isDisabled()) && (await page.locator('[data-import="dxf"]').isDisabled()));
await fermerMenus(page);
const copie = await page.request.post(`${BASE}/projects/${reference.split("/").pop()}/copies`, { data: { name: "P.118 · échanges" } });
const pid = (await copie.json()).id;
await page.goto(`${BASE}/projets/${pid}?module=atelier`);
await page.waitForSelector(".plan2d .plan-objets [data-objet]", { timeout: 30000 });
await enregistre();

// Export IFC : téléchargement, rapport, catalogue.
await ouvrirExports(page);
const [dl] = await mesurer("export IFC du P.118 (serveur + rapport)", () =>
  Promise.all([page.waitForEvent("download", { timeout: 60000 }), page.locator('[data-export="ifc"]').click()]),
);
const cheminIfc = join(TMP, dl.suggestedFilename());
await dl.saveAs(cheminIfc);
const ifc = readFileSync(cheminIfc, "utf8");
check("export IFC : fichier .ifc IFC4X3_ADD2 avec IfcMapConversion vers le CRS de la parcelle", /\.ifc$/.test(dl.suggestedFilename()) && ifc.includes("FILE_SCHEMA(('IFC4X3_ADD2'));") && /IFCMAPCONVERSION\(/.test(ifc) && /IFCPROJECTEDCRS\('EPSG:/.test(ifc));
await page.locator(".echanges-rapport").waitFor({ timeout: 15000 });
const murs = Object.values((await modele(pid)).objets).filter((o) => o.classe === "mur").length;
const ligneMur = await page.locator('.echanges-rapport tbody tr:has(th:text-is("mur")) td').allTextContents();
check("rapport d'export : chaque mur lu est écrit (IfcWall), remarques de conversion présentes", ligneMur[0] === String(murs) && ligneMur[1] === String(murs) && ligneMur[2].includes("IfcWall") && (await page.locator(".echanges-rapport .rapport-remarques li").count()) > 0, ligneMur.join(" | "));
await axe("rapport d'échange", ".echanges-rapport");
await page.screenshot({ path: `${OUT}/6-export-ifc-rapport.png` });
await fermerRapport();
const entree = (await catalogue(pid)).find((d) => d.kind === "atelier-ifc");
check("catalogue : maquette IFC inscrite, à jour à la révision courante", entree?.freshness === "a-jour" && entree?.produced?.modelRevision === entree?.current?.modelRevision);

// Un autre membre enregistre un mur pendant l'export : le fichier et son rapport décrivent la même révision.
let ajoute = null;
await page.route("**/documents/atelier/modele.ifc", async (route) => {
  if (ajoute === null) {
    const { modele: lu, revision } = await (await page.request.get(`${BASE}/projects/${pid}/atelier/model`)).json();
    const niveauId = Object.values(lu.objets).find((o) => o.classe === "mur").niveauId;
    const commands = [{ type: "mur.tracer", params: { niveauId, a: { x: -20, y: -20, frame: "local", unit: "m" }, b: { x: -15, y: -20, frame: "local", unit: "m" }, epaisseur: { value: 0.2, unit: "m" }, hauteur: { value: 3, unit: "m" } } }];
    ajoute = (await page.request.post(`${BASE}/projects/${pid}/atelier/commands`, { data: { requestId: `autre-${Date.now()}`, baseRevision: revision, contract: "atelier-commands/1", label: "Mur d'un autre membre", commands } })).status();
  }
  await route.continue();
});
await ouvrirExports(page);
const [dl2] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), page.locator('[data-export="ifc"]').click()]);
const cheminIfc2 = join(TMP, "pendant.ifc");
await dl2.saveAs(cheminIfc2);
await page.locator(".echanges-rapport").waitFor({ timeout: 15000 });
const mursEcrits = (readFileSync(cheminIfc2, "utf8").match(/=IFCWALL\(/g) ?? []).length;
const mursRapport = await page.locator('.echanges-rapport tbody tr:has(th:text-is("mur")) td').first().textContent();
check("modèle modifié pendant l'export : le rapport compte les murs du fichier téléchargé, le mur neuf compris", ajoute === 200 && mursEcrits === murs + 1 && mursRapport === String(mursEcrits), `${ajoute} · fichier ${mursEcrits} · rapport ${mursRapport} · avant ${murs}`);
await page.unroute("**/documents/atelier/modele.ifc");
await fermerRapport();

// Import IFC dans un autre projet.
const cree = await page.request.post(`${BASE}/projects`, { data: { code: "ECH6", name: "Réimport IFC" } });
const cible = (await cree.json()).id;
const lot = (await page.request.post(`${BASE}/projects/${cible}/atelier/commands`, { data: { requestId: `n-${Date.now()}`, baseRevision: 0, contract: "atelier-commands/1", label: "Niveau", commands: [{ type: "niveau.creer", params: { id: "rdc", nom: "RDC", elevation: 0 } }] } })).status();
check("projet cible créé avec un niveau RDC (altitude 0)", lot === 200);
await page.goto(`${BASE}/projets/${cible}?module=atelier`);
await page.waitForSelector(".plan2d", { timeout: 30000 });
await enregistre();
await ouvrirImports(page);
const [choix] = await Promise.all([page.waitForEvent("filechooser"), page.locator('[data-import="ifc"]').click()]);
await mesurer("import IFC du P.118 (lecture web-ifc, 4 lots, relecture du modèle)", async () => {
  await choix.setFiles(cheminIfc);
  await page.locator(".echanges-rapport").waitFor({ timeout: 120000 });
});
const lignes = await page.locator(".echanges-rapport tbody tr").evaluateAll((trs) => Object.fromEntries(trs.map((tr) => [tr.querySelector("th").textContent, [...tr.querySelectorAll("td")].map((t) => t.textContent)])));
check("rapport d'import : IfcWall lus = importés = murs du P.118 ; ouvertures déclarées non importées, annotations reprises en textes et traits", lignes["IfcWall"]?.[0] === String(murs) && lignes["IfcWall"]?.[1] === String(murs) && lignes["IfcOpeningElement"]?.[1] === "0" && !!lignes["IfcAnnotation"], JSON.stringify(lignes).slice(0, 300));
check("rapport d'import : repère déclaré (projet sans parcelle : coordonnées gardées)", (await page.locator(".echanges-rapport .rapport-remarques").textContent()).includes("pas de parcelle"));
await page.screenshot({ path: `${OUT}/6-import-ifc-rapport.png` });
await fermerRapport();
const apres = await modele(cible);
const importes = Object.values(apres.objets).filter((o) => o.classe === "objet-importe");
check("modèle : représentations importées avec classe et GlobalId d'origine ; RDC réutilisé, autres étages créés « IFC · … »", importes.length > 1000 && importes.every((o) => o.params.globalId && o.params.ifcClasse) && Object.values(apres.niveaux).filter((n) => n.nom.startsWith("IFC · ")).length === 5);
await attendu(page.waitForFunction(() => document.querySelectorAll(".plan2d .obj-objet-importe").length > 50, null, { timeout: 20000 }), "avant « plan : emprises des objets importés dessinées (tirets), classe IFC au survol »");
check("plan : emprises des objets importés dessinées (tirets), classe IFC au survol", (await page.locator(".plan2d .obj-objet-importe").count()) > 50 && ((await page.locator(".plan2d .obj-objet-importe title").first().textContent()) ?? "").includes("importé"));
await page.locator(".barre button:has-text(\"Cadrer\")").first().click().catch(() => {});
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/6-import-ifc-plan.png` });
// Sélection depuis la liste des objets du niveau (groupe « Objet importé (IFC) »).
const murImporte = importes.find((o) => o.niveauId === "rdc" && o.params.ifcClasse === "IfcWall");
await page.locator('.nav-objets details:has(summary:has-text("Objet importé")) > summary').click();
await page.locator(`.nav-objets button[data-objet="${murImporte.id}"]`).click();
await attendu(page.locator(".inspecteur-meta").first().waitFor({ timeout: 10000 }), "avant « inspecteur : classe IFC d'origine, GlobalId, maillage résumé (non paramétrique) »");
const texteInspecteur = (await page.locator(".inspecteur").first().textContent().catch(() => "")) ?? "";
check("inspecteur : classe IFC d'origine, GlobalId, maillage résumé (non paramétrique)", texteInspecteur.includes("non paramétrique") && texteInspecteur.includes("(importé)"), texteInspecteur.slice(0, 200));
await page.keyboard.press("Escape");
await page.locator('.barre-mode button:has-text("3D")').click();
await page.waitForSelector(".vue3d canvas", { timeout: 30000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: `${OUT}/6-import-ifc-3d.png` });
check("3D : la maquette importée s'affiche sans erreur", erreursPage.length === 0, erreursPage.join(" | "));
await allerEnPlan(page);

// Import DXF 2D.
const dxf = [
  "0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", "4", "0", "ENDSEC",
  "0", "SECTION", "2", "ENTITIES",
  "0", "LINE", "8", "Murs", "10", "0", "20", "-3000", "11", "8000", "21", "-3000",
  "0", "LWPOLYLINE", "8", "Murs", "90", "4", "70", "1", "10", "0", "20", "-6000", "10", "8000", "20", "-6000", "10", "8000", "20", "-4000", "10", "0", "20", "-4000",
  "0", "CIRCLE", "8", "Mobilier", "10", "4000", "20", "-5000", "40", "600",
  "0", "TEXT", "8", "Textes", "10", "500", "20", "-5500", "40", "250", "1", "Terrasse %%c 12",
  "0", "INSERT", "8", "0", "2", "ARBRE", "10", "0", "20", "0",
  "0", "ENDSEC", "0", "EOF",
].join("\n");
const cheminDxf = join(TMP, "terrasse.dxf");
writeFileSync(cheminDxf, dxf);
await ouvrirImports(page);
await page.locator('[data-import="dxf"]').click();
await page.locator(".echanges-dxf").waitFor();
await axe("dialogue d'import DXF", ".echanges-dxf");
check("import DXF : le bouton Importer se voit", await page.locator(".echanges-dxf .primaire").evaluate((b) => { const c = getComputedStyle(b); return c.backgroundColor !== "rgba(0, 0, 0, 0)" && c.backgroundColor !== c.color; }));
await page.locator('.echanges-dxf input[data-entree="dxf"]').setInputFiles(cheminDxf);
await page.locator(".echanges-dxf .dialogue-actions .primaire").click();
await page.locator(".echanges-rapport").waitFor({ timeout: 30000 });
const dxfLignes = await page.locator(".echanges-rapport tbody tr").evaluateAll((trs) => Object.fromEntries(trs.map((tr) => [tr.querySelector("th").textContent, [...tr.querySelectorAll("td")].map((t) => t.textContent)])));
check("rapport DXF : unité mm lue dans le fichier ; INSERT signalé non importé", (await page.locator(".echanges-rapport .dialogue-note").textContent()).includes("mm (déclarée par le fichier)") && dxfLignes["INSERT"]?.[1] === "0" && dxfLignes["LINE"]?.[1] === "1", JSON.stringify(dxfLignes));
await page.screenshot({ path: `${OUT}/6-import-dxf-rapport.png` });
await fermerRapport();
await enregistre();
const avecDxf = await modele(cible);
// Esquisses venues du DXF (le projet porte aussi les traits des annotations IFC importées plus haut).
const esquisses = Object.values(avecDxf.objets).filter((o) => o.classe === "esquisse" && o.id.startsWith("dxf-"));
const ligne = esquisses.find((o) => o.params.forme === "ligne");
check("modèle : esquisses en mètres (8 m), calques « DXF · … », un groupe", ligne && Math.abs(ligne.params.points[1].x - 8) < 1e-9 && Object.values(avecDxf.calques).some((c) => c.nom === "DXF · Murs") && Object.values(avecDxf.groupes).some((g) => g.nom.includes("terrasse.dxf")), `${esquisses.length} esquisse(s) · ${JSON.stringify(ligne?.params.points ?? null)} · calques ${Object.values(avecDxf.calques).map((c) => c.nom).join(", ")} · groupes ${Object.values(avecDxf.groupes).map((g) => g.nom).join(", ")} · r${avecDxf.revision ?? "?"}`);

// Téléphone.
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);
await ouvrirImports(page);
check("390 px : menu Importer dans l'écran, sans défilement horizontal", await page.evaluate(() => {
  const r = document.querySelector(".barre-imports .exports-liste")?.getBoundingClientRect();
  return !!r && r.left >= 0 && r.right <= window.innerWidth + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1;
}));
await page.screenshot({ path: `${OUT}/6-echanges-mobile.png` });

// Unité de longueur absente du fichier : elle se demande, rien n'est importé avant le choix.
const ifcUnite = (unites) => `ISO-10303-21;
HEADER;
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('','',(''),(''),'','','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#2=IFCUNITASSIGNMENT((${unites}));
#3=IFCCARTESIANPOINT((0.,0.,0.));
#4=IFCAXIS2PLACEMENT3D(#3,$,$);
#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#4,$);
#6=IFCPROJECT('0P000000000000000000v1',$,'Recu',$,$,$,$,(#5),#2);
#7=IFCBUILDINGSTOREY('0E00000000000000000001',$,'Etage 1',$,$,$,$,$,.ELEMENT.,3000.);
#8=IFCRELCONTAINEDINSPATIALSTRUCTURE('0R00000000000000000001',$,$,$,(#30),#7);
#9=IFCLOCALPLACEMENT($,#4);
#10=IFCDIRECTION((0.,0.,1.));
#11=IFCAXIS2PLACEMENT2D(#12,$);
#12=IFCCARTESIANPOINT((0.,0.));
#20=IFCRECTANGLEPROFILEDEF(.AREA.,$,#11,4000.,200.);
#21=IFCEXTRUDEDAREASOLID(#20,#4,#10,2800.);
#22=IFCPRODUCTDEFINITIONSHAPE($,$,(#23));
#23=IFCSHAPEREPRESENTATION(#5,'Body','SweptSolid',(#21));
#30=IFCWALL('0V00000000000000000001',$,'Mur A',$,$,#9,#22,$,.NOTDEFINED.);
#50=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#55=IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.);
ENDSEC;
END-ISO-10303-21;
`;
await page.setViewportSize({ width: 1440, height: 900 });
const receveur = (await (await page.request.post(`${BASE}/projects`, { data: { code: "UNI6", name: "Unité IFC" } })).json()).id;
await page.request.post(`${BASE}/projects/${receveur}/atelier/commands`, { data: { requestId: `u-${Date.now()}`, baseRevision: 0, contract: "atelier-commands/1", label: "Niveau", commands: [{ type: "niveau.creer", params: { id: "rdc", nom: "RDC", elevation: 0 } }] } });
await page.goto(`${BASE}/projets/${receveur}?module=atelier`);
await page.waitForSelector(".plan2d", { timeout: 30000 });
await enregistre();
const demandeUnite = page.locator("[data-unite-ifc]");
const importerSansUnite = async (nom, unites) => {
  const chemin = join(TMP, nom);
  writeFileSync(chemin, ifcUnite(unites));
  await ouvrirImports(page);
  const [c] = await Promise.all([page.waitForEvent("filechooser"), page.locator('[data-import="ifc"]').click()]);
  await c.setFiles(chemin);
  await demandeUnite.waitFor({ timeout: 60000 });
};
const importesDe = async () => Object.values((await modele(receveur))?.objets ?? {}).filter((o) => o.classe === "objet-importe");
const texteUnite = async () => ((await demandeUnite.textContent()) ?? "").replace(/[\u00a0\u202f]/g, " ");
await importerSansUnite("deux-unites.ifc", "#1,#50");
check("deux unités différentes : dit, et aucune n'est retenue", (await texteUnite()).includes("il en donne plusieurs, différentes") && (await demandeUnite.locator("select").inputValue()) === "");
await page.screenshot({ path: `${OUT}/unite-plusieurs.png` });
await demandeUnite.locator(".dialogue-actions button").first().click();
await demandeUnite.waitFor({ state: "detached" });
check("Annuler : rien n'est importé", (await importesDe()).length === 0);
await importerSansUnite("sans-unite.ifc", "#55");
check("unité absente : dite, Importer grisé tant qu'elle n'est pas choisie", (await texteUnite()).includes("ne donne pas l’unité de ses longueurs") && (await demandeUnite.locator("[data-unite-ifc-importer]").isDisabled()) && (await importesDe()).length === 0);
const peint = (s) => page.locator(s).evaluate((b) => { const c = getComputedStyle(b); return c.backgroundColor !== "rgba(0, 0, 0, 0)" && c.backgroundColor !== c.color; });
check("le bouton Importer se voit", await peint("[data-unite-ifc-importer]"));
await axe("dialogue de l'unité du fichier IFC", "[data-unite-ifc]");
await demandeUnite.locator("select").selectOption("1");
const enMetres = await texteUnite();
await demandeUnite.locator("select").selectOption("0.001");
check("la taille de l'ensemble suit l'unité choisie", enMetres.includes("4 000,00 × 200,00 × 2 800,00 m") && (await texteUnite()).includes("Taille de l’ensemble : 4,00 × 0,20 × 2,80 m"), `${enMetres} | ${await texteUnite()}`);
await page.screenshot({ path: `${OUT}/unite-choisie.png` });
await page.setViewportSize({ width: 390, height: 844 });
check("390 px : la demande tient dans l'écran", await demandeUnite.evaluate((d) => { const r = d.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && d.scrollWidth <= d.clientWidth; }));
await page.screenshot({ path: `${OUT}/unite-390.png` });
await page.setViewportSize({ width: 1440, height: 900 });
await demandeUnite.locator("[data-unite-ifc-importer]").click();
await page.locator(".echanges-rapport").waitFor({ timeout: 60000 });
check("rapport : l'unité choisie est dite", ((await page.locator(".echanges-rapport .rapport-remarques").textContent()) ?? "").replace(/[\u00a0\u202f]/g, " ").includes("Unité choisie : millimètre, absente du fichier."));
await fermerRapport();
const recu = await modele(receveur);
check("modèle : un mur posé, étage à 3 m et non à 3000", (await importesDe()).length === 1 && Object.values(recu.niveaux).some((n) => n.nom === "IFC · Etage 1" && Math.abs(n.elevation - 3) < 1e-9), JSON.stringify(Object.values(recu.niveaux).map((n) => [n.nom, n.elevation])));

check("aucune erreur JavaScript", erreursPage.length === 0, erreursPage.join(" | "));
console.log(JSON.stringify({ mesures }));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette échanges : tout est vert");
process.exit(echecs ? 1 : 0);
