import { build } from "esbuild";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const bundle = await build({stdin:{contents:`
 import {useState} from "react";
 import {comparaisonInitiale,ComparaisonEtudeSchema} from "@parcours/domain-model";
 import {createRoot} from "react-dom/client";
 import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
 import {ComparaisonSites} from "./apps/web/src/modules/studio/analyse-sites/ComparaisonSites";
 function Banc() {
   const [choix, changerChoix]=useState(()=>window.instantane ? ComparaisonEtudeSchema.parse(JSON.parse(window.instantane)):comparaisonInitiale());
   window.sauver=()=>JSON.stringify(choix);
   return <ComparaisonSites criteres={["Emprise A","Emprise B","C","D"]} poids={[50,50,0,0]} contraintes choix={choix} changerChoix={changerChoix}/>;
 }
 createRoot(document.body).render(<QueryClientProvider client={new QueryClient()}><Banc/></QueryClientProvider>);
`,resolveDir:process.cwd(),loader:"tsx"},jsx:"automatic",bundle:true,write:false,define:{"process.env.NODE_ENV":'"production"'}});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
 const p=await browser.newPage();
 await p.route("http://studio.test/",r=>r.fulfill({contentType:"text/html",body:"<!DOCTYPE html><html lang='fr'><body></body></html>"}));
 let revision=2; const ids=["a","b"], couches=["c","d"];
 await p.route("**/geodata/api/zones",r=>r.fulfill({json:{zones:ids.map(id=>({id,nom:id,nature:"zone",revision}))}}));
 await p.route("**/geodata/api/catalogue",r=>r.fulfill({json:{couches:couches.map(id=>({id,titre:id,typeGeometrie:"polygone",version:{id:"v1",qualification:{etat:"qualifiee"}}}))}}));
 const appels=[];
 await p.route("**/geodata/api/ratios-spatiaux",r=>{
   const choix=r.request().postDataJSON();
   appels.push(choix);
   const pourcentage=choix.zoneId==="a"?(choix.coucheId==="c"?90:20):(choix.coucheId==="c"?20:90);
   return r.fulfill({json:{definition:{id:"emprise-couche-sur-perimetre",version:1,repere:"EPSG:6933"},provenance:{...choix,sourceId:"src",empreinte:"source-v1",periode:"2024"},resultat:{etat:"mesure",pourcentage,denominateurM2:100}}});
 });
 await p.goto("http://studio.test/");
 await p.addScriptTag({content:bundle.outputFiles[0].text});
 for (const [i,id] of ids.entries()) await p.getByLabel("Périmètre").nth(i).selectOption(id);
 for (const [i,id] of couches.entries()) await p.getByLabel(/^Couche/).nth(i).selectOption(id);
 await p.getByRole("button",{name:"Comparer les mesures"}).click();
 await p.getByText("Score pondéré : 55.00 / 100",{exact:true}).first().waitFor();
 assert.equal(await p.getByText("Score pondéré : 55.00 / 100",{exact:true}).count(),2);
 await p.getByText(/fait passer la tête de A, B à B/).waitFor();
 await p.getByLabel("Minimum impératif du score normalisé").first().fill("60");
 await p.getByText("Contrainte impérative non satisfaite.",{exact:true}).waitFor();
 await p.getByRole("button",{name:"Figer la lecture de comparaison"}).click();
 await p.getByText(/Lecture figée dans le brouillon/).waitFor();
 const instantane=await p.evaluate(()=>window.sauver());
 assert.deepEqual(JSON.parse(instantane).lecture.scores.map(v=>v.score),[55,null]);
 revision=3;
 await p.reload();
 await p.evaluate(s=>{window.instantane=s;},instantane);
 await p.addScriptTag({content:bundle.outputFiles[0].text});
 await p.getByText(/Une révision enregistrée est indisponible/).waitFor();
 assert.ok(await p.getByRole("button",{name:"Comparer les mesures"}).isDisabled());
 assert.equal(appels.length,4);
 assert.ok(appels.every(c=>c.versionId==="v1"&&c.revisionZone===2));
 console.log("Chromium", browser.version(), "comparaison, sensibilité et veto vérifiés, 4 calculs HTTP simulés.");
} finally { await browser.close(); }
