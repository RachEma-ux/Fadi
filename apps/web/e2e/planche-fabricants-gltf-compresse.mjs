import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-fabricants-gltf-compresse";
mkdirSync(OUT,{recursive:true});
const dossier=`${OUT}/LotFab`;
mkdirSync(`${dossier}/Textures`,{recursive:true});
const pos=Buffer.from(new Float32Array([0,0,0,4,0,0,0,2,1]).buffer);
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/w8AAgMBAQEA/kYAAAAASUVORK5CYII=","base64");
const gltf=Buffer.from(JSON.stringify({asset:{version:"2.0"},buffers:[{uri:"Structure.bin",byteLength:pos.length}],bufferViews:[{buffer:0,byteLength:pos.length}],accessors:[{bufferView:0,componentType:5126,count:3,type:"VEC3",min:[0,0,0],max:[4,2,1]}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],nodes:[{mesh:0,children:[1]},{mesh:0,translation:[3,0,0]}],scenes:[{nodes:[0]}],images:[{uri:"Textures/Apercu.png"}]}));
writeFileSync(`${dossier}/Maquette.gltf`,gltf);writeFileSync(`${dossier}/Structure.bin`,pos);writeFileSync(`${dossier}/Textures/Apercu.png`,png);writeFileSync(`${dossier}/Ne-pas-archiver.txt`,"témoin hors du modèle");
const fixture=(nom)=>readFileSync(new URL(`../../../packages/sandbox-planche-model/src/fixtures/${nom}`,import.meta.url));
const voie=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
try {
  const ctx=await voie.newContext({viewport:{width:1440,height:1200},locale:"fr-CH",acceptDownloads:true});
  const p=await ctx.newPage(), erreurs=[], urls=[];
  p.on("pageerror",e=>erreurs.push(e.message));p.on("request",r=>urls.push(r.url()));
  await inscrireDansLaPage(p,`fabricants-gltf-${Date.now()}@example.com`,"fabricants-gltf-2026-123",BASE);
  await p.waitForURL(/\/(accueil|projets)$/);
  await p.goto(`${BASE}/sandbox`);
  await p.waitForFunction(()=>Boolean(window.fadiPlanche));
  const deuxTemps=async(...touches)=>{
    await p.locator("[data-planche-vue]").focus();
    await p.keyboard.press("Control+Shift+Space");
    await p.locator("[data-planche-deux-temps]").waitFor();
    for(const k of touches)await p.keyboard.press(k);
  };
  await deuxTemps("n");
  const pan=p.locator("[data-planche-fabricant]"), selecteur=p.locator("[data-planche-import-fabricant-entree]");
  await pan.waitFor();
  const archiveRecu=()=>p.waitForResponse(r=>r.url().endsWith("/sandbox/references")&&r.request().method()==="POST");
  const dimensions=async()=> (await pan.locator("[data-planche-fabricant-dimensions]").textContent()).replace(/[  ]/g," ");
  const lire=async(nom,octets)=>selecteur.setInputFiles({name:nom,mimeType:"application/octet-stream",buffer:octets});
  await lire("Maquette.gltf",gltf);
  assert.match(await pan.locator("[data-planche-fabricant-erreur]").textContent(),/Ressource manquante/);
  assert(await pan.locator("[data-planche-commande='importer-fabricant']").isDisabled());
  await p.locator("[data-planche-import-fabricant-dossier]").setInputFiles(dossier);
  await p.waitForFunction(()=>document.querySelector("[data-planche-fabricant]")?.getAttribute("data-planche-fabricant")==="2");
  assert.match(await pan.locator("[data-planche-fabricant-lot]").textContent(),/Structure\.bin/);
  assert.match(await pan.locator("[data-planche-fabricant-lot]").textContent(),/Textures ne sont pas importées/i);
  assert.equal(await dimensions(),"7 × 1 × 2 m");
  await pan.locator("[data-planche-fabricant-axe='z']").check();
  assert.equal(await dimensions(),"7 × 2 × 1 m");
  await pan.locator("[data-planche-fabricant-axe='y']").check();
  assert.equal(urls.filter((x)=>/draco_decoder|draco_wasm_wrapper|meshopt_decoder/i.test(x)).length,0);

  const [ar]=await Promise.all([archiveRecu(),pan.locator("[data-planche-commande='importer-fabricant']").click()]);
  assert(ar.ok(),`archive ${ar.status()}`);
  await pan.locator("[data-planche-fabricant-note]").waitFor();
  assert.equal(await p.evaluate(()=>Object.keys(window.fadiPlanche.modele().racine.occurrences).length),2);
  const {fichier}=await ar.json(), lu=await ctx.request.get(`${BASE}/sandbox/references/${fichier.id}`);
  assert(lu.ok());
  const archive=await lu.body(), pieces=JSON.parse(archive.toString("utf8")).extras.fadiLotGltfV1.pieces;
  assert.deepEqual(pieces.map(o=>o.nom.split("/").at(-1)).sort(),["Apercu.png","Maquette.gltf","Structure.bin"]);
  for(const [nom,octets] of [["Maquette.gltf",gltf],["Structure.bin",pos],["Apercu.png",png]]) {
    assert(Buffer.from(pieces.find(o=>o.nom.endsWith(`/${nom}`)).base64,"base64").equals(octets),nom);
  }
  await lire("Modele.fadi-lot.gltf",archive);
  await pan.locator("[data-planche-fabricant-lot]").waitFor();
  assert.equal(await dimensions(),"7 × 1 × 2 m");
  await deuxTemps("Shift+I","b");
  const exporter=p.locator("[data-planche-echange-exporter]");
  await exporter.waitFor();
  const [dl]=await Promise.all([p.waitForEvent("download"),exporter.click()]);
  assert.match(dl.suggestedFilename(),/\.glb$/i);
  await lire("Boucle.glb",readFileSync(await dl.path()));
  await p.waitForFunction(()=>document.querySelector("[data-planche-fabricant]")?.getAttribute("data-planche-fabricant")==="2");
  assert.equal(await dimensions(),"7 × 1 × 2 m");

  await lire("Meshopt.glb",fixture("Gltf-Meshopt-Triangle.glb"));
  await p.locator("[data-planche-fabricant-meshopt]").waitFor();
  assert.equal(await dimensions(),"7 × 1 × 2 m");
  assert.equal(await pan.locator("[data-planche-fabricant-repetes]").textContent(),"1");
  await lire("Draco.glb",fixture("Gltf-Draco-Lantern.glb"));
  await p.locator("[data-planche-fabricant-draco]").waitFor();
  assert.match(await pan.locator("[data-planche-fabricant-lu]").textContent(),/1[   ,]?248/);
  const calc=(await dimensions()).replace(/,/g,".").split(" × ").map(parseFloat);
  const ref=[0.258416146,0.258416146,1.3047008];
  // 11 bits : deux extrêmes décalés d’au plus un pas plus l’arrondi de l’affichage.
  assert(calc.every((v,i)=>Math.abs(v-ref[i])<=0.0018),JSON.stringify(calc));
  const tronque=fixture("Gltf-Draco-Lantern.glb").subarray(0,128);
  await lire("Draco-invalide.glb",tronque);
  await pan.locator("[data-planche-fabricant-erreur]").waitFor();
  assert(await pan.locator("[data-planche-commande='importer-fabricant']") .isDisabled());
  assert(urls.filter((x)=>/draco_decoder|draco_wasm_wrapper|meshopt_decoder/i.test(x)).every(x=>new URL(x).origin===new URL(BASE).origin));
  await p.screenshot({path:`${OUT}/fabricants-gltf.png`});
  assert.deepEqual(erreurs,[]);
  console.log("Fabricants glTF : compagnons, préservation des octets, axes, export/relecture, vrais décodeurs locaux et refus.");
} finally { await voie.close(); }
