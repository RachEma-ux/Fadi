/**
 * LOD-4c : vrai panneau Documents de l'Atelier, réducteur et composition natifs.
 * Catalogue simulé, sans réseau de données ni base. À 390 px FR/EN : synopsis,
 * révision épinglée, repli au clavier, lecture seule et stabilité des sorties.
 */
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";

const web = fileURLToPath(new URL("..", import.meta.url));
const rep = await mkdtemp(join(web, ".recette-lod4c-"));
let vite, browser;
try {
  await writeFile(join(rep, "index.html"), '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}</style><div id="fixture"></div><script type="module" src="./temoin.tsx"></script>');
  await writeFile(join(rep, "temoin.tsx"), `
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { appliquerLot, CONTRAT_COMMANDES, modeleVide, pt, m, composerFeuilleDefinition, svgFeuille, pdfFeuille,
  csvTableau, csvQuantites, genererTableau } from "@parcours/atelier-model";
import { Documents } from "../src/modules/atelier/nouveau/documents/Documents";
import { demarrerLangue } from "../src/lib/i18n/demarrer";
import "../src/modules/atelier/nouveau/atelier-nouveau.css";
const rect=(a,b,c,d)=>[pt(a,b),pt(c,b),pt(c,d),pt(a,d)];
const esc = (id,y)=>({type:"escalier.creer",params:{id,niveauId:"rdc",niveauDepartId:"rdc",niveauArriveeId:"haut",a:pt(1,y),b:pt(4,y),largeur:m(1),hauteurAFranchir:m(3)}});
const etat=appliquerLot(modeleVide(),{requestId:"fixture-lod4c",baseRevision:0,contract:CONTRAT_COMMANDES,label:"Fixture",commands:[
 {type:"niveau.creer",params:{id:"rdc",nom:"N0",elevation:0,hauteur:3}},
 {type:"niveau.creer",params:{id:"haut",nom:"N1",elevation:3,hauteur:3}},
 {type:"dalle.creer",params:{id:"d",nom:"Dalle T",niveauId:"haut",contour:rect(0,0,8,10),trous:[rect(6,6,7,7)],epaisseur:m(.2)}},
 esc("e1",2),esc("e2",5),
 {type:"escalier.tremie",params:{id:"e1",dalleId:"d"}},
 {type:"escalier.tremie",params:{id:"e2",dalleId:"d"}},
 {type:"objet.supprimer",params:{id:"e2"}},
 {type:"vue.creer",params:{id:"v",type:"plan",titre:"Plan T",niveauId:"haut",echelle:50}},
 {type:"feuille.creer",params:{id:"f",titre:"Feuille T",numero:"T-01",format:"A3",orientation:"paysage"}},
 {type:"feuille.placer",params:{id:"f",vueId:"v",x:100,y:160}},
 {type:"feuille.placerTableau",params:{id:"f",type:"synthese",x:10,y:170}},
]}).etat;
const projet={nom:"Fixture T",code:"T"};
const { preuvesTremies, ...paramsSans }=etat.objets.d.params;
const sans={...etat,objets:{...etat.objets,d:{...etat.objets.d,params:paramsSans}}};
const sorties=(model)=>{
 const f=composerFeuilleDefinition(model,"f",42,projet);
 return { pdf:Array.from(pdfFeuille(f)), svg:svgFeuille(f), synthese:csvTableau(genererTableau(model,"synthese")), quantites:csvQuantites(model) };
};
const mesure={ecritures:0,reference:sorties(sans),sorties:()=>sorties(etat)};
window.__lod4c=mesure;
const queryClient=new QueryClient({defaultOptions:{queries:{retry:false}}});
function Temoin(){
 const [revision,setRevision]=useState(42);
 mesure.revision=(r)=>setRevision(r);
 return <QueryClientProvider client={queryClient}><div className="atelier-n mode-documents">
   <Documents projectId="t-lod4c" code={projet.code} nomProjet={projet.nom} etat={etat} revision={42} revisionTrous={revision}
     readOnly niveauId="haut" onCommandes={()=>{mesure.ecritures++;}} />
 </div></QueryClientProvider>;
}
await demarrerLangue();
createRoot(document.getElementById("fixture")!).render(<Temoin />);
`);
  vite = await createServer({
    root: web, configFile: false, server: {host:"127.0.0.1",port:0},
    optimizeDeps: {noDiscovery:true,include:["react","react-dom/client","react/jsx-dev-runtime","@tanstack/react-query"]},
  });
  await vite.listen();
  const base = vite.resolvedUrls.local[0];
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  for (const langue of ["fr", "en"]) {
    const fr = langue === "fr";
    const context = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const page = await context.newPage();
    const erreurs = [], mutations = [];
    page.on("pageerror", e=>erreurs.push(e.message));
    page.on("request", r=>{ if(r.method()!=="GET") mutations.push(r.method()); });
    await page.addInitScript(l=>localStorage.setItem("fadi.langue",l),langue);
    await page.route("**/projects/t-lod4c/documents",route=>route.fulfill({json:{documents:[
      {kind:"atelier-feuille-f-pdf", group:"atelier", produced:{producedAt:"2026-12-19T00:00:00Z",modelRevision:41,inputHash:"ancienne",count:1}},
      {kind:"atelier-feuille-f-voisine-svg", group:"atelier", produced:{producedAt:"2026-12-19T00:00:01Z",modelRevision:39,inputHash:"autre",count:1}},
    ]}}));
    await page.goto(new URL(`${basename(rep)}/index.html`,base).toString());
    await page.locator('[data-tableau="synthese"]').click();
    const tableau = page.locator('[data-docs-trous="tableau"]');
    const titre = fr ? "Trous de dalle" : "Slab openings";
    const ouvrir = tableau.getByRole("button",{name:titre});
    await ouvrir.waitFor();
    const lignes=tableau.locator("[data-docs-trou]");
    assert.equal(await lignes.count(),3);
    assert.match(await tableau.innerText(),fr?/Escalier présent[\s\S]*Escalier retiré/:/Stair present[\s\S]*Stair removed/);
    assert.match(await tableau.innerText(),fr?/Non évaluée/:/Not evaluated/);
    const symptome = () => ouvrir.locator("svg").getAttribute("data-tabler-icon");
    assert.equal(await symptome(),"chevron-down");
    await ouvrir.focus();
    await ouvrir.press("Space");
    assert.equal(await ouvrir.getAttribute("aria-expanded"),"false");
    assert.equal(await symptome(),"chevron-right");
    assert.equal(await lignes.first().isVisible(),false);
    await ouvrir.press("Enter");
    assert.equal(await lignes.first().isVisible(),true);
    assert.equal(await tableau.evaluate(e=>e.scrollWidth<=e.clientWidth+1),true,"aucun débordement du détail à 390 px");
    if (process.env.LOD4C_CAPTURES) await tableau.screenshot({path:join(process.env.LOD4C_CAPTURES,`lod4c-atelier-${langue}.png`)});
    await page.locator('[data-feuille="f"]').click();
    const feuille=page.locator('[data-docs-trous="feuille"]');
    await feuille.locator('[data-docs-trous-rev="42"]').waitFor();
    const texte=await feuille.innerText();
    assert.match(texte,fr?/Détail de consultation ; la feuille imprimée ne change pas/:/Read-only detail; the printed sheet is unchanged/);
    assert.doesNotMatch(texte,fr?/quantités ci-dessus/:/quantities above/);
    const select=feuille.getByRole("combobox",{name:fr?"Révision du détail":"Detail revision"});
    await select.waitFor();
    assert.equal(await select.locator("option").count(),2,"la feuille voisine ne détermine pas les révisions");
    const dessin = page.locator(".docs-apercu-feuille .docs-svg");
    const svgAvant = await dessin.innerHTML();
    await select.selectOption("41");
    const indisponible=feuille.locator("[data-docs-trous-indisponible]");
    await indisponible.waitFor();
    assert.match(await indisponible.innerText(),fr?/Détail indisponible pour cette révision/:/Detail unavailable for this revision/);
    assert.equal(await feuille.locator('[data-docs-trous-rev="41"]').count(),1);
    assert.equal(await feuille.locator("[data-docs-trou]").count(),0,"pas de détail r42 en r41");
    const svgApres = await dessin.innerHTML();
    assert.equal(svgApres, svgAvant, "la consultation historique ne change pas l’aperçu");
    await select.selectOption("");
    assert.equal(await feuille.locator("[data-docs-trou]").count(),3);
    await page.evaluate(()=>window.__lod4c.revision(null));
    await indisponible.waitFor();
    assert.equal(await feuille.locator("[data-docs-trou]").count(),0,"brouillon non identifié");
    await page.evaluate(()=>window.__lod4c.revision(42));
    await feuille.locator('[data-docs-trous-rev="42"]').waitFor();
    const r=await page.evaluate(()=>({ reference: window.__lod4c.reference, resultat: window.__lod4c.sorties(), ecritures:window.__lod4c.ecritures }));
    for (const sortie of ["pdf","svg","synthese","quantites"]) assert.deepEqual(r.resultat[sortie],r.reference[sortie],sortie+" inchangé à l’octet");
    assert.equal(r.ecritures,0);
    assert.deepEqual(mutations,[]);
    assert.deepEqual(erreurs,[]);
    console.log("LOD-4c",langue,"390 px : Tableaux/Feuilles, clavier/Tabler, révisions, lecture seule, PDF/SVG/deux CSV identiques.");
    await context.close();
  }
} finally {
  await browser?.close();
  await vite?.close();
  await rm(rep,{recursive:true,force:true});
}
