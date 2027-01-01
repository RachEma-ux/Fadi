import { chromium } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
// Recette locale P.118. Crée un compte et une zone dans une base jetable de recette.
const base = process.env.BASE_URL ?? "http://localhost:3001";
if (!["localhost", "127.0.0.1"].includes(new URL(base).hostname) || process.env.FADI_RECETTE_JETABLE !== "oui") {
  throw new Error("Une API locale de recette jetable est requise.");
}
const source = JSON.parse(readFileSync(new URL("../../api/src/data/examples/p118-parcel.json", import.meta.url), "utf8"));
const sommets = source.vertexOrder.map(id => {
  const borne = source.bornesWgs84FromSource.find(b => b.id === id);
  assert.equal(borne?.wgs84.frame, "geographic");
  return [borne.wgs84.lon, borne.wgs84.lat];
});
const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined, args:["--disable-webgl"]});
try {
 const page = await browser.newPage({viewport:{width:390,height:844}});
 const compte = await inscrireAvecContexte(page.request,base,{email:'diagramme-'+Date.now()+'@example.test',password:'geodata-recette-123'});
 assert.equal(compte.status,201);
 const zone = await page.request.post(base+'/geodata/api/zones',{headers:{origin:base},data:{
     nature:'zone',nom:'P.118 · El Mansouria',provenance:'import',texte:source.crsHypothesis,provenanceDetail:source.sourceBlock,
     geometrie:{type:'Polygon',coordinates:[[...sommets,sommets[0]]]}}});
 assert.equal(zone.ok(),true,await zone.text());
 await page.goto(base+'/geodata');
 await page.locator('[data-gd-menu]').click();
 const etudes=page.locator('[data-gd-volet="etudes"]');
 if (!await etudes.isVisible()) await page.locator('[data-gd-menu-cartes]').click();
 await etudes.click();
 await page.locator('[data-gd-section-etudes="zones"] > summary').click();
 const li=page.locator('[data-gd-zone]').filter({hasText:'P.118 · El Mansouria'});
 await li.locator('summary').focus();
 await page.keyboard.press('Enter');
 const g=li.locator('svg g[data-zone]');
 await g.waitFor();
 assert.equal(await g.getAttribute('data-zone'),await li.getAttribute('data-gd-zone'));
 assert.equal(await g.getAttribute('data-revision'),'1');
 const chemin = await g.locator('path').getAttribute('d');
 assert.equal(chemin.match(/M/g).length, 1);
 assert.equal(chemin.match(/L/g).length, sommets.length);
 assert.equal(await li.getByText(source.crsHypothesis, {exact:true}).count(), 1);
 if (process.env.OUT) {
   mkdirSync(process.env.OUT, { recursive: true });
   const figure = li.locator("figure");
   await figure.evaluate(el => el.scrollIntoView({block: "center"}));
   await figure.screenshot({ path: join(process.env.OUT, "p118-plan-situation.png") });
 }
 console.log('Chromium 390 × 844, WebGL désactivé : P.118, quatre bornes WGS 84 de la source, révision 1 et ouverture clavier vérifiées.');
} finally { await browser.close() }
