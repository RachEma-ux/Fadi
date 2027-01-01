/**
 * Recette « IFC structuré » de la Planche (cas 4 du catalogue des extensions, lot C4, étape 6 : D10-S-001, D10-F14-012,
 * N-D10-1, D10-R-002, D10-R-006, N-D10-2, D10-F14-124 ; maquette `analyses/catalogue-extensions/cas-4/maquettes/c4-etape-6-ifc.png`) :
 * - Ctrl+Maj+Espace puis O ouvre « Import IFC structuré » ; le fichier choisi est lu (schéma, étages, trame,
 *   géoréférencement, classes, géométries non lues comptées) ; Maj+O importe en un pas : étages en niveaux, objets
 *   rattachés à leur étage avec leur classe et leur GlobalId, trame en guides étiquetés, point de base posé ;
 *   le fichier reçu est archivé en base ;
 * - Ctrl+Maj+Espace puis U ouvre « IFC structuré » ; Maj+K contrôle avant émission (constats) ; Maj+U exporte, relu à
 *   l'identique avant le téléchargement : classes et GlobalId gardés, géoréférencement depuis le point de base et le
 *   niveau de référence ; .ifczip ; IFC2X3 ;
 * - chaque commande : icône et raccourci ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-ifc node apps/web/e2e/planche-ifc.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { inflateRawSync } from "node:zlib";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-ifc";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

// Fichier reçu : IFC4 en millimètres, deux étages, un mur extrudé au rez, une dalle triangulée à l'étage, un poteau en
// sphère (géométrie non lue), une trame de deux axes, un géoréférencement EPSG:2056 en mètres (MapUnit, Scale 0,001)
// tourné de 30°.
const IFC = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');
FILE_NAME('recu.ifc','2026-11-27T21:00:00',(''),(''),'Recette','Recette','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#2=IFCUNITASSIGNMENT((#1));
#3=IFCCARTESIANPOINT((0.,0.,0.));
#4=IFCAXIS2PLACEMENT3D(#3,$,$);
#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#4,$);
#6=IFCPROJECT('0P000000000000000000a1',$,'Recu',$,$,$,$,(#5),#2);
#90=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#7=IFCPROJECTEDCRS('EPSG:2056',$,$,'LN02',$,$,#90);
#8=IFCMAPCONVERSION(#5,#7,2600120.,1199870.,432.15,0.866025403784,0.5,0.001);
#9=IFCLOCALPLACEMENT($,#4);
#10=IFCBUILDINGSTOREY('0S000000000000000000a1',$,'Rez',$,$,#9,$,$,.ELEMENT.,0.);
#11=IFCCARTESIANPOINT((0.,0.,3000.));
#12=IFCAXIS2PLACEMENT3D(#11,$,$);
#13=IFCLOCALPLACEMENT(#9,#12);
#14=IFCBUILDINGSTOREY('0S000000000000000000a2',$,'Etage 1',$,$,#13,$,$,.ELEMENT.,3000.);
#20=IFCCARTESIANPOINT((2000.,500.));
#21=IFCAXIS2PLACEMENT2D(#20,$);
#22=IFCRECTANGLEPROFILEDEF(.AREA.,$,#21,4000.,200.);
#23=IFCDIRECTION((0.,0.,1.));
#24=IFCEXTRUDEDAREASOLID(#22,#4,#23,2500.);
#25=IFCSHAPEREPRESENTATION(#5,'Body','SweptSolid',(#24));
#26=IFCPRODUCTDEFINITIONSHAPE($,$,(#25));
#27=IFCWALL('0W000000000000000000a1',$,'Mur nord',$,$,#9,#26,$,.NOTDEFINED.);
#30=IFCCARTESIANPOINTLIST3D(((0.,0.,0.),(4000.,0.,0.),(4000.,3000.,0.),(0.,3000.,0.)));
#31=IFCTRIANGULATEDFACESET(#30,$,$,((1,2,3),(1,3,4)),$);
#32=IFCSHAPEREPRESENTATION(#5,'Body','Tessellation',(#31));
#33=IFCPRODUCTDEFINITIONSHAPE($,$,(#32));
#34=IFCSLAB('0D000000000000000000a1',$,'Dalle',$,$,#13,#33,$,.FLOOR.);
#35=IFCSPHERE(#4,300.);
#36=IFCSHAPEREPRESENTATION(#5,'Body','CSG',(#35));
#37=IFCPRODUCTDEFINITIONSHAPE($,$,(#36));
#38=IFCCOLUMN('0C000000000000000000a1',$,'Poteau',$,$,#9,#37,$,.NOTDEFINED.);
#900=IFCCARTESIANPOINT((1500.,500.));
#901=IFCAXIS2PLACEMENT2D(#900,$);
#902=IFCRECTANGLEPROFILEDEF(.AREA.,$,#901,1000.,400.);
#903=IFCEXTRUDEDAREASOLID(#902,#4,#23,2100.);
#904=IFCSHAPEREPRESENTATION(#5,'Body','SweptSolid',(#903));
#905=IFCPRODUCTDEFINITIONSHAPE($,$,(#904));
#906=IFCOPENINGELEMENT('0V000000000000000000a1',$,'Porte',$,$,#9,#905,$,.OPENING.);
#907=IFCRELVOIDSELEMENT('0V000000000000000000a2',$,$,$,#27,#906);
#908=IFCOPENINGELEMENT('0V000000000000000000a3',$,'Vide sans forme',$,$,#9,$,$,.OPENING.);
#909=IFCRELVOIDSELEMENT('0V000000000000000000a4',$,$,$,#27,#908);
#39=IFCRELCONTAINEDINSPATIALSTRUCTURE('0R000000000000000000a1',$,$,$,(#27,#38),#10);
#40=IFCRELCONTAINEDINSPATIALSTRUCTURE('0R000000000000000000a2',$,$,$,(#34),#14);
#50=IFCCARTESIANPOINT((0.,-1000.));
#51=IFCCARTESIANPOINT((0.,5000.));
#52=IFCPOLYLINE((#50,#51));
#53=IFCGRIDAXIS('A',#52,.T.);
#54=IFCCARTESIANPOINT((-1000.,0.));
#55=IFCCARTESIANPOINT((6000.,0.));
#56=IFCPOLYLINE((#54,#55));
#57=IFCGRIDAXIS('1',#56,.T.);
#58=IFCGRID('0G000000000000000000a1',$,'Trame',$,$,#9,$,(#53),(#57),$,$);
ENDSEC;
END-ISO-10303-21;
`;
writeFileSync(`${OUT}/recu.ifc`, IFC);

// Second fichier : trois locaux (un simple, un dont deux sommets se confondent, un dont le contour se recoupe) et un étage
// sans altitude, au placement illisible.
const contour = (id, nom, points) => `#${id}=IFCSPACE('0E00000000000000000${id}',$,'${nom}',$,$,#9,#${id + 1},'Local ${nom}',.ELEMENT.,.SPACE.,$);
#${id + 1}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${id + 2}));
#${id + 2}=IFCSHAPEREPRESENTATION(#5,'FootPrint','Curve2D',(#${id + 3}));
#${id + 3}=IFCPOLYLINE((${points}));
#${id + 4}=IFCRELAGGREGATES('0F00000000000000000${id}',$,$,$,#20,(#${id}));
`;
writeFileSync(`${OUT}/locaux.ifc`, `ISO-10303-21;
HEADER;
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('locaux.ifc','2026-12-22T21:00:00',(''),(''),'Recette','Recette','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCPROJECT('0P000000000000000000b1',$,'Locaux',$,$,$,$,(#5),#2);
#2=IFCUNITASSIGNMENT((#3,#4));
#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#4=IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.);
#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#6,$);
#6=IFCAXIS2PLACEMENT3D(#7,$,$);
#7=IFCCARTESIANPOINT((0.,0.,0.));
#8=IFCLOCALPLACEMENT($,#6);
#9=IFCLOCALPLACEMENT(#21,#6);
#10=IFCSITE('0T000000000000000000b1',$,'Site',$,$,#8,$,$,.ELEMENT.,$,$,$,$,$);
#11=IFCLOCALPLACEMENT(#8,#6);
#12=IFCBUILDING('0B000000000000000000b1',$,'B',$,$,#11,$,$,.ELEMENT.,$,$,$);
#13=IFCRELAGGREGATES('0R000000000000000000b1',$,$,$,#1,(#10));
#14=IFCRELAGGREGATES('0R000000000000000000b2',$,$,$,#10,(#12));
#15=IFCRELAGGREGATES('0R000000000000000000b3',$,$,$,#12,(#20,#24));
#20=IFCBUILDINGSTOREY('0S000000000000000000b1',$,'Sous-sol',$,$,#21,$,$,.ELEMENT.,-3.);
#21=IFCLOCALPLACEMENT(#11,#22);
#22=IFCAXIS2PLACEMENT3D(#23,$,$);
#23=IFCCARTESIANPOINT((0.,0.,-3.));
#24=IFCBUILDINGSTOREY('0S000000000000000000b2',$,'Combles',$,$,#99,$,$,.ELEMENT.,$);
#30=IFCCARTESIANPOINTLIST3D(((0.,0.,0.),(4.,0.,0.),(4.,3.,0.),(0.,3.,0.)));
#31=IFCTRIANGULATEDFACESET(#30,$,$,((1,2,3),(1,3,4)),$);
#32=IFCSHAPEREPRESENTATION(#5,'Body','Tessellation',(#31));
#33=IFCPRODUCTDEFINITIONSHAPE($,$,(#32));
#34=IFCSLAB('0D000000000000000000b1',$,'Dalle',$,$,#9,#33,$,.FLOOR.);
#35=IFCRELCONTAINEDINSPATIALSTRUCTURE('0R000000000000000000b4',$,$,$,(#34),#20);
#40=IFCCARTESIANPOINT((0.,0.));
#41=IFCCARTESIANPOINT((2.,0.));
#42=IFCCARTESIANPOINT((2.,0.000001));
#43=IFCCARTESIANPOINT((2.,4.));
#44=IFCCARTESIANPOINT((0.,4.));
${contour(100, "L1", "#40,#41,#43,#44,#40")}${contour(110, "L2", "#40,#41,#42,#43,#44,#40")}${contour(120, "L3", "#40,#43,#41,#44,#40")}ENDSEC;
END-ISO-10303-21;
`);

// Troisième fichier : un mur coupé en rampant (demi-espace), une dalle au bout rond (arc) et un poteau dont une partie, une
// sphère, n'est pas lue.
const produit = (id, classe, nom, item, fin) => `#${id}=${classe}('0G00000000000000000${id}',$,'${nom}',$,$,#8,#${id + 1},$,${fin});
#${id + 1}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${id + 2}));
#${id + 2}=IFCSHAPEREPRESENTATION(#5,'Body','Clipping',(${item}));
`;
writeFileSync(`${OUT}/decoupes.ifc`, `ISO-10303-21;
HEADER;
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('decoupes.ifc','2026-12-25T15:00:00',(''),(''),'Recette','Recette','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCPROJECT('0P000000000000000000c1',$,'Decoupes',$,$,$,$,(#5),#2);
#2=IFCUNITASSIGNMENT((#3));
#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#6,$);
#6=IFCAXIS2PLACEMENT3D(#7,$,$);
#7=IFCCARTESIANPOINT((0.,0.,0.));
#8=IFCLOCALPLACEMENT($,#6);
#10=IFCDIRECTION((0.,0.,1.));
#20=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,4.,0.2);
#21=IFCEXTRUDEDAREASOLID(#20,#22,#10,3.);
#22=IFCAXIS2PLACEMENT3D(#23,$,$);
#23=IFCCARTESIANPOINT((2.,4.,0.));
#24=IFCBOOLEANCLIPPINGRESULT(.DIFFERENCE.,#21,#25);
#25=IFCHALFSPACESOLID(#26,.F.);
#26=IFCPLANE(#27);
#27=IFCAXIS2PLACEMENT3D(#28,#29,$);
#28=IFCCARTESIANPOINT((0.,0.,3.));
#29=IFCDIRECTION((1.,0.,2.));
#40=IFCCARTESIANPOINTLIST2D(((0.,0.),(4.,0.),(5.,1.),(4.,2.),(0.,2.)));
#41=IFCINDEXEDPOLYCURVE(#40,(IFCLINEINDEX((1,2)),IFCARCINDEX((2,3,4)),IFCLINEINDEX((4,5,1))),.F.);
#42=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#41);
#43=IFCEXTRUDEDAREASOLID(#42,#6,#10,0.2);
#50=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,0.4,0.4);
#51=IFCEXTRUDEDAREASOLID(#50,#52,#10,3.);
#52=IFCAXIS2PLACEMENT3D(#53,$,$);
#53=IFCCARTESIANPOINT((7.,1.,0.));
#54=IFCSPHERE(#52,0.5);
${produit(100, "IFCWALL", "Mur rampant", "#24", ".NOTDEFINED.")}${produit(110, "IFCSLAB", "Dalle ronde", "#43", ".FLOOR.")}${produit(120, "IFCCOLUMN", "Poteau partiel", "#51,#54", ".COLUMN.")}#60=IFCSTYLEDITEM(#21,(#61),$);
#61=IFCSURFACESTYLE('Enduit ocre',.BOTH.,(#62));
#62=IFCSURFACESTYLERENDERING(#63,0.,$,$,$,$,$,$,.NOTDEFINED.);
#63=IFCCOLOURRGB($,0.8,0.6,0.2);
#64=IFCSTYLEDITEM(#43,(#65),$);
#65=IFCSURFACESTYLE('Verre',.BOTH.,(#66));
#66=IFCSURFACESTYLERENDERING(#67,0.6,$,$,$,$,$,$,.NOTDEFINED.);
#67=IFCCOLOURRGB($,0.6,0.8,1.);
ENDSEC;
END-ISO-10303-21;
`);

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true });
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `ifc-${Date.now()}@example.com`, "planche-ifc-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const vue = page.locator("[data-planche-vue]");
const deuxTemps = async (touche) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.locator("[data-planche-deux-temps]").waitFor();
  await page.keyboard.press(touche);
  await page.waitForTimeout(80);
};
const telechargements = [];
page.on("download", (d) => telechargements.push(d));
const attendre = async (n) => {
  for (let i = 0; i < 100 && telechargements.length < n; i++) await page.waitForTimeout(100);
  return Promise.all(telechargements.splice(0, n).map(async (d) => ({ nom: d.suggestedFilename(), octets: readFileSync(await d.path()) })));
};

// --- Import IFC structuré ------------------------------------------------------------------------------------------------
await deuxTemps("o");
const imp = page.locator("[data-planche-import-ifc]");
await imp.waitFor();
check("Ctrl+Maj+Espace puis O ouvre « Import IFC structuré », hors de la colonne", (await page.evaluate(() => window.fadiPlanche.panneau())) === "import-ifc" && (await page.locator("[data-planche-panneau-icone='import-ifc']").count()) === 0);
check("sans fichier : Importer grisé avec son motif", (await imp.locator("[data-planche-commande='importer-ifc']").isDisabled()) && ((await imp.locator("[data-planche-commande='importer-ifc']").getAttribute("title")) ?? "").includes("Choisissez d'abord un fichier IFC"));
// Pannes (E71) : un fichier coupé est refusé avec son motif ; un objet qui ne se pose pas est annoncé.
const proposer = (texte) => page.locator("[data-planche-import-ifc-entree]").setInputFiles({ name: "essai.ifc", mimeType: "application/x-step", buffer: Buffer.from(texte, "utf8") });
await proposer(IFC.slice(0, IFC.lastIndexOf(";", IFC.length * 0.8) + 1));
await imp.getByText(/sa fin manque/).waitFor();
await page.screenshot({ path: `${OUT}/00-fichier-coupe.png` });
check("fichier coupé : refusé avec son motif, rien à importer", await imp.locator("[data-planche-commande='importer-ifc']").isDisabled());
const finDonnees = IFC.lastIndexOf("ENDSEC;"), placement = /(#\d+)\s*=\s*IFCLOCALPLACEMENT\(/.exec(IFC)[1];
await proposer(`${IFC.slice(0, finDonnees)}#990001=IFCDUCTSEGMENT('0V00000000000000000001',$,'Gaine',$,$,${placement},$,$,$);\n${IFC.slice(finDonnees)}`);
const ecartes = imp.locator("[data-planche-import-ifc-ecartes]");
await ecartes.waitFor();
await ecartes.locator("button, summary").first().click();
await ecartes.scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}/00-objet-non-pose.png` });
check("classe non reprise : objet nommé avec son motif, jamais tu", /Gaine[\s\S]*classe non reprise/.test((await ecartes.textContent()) ?? ""));
await page.locator("[data-planche-import-ifc-entree]").setInputFiles(`${OUT}/recu.ifc`);
await page.waitForFunction(() => document.querySelector("[data-planche-import-ifc]")?.getAttribute("data-planche-import-ifc") === "2");
const lu = (await imp.locator("[data-planche-import-ifc-lu]").textContent()) ?? "";
check("fichier lu : nom, schéma IFC4, 2 objets", lu.includes("recu.ifc") && lu.includes("IFC4") && lu.includes("2 objet"), lu);
const texteImport = ((await imp.textContent()) ?? "").replace(/\u00a0/g, " ");
check("2 étages (Rez : 0,00 m, Etage 1 : 3,00 m), trame A et 1, pluriels accordés, géoréférencement EPSG:2056 lu", texteImport.includes("2 étages en niveaux") && texteImport.includes("Rez : 0,00 m") && texteImport.includes("Etage 1 : 3,00 m") && texteImport.includes("2 axes (A, 1)") && texteImport.includes("EPSG:2056"), texteImport.slice(0, 300));
check("géométrie non lue comptée (IfcColumn)", (await imp.locator("[data-planche-import-ifc-non-lus]").getAttribute("data-planche-import-ifc-non-lus")) === "IfcColumn" && ((await imp.locator("[data-planche-import-ifc-non-lus]").textContent()) ?? "").includes("1 objet à la géométrie non lue (poteaux)"));
const lignesClasses = await imp.locator("[data-planche-import-ifc-classe]").evaluateAll((l) => l.map((x) => `${x.title} ${x.querySelector("dt").textContent} ${x.querySelector("dd").textContent}`));
check("classes lues sous un nom lisible, la classe IFC dans l'infobulle, total de 2", JSON.stringify(lignesClasses) === JSON.stringify(["IfcSlab Dalles 1", "IfcWall Murs 1"]) && ((await imp.locator("[data-planche-import-ifc-classes] .est-total").textContent()) ?? "") === "Total2", JSON.stringify(lignesClasses));
check("raccourci dans l'infobulle seulement (titre et Importer), croix de 44 px entière", await page.evaluate(() => {
  const p = document.querySelector('[data-planche-panneau="import-ifc"]');
  const x = p.querySelector(".canevas-fermer").getBoundingClientRect(), b = p.getBoundingClientRect(), i = p.querySelector("[data-planche-commande='importer-ifc']");
  return p.querySelector("h3").title.includes("O") && !p.querySelector("h3").textContent.includes("Ctrl") && i.title.includes("Maj+O") && i.textContent.trim() === "Importer" && x.width >= 44 && x.height >= 44 && x.right <= b.right;
}));
const vides = imp.locator("[data-planche-import-ifc-vides]");
const texteVides = (await vides.textContent()) ?? "";
check("LOD-V : l'ouverture sans forme est annoncée sur son mur, volume non évalué", (await vides.getAttribute("data-planche-import-ifc-vides")) === "1" && texteVides.includes("Mur nord") && texteVides.includes("ouverture sans forme") && texteVides.includes("volume non évalué (1)") && !(await vides.locator("details").evaluate((d) => d.open)), texteVides);
await vides.locator("summary").click();
await vides.scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}/00-vides-non-perces.png` });
await imp.locator("[data-planche-import-ifc-choix='georef']").check();
const pas0 = await pas();
await deuxTemps("Shift+O");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 2);
await page.locator("[data-planche-import-ifc-note]").waitFor();
let m = await modele();
const occs = Object.values(m.racine.occurrences);
const niveaux = Object.values(m.annotations?.niveaux ?? {}).sort((a, b) => a.altitude - b.altitude);
check("Maj+O : un seul pas d'historique", (await pas()) === pas0 + 1);
check("étages en niveaux : Rez à 0 m, Etage 1 à 3 m (hauteur 3 m)", niveaux.length === 2 && niveaux[0].nom === "Rez" && niveaux[1].altitude === 3 && niveaux[0].hauteur === 3, JSON.stringify(niveaux));
const mur = occs.find((o) => o.ifc?.classe === "IfcWall");
const dalle = occs.find((o) => o.ifc?.classe === "IfcSlab");
check("objets : classe et GlobalId gardés, rattachés à leur étage", mur?.ifc.globalId === "0W000000000000000000a1" && dalle?.ifc.globalId === "0D000000000000000000a1" && mur.niveau === niveaux[0].id && dalle.niveau === niveaux[1].id);
// Mur plein : 6 faces ; la porte au pied en ajoute 4 (deux tableaux, un linteau, et le pied coupé en deux).
check("LOD-V : la porte est percée dans le mur, le vide restant est gardé sur l'objet", Object.keys(m.definitions[mur.definition].contenu.faces).length === 10 && mur.ifc.decoupesNonFaites === 1, JSON.stringify(mur.ifc));
check("LOD-V : la note d'import le redit", ((await page.locator("[data-planche-import-ifc-note]").textContent()) ?? "").includes("vide non percé"));
check("trame en guides étiquetés A et 1", Object.values(m.annotations?.guides ?? {}).length === 2 && JSON.stringify(Object.values(m.annotations?.textes ?? {}).map((x) => x.texte).sort()) === JSON.stringify(["1", "A"]));
const pb = m.annotations?.reglages?.pointDeBase;
check("point de base posé : EPSG:2056, E 2 600 120, N 1 199 870, nord 30°", pb?.systeme === "EPSG:2056" && pb.e === 2600120 && pb.n === 1199870 && Math.abs(pb.rotation - 30) < 1e-6, JSON.stringify(pb));
await page.screenshot({ path: `${OUT}/01-import.png` });
await page.keyboard.press("Control+z");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 0);
check("Annuler retire tout l'import (objets, niveaux, trame, point de base)", Object.keys((await modele()).annotations?.niveaux ?? {}).length === 0 && !(await modele()).annotations?.reglages?.pointDeBase);
await page.keyboard.press("Control+y");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 2);

// --- Niveau de référence (H du géoréférencement) ---------------------------------------------------------------------------
await page.locator("[data-planche-panneau-icone='niveaux']").click();
await page.locator("[data-planche-niveaux-reference]").fill("432,15");
await page.locator("[data-planche-niveaux-reference]").press("Enter");
await page.waitForTimeout(300);

// --- Export IFC structuré -------------------------------------------------------------------------------------------------
await deuxTemps("u");
const exp = page.locator("[data-planche-ifc]");
await exp.waitFor();
check("Ctrl+Maj+Espace puis U ouvre « IFC structuré », IFC4 par défaut", (await page.evaluate(() => window.fadiPlanche.panneau())) === "ifc-structure" && (await exp.getAttribute("data-planche-ifc")) === "IFC4");
const classes = (await exp.locator("[data-planche-ifc-classes]").textContent()) ?? "";
check("classes écrites : 2 niveaux, IfcSlab, IfcWall, classe importée", classes.includes("2 niveau(x)") && classes.includes("IfcSlab") && classes.includes("IfcWall") && classes.includes("2 objet(s) réexporté(s)"), classes);
const georefTexte = ((await exp.locator("[data-planche-ifc-georef-texte]").textContent()) ?? "").replace(/[\u202f\u00a0]/g, " ");
check("géoréférencement : EPSG:2056 · E 2 600 120,000 · H 432,15 m avec son système vertical", georefTexte.includes("E 2 600 120,000") && georefTexte.includes("H 432,15 m (LN02") && (await exp.locator("[data-planche-ifc-georef]").isChecked()), georefTexte);
await deuxTemps("Shift+K");
await page.waitForFunction(() => (document.querySelector("[data-planche-ifc-constats]")?.getAttribute("data-planche-ifc-constats") ?? "") !== "");
const constats = (await exp.locator("[data-planche-ifc-constats]").getAttribute("data-planche-ifc-constats")) ?? "";
check("Maj+K : contrôle avant émission (géoréférencement déclaré, objets rattachés)", constats.includes("georef-declare") && constats.includes("objets-niveau"), constats);
check("LOD-V : le contrôle avant émission signale le mur écrit plein", constats.includes("vides-non-perces"), constats);
await deuxTemps("Shift+U");
let fichiers = await attendre(1);
const ifc = fichiers[0];
const texte = ifc ? ifc.octets.toString("utf8") : "";
if (ifc) writeFileSync(`${OUT}/${ifc.nom}`, ifc.octets);
check("Maj+U : un fichier .ifc IFC4 téléchargé", !!ifc && ifc.nom.endsWith(".ifc") && texte.includes("FILE_SCHEMA(('IFC4'))"), ifc?.nom);
check("classes et GlobalId réexportés à l'identique", texte.includes("IFCWALL('0W000000000000000000a1'") && texte.includes("IFCSLAB('0D000000000000000000a1'"));
check("géoréférencé : IfcMapConversion (E, N, H) et IfcProjectedCRS", /IFCMAPCONVERSION\(#\d+,#\d+,2600120\.,1199870\.,432\.15,/.test(texte) && texte.includes("IFCPROJECTEDCRS('EPSG:2056'"));
check("système vertical écrit, statuts marqués non précisés, jamais déclarés", /IFCPROJECTEDCRS\('EPSG:2056',[^;]*'LN02'/.test(texte) && texte.includes("Fadi_Georeferencement") && /'StatutAltitude',\$,IFCLABEL\('non pr/.test(texte));
check("deux IfcBuildingStorey (0 et 3 m)", (texte.match(/IFCBUILDINGSTOREY\(/g) ?? []).length === 2);
check("relu à l'identique avant le téléchargement", ((await exp.locator("[data-planche-ifc-note]").textContent()) ?? "").includes("Relu à l'identique : 2 étage(s), 2 objet(s)"), (await exp.locator("[data-planche-ifc-note]").textContent()) ?? "");
await exp.locator("[data-planche-ifc-format='ifczip']").check();
await exp.locator("[data-planche-ifc-schema='IFC2X3']").check();
await exp.locator("[data-planche-commande='exporter-ifc']").click();
fichiers = await attendre(1);
const zip = fichiers[0];
// Décision « 3 A » : l'entrée est compressée (méthode 8, deflate brut des navigateurs), relue ici par zlib.
const entreeZip = (o) => {
  if (!o || o.readUInt32LE(0) !== 0x04034b50) return null;
  const methode = o.readUInt16LE(8), taille = o.readUInt32LE(18), debut = 30 + o.readUInt16LE(26) + o.readUInt16LE(28);
  const brut = o.subarray(debut, debut + taille);
  return { methode, texte: (methode === 8 ? inflateRawSync(brut) : brut).toString("utf8") };
};
const entreeIfc = entreeZip(zip?.octets);
check(".ifczip en IFC2X3 : archive ZIP compressée contenant le fichier .ifc", !!zip && zip.nom.endsWith(".ifczip") && entreeIfc?.methode === 8 && entreeIfc.texte.includes("FILE_SCHEMA(('IFC2X3'))") && zip.octets.length < entreeIfc.texte.length, zip ? `${zip.nom} : ${zip.octets.length} o pour ${entreeIfc?.texte.length} o` : "");
if (zip) writeFileSync(`${OUT}/${zip.nom}`, zip.octets);
await page.screenshot({ path: `${OUT}/02-export.png` });

// --- Saisir, annuler, rétablir, enregistrer, exporter : le ±0,00 et le point de base restent d'accord --------------------------
await page.locator("[data-planche-menu-ouvrir]").click();
await page.locator('[data-planche-menu-item="extensions"]').click();
await page.locator('[data-planche-extensions] [data-planche-extension-interrupteur="emplacement"]').click();
await page.locator("[data-planche-panneau-icone='emplacement']").waitFor({ state: "attached" });
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
await page.locator("[data-planche-panneau-icone='emplacement']").click();
const zeroProjet = page.locator("[data-planche-zero]");
await zeroProjet.locator("summary").click();
const verticalDuPoint = (s) => page.waitForFunction((x) => window.fadiPlanche.modele().annotations?.reglages?.pointDeBase?.systemeVertical === x, s);
await zeroProjet.locator("[data-planche-zero-systeme]").fill("EGM2008");
await zeroProjet.locator("[data-planche-zero-systeme]").press("Enter");
await verticalDuPoint("EGM2008");
const exporterDatum = async () => {
  await deuxTemps("u");
  await exp.waitFor();
  const desaccord = (await exp.textContent())?.includes("désaccord") ?? true;
  await exp.locator("[data-planche-ifc-format='ifc']").check();
  await exp.locator("[data-planche-ifc-schema='IFC4']").check();
  await exp.locator("[data-planche-commande='exporter-ifc']").click();
  const [f] = await attendre(1);
  return `${/IFCPROJECTEDCRS\('EPSG:2056',[^;]*?'(EGM2008|LN02)'/.exec(f?.octets.toString("utf8") ?? "")?.[1]}|${desaccord}`;
};
await page.locator("[data-planche-annuler]").click();
await verticalDuPoint("LN02");
const datumAnnule = await exporterDatum();
check("saisie du système annulée : l'IFC reste géoréférencé en LN02, sans désaccord", datumAnnule === "LN02|false", datumAnnule);
// Le rétablissement n'est pas encore écrit : quitter à cet instant avertit, et l'écran ne dit jamais « enregistré ».
const quitter = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
await page.locator('[data-planche-brouillon][data-sauvegarde="enregistre"]').waitFor({ state: "attached" });
const avertiAvant = await quitter();
const surLeChamp = await page.evaluate(async () => {
  const etat = document.querySelector("[data-planche-brouillon]"), vus = [];
  new MutationObserver(() => vus.push(etat.dataset.sauvegarde)).observe(document.body, { attributes: true, childList: true, characterData: true, subtree: true });
  document.querySelector("[data-planche-retablir]").click();
  const e = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(e);
  await new Promise((r) => setTimeout(r, 0));
  return { averti: e.defaultPrevented, premier: vus[0] };
});
check("rétablissement pas encore écrit : « en attente » dès son affichage, et quitter la page avertit", !avertiAvant && surLeChamp.averti && surLeChamp.premier === "attente", JSON.stringify({ avertiAvant, ...surLeChamp }));
await verticalDuPoint("EGM2008");
await page.locator('[data-planche-brouillon][data-sauvegarde="enregistre"][data-serveur="enregistre"]').waitFor({ state: "attached" });
await page.reload({ waitUntil: "load" });
await page.waitForFunction(() => Object.keys(window.fadiPlanche?.modele().racine.occurrences ?? {}).length === 2);
const datumRetabli = await exporterDatum();
check("saisie rétablie, enregistrée et rechargée : l'IFC porte EGM2008, sans désaccord", datumRetabli === "EGM2008|false", datumRetabli);

// --- Règle d'or ----------------------------------------------------------------------------------------------------------------
let regle = true;
for (const [id, r] of [["exporter-ifc", "Maj+U"], ["controler-ifc", "Maj+K"]]) regle &&= ((await exp.locator(`[data-planche-commande='${id}']`).getAttribute("title")) ?? "").includes(`Ctrl+Maj+Espace, ${r}`) && (await exp.locator(`[data-planche-commande='${id}'] svg`).count()) === 1;
await deuxTemps("o");
await imp.waitFor();
regle &&= ((await imp.locator("[data-planche-commande='importer-ifc']").getAttribute("title")) ?? "").includes("Ctrl+Maj+Espace, Maj+O") && (await imp.locator("[data-planche-commande='importer-ifc'] svg").count()) === 1;
check("chaque commande des deux panneaux : icône et raccourci", regle);

// --- Menu par familles (28 novembre 2026) : recherche par nom dans l'encadré en deux temps ----------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
const encadre = page.locator("[data-planche-deux-temps]");
await encadre.waitFor();
// Seules les familles qui ont des commandes s'affichent : Échanges (Maj+I) depuis la visionneuse hors ligne (étape 7d),
// Bâtiment (Maj+B) depuis le sélecteur d'étage (lot C1, étape 1a), Site (Maj+T) depuis la course solaire (cas 2, lot 5) ;
// Collaboration (Maj+L) depuis la boîte « Agents » (F23, lot 1). La recette ne suppose aucune porte vide : les familles
// arrivent au fil des lots ; une touche hors registre (Maj+Y, réservée) sert au cas « porte sans commande ».
const portes = await encadre.locator("[data-planche-deux-temps-porte]").evaluateAll((l) => l.map((x) => x.getAttribute("data-planche-deux-temps-porte")));
check("encadré : champ de recherche, seules les familles qui ont des commandes affichées, commandes actuelles listées",
  (await encadre.locator("[data-planche-deux-temps-recherche]").count()) === 1 && portes.length >= 1 && portes.includes("collaboration") && portes.includes("echanges") && portes.includes("site") && portes.includes("batiment")
  && (await encadre.locator("[data-planche-deux-temps-commande='ifc-structure'] kbd").textContent()) === "U");
await page.keyboard.press("Tab");
const champ = encadre.locator("[data-planche-deux-temps-recherche]");
await page.waitForFunction(() => document.activeElement?.hasAttribute("data-planche-deux-temps-recherche"));
await page.keyboard.type("ifc structu");
const trouves = await encadre.locator("[data-planche-deux-temps-resultat]").evaluateAll((l) => l.map((x) => x.getAttribute("data-planche-deux-temps-resultat")));
check("Tab ouvre la recherche ; « ifc structu » trouve IFC structuré et l'import, sans casse ni accents", trouves.includes("ifc-structure") && trouves.includes("import-ifc"), JSON.stringify(trouves));
await page.waitForTimeout(5500);
check("la recherche ouverte ne se referme pas d'elle-même (pas de délai de 5 s)", (await encadre.count()) === 1);
const premier = trouves[0];
check("le premier résultat est choisi, sa touche affichée", (await encadre.locator(`[data-planche-deux-temps-resultat='${premier}']`).getAttribute("aria-selected")) === "true");
await champ.press("Escape");
check("Échap ferme l'encadré et rend le focus à la vue", (await encadre.count()) === 0 && (await page.evaluate(() => document.activeElement?.hasAttribute("data-planche-vue"))));
await page.keyboard.press("Control+Shift+Space");
await encadre.waitFor();
await page.keyboard.press("Tab");
await page.waitForFunction(() => document.activeElement?.hasAttribute("data-planche-deux-temps-recherche"));
await page.keyboard.type("IFC STRUCTURÉ");
const ordre = await encadre.locator("[data-planche-deux-temps-resultat]").evaluateAll((l) => l.map((x) => x.getAttribute("data-planche-deux-temps-resultat")));
const cible = ordre.indexOf("ifc-structure");
for (let i = 0; i < cible; i++) await page.keyboard.press("ArrowDown");
await page.keyboard.press("Enter");
await page.waitForFunction(() => window.fadiPlanche.panneau() === "ifc-structure");
check("Flèches puis Entrée lancent la commande choisie (IFC structuré)", (await encadre.count()) === 0 && (await page.evaluate(() => window.fadiPlanche.panneau())) === "ifc-structure");
await page.keyboard.press("Control+Shift+Space");
await encadre.waitFor();
await page.keyboard.press("Shift+Y");
await page.waitForTimeout(80);
check("une porte sans famille livrée (Maj+Y, réservée) ne fait rien et l'encadré se referme", (await encadre.count()) === 0);
await page.screenshot({ path: `${OUT}/03-recherche.png` });

// --- Relecture d'un .ifczip compressé (décision « 3 A ») ---------------------------------------------------------------
await deuxTemps("o");
await imp.waitFor();
await page.locator("[data-planche-import-ifc-entree]").setInputFiles(`${OUT}/${zip?.nom}`);
await page.waitForFunction(() => document.querySelector("[data-planche-import-ifc]")?.getAttribute("data-planche-import-ifc") === "2");
check("le .ifczip compressé se relit à l'import : 2 objets", true);

// --- Locaux du fichier reçu --------------------------------------------------------------------------------------------------
const locauxDits = imp.locator("[data-planche-import-ifc-locaux]");
const compteLocaux = async () => Object.values((await modele()).annotations?.locaux ?? {}).filter((l) => l.ifc).length;
await page.locator("[data-planche-import-ifc-entree]").setInputFiles(`${OUT}/locaux.ifc`);
await page.waitForFunction(() => document.querySelector("[data-planche-import-ifc]")?.getAttribute("data-planche-import-ifc") === "1");
const annonce = (await locauxDits.textContent()) ?? "";
check("avant l'import : 2 locaux à créer, 1 refusé avec sa raison, 1 contour nettoyé, détail plié", (await locauxDits.getAttribute("data-planche-import-ifc-locaux")) === "2/0/1/1" && annonce.includes("Locaux : 2 à créer, 1 refusé") && annonce.includes("L3 Local L3") && annonce.includes("le contour se recoupe : surface non évaluée") && annonce.includes("Contours nettoyés (1)") && !(await locauxDits.locator("details").evaluate((d) => d.open)), annonce);
const combles = (await imp.locator("[data-planche-import-ifc-etages-non-evalues]").textContent()) ?? "";
check("étage sans altitude : « non évalué » avec sa raison", combles.includes("non évalués (1)") && combles.includes("Combles") && combles.includes("altitude absente et placement illisible"), combles);
check("les locaux sont comptés à part du total", ((await imp.locator("[data-planche-import-ifc-a-part]").textContent()) ?? "").includes("hors du total : 3 locaux"));
await page.locator("[data-planche-import-ifc-choix='niveaux']").uncheck();
check("sans les niveaux : aucun local à créer, la raison nomme l'étage", (await locauxDits.getAttribute("data-planche-import-ifc-locaux")) === "0/0/3/0" && ((await locauxDits.textContent()) ?? "").includes("son étage n'est pas créé en niveau"));
await page.locator("[data-planche-import-ifc-choix='niveaux']").check();
await imp.locator("[data-planche-commande='importer-ifc']").click();
await page.waitForFunction(() => (document.querySelector("[data-planche-import-ifc-note]")?.textContent ?? "").includes("créés"));
const noteLocaux = (await imp.locator("[data-planche-import-ifc-note]").textContent()) ?? "";
check("après l'import : la note et la ligne le constatent", noteLocaux.includes("2 locaux créés, 1 refusé, 1 contour nettoyé.") && noteLocaux.includes("1 étage à l'altitude non évaluée.") && ((await locauxDits.textContent()) ?? "").includes("Locaux : 2 créés, 1 refusé") && (await compteLocaux()) === 2, noteLocaux);
await page.locator("[data-planche-import-ifc-entree]").setInputFiles(`${OUT}/locaux.ifc`);
await page.waitForFunction(() => document.querySelector("[data-planche-import-ifc-locaux]")?.getAttribute("data-planche-import-ifc-locaux") === "0/2/1/0");
await imp.locator("[data-planche-commande='importer-ifc']").click();
await page.waitForFunction(() => (document.querySelector("[data-planche-import-ifc-note]")?.textContent ?? "").includes("déjà importés"));
check("le même fichier importé deux fois ne double aucun local", (await compteLocaux()) === 2);
// Aller-retour par l'écran : exporter la Planche aux locaux importés, retirer les locaux, réimporter le fichier exporté.
const locauxLus = async () => Object.values((await modele()).annotations?.locaux ?? {}).filter((l) => l.ifc).map((l) => [l.ifc.globalId, l.numero, l.nom, l.ifc.aireDeclaree, l.ifc.aireNette]).sort();
const avantRetour = await locauxLus();
await deuxTemps("u");
await exp.locator("[data-planche-ifc-format='ifc']").check();
await deuxTemps("Shift+U");
const [retour] = await attendre(1);
const noteRetour = (await exp.locator("[data-planche-ifc-note]").textContent({ timeout: 5000 }).catch(() => null)) ?? (await exp.textContent()) ?? "";
check("une Planche aux locaux importés s'exporte : fichier relu à l'identique, puis téléchargé", !!retour && noteRetour.includes("Relu à l'identique"), noteRetour.slice(-300));
if (retour) {
  writeFileSync(`${OUT}/retour-locaux.ifc`, retour.octets);
  await vue.focus();
  for (let i = 0; i < 6 && (await compteLocaux()) > 0; i++) { await page.keyboard.press("Control+z"); await page.waitForTimeout(150); }
  check("locaux retirés par Annuler avant la relecture", (await compteLocaux()) === 0);
  await deuxTemps("o");
  await imp.waitFor();
  await page.locator("[data-planche-import-ifc-entree]").setInputFiles(`${OUT}/retour-locaux.ifc`);
  await page.waitForFunction(() => document.querySelector("[data-planche-import-ifc-locaux]")?.getAttribute("data-planche-import-ifc-locaux") === "2/0/0/0");
  await imp.locator("[data-planche-commande='importer-ifc']").click();
  await page.waitForFunction(() => (document.querySelector("[data-planche-import-ifc-note]")?.textContent ?? "").includes("créés"));
  const apresRetour = await locauxLus();
  check("aller-retour : mêmes locaux, identité, numéro, nom et aires", avantRetour.length === 2 && JSON.stringify(apresRetour) === JSON.stringify(avantRetour), JSON.stringify([avantRetour, apresRetour]));
}

// --- Découpes d'un autre logiciel, arc et objet importé en partie ---------------------------------------------------------
await deuxTemps("o");
await imp.waitFor();
await page.locator("[data-planche-import-ifc-entree]").setInputFiles(`${OUT}/decoupes.ifc`);
await page.waitForFunction(() => document.querySelector("[data-planche-import-ifc]")?.getAttribute("data-planche-import-ifc") === "3");
const annonceDecoupes = (await imp.textContent()) ?? "";
check("la découpe est calculée, le poteau est annoncé importé en partie", (await imp.locator("[data-planche-import-ifc-vides]").count()) === 0 && annonceDecoupes.includes("1 objet importé en partie"), annonceDecoupes.slice(0, 400));
const couleurs = imp.locator("[data-planche-import-ifc-couleurs]");
const texteCouleurs = ((await couleurs.textContent()) ?? "").replace(/[\u00a0\u202f]/g, " ");
check("X-402 : les couleurs du fichier sont annoncées en matières, choix coché", texteCouleurs.includes("2 matières, pour 2 sur 3 objets") && texteCouleurs.includes("Enduit ocre") && texteCouleurs.includes("Verre") && (await imp.locator("[data-planche-import-ifc-choix='couleurs']").isChecked()), texteCouleurs);
await couleurs.scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}/04-couleurs-lues.png` });
const importerDecoupes = async () => {
  await imp.locator("[data-planche-commande='importer-ifc']").click();
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().racine.occurrences).some((o) => o.ifc?.globalId === "0G00000000000000000120"));
  return page.evaluate(() => {
    const { racine, annotations } = window.fadiPlanche.modele();
    return Object.fromEntries(Object.values(racine.occurrences).filter((o) => /^0G0{17}1[012]0$/.test(o.ifc?.globalId ?? "")).map((o) => [o.ifc.globalId.slice(-3), o.materiau ? [annotations.materiaux[o.materiau].nom, annotations.materiaux[o.materiau].couleur, annotations.materiaux[o.materiau].opacite ?? 1] : null]));
  });
};
await imp.locator("[data-planche-import-ifc-choix='couleurs']").uncheck();
const sansCouleur = await importerDecoupes();
check("X-402 : choix décoché, les objets arrivent sans matière", JSON.stringify(sansCouleur) === JSON.stringify({ 100: null, 110: null, 120: null }), JSON.stringify(sansCouleur));
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction(() => !Object.values(window.fadiPlanche.modele().racine.occurrences).some((o) => o.ifc?.globalId === "0G00000000000000000120"));
await imp.locator("[data-planche-import-ifc-choix='couleurs']").check();
const avecCouleur = await importerDecoupes();
check("X-402 : le mur recoupé et la dalle portent leur couleur, le poteau sans couleur n'en reçoit pas", JSON.stringify(avecCouleur) === JSON.stringify({ 100: ["Enduit ocre", "#cc9933", 1], 110: ["Verre", "#99ccff", 0.4], 120: null }), JSON.stringify(avecCouleur));
check("X-402 : la note d'import les compte", ((await page.locator("[data-planche-import-ifc-note]").textContent()) ?? "").replace(/\u00a0/g, " ").includes("2 objets colorés"));
await page.screenshot({ path: `${OUT}/04-couleurs-posees.png` });
const partiel = await page.evaluate(() => Object.values(window.fadiPlanche.modele().racine.occurrences).find((o) => o.ifc?.globalId === "0G00000000000000000120").id);
await page.evaluate((id) => window.fadiPlanche.choisir([id]), partiel);
await deuxTemps("Shift+I");
await page.keyboard.press("c");
const note = page.locator("[data-planche-info-bim-en-partie]");
await note.waitFor();
check("Info entité dit que l'objet est importé en partie, volume non évalué", ((await note.textContent()) ?? "").includes("n'a pas été lue : volume non évalué"));
await note.scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}/05-importe-en-partie.png` });
await deuxTemps("u");
await page.waitForFunction(() => document.querySelector("[data-planche-ifc-constats]") !== null || document.querySelector("[data-planche-ifc]") !== null);
await deuxTemps("Shift+K");
const constatPartiel = page.locator("[data-planche-ifc-constats]");
await page.waitForFunction(() => (document.querySelector("[data-planche-ifc-constats]")?.textContent ?? "").includes("Importés en partie"));
check("le contrôle avant l'export nomme l'objet importé en partie", ((await constatPartiel.textContent()) ?? "").includes("Poteau partiel"));
await constatPartiel.scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}/06-controle-en-partie.png` });
// --- Ce qui n'est pas repris : espace du programme sans repère relié au plan, toiture sans étage ni pans ----------------------
const locauxIfc = readFileSync(`${OUT}/locaux.ifc`, "utf8");
const espaceL1 = locauxIfc.match(/^#(\d+)=IFCSPACE\('[^']+',\$,'L1'/m)[1];
writeFileSync(`${OUT}/non-repris.ifc`, locauxIfc.replaceAll("'0E000", "'0G000").replace(/ENDSEC;\s*END-ISO/, `#900=IFCPROPERTYSET('0H000000000000000000a1',$,'Fadi_Piece',$,(#901,#902));
#901=IFCPROPERTYSINGLEVALUE('RepereRelieAuPlan',$,IFCBOOLEAN(.F.),$);
#902=IFCPROPERTYSINGLEVALUE('AireDeclaree',$,IFCAREAMEASURE(42.5),$);
#903=IFCRELDEFINESBYPROPERTIES('0H000000000000000000a2',$,$,$,(#${espaceL1}),#900);
#904=IFCROOF('0H000000000000000000a3',$,'Toiture temoin',$,$,$,$,$,.FLAT_ROOF.);
ENDSEC;
END-ISO`));
// X-402, au téléphone : dix objets, dix matières aux noms longs ; huit sont montrées, les autres comptées, rien ne déborde.
const NOMS_LONGS = ["Enduit extérieur taloché ton pierre", "Menuiserie aluminium anthracite mat", "Vitrage isolant à faible émissivité", "Béton apparent lasuré gris clair", "Carrelage grès cérame antidérapant", "Garde-corps en acier thermolaqué blanc", "Bardage de bois à claire-voie vertical", "Etanchéité sous protection de gravillons", "Peinture acrylique satinée", "Pierre de taille"];
writeFileSync(`${OUT}/matieres.ifc`, `ISO-10303-21;
HEADER;
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('matieres.ifc','2026-12-25T18:00:00',(''),(''),'','','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCPROJECT('0M0000000000000000000P',$,'Matieres',$,$,$,$,(#4),#2);
#2=IFCUNITASSIGNMENT((#3));
#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
#4=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#5,$);
#5=IFCAXIS2PLACEMENT3D(#6,$,$);
#6=IFCCARTESIANPOINT((0.,0.,0.));
#7=IFCLOCALPLACEMENT($,#5);
#8=IFCCARTESIANPOINTLIST3D(((0.,0.,0.),(1.,0.,0.),(0.,1.,0.),(0.,0.,1.)));
${NOMS_LONGS.map((nom, i) => { const n = 100 + i * 10; const accents = nom.replace(/[^ -~]/g, (c) => `\\X2\\${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}\\X0\\`); return `#${n}=IFCWALL('0M000000000000000000${n}',$,'Mur ${i + 1}',$,$,#7,#${n + 1},$,.NOTDEFINED.);
#${n + 1}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${n + 2}));
#${n + 2}=IFCSHAPEREPRESENTATION(#4,'Body','Tessellation',(#${n + 3}));
#${n + 3}=IFCTRIANGULATEDFACESET(#8,$,.T.,((1,3,2),(1,2,4),(2,3,4),(3,1,4)),$);
#${n + 4}=IFCSTYLEDITEM(#${n + 3},(#${n + 5}),$);
#${n + 5}=IFCSURFACESTYLE('${accents}',.BOTH.,(#${n + 6}));
#${n + 6}=IFCSURFACESTYLESHADING(#${n + 7},0.);
#${n + 7}=IFCCOLOURRGB($,${(0.1 + i * 0.08).toFixed(2)},0.5,${(0.9 - i * 0.08).toFixed(2)});`; }).join("\n")}
ENDSEC;
END-ISO-10303-21;
`);
await deuxTemps("o");
await imp.waitFor();
await page.setViewportSize({ width: 390, height: 844 });
await page.locator("[data-planche-import-ifc-entree]").setInputFiles(`${OUT}/matieres.ifc`);
await page.waitForFunction(() => (document.querySelector("[data-planche-import-ifc-couleurs]")?.textContent ?? "").includes("10 matières"));
const nombreuses = (await couleurs.textContent()) ?? "";
check("X-402, au téléphone : huit matières nommées, les suivantes comptées", NOMS_LONGS.slice(0, 8).every((nom) => nombreuses.includes(nom)) && !nombreuses.includes(NOMS_LONGS[8]) && nombreuses.includes("2 de plus"), nombreuses);
check("X-402, au téléphone : aucun nom ne sort du panneau", await couleurs.evaluate((e) => { const panneau = e.closest("[data-planche-import-ifc]"), droite = panneau.getBoundingClientRect().right; return panneau.scrollWidth <= panneau.clientWidth && [...e.querySelectorAll("span")].every((s) => s.getBoundingClientRect().right <= droite); }));
await couleurs.scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}/04-couleurs-telephone.png` });
await page.setViewportSize({ width: 1440, height: 900 });
await page.locator("[data-planche-import-ifc-entree]").setInputFiles(`${OUT}/non-repris.ifc`);
await page.waitForFunction(() => document.querySelector("[data-planche-import-ifc-locaux]")?.getAttribute("data-planche-import-ifc-non-poses") === "1");
const nonRepris = ((await locauxDits.textContent()) ?? "").replace(/[\u00a0\u202f]/g, " ");
check("un espace du programme est annoncé non posé, avec son étage, son nom et son aire déclarée", nonRepris.includes("1 non posé") && nonRepris.includes("Espaces du programme, non posés (1)") && nonRepris.includes("L1 Local L1 : 42,50 m²") && nonRepris.includes("Locaux dessinés, refusés (1)"), nonRepris);
const toitDit = (await imp.locator("[data-planche-import-ifc-reprise='toitures']").textContent()) ?? "";
check("la toiture non reprise est nommée avec sa raison ; aucune ligne d'escalier", toitDit.includes("Toitures : 1 non reprise") && toitDit.includes("Toiture temoin") && toitDit.includes("n’est pas établi dans le fichier") && (await imp.locator("[data-planche-import-ifc-reprise='escaliers']").count()) === 0, toitDit);
await locauxDits.locator("summary").click();
await imp.locator("[data-planche-import-ifc-reprise='toitures'] summary").click();
await page.locator('[data-planche-panneau="import-ifc"]').screenshot({ path: `${OUT}/non-repris.png` });
await page.setViewportSize({ width: 390, height: 844 });
const importerIci = imp.locator("[data-planche-commande='importer-ifc']");
await importerIci.scrollIntoViewIfNeeded();
check("au téléphone, listes dépliées : le bouton Importer reste joignable", await importerIci.evaluate((b) => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }));
await page.setViewportSize({ width: 1440, height: 900 });
const avantNonPose = await compteLocaux();
await importerIci.click();
await page.waitForFunction(() => (document.querySelector("[data-planche-import-ifc-note]")?.textContent ?? "").includes("espace du programme non posé"));
check("après l'import, l'espace du programme n'a créé aucun local ; l'autre local est créé", (await compteLocaux()) === avantNonPose + 1);

// --- Fichier sans unité de longueur : demandée dans les trois imports, rien n'est supposé -----------------------------------
const SANS_UNITE = IFC.replace("#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);", "#1=IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.);");
writeFileSync(`${OUT}/sans-unite.ifc`, SANS_UNITE);
const demande = page.locator("[data-planche-ifc-unite]"), choixUnite = demande.locator("select");
const nombreObjets = async () => Object.keys((await modele()).racine.occurrences).length;
const avantUnite = await nombreObjets();
await page.locator("[data-planche-import-ifc-entree]").setInputFiles(`${OUT}/sans-unite.ifc`);
await demande.waitFor();
check("import structuré : l'unité manquante est dite et demandée, sans valeur proposée ; Importer reste grisé", ((await demande.textContent()) ?? "").includes("ne donne pas l’unité de ses longueurs") && (await choixUnite.inputValue()) === "" && (await imp.locator("[data-planche-commande='importer-ifc']").isDisabled()) && (await nombreObjets()) === avantUnite);
await page.locator('[data-planche-panneau="import-ifc"]').screenshot({ path: `${OUT}/unite-demandee.png` });
await choixUnite.selectOption("0.001");
await page.waitForFunction(() => document.querySelector("[data-planche-import-ifc]")?.getAttribute("data-planche-import-ifc") === "2");
check("unité choisie : le fichier est relu en millimètres (Etage 1 à 3,00 m) et le choix reste écrit", ((await imp.locator("[data-planche-import-ifc-etages]").textContent()) ?? "").replace(/\u00a0/g, " ").includes("Etage 1 : 3,00 m") && ((await demande.textContent()) ?? "").includes("Vous l’avez choisie") && /Ensemble : [\d,]+ × [\d,]+ × [\d,]+ m/.test(((await demande.textContent()) ?? "").replace(/[\u00a0\u202f]/g, " ")));
await choixUnite.selectOption("0.01");
await page.waitForFunction(() => (document.querySelector("[data-planche-import-ifc-etages]")?.textContent ?? "").includes("30,00"));
check("l'unité se change avant d'importer (centimètres : Etage 1 à 30,00 m)", (await nombreObjets()) === avantUnite && !(await imp.locator("[data-planche-commande='importer-ifc']").isDisabled()));
await page.locator('[data-planche-panneau="import-ifc"]').screenshot({ path: `${OUT}/unite-choisie.png` });
await page.locator("[data-planche-reference-fichier]").setInputFiles(`${OUT}/sans-unite.ifc`);
await page.waitForFunction(() => window.fadiPlanche.panneau() === "references" && document.querySelector("[data-planche-ifc-unite]"));
check("référence : même demande, aucune référence chargée avant le choix", Object.keys((await modele()).annotations?.references ?? {}).length === 0 && (await choixUnite.inputValue()) === "");
// Unité illisible et aucune géométrie : l'échec se dit, comme pour un fichier à l'unité lisible.
writeFileSync(`${OUT}/sans-forme.ifc`, IFC.replace(".MILLI.", ".MICRO.").replace(/IFCTRIANGULATEDFACESET/g, "IFCAUTRE"));
await page.locator("[data-planche-reference-fichier]").setInputFiles(`${OUT}/sans-forme.ifc`);
await page.waitForFunction(() => /illisible ou sans triangle/.test(document.querySelector('[data-planche-panneau="references"]')?.textContent ?? ""));
check("référence : unité illisible et aucune géométrie, l'échec est dit", (await demande.count()) === 0 && Object.keys((await modele()).annotations?.references ?? {}).length === 0);
await page.locator("[data-planche-menu-ouvrir]").click();
await page.locator('[data-planche-menu-item="importer"]').click();
const [choixGeneral] = await Promise.all([page.waitForEvent("filechooser"), page.locator('[data-planche-importer="ifc"]').click()]);
await choixGeneral.setFiles(`${OUT}/sans-unite.ifc`);
await page.waitForFunction(() => window.fadiPlanche.panneau() === "echange-import" && document.querySelector("[data-planche-ifc-unite]"));
check("import général : même demande, rien n'est posé avant le choix", (await nombreObjets()) === avantUnite && (await choixUnite.inputValue()) === "");
const taille = async () => ((await demande.locator("[data-planche-ifc-unite-taille]").textContent()) ?? "").replace(/[\u00a0\u202f]/g, " ");
const importerUnite = demande.locator("[data-planche-ifc-unite-importer]");
check("import général : Importer grisé tant que l'unité manque", await importerUnite.isDisabled());
await choixUnite.selectOption("1");
const enMetres = await taille();
await choixUnite.selectOption("0.001");
const enMillimetres = await taille();
check("la taille de l'ensemble suit l'unité et rien n'est encore posé", /^Ensemble : [\d ]+,00 × /.test(enMetres) && enMillimetres !== enMetres && (await nombreObjets()) === avantUnite, `${enMetres} | ${enMillimetres}`);
await page.locator('[data-planche-panneau="echange-import"]').screenshot({ path: `${OUT}/unite-generale.png` });
await importerUnite.click();
await page.locator("[data-planche-echange-unite-choisie]").waitFor();
check("import général : posé à l'unité choisie, et le rapport le dit", (await nombreObjets()) > avantUnite && (await demande.count()) === 0 && ((await page.locator("[data-planche-echange-unite-choisie]").textContent()) ?? "").includes("Unité choisie : millimètre, absente du fichier"));

// --- Deux unités de longueur différentes : aucune n'est retenue, l'unité est demandée dans les trois imports ----------------
writeFileSync(`${OUT}/deux-unites.ifc`, IFC.replace("#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);", "#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);\n#90001=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);").replace("IFCUNITASSIGNMENT((#1", "IFCUNITASSIGNMENT((#90001,#1"));
const PLUSIEURS = "ne dit pas laquelle est son unité de longueur : il en donne plusieurs, différentes.";
const dite = async () => ((await demande.textContent()) ?? "").replace(/[\u00a0\u202f]/g, " ").includes(PLUSIEURS) && (await choixUnite.inputValue()) === "";
const avantDeux = await nombreObjets();
await page.locator("[data-planche-import-ifc-entree]").setInputFiles(`${OUT}/deux-unites.ifc`);
await page.waitForFunction(() => window.fadiPlanche.panneau() === "import-ifc" && document.querySelector("[data-planche-ifc-unite]"));
check("deux unités, import structuré : dites et demandées, Importer reste grisé", (await dite()) && (await imp.locator("[data-planche-commande='importer-ifc']").isDisabled()));
await page.locator('[data-planche-panneau="import-ifc"]').screenshot({ path: `${OUT}/deux-unites.png` });
await page.setViewportSize({ width: 390, height: 844 });
check("deux unités au téléphone : la demande tient dans l'écran", await demande.evaluate((d) => d.scrollWidth <= d.clientWidth && d.getBoundingClientRect().right <= innerWidth));
await page.locator('[data-planche-panneau="import-ifc"]').screenshot({ path: `${OUT}/deux-unites-390.png` });
await page.setViewportSize({ width: 1440, height: 900 });
await page.locator("[data-planche-reference-fichier]").setInputFiles(`${OUT}/deux-unites.ifc`);
await page.waitForFunction(() => window.fadiPlanche.panneau() === "references" && document.querySelector("[data-planche-ifc-unite]"));
check("deux unités, référence : même demande", await dite());
await choixUnite.selectOption("0.001");
await importerUnite.click();
await page.waitForFunction(() => document.querySelectorAll("[data-planche-reference]").length === 1);
check("deux unités, référence : chargée à l'unité choisie", Object.values((await modele()).annotations?.references ?? {}).map((r) => r.echelle).join() === "0.001");
await page.locator("[data-planche-menu-ouvrir]").click();
await page.locator('[data-planche-menu-item="importer"]').click();
const [choixDeux] = await Promise.all([page.waitForEvent("filechooser"), page.locator('[data-planche-importer="ifc"]').click()]);
await choixDeux.setFiles(`${OUT}/deux-unites.ifc`);
await page.waitForFunction(() => window.fadiPlanche.panneau() === "echange-import" && document.querySelector("[data-planche-ifc-unite]"));
check("deux unités, import général : même demande, rien n'est posé avant le choix", (await dite()) && (await nombreObjets()) === avantDeux);
await choixUnite.selectOption("0.001");
await importerUnite.click();
await page.locator("[data-planche-echange-unite-choisie]").waitFor();
check("deux unités, import général : posé à l'unité choisie, et le rapport dit pourquoi", (await nombreObjets()) > avantDeux && ((await page.locator("[data-planche-echange-unite-choisie]").textContent()) ?? "").includes("Unité choisie : millimètre. Le fichier en donne plusieurs, différentes."));

// Mur rattaché aux deux étages, et un numéro donné à deux objets : rien n'est choisi, tout est dit.
writeFileSync(`${OUT}/ambigu.ifc`, IFC.replace("ENDSEC;\nEND-ISO", `#41=IFCRELCONTAINEDINSPATIALSTRUCTURE('0R000000000000000000a3',$,$,$,(#27),#14);
#70=IFCBEAM('0B000000000000000000a1',$,'Poutre 1',$,$,#9,#26,$,$);
#70=IFCCOLUMN('0C000000000000000000a2',$,'Poteau 2',$,$,#9,#26,$,$);
ENDSEC;
END-ISO`));
const avertissements = async (panneau) => {
  const lire = async (cle) => ((await panneau.locator(`[data-planche-import-ifc-${cle}]`).textContent()) ?? "").replace(/\s+/g, " ");
  const [ambigus, ecartes] = [await lire("etages-ambigus"), await lire("ecartes")];
  return ambigus.includes("étage non évalué (1)") && ambigus.includes("Mur nord") && ambigus.includes("Rez ; Etage 1") && ecartes.includes("non importés (2)") && ecartes.includes("Poutre 1") && ecartes.includes("Poteau 2") && ecartes.includes("numéro défini plusieurs fois");
};
await page.locator("[data-planche-menu-ouvrir]").click();
await page.locator('[data-planche-menu-item="importer"]').click();
const [choixAmbigu] = await Promise.all([page.waitForEvent("filechooser"), page.locator('[data-planche-importer="ifc"]').click()]);
await choixAmbigu.setFiles(`${OUT}/ambigu.ifc`);
const rapportAmbigu = page.locator('[data-planche-panneau="echange-import"]');
await rapportAmbigu.locator("[data-planche-import-ifc-etages-ambigus]").waitFor();
check("import général : objet à deux étages et objets au numéro répété nommés au rapport", await avertissements(rapportAmbigu));
check("import général : le mur à deux étages est rangé sans étage", (await rapportAmbigu.locator("[data-planche-echange-etage='']").count()) === 1);
await page.locator("[data-planche-import-ifc-entree]").setInputFiles(`${OUT}/ambigu.ifc`);
await imp.locator("[data-planche-import-ifc-etages-ambigus]").waitFor();
check("import structuré : mêmes avertissements avant d'importer", await avertissements(imp));
for (const d of await imp.locator("[data-planche-import-ifc-etages-ambigus] summary, [data-planche-import-ifc-ecartes] summary").all()) await d.click();
await page.locator('[data-planche-panneau="import-ifc"]').screenshot({ path: `${OUT}/ambigu.png` });

// Référence à deux unités, après rechargement : relue à l'échelle déjà choisie, sans nouvelle demande.
await page.locator('[data-planche-brouillon][data-sauvegarde="enregistre"][data-serveur="enregistre"]').waitFor({ state: "attached" });
await page.reload({ waitUntil: "load" });
await page.waitForFunction(() => Object.keys(window.fadiPlanche?.modele().annotations?.references ?? {}).length === 1);
await deuxTemps("r");
await page.locator('[data-planche-reference]:not([data-etat="lecture"])').waitFor();
check("deux unités, référence rechargée : relue sans redemander l'unité", (await page.locator("[data-planche-reference]").getAttribute("data-etat")) === "chargee" && (await demande.count()) === 0);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`Recette de l'IFC structuré : ${echecs} contrôle(s) en échec.`);
  process.exit(1);
}
console.log("Recette de l'IFC structuré : tous les contrôles passent.");
