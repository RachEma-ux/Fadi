/** F23.3 bis : recette Chromium du vrai panneau et du Worker d’import, compagnon HTTP simulé. */
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";

const base=(process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/,"");
const id="recette-blender", pont="http://127.0.0.1:41726";
const pass=randomBytes(12).toString("hex")+"Z1!", token="N".repeat(43);
const etat={etat:"pret",moteur:"BLENDER_EEVEE",objets:0,revisionImage:0,revisionModele:0,revisionCommande:0,erreur:null};
const ordre=[];
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+tH2kAAAAASUVORK5CYII=","base64");
let modeleAller=null, deconnecte=false;
const navigateur=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
try {
  const contexte=await navigateur.newContext({viewport:{width:1440,height:920},locale:"fr-CH",acceptDownloads:true});
  await contexte.route(pont+"/**",async route=>{
    const r=route.request(), chemin=new URL(r.url()).pathname, methode=r.method();
    const cors={"access-control-allow-origin":new URL(base).origin, "access-control-allow-headers":"authorization,content-type",
      "access-control-allow-methods":"GET,POST,OPTIONS","cache-control":"no-store"};
    if(methode==="OPTIONS") return route.fulfill({status:204,headers:cors});
    const json=(x,status=200)=>{const body=JSON.stringify(x);return route.fulfill({status,headers:{...cors,"content-length":String(Buffer.byteLength(body))},contentType:"application/json",body});};
    const bin=(body,contentType)=>route.fulfill({status:200,headers:{...cors,"content-length":String(body.length)},contentType,body});
    if(methode==="POST")ordre.push(chemin);
    if(chemin==="/appairer")return r.postDataJSON().code==="1234ABCD"?json({token}):json({},403);
    if(deconnecte||r.headers().authorization!==`Bearer ${token}`)return json({},403);
    if(chemin==="/deposer"){
      modeleAller=r.postDataBuffer();assert.equal(modeleAller?.subarray(0,4).toString(),"glTF");etat.objets=1;
    }else if(chemin==="/camera"){
      const c=r.postDataJSON();assert.equal(c.oeil.length,3);assert.ok(c.champ>0);
    }else if(chemin==="/rendre") etat.revisionImage++;
    else if(chemin==="/rapporter")etat.revisionModele++;
    else if(chemin==="/etat")return json(etat);
    else if(chemin==="/image")return bin(png,"image/png");
    else if(chemin==="/modele")return bin(modeleAller,"model/gltf-binary");
    return json({revisionCommande:++etat.revisionCommande},202);
  });
  const page=await contexte.newPage(), erreurs=[];
  page.on("pageerror",e=>erreurs.push(e.message));
  await inscrireDansLaPage(page,`fadi-blender-${Date.now()}@example.com`,pass,base);
  await page.waitForURL(/\/(accueil|projets)$/);
  const modele={
    racine:{sommets:Object.fromEntries([[0,0],[4,0],[4,3],[0,3]].map(([x,y],i)=>[`s${i+1}`,{id:`s${i+1}`,position:{x,y,z:0}}])),
      aretes:Object.fromEntries([0,1,2,3].map(i=>[`e${i+5}`,{id:`e${i+5}`,a:`s${i+1}`,b:`s${(i+1)%4+1}`}])),
      faces:{f9:{id:"f9",exterieur:["s1","s2","s3","s4"],trous:[],normale:{x:0,y:0,z:1}}},courbes:{},occurrences:{}},
    definitions:{},prochainId:10,
  };
  const put=await contexte.request.put(`${base}/sandbox/planches/${id}`,{data:{nom:"Blender témoin",modele,versionBase:0,operations:[]}});
  assert.equal(put.status(),200,await put.text());
  await page.goto(`${base}/sandbox`);
  await page.waitForFunction(()=>!!window.fadiPlanche);
  await page.locator("[data-planche-menu-ouvrir]").click();await page.locator("[data-planche-menu-item='ouvrir']").click();
  await page.locator(`[data-planche-ouvrir-compte='${id}']`).or(page.locator(`[data-planche-ouvrir='${id}']`)).first().click();
  await page.waitForFunction(()=>window.fadiPlanche?.modele().racine.faces.f9);
  // Accès depuis Agents (Maj+L, A) : la commande Blender du registre, son pictogramme et son raccourci (revue de #767).
  await page.keyboard.press("Control+Shift+Space");await page.keyboard.press("Shift+L");await page.keyboard.press("a");
  const acces=page.locator("[data-planche-agents-blender]");
  await acces.waitFor();
  assert.match(await acces.getAttribute("title")??"",/Maj\+L/);
  assert.equal(await acces.locator("svg").count(),1);
  await acces.click();
  const panneau=page.locator("[data-planche-blender]");
  await panneau.waitFor();
  assert.equal(await page.locator("[data-planche-agents-blender]").count(),0);
  // Barre livrée « Agents » (D-202, revue de #767) : affichée depuis la liste Outils, son bouton Blender ferme puis rouvre le panneau.
  // Liste Outils : bouton « Outils » de la barre du haut, ou loupe quand la Planche n'a pas de barre du haut.
  await page.locator("[data-planche-outils-bouton], [data-planche-loupe-bouton]").first().click();
  await page.locator('[data-outils-afficher="agents"]').click();
  assert.equal(await page.locator('[data-outils-afficher="agents"]').getAttribute("aria-checked"),"true");
  await page.keyboard.press("Escape");
  const boutonBarre=page.locator('[data-barre-outils="agents"] [data-barre-outils-entree="commande:blender"]');
  await boutonBarre.waitFor();
  assert.match(await boutonBarre.getAttribute("title")??"",/Blender.*Maj\+L/);
  assert.equal(await boutonBarre.locator("svg").count(),1);
  await boutonBarre.click();
  await panneau.waitFor({state:"detached"});
  await boutonBarre.click();
  await panneau.waitFor();
  // Raccourci direct : Maj+L, B ferme puis rouvre le même panneau.
  await page.keyboard.press("Control+Shift+Space");await page.keyboard.press("Shift+L");await page.keyboard.press("b");
  await panneau.waitFor({state:"detached"});
  await page.keyboard.press("Control+Shift+Space");await page.keyboard.press("Shift+L");await page.keyboard.press("b");
  await panneau.waitFor();
  assert.deepEqual(ordre,[]);
  const nom=(s)=>panneau.getByRole("button",{name:s,exact:true});
  assert.ok(await nom("Envoyer la Planche visible").isDisabled());
  await panneau.getByLabel("Code temporaire").fill("BAD00000");await nom("Appairer").click();
  await panneau.getByRole("alert").getByText("Code Blender invalide ou expiré.").waitFor();
  await panneau.getByLabel("Code temporaire").fill("1234ABCD");await nom("Appairer").click();
  await panneau.getByRole("status").getByText(/Appairé/).waitFor();
  await nom("Envoyer la Planche visible").click();
  await nom("Caméra = vue de la Planche").click();await nom("Rendre").click();
  await panneau.getByText("Blender, non contractuelle").waitFor();
  const veut=page.waitForEvent("download");await nom("Télécharger le PNG").click();
  assert.equal((await veut).suggestedFilename(),"blender-non-contractuel.png");
  // La garde n'est pas le téléchargement : elle écrit le document dans cette Planche, sans octets sortants.
  const requetesImage=[],base64Png=png.toString("base64"),empreinte=createHash("sha256").update(png).digest("hex");
  const surveillerImage=r=>{
    if(new URL(r.url()).origin!==new URL(base).origin)return;
    const corps=r.postDataBuffer();
    if(corps&&(corps.indexOf(png)!==-1||corps.toString().includes(base64Png)))requetesImage.push("octets-image");
    if((r.headers()["content-type"]??"").includes("image/png")&&r.method()!=="GET")requetesImage.push("image-upload");
  };
  contexte.on("request",surveillerImage);
  const garde=panneau.locator("[data-planche-image-blender-gardee]");
  await nom("Garder dans cette Planche").click();
  await panneau.getByText("Image gardée dans cette Planche.",{exact:true}).waitFor();
  await garde.getByText("Image non contractuelle",{exact:false}).waitFor();
  assert.equal(await garde.getAttribute("data-empreinte"),empreinte);
  assert.equal(await garde.count(),1);
  await nom("Garder dans cette Planche").click();
  await panneau.getByText("Cette image est déjà gardée.",{exact:true}).waitFor();
  assert.equal(await garde.count(),1);
  const pas=await page.evaluate(()=>window.fadiPlanche.pas());
  await nom("Rapporter le modèle").click();
  const proposition=panneau.locator("[data-blender-proposition]");await proposition.waitFor();
  assert.equal(await page.evaluate(()=>window.fadiPlanche.pas()),pas);
  await proposition.getByRole("button",{name:"Refuser",exact:true}).click();
  assert.equal(await page.evaluate(()=>window.fadiPlanche.pas()),pas);
  await nom("Rapporter le modèle").click();await proposition.waitFor();
  await proposition.getByRole("button",{name:"Accepter et insérer",exact:true}).click();
  await page.waitForFunction(n=>window.fadiPlanche.pas()===n+1,pas);
  const popup=page.waitForEvent("popup");
  await nom("Détacher").click();
  const enfant=await popup;await enfant.locator("[data-planche-blender]").waitFor();
  // Le bouton ferme la fenêtre détachée elle-même : le clic peut perdre sa page avant d'être acquitté
  // (« Target page, context or browser has been closed », E-16). On attend la fermeture, pas l'acquittement.
  const fermee=enfant.waitForEvent("close");
  await enfant.getByRole("button",{name:"Fermer et rattacher",exact:true}).click({noWaitAfter:true}).catch(e=>{if(!enfant.isClosed())throw e;});
  await fermee;await panneau.waitFor();
  deconnecte=true;await panneau.getByRole("status").getByText(/Connexion perdue/).waitFor();
  await page.setViewportSize({width:412,height:860});
  const geom=await panneau.boundingBox();assert.ok(geom && geom.x>=0 && geom.x+geom.width<=413);
  // La vignette conservée reste visible après fermeture et rechargement, sans le compagnon.
  // Recharger pendant un envoi ouvre le dialogue de conflit serveur, qui intercepte les clics (E-16).
  await attendreSynchroAuRepos(page);
  await page.reload();
  await page.waitForFunction(()=>!!window.fadiPlanche);
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator("[data-planche-menu-item='ouvrir']").click();
  await page.locator(`[data-planche-ouvrir-compte='${id}']`).or(page.locator(`[data-planche-ouvrir='${id}']`)).first().click();
  await page.waitForFunction(()=>window.fadiPlanche?.modele().racine.faces.f9);
  await page.keyboard.press("Control+Shift+Space");await page.keyboard.press("Shift+L");await page.keyboard.press("b");
  await garde.waitFor();
  assert.equal(await garde.getAttribute("data-empreinte"),empreinte);
  const imageRelue=await garde.locator("img").evaluate(async el=>{
    const r=await fetch(el.src);const digest=await crypto.subtle.digest("SHA-256",await r.arrayBuffer());
    return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
  });
  assert.equal(imageRelue,empreinte);
  await garde.getByRole("button",{name:"Retirer de cette Planche",exact:true}).click();
  await garde.getByRole("button",{name:"Confirmer le retrait",exact:true}).click();
  await panneau.getByText("Aucune image gardée dans cette Planche.",{exact:true}).waitFor();
  assert.equal(await garde.count(),0);
  assert.deepEqual(requetesImage,[]);
  contexte.off("request",surveillerImage);
  assert.deepEqual(ordre,["/appairer","/appairer","/deposer","/camera","/rendre","/rapporter","/rapporter"]);
  assert.deepEqual(erreurs,[]);
  console.log("F23.3 bis : panneau et Worker réels, compagnon simulé, gestes, refus, pose unique, détachement, 412 px et image gardée locale relue ; aucun upload. ");
} finally { await navigateur.close(); }
