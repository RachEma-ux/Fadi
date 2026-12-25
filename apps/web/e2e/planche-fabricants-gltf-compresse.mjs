import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
  assert.match(await pan.locator("[data-planche-fabricant-lot]").textContent(),/Images gardées dans les matières : 0 sur 1/);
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
  // Archive binaire : les originaux suivent, octet pour octet, l'en-tête qui les liste.
  const archive=await lu.body(), tailleJson=archive.readUInt32LE(12);
  const pieces=JSON.parse(archive.subarray(20,20+tailleJson).toString("utf8")).extras.fadiLotGltfV1.pieces;
  assert.deepEqual(pieces.map(o=>o.nom.split("/").at(-1)).sort(),["Apercu.png","Maquette.gltf","Structure.bin"]);
  let debut=28+tailleJson;
  for(const o of pieces) {
    const attendu={"Maquette.gltf":gltf,"Structure.bin":pos,"Apercu.png":png}[o.nom.split("/").at(-1)];
    assert(archive.subarray(debut,debut+o.octets).equals(attendu),o.nom);
    debut+=o.octets;
  }
  await lire("Modele.fadi-lot.glb",archive);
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
  // Images portées par le fichier : couleur teintée, relief, rugosité et métal réunis, chacune rangée dans la matière.
  const image=(...couleurs)=>p.evaluate((cs)=>{const k=document.createElement("canvas");k.width=k.height=16;const x=k.getContext("2d");cs.forEach((c,i)=>{x.fillStyle=c;x.fillRect(8*i,0,16,16);});return k.toDataURL("image/png");},couleurs);
  const plan=Buffer.from(new Float32Array([0,0,0,2,0,0,2,1,0,0,1,0, 0,1,3,1,3,0,0,0]).buffer), rangs=Buffer.from(new Uint16Array([0,1,2,0,2,3]).buffer), corps=Buffer.concat([plan,rangs]);
  const habille={asset:{version:"2.0",copyright:"Essai CC0"},buffers:[{byteLength:corps.length,uri:`data:application/octet-stream;base64,${corps.toString("base64")}`}],
    bufferViews:[{buffer:0,byteLength:48},{buffer:0,byteOffset:48,byteLength:32},{buffer:0,byteOffset:80,byteLength:12}],
    accessors:[{bufferView:0,componentType:5126,count:4,type:"VEC3",min:[0,0,0],max:[2,1,0]},{bufferView:1,componentType:5126,count:4,type:"VEC2"},{bufferView:2,componentType:5123,count:6,type:"SCALAR"}],
    images:[{uri:await image("#ff8040","#804020")},{uri:await image("#8080ff","#a080f0")},{uri:await image("#0080ff","#00c010")}],textures:[{source:0},{source:1},{source:2}],
    materials:[{name:"Panneau",pbrMetallicRoughness:{baseColorTexture:{index:0},baseColorFactor:[1,1,1,1],metallicRoughnessTexture:{index:2},roughnessFactor:1,metallicFactor:1},normalTexture:{index:1}}],
    meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},indices:2,material:0}]}],nodes:[{mesh:0}],scenes:[{nodes:[0]}],scene:0};
  await lire("Panneau.gltf",Buffer.from(JSON.stringify(habille)));
  await p.waitForFunction(()=>/3 sur 3/.test(document.querySelector("[data-planche-fabricant-garde]")?.textContent??""));
  await pan.locator("[data-planche-commande='importer-fabricant']").click();
  await p.waitForFunction(()=>/Images rangées dans les matières : \d/.test(document.querySelector("[data-planche-fabricant-note]")?.textContent??""));
  const posee=await p.evaluate(()=>{const m=window.fadiPlanche.modele(),x=Object.values(m.annotations.materiaux).find(o=>o.nom==="Panneau");
    const faces=Object.values(m.definitions).flatMap(d=>Object.values(d.contenu.faces)).filter(f=>f.calage?.projection==="fichier");return {x,faces};});
  assert.equal(posee.x.texture.licence,"Essai CC0");
  assert.deepEqual([posee.x.texture.largeur,posee.x.texture.hauteur],[0.6667,1],JSON.stringify(posee.x.texture));
  assert(posee.x.surface.imageRelief&&posee.x.surface.imageRugosite&&posee.x.surface.imageMetal,JSON.stringify(posee.x.surface));
  assert.equal(posee.faces.length,1,"les deux triangles du plan ne font qu'une face");
  // Trop lourd : refusé avant toute lecture, avec le poids, la limite et ce qu'il reste.
  writeFileSync(`${OUT}/lourd.glb`,Buffer.alloc(61*1024*1024));
  await selecteur.setInputFiles(`${OUT}/lourd.glb`);
  await p.waitForFunction(()=>/61 Mo : la limite est de 60 Mo.*Rien n'est importé/.test(document.querySelector("[data-planche-fabricant-erreur]")?.textContent??""));
  rmSync(`${OUT}/lourd.glb`);
  await p.screenshot({path:`${OUT}/fabricants-gltf.png`});
  assert.deepEqual(erreurs,[]);
  console.log("Fabricants glTF : compagnons, préservation des octets, axes, export/relecture, vrais décodeurs locaux, images des matières et refus.");
} finally { await voie.close(); }
