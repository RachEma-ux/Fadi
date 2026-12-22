/** F18.6b : graphe natif, aperçu sans écriture, refus, enregistrement et usage téléphone. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { mkdirSync,readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreDansLaPage } from "./lib-attente.mjs";
const base=(process.env.BASE_URL??"http://localhost:3001").replace(/\/$/,"");
const out=process.env.OUT??"atelier-captures/planche-editeur-schemas";
const fixture=JSON.parse(readFileSync(new URL("./fixtures/planche-ajuster-dynamique.json",import.meta.url),"utf8"));
const id="recette-editeur-schemas";
mkdirSync(out,{recursive:true});
const navigateur=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
try{
  const ctx=await navigateur.newContext({viewport:{width:1440,height:960},locale:"fr-CH"});
  const p=await ctx.newPage(),erreurs=[];
  p.on("pageerror",e=>erreurs.push(e.message));
  await inscrireDansLaPage(p,`schemas-${Date.now()}@example.com`,randomBytes(18).toString("hex")+"A9!",base);
  await p.waitForURL(/\/(accueil|projets)$/);
  const r=await ctx.request.put(`${base}/sandbox/planches/${id}`,{data:{nom:"Éditeur de schémas",modele:fixture.modele,versionBase:0,operations:[]}});
  assert(r.ok(),`${r.status()} ${await r.text()}`);
  async function ouvrir(plancheId=id,occurrence=fixture.source){
    // Recharger seulement après l'écriture du brouillon local et l'envoi au serveur : la réouverture lit le brouillon,
    // et un rechargement plus tôt rouvrirait l'état d'avant (même garde que planche-ajuster-dynamique.mjs).
    if(await p.locator("[data-planche-brouillon]").count())
      await p.locator('[data-planche-brouillon][data-sauvegarde="enregistre"][data-serveur="enregistre"]').waitFor({state:"attached"});
    await p.goto(`${base}/sandbox`);
    await p.waitForFunction(()=>!!window.fadiPlanche);
    await p.locator("[data-planche-menu-ouvrir]").click();
    await p.locator("[data-planche-menu-item='ouvrir']").click();
    // Une Planche déjà ouverte dans ce navigateur est listée localement, plus sous le compte.
    await p.locator(`[data-planche-ouvrir-compte='${plancheId}']`).or(p.locator(`[data-planche-ouvrir='${plancheId}']`)).first().click();
    await p.waitForFunction(x=>!!window.fadiPlanche?.modele().racine.occurrences[x],occurrence);
  }
  async function ouvrirSchemas(){
    if(!await p.locator("[data-planche-schema-onglet]").isVisible())await p.locator('[data-planche-panneau-icone="scripts"]').click();
    if(!await p.locator("[data-planche-schemas]").isVisible())await p.locator("[data-planche-schema-onglet]").click();
    await p.locator("[data-planche-schemas]").waitFor();
  }
  await ouvrir();
  await p.locator("[data-planche-menu-ouvrir]").click();
  await p.locator('[data-planche-menu-item="extensions"]').click();
  await p.locator('[data-planche-extension-interrupteur="scripts"]').click();
  await p.keyboard.press("Escape");await p.keyboard.press("Escape");
  await ouvrirSchemas();
  const panneau=p.locator("[data-planche-schemas]"),appliquer=panneau.locator("[data-planche-schema-appliquer]");
  await panneau.locator("[data-planche-schema-exemple]").click();
  const modele=()=>p.evaluate(()=>window.fadiPlanche.modele());
  const pas=()=>p.evaluate(()=>window.fadiPlanche.pas());
  const avant=await modele(),initial=await pas();
  const noeud=panneau.getByRole("combobox",{name:"Nœud sélectionné",exact:true});
  await noeud.selectOption("hauteur");
  const curseur=panneau.locator("[data-planche-schema-curseur]");
  await curseur.focus();
  await curseur.press("End");
  await panneau.locator("summary").click();
  const code=await panneau.locator("[data-planche-schema-code]").innerText();
  assert.match(code,/planche\.boite/);
  await panneau.and(p.locator('[data-planche-schema-apercu="pret"]')).waitFor();
  assert.deepEqual(await modele(),avant);
  assert.equal(await pas(),initial);
  await panneau.locator('input[inputmode="decimal"]').first().fill("99");
  await panneau.locator('[data-planche-schema-erreur="forme"]').waitFor();
  assert(await appliquer.isDisabled());
  assert.deepEqual(await modele(),avant);
  await panneau.locator('input[inputmode="decimal"]').first().fill("3");
  await appliquer.click();
  const table=()=>p.evaluate(()=>window.fadiPlanche.modele().annotations?.schemasParametriques);
  await p.waitForFunction(()=>Object.values(window.fadiPlanche.modele().annotations?.schemasParametriques??{}).length===1);
  const entree=Object.values(await table())[0];
  assert.equal(await pas(),initial+1);
  assert.equal(entree.schema.noeuds.find(x=>x.id==="hauteur").valeur,3);
  assert.equal(Object.keys((await modele()).racine.occurrences).length,Object.keys(avant.racine.occurrences).length+1);
  await p.screenshot({path:`${out}/bureau.png`});
  await attendreDansLaPage(p,async ({id,groupe})=>{
    const r=await fetch(`/sandbox/planches/${id}`);if(!r.ok)return false;
    const o=await r.json();return Object.values(o.modele?.annotations?.schemasParametriques??{}).some(x=>x.groupe===groupe);
  },{id,groupe:entree.groupe});
  // Import d'un schéma JSON. Le brouillon ouvert est celui qui vient d'être appliqué : rien à perdre, aucune question.
  const fichier=(nom,contenu)=>({name:nom,mimeType:"application/json",buffer:Buffer.from(typeof contenu==="string"?contenu:JSON.stringify(contenu))});
  const importer=f=>panneau.locator('input[type="file"]').setInputFiles(f);
  const recu=panneau.locator('[data-planche-schema-import="recu"]'),question=panneau.locator("[data-planche-schema-confirmer]");
  const nomSchema=panneau.getByRole("textbox",{name:"Nom du schéma",exact:true}),apercu=panneau.getByRole("checkbox",{name:"Aperçu dans la vue"});
  const avantImport=await modele(),pasImport=await pas();
  await importer(fichier("copie.json",{...entree.schema,nom:"Volume importé"}));
  await recu.waitFor();
  assert.match(await recu.innerText(),/Un schéma porte déjà cet identifiant/);
  assert.equal(await question.count(),0,"Un brouillon déjà appliqué se remplace sans question");
  assert.equal(await nomSchema.inputValue(),"Volume importé");
  assert(!await apercu.isChecked(),"L'aperçu reste éteint après un import");
  // Ce brouillon importé n'est pas appliqué : un fichier refusé le laisse, un fichier valide demande d'abord.
  await importer(fichier("abime.json","pas du json"));
  await panneau.locator('[data-planche-schema-import="json"]').waitFor();
  assert.equal(await nomSchema.inputValue(),"Volume importé");
  await importer(fichier("autre.json",{...entree.schema,id:"autre-volume",nom:"Autre volume"}));
  await question.waitFor();
  assert.match(await question.innerText(),/« Volume importé » n’est pas appliqué\. L’import le remplace/);
  await p.screenshot({path:`${out}/import-confirmation.png`});
  await panneau.locator("[data-planche-schema-garder]").click();
  assert.equal(await question.count(),0);
  assert.equal(await nomSchema.inputValue(),"Volume importé");
  await importer(fichier("autre.json",{...entree.schema,id:"autre-volume",nom:"Autre volume"}));
  await panneau.locator("[data-planche-schema-remplacer]").click();
  await recu.waitFor();
  assert.equal(await nomSchema.inputValue(),"Autre volume");
  assert.equal(await question.count(),0);
  // « Exemple », « Nouveau schéma » et la liste posent la même question ; Échap garde le brouillon et le focus reste au panneau.
  const liste=panneau.getByRole("combobox",{name:"Choisir un schéma",exact:true}),focusAu=sel=>p.evaluate(s=>document.activeElement?.matches(s),sel);
  for(const [genre,demander] of [["exemple",()=>panneau.locator("[data-planche-schema-exemple]").click()],
    ["nouveau",()=>panneau.locator("[data-planche-schema-nouveau]").click()],["liste",()=>liste.selectOption(entree.schema.id)]]){
    await demander();
    await panneau.locator(`[data-planche-schema-confirmer="${genre}"]`).waitFor();
    assert(await focusAu("[data-planche-schema-garder]"),`${genre} : « Garder le brouillon » est le choix proposé`);
    if(genre==="exemple")await p.screenshot({path:`${out}/exemple-confirmation.png`});
    await p.keyboard.press("Escape");
    await panneau.locator(`[data-planche-schema-garde="${genre}"]`).waitFor();
    assert.equal(await question.count(),0);
    assert.equal(await nomSchema.inputValue(),"Autre volume",`${genre} : brouillon gardé`);
    assert(await focusAu("[data-planche-schemas] *"),`${genre} : le focus reste dans le panneau`);
  }
  await panneau.locator("[data-planche-schema-nouveau]").click();
  await panneau.locator("[data-planche-schema-remplacer]").click();
  assert.equal(await nomSchema.inputValue(),"Nouveau schéma");
  // Un nouveau schéma seulement renommé est déjà du travail ; l'onglet Scripts puis le panneau fermé le gardent.
  await nomSchema.fill("Le mien");
  await panneau.locator("[data-planche-schema-exemple]").click();
  await panneau.locator("[data-planche-schema-garder]").click();
  await p.locator(".planche-schema-onglets button").first().click();
  await panneau.waitFor({state:"detached"});
  await p.locator("[data-planche-schema-onglet]").click();
  assert.equal(await nomSchema.inputValue(),"Le mien","Changer d'onglet garde le brouillon");
  await p.locator('[data-planche-panneau-icone="scripts"]').click();
  await panneau.waitFor({state:"detached"});
  await ouvrirSchemas();
  assert.equal(await nomSchema.inputValue(),"Le mien","Fermer le panneau garde le brouillon");
  // Un clic sur un onglet, puis Suppr ou une lettre : la sélection et l'outil de la Planche ne bougent pas.
  const selection=()=>p.evaluate(()=>window.fadiPlanche.selection());
  for(const onglet of [p.locator("[data-planche-schema-onglet]"),p.locator(".planche-schema-onglets button").first()]){
    await p.locator("[data-planche-vue]").focus();
    await p.keyboard.press("p");
    await p.keyboard.press("Control+a");
    const outil=()=>p.evaluate(()=>window.fadiPlanche.outil()+JSON.stringify(window.fadiPlanche.etatOutil()));
    const [m0,s0,o0]=[await modele(),await selection(),await outil()];
    assert(s0.length>0);
    await onglet.click();
    await p.keyboard.press("Delete");await p.keyboard.press("Backspace");await p.keyboard.press("l");
    await p.keyboard.press("Shift+L");
    assert.deepEqual(await modele(),m0,"Suppr depuis un onglet n'efface rien");
    assert.deepEqual(await selection(),s0,"La sélection reste");
    assert.equal(await outil(),o0,"L'outil et son mode restent");
    // Le menu par familles, lui, reçoit ses lettres même quand l'onglet a le focus.
    await p.keyboard.press("Control+Shift+Space");
    await p.locator("[data-planche-deux-temps]").waitFor();
    await p.keyboard.press("Shift+B");
    await p.locator("[data-planche-deux-temps-famille]").waitFor();
    await p.keyboard.press("Escape");await p.keyboard.press("Escape");
    await p.locator("[data-planche-deux-temps]").waitFor({state:"detached"});
  }
  await ouvrirSchemas();
  await nomSchema.fill("Nouveau schéma");
  await panneau.locator("[data-planche-schema-exemple]").click();
  assert.equal(await question.count(),0,"Un brouillon vide se remplace sans question");
  await liste.selectOption(entree.schema.id);
  assert.equal(await question.count(),0,"Un exemple laissé tel quel se remplace sans question");
  assert.equal(await nomSchema.inputValue(),entree.schema.nom);
  await importer(fichier("autre.json",{...entree.schema,id:"autre-volume",nom:"Autre volume"}));
  await recu.waitFor();
  assert.equal(await question.count(),0,"Un schéma repris de la liste, sans changement, se remplace sans question");
  assert.deepEqual(await modele(),avantImport,"Un import n'écrit rien dans le dessin");
  assert.equal(await pas(),pasImport);
  await apercu.check();
  await panneau.and(p.locator('[data-planche-schema-apercu="pret"]')).waitFor();
  await appliquer.click();
  await p.waitForFunction(()=>!!window.fadiPlanche.modele().annotations?.schemasParametriques?.["autre-volume"]);
  assert.equal(await pas(),pasImport+1);
  console.log("F18 : import reçu, renommé, refusé, confirmé avant de remplacer un brouillon, appliqué en un pas.");
  // Le brouillon appartient à sa Planche : une autre, ouverte sans recharger, ne le montre pas ; il attend au retour.
  await panneau.locator("[data-planche-schema-nouveau]").click();
  await nomSchema.fill("Le mien");
  const autre="recette-editeur-schemas-deux";
  const rAutre=await ctx.request.put(`${base}/sandbox/planches/${autre}`,{data:{nom:"Éditeur de schémas, deux",modele:fixture.modele,versionBase:0,operations:[]}});
  assert(rAutre.ok(),`${rAutre.status()} ${await rAutre.text()}`);
  async function basculer(plancheId,nom){
    await p.locator("[data-planche-menu-ouvrir]").click();
    await p.locator("[data-planche-menu-item='ouvrir']").click();
    await p.locator(`[data-planche-ouvrir-compte='${plancheId}']`).or(p.locator(`[data-planche-ouvrir='${plancheId}']`)).first().click();
    await p.getByText(`« ${nom} »`).first().waitFor();
    await ouvrirSchemas();
  }
  await basculer(autre,"Éditeur de schémas, deux");
  assert.equal(await nomSchema.count(),0,"Le brouillon d'une Planche ne paraît pas dans une autre");
  await panneau.locator("[data-planche-schema-nouveau]").click();
  await nomSchema.fill("Celui de deux");
  await basculer(id,"Éditeur de schémas");
  assert.equal(await nomSchema.inputValue(),"Le mien","De retour, la première Planche retrouve son brouillon");
  await ouvrir();await ouvrirSchemas();
  await panneau.getByRole("combobox",{name:"Choisir un schéma",exact:true}).selectOption(entree.schema.id);
  await p.setViewportSize({width:412,height:860});
  // M1 : sur téléphone, la fiche du nœud est une section pliée sous le graphe.
  await panneau.locator("[data-planche-schema-fiche]").evaluate(d=>{d.open=true;});
  await noeud.selectOption("hauteur");
  await curseur.waitFor();
  assert.equal(await curseur.inputValue(),"3");
  assert.equal(await panneau.getByRole("button",{name:"Ajouter un nœud",exact:true}).count(),0);
  assert(await panneau.evaluate(e=>e.scrollWidth<=e.clientWidth+2),"Le panneau déborde sur téléphone");
  await p.screenshot({path:`${out}/telephone.png`});
  // Les quatre mêmes schémas exacts que le témoin Node initialisent un dessin synthétique.
  // Leurs modifications, les aperçus et la géométrie contrôlée ci-dessous passent par le vrai Worker Chromium.
  const famille=JSON.parse(execFileSync(process.execPath,[
    fileURLToPath(new URL("./planche-schema-parametrique.mjs",import.meta.url)),"--fixture-chromium",
  ],{encoding:"utf8",maxBuffer:8*1024*1024}));
  const parite=id+"-parite";
  const chargee=await ctx.request.put(`${base}/sandbox/planches/${parite}`,{
    data:{nom:"Schémas : quatre graphes",modele:famille,versionBase:0,operations:[]},
  });
  assert(chargee.ok(),`${chargee.status()} ${await chargee.text()}`);
  await p.setViewportSize({width:1440,height:960});
  await ouvrir(parite,famille.annotations.schemasParametriques.poteaux.groupe);
  await ouvrirSchemas();
  const choisir=panneau.getByRole("combobox",{name:"Choisir un schéma",exact:true});
  const sommets=(m,groupe)=>{
    const occurrence=m.racine.occurrences[groupe];
    assert(occurrence,"Le groupe produit doit être présent");
    return Object.values(m.definitions[occurrence.definition].contenu.sommets).map(s=>s.position);
  };
  const max=(points,axe)=>Math.max(...points.map(s=>s[axe]));
  const cas=[
    {cle:"poteaux",parametre:"pas",valeur:2.5,axe:"x",attendu:7.75},
    {cle:"escalier",parametre:"giron",valeur:0.4,axe:"x",attendu:2},
    {cle:"helice",parametre:"rise",valeur:0.2,axe:"z",attendu:2.24},
    {cle:"spirale",parametre:"rise",valeur:0.2,axe:"x",attendu:2.8112812921},
  ];
  for(const {cle,parametre,valeur,axe,attendu} of cas){
    const avant=await modele(), pasAvant=await pas();
    const groupe=avant.annotations.schemasParametriques[cle].groupe;
    const avantPoints=sommets(avant,groupe);
    await choisir.selectOption(cle);
    await noeud.selectOption(parametre);
    const worker=p.waitForEvent("worker",w=>w.url().includes("scripts-planche"));
    await panneau.locator('input[inputmode="decimal"]').first().fill(String(valeur));
    await worker;
    await panneau.and(p.locator('[data-planche-schema-apercu="pret"]')).waitFor();
    assert.deepEqual(await modele(),avant,`${cle} : aperçu non destructif`);
    assert.equal(await pas(),pasAvant);
    await appliquer.click();
    await p.waitForFunction(({cle,parametre,valeur})=>window.fadiPlanche.modele().annotations
      ?.schemasParametriques?.[cle]?.schema.noeuds.some(n=>n.id===parametre&&n.valeur===valeur),{cle,parametre,valeur});
    const apres=await modele(), points=sommets(apres,groupe);
    assert.equal(await pas(),pasAvant+1,`${cle} : un seul pas`);
    assert.equal(apres.annotations.schemasParametriques[cle].groupe,groupe);
    assert.deepEqual(Object.keys(apres.racine.occurrences).sort(),Object.keys(avant.racine.occurrences).sort());
    assert.deepEqual(apres.racine.faces,avant.racine.faces);
    assert.notDeepEqual(points,avantPoints);
    assert(Math.abs(max(points,axe)-attendu)<1e-6,`${cle} : ${axe} max=${max(points,axe)}, attendu ${attendu}`);
    for(const autre of Object.values(avant.annotations.schemasParametriques).filter(x=>x.groupe!==groupe)){
      assert.deepEqual(sommets(apres,autre.groupe),sommets(avant,autre.groupe),`${cle} a modifié ${autre.schema.id}`);
    }
    await p.screenshot({path:`${out}/parite-${cle}.png`});
    console.log(`F18.6b ${cle} : Worker Chromium, ${axe} max=${max(points,axe)}, un pas, groupe et trois voisins conservés`);
  }
  const finale=await modele();
  await attendreDansLaPage(p,async ({parite,cas})=>{
    const r=await fetch(`/sandbox/planches/${parite}`);if(!r.ok)return false;
    const {modele}=await r.json();
    return cas.every(({cle,parametre,valeur})=>modele?.annotations?.schemasParametriques
      ?.[cle]?.schema.noeuds.some(n=>n.id===parametre&&n.valeur===valeur));
  },{parite,cas});
  await ouvrir(parite,famille.annotations.schemasParametriques.poteaux.groupe);
  assert.deepEqual((await modele()).annotations.schemasParametriques,finale.annotations.schemasParametriques);
  assert.deepEqual(erreurs,[]);
  console.log("F18.6b : vrai Worker, schéma borné, refus sans mutation, pose en un pas, réouverture et téléphone.");
}finally{await navigateur.close();}
