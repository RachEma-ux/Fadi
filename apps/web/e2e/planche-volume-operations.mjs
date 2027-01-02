/** F04.2/F04.4 : Info entité natif, historique unique, vrai Worker volumique et abandon sur un témoin. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { deplierInfo } from "./lib-info-entite.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { modelesTemoins } from "./lib-volume-f04.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const base=(process.env.BASE_URL??"http://localhost:3001").replace(/\/$/,"");
const tmp=await mkdtemp(join(tmpdir(),"fadi-volume-chromium-"));
let navigateur;
try{
  const produire=await modelesTemoins(tmp);
  const petit=produire(0), lourd=produire(3), disjoint=produire(0,3);
  navigateur=interceptionStable(await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined}));
  const c=await navigateur.newContext({viewport:{width:1440,height:920},locale:"fr-CH"});
  const p=await c.newPage(),erreurs=[];
  p.on("pageerror",e=>erreurs.push(e.message));
  await inscrireDansLaPage(p,`operations-volume-${Date.now()}@example.com`,randomBytes(15).toString("hex")+"Z1!",base);
  await p.waitForURL(/\/(accueil|projets)$/);
  for(const [id,f] of [["volume-f04-leger",petit],["volume-f04-lourd",lourd],["volume-f04-disjoint",disjoint]]){
    const r=await c.request.put(`${base}/sandbox/planches/${id}`,{data:{nom:id,modele:f.modele,versionBase:0,operations:[]}});
    assert.equal(r.status(),200,await r.text());
  }
  await p.goto(`${base}/sandbox`);await p.waitForFunction(()=>!!window.fadiPlanche);
  const liste=p.locator("[data-planche-volume-operations]");
  const ouvrir=async(id,occurence,definition)=>{
    await p.locator("[data-planche-menu-ouvrir]").click();await p.locator("[data-planche-menu-item='ouvrir']").click();
    await p.locator(`[data-planche-ouvrir-compte='${id}']`).or(p.locator(`[data-planche-ouvrir='${id}']`)).first().click();
    await p.waitForFunction(({o,d})=>window.fadiPlanche.modele().definitions[window.fadiPlanche.modele().racine.occurrences[o]?.definition]?.contenu.faces[d],{o:occurence,d:definition});
    await p.evaluate(o=>window.fadiPlanche.choisir([o]),occurence);
    if(await p.evaluate(()=>window.fadiPlanche.panneau()!=="info-entite"))await p.locator('[data-planche-panneau-icone="info-entite"]').click();
    await liste.waitFor();
    await deplierInfo(p,"volumes");
  };
  const premiereFace=f=>Object.keys(f.modele.definitions[f.modele.racine.occurrences[f.occ].definition].contenu.faces)[0];
  await ouvrir("volume-f04-leger",petit.occ,premiereFace(petit));
  const cases=liste.getByRole("checkbox");
  assert.equal(await cases.count(),1,"la source de base n'a pas de commande qui la désactive");
  const pas=()=>p.evaluate(()=>window.fadiPlanche.pas());
  // Revue #761 : premier geste au chargement à froid du moteur (chemin léger) puis « Active » tout de suite : le second geste
  // attend son tour et se rejoue sur la liste à jour, dans l'ordre (deux pas, aucun perdu).
  const menuLeger=liste.getByRole("combobox");
  const op0=await menuLeger.inputValue(), op1=op0==="intersection"?"union":"intersection";
  const n0=await pas();
  await menuLeger.selectOption(op1);
  // E-16 (rouge de main a4353c40) : au chargement à froid, le bandeau « calcul en cours » s'insère au-dessus de la liste
  // et la décale (80 px mesurés), puis disparaît à l'issue. Un clic à la souris visé avant ce décalage tombe à l'ancienne
  // place et le second geste n'est jamais fait. La case reçoit donc le geste au clavier (focus puis Espace), quelle que
  // soit sa position à l'écran : c'est toujours le même geste « Active » rejoué par la file.
  await cases.press("Space");
  await p.waitForFunction(i=>window.fadiPlanche.pas()===i+2,n0).catch(async e=>{
    throw new Error(`${e.message} — pas ${await pas()} (attendu ${n0+2}), en attente ${await liste.locator("[data-planche-volume-en-attente]").count()?await liste.locator("[data-planche-volume-en-attente]").getAttribute("data-planche-volume-en-attente"):"0"}`);
  });
  assert.equal(await menuLeger.inputValue(),op1,"premier geste appliqué");
  assert.equal(await liste.locator('[data-planche-volume-active="false"]').count(),1,"second geste appliqué après le premier");
  assert.equal(await liste.locator("[data-planche-volume-en-attente]").count(),0,"plus aucun geste en attente");
  // Les gestes sont des commandes (registre, Outils, raccourci Maj+Q) sur la ligne courante.
  assert.equal(await liste.locator("[data-planche-volume-courante='true']").count(),1);
  for(const id of ["changer-operation-volume","activer-operation-volume","monter-operation-volume","descendre-operation-volume"])
    assert.equal(await liste.locator(`[data-planche-commande='${id}']`).count(),1,id);
  const n=await pas();
  await p.locator("[data-planche-vue]").focus();
  await p.keyboard.press("Control+Shift+Space");
  await p.keyboard.press("Shift+Q");
  await p.locator("[data-planche-deux-temps-commande='activer-operation-volume']").waitFor();
  await p.keyboard.press("Shift+A");
  await p.waitForFunction(i=>window.fadiPlanche.pas()===i+1,n);
  assert.equal(await liste.locator('[data-planche-volume-active="false"]').count(),0,"Maj+Q Maj+A réactive la ligne courante");
  await menuLeger.selectOption(op0);
  await p.waitForFunction(i=>window.fadiPlanche.pas()===i+2,n);
  await cases.click();
  await p.waitForFunction(i=>window.fadiPlanche.pas()===i+3,n);
  assert.equal(await liste.locator('[data-planche-volume-active="false"]').count(),1);
  const undo=p.locator("[data-planche-annuler]").first();
  if(await undo.isVisible())await undo.click();else{await cases.evaluate(e=>e.blur());await p.keyboard.press("Control+z");}
  await p.waitForFunction(i=>window.fadiPlanche.pas()===i+2,n);
  await p.evaluate(o=>window.fadiPlanche.choisir([o]),petit.occ);
  await liste.waitFor();
  assert.equal(await cases.count(),1);
  assert.equal(await liste.locator('[data-planche-volume-active="false"]').count(),0);

  await ouvrir("volume-f04-lourd",lourd.occ,premiereFace(lourd));
  const j=await pas();
  const menu=liste.getByRole("combobox");
  const avant=await p.evaluate(()=>JSON.stringify(window.fadiPlanche.modele()));
  // E-16 (rouge de main dd70cbcc) : retenir le script du travailleur par c.route ne tenait pas toujours (la requête d'un
  // Worker dédié peut passer avant l'interception), le calcul aboutissait et la ligne disparaissait sous le clic. Les
  // messages envoyés au travailleur « fadi-planche-volume » sont donc gardés dans la page jusqu'à la libération : le
  // calcul ne peut pas aboutir avant l'annulation, quel que soit le cache du script.
  await p.evaluate(()=>{
    const Origine=window.Worker, attente=[];
    window.__libererVolume=()=>{window.Worker=Origine;for(const envoyer of attente.splice(0))envoyer();};
    window.Worker=class extends Origine{constructor(url,options){super(url,options);
      if(options?.name==="fadi-planche-volume"){const envoyer=this.postMessage.bind(this);this.postMessage=(...a)=>{attente.push(()=>envoyer(...a));};}}};
  });
  const liberer=()=>p.evaluate(()=>window.__libererVolume?.()).catch(()=>{});
  try {
    await menu.selectOption("intersection");
    await p.locator("[data-planche-volume-apercu-provisoire]").waitFor();
    await liste.locator("[data-planche-volume-annuler]").click();
    await p.locator("[data-planche-volume-apercu-provisoire]").waitFor({state:"hidden"});
    assert.equal(await pas(),j);
    assert.equal(await p.evaluate(()=>JSON.stringify(window.fadiPlanche.modele())),avant);
  }finally{await liberer();}
  await menu.selectOption("intersection");
  await p.waitForFunction(i=>window.fadiPlanche.pas()===i+1,j);
  assert.equal(await menu.inputValue(),"intersection");
  // Contre-revue #761 (Codex E) : refus géométrique au chargement à froid du moteur, avec un geste en file. Le refus
  // clôt la file : motif visible, ligne restée active, un seul pas (le geste en attente n'est pas rejoué).
  // Contexte neuf, service worker bloqué : sinon le moteur sort de son cache sans passer par la route qui le diffère.
  const c2=await navigateur.newContext({viewport:{width:1440,height:920},locale:"fr-CH",serviceWorkers:"block",storageState:await c.storageState()});
  const p2=await c2.newPage();
  p2.on("pageerror",e=>erreurs.push(e.message));
  let lacher;
  const retenue=new Promise(r=>{lacher=r;});
  const moteurManifold=/manifold[^/]*\.(?:js|wasm)(?:\?.*)?$/;
  const differer=async route=>{await retenue;await route.continue().catch(()=>{});};
  await p2.route(moteurManifold,differer);
  try{
    await p2.goto(`${base}/sandbox`);await p2.waitForFunction(()=>!!window.fadiPlanche);
    const l2=p2.locator("[data-planche-volume-operations]");
    await p2.locator("[data-planche-menu-ouvrir]").click();await p2.locator("[data-planche-menu-item='ouvrir']").click();
    await p2.locator("[data-planche-ouvrir-compte='volume-f04-disjoint']").or(p2.locator("[data-planche-ouvrir='volume-f04-disjoint']")).first().click();
    await p2.waitForFunction(o=>!!window.fadiPlanche.modele().racine.occurrences[o],disjoint.occ);
    await p2.evaluate(o=>window.fadiPlanche.choisir([o]),disjoint.occ);
    if(await p2.evaluate(()=>window.fadiPlanche.panneau()!=="info-entite"))await p2.locator('[data-planche-panneau-icone="info-entite"]').click();
    await l2.waitFor();
    await deplierInfo(p2,"volumes");
    const k=await p2.evaluate(()=>window.fadiPlanche.pas());
    await l2.getByRole("combobox").selectOption("intersection");
    await l2.getByRole("checkbox").click();
    await l2.locator("[data-planche-volume-en-attente]").waitFor();
    lacher();
    await p2.waitForFunction(i=>window.fadiPlanche.pas()===i+1,k);
    await l2.locator('[role="status"]:not([data-planche-volume-en-attente])').waitFor();
    await p2.waitForTimeout(500);
    assert.equal(await p2.evaluate(()=>window.fadiPlanche.pas()),k+1,"le geste en file n'est pas rejoué après le refus");
    assert.equal(await l2.locator('[data-planche-volume-active="false"]').count(),0,"la ligne reste active");
    assert.equal(await l2.locator("[data-planche-volume-en-attente]").count(),0,"file vidée");
    assert.match(await l2.locator('[role="status"]:not([data-planche-volume-en-attente])').innerText(),/\S/,"motif du refus affiché");
  }finally{lacher();await p2.unroute(moteurManifold,differer);await c2.close();}
  assert.deepEqual(erreurs,[]);
  console.log("F04.2/4 : liste en Info entité, annulation unique, aperçu puis abandon sans écriture, résultat du Worker en un pas.");
}finally{await navigateur?.close();await rm(tmp,{recursive:true,force:true});}
