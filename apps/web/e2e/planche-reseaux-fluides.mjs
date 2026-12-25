// Planche réelle, équipement de bibliothèque synthétique et aucune donnée distante.
import {mkdirSync,readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {createServer} from "node:http";
import {build} from "esbuild";
import {chromium} from "playwright";
const {outputFiles}=await build({
  stdin:{resolveDir:fileURLToPath(new URL("../src/",import.meta.url)),loader:"tsx",contents:`
    import {createRoot} from "react-dom/client";
    import Planche from "./modules/sandbox/SandboxPlanche";
    import {ajouterRectangle,grouper,modeleVide,pousserTirer} from "@parcours/sandbox-planche-model";
    import "./style.css";
    import {LANGUE} from "./lib/i18n";
    import {Traducteur} from "./lib/i18n/traduire";
    import {demarrerTraductionDom} from "./lib/i18n/dom";
    import en from "./lib/i18n/en.json";
    if(LANGUE==="en")demarrerTraductionDom(new Traducteur(en));
    // Deux composants d'un mètre, sans aucune donnée de réseau.
    window.deuxComposants=()=>["Pompe","Cuve"].reduce((m,nom,i)=>{
      const d=ajouterRectangle(m,{x:i*3,y:0,z:0},{x:1,y:0,z:0},{x:0,y:1,z:0}).modele;
      const v=pousserTirer(d,Object.keys(d.racine.faces)[0],1).modele;
      return grouper(v,[...Object.keys(v.racine.faces),...Object.keys(v.racine.aretes)],{nom,genre:"composant"}).modele;
    },modeleVide());
    createRoot(document.getElementById("root")).render(<Planche/>);
  `},bundle:true,minify:true,write:false,outdir:"out",jsx:"automatic",format:"esm",external:["node:module"],
  define:{"process.env.NODE_ENV":'"production"',"import.meta.env":"{}"},
  plugins:[{name:"url",setup(b){b.onLoad({filter:/\.(wasm|js|svg|png)$/},args=>args.suffix==="?url"?{contents:JSON.stringify(args.path.split("/").pop()),loader:"json"}:undefined);}}],
  loader:{".svg":"dataurl",".woff2":"dataurl",".png":"dataurl",".wasm":"binary"},
});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--enable-unsafe-swiftshader"]});
const server=createServer((req,res)=>{
  const asset=outputFiles.find(f=>f.path.endsWith(req.url));
  if(!asset){res.writeHead(404).end();return;}
  res.setHeader("Content-Type",req.url.endsWith(".css")?"text/css":"application/javascript");
  res.end(asset.contents);
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
async function ouvrir(width,langue) {
  const page=await browser.newPage({viewport:{width,height:900}});
  const erreurs=[];
  page.setDefaultTimeout(60000);
  page.on("pageerror",e=>{erreurs.push(e.message);console.error(e.message);});
  await page.addInitScript(l=>localStorage.setItem("fadi.langue",l),langue);
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.pathname==="/")return route.fulfill({contentType:"text/html",body:'<style>body{margin:0}#root{height:100vh}</style><link rel="stylesheet" href="/stdin.css"><div id="root"></div><script type="module" src="/stdin.js"></script>'});
    if(url.pathname==="/stdin.css"||url.pathname==="/stdin.js")return route.continue();
    if(url.pathname==="/sandbox/bibliotheque")return route.fulfill({json:{elements:[{
      id:"essai",nom:"Essai",version:1,source:"Témoin F21.5.2",genre:"equipement",
      parametres:{largeur:4,hauteur:1,profondeur:3,ports:[{id:"a",x:0,y:0,z:0},{id:"b",x:4,y:0,z:0},{id:"c",x:2,y:3,z:0}]}
    }]}});
    return route.fulfill({status:404,json:{}});
  });
  await page.goto("http://127.0.0.1:"+server.address().port+"/", {waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>!!window.fadiPlanche);
  return {page,erreurs};
}
try {
  for (const [width,langue] of [[1280,"fr"],[390,"en"]]) {
    const {page,erreurs}=await ouvrir(width,langue);
    const vue=page.locator("[data-planche-vue]");
    const porte=async touche=>{
      await vue.focus();
      for (const k of ["Control+Shift+Space","Shift+B",touche]) await page.keyboard.press(k);
    };
    await porte("Shift+Digit2");
    await page.locator("[data-fluides]").waitFor();

    assert.equal(await page.evaluate(()=>window.fadiPlanche.outil()),"conduit-fluide");
    await porte("l");
    const bouton=page.locator("[data-planche-bibliotheque-poser=essai]");
    await bouton.click({timeout:10000});
    const box=await page.locator("[data-planche-vue] canvas").boundingBox();
    const x=box.x+box.width*(width===390 ? .17 : .27), y=box.y+box.height*.52;
    await page.mouse.move(x,y);
    await page.mouse.click(x,y);
    const etat=()=>page.evaluate(()=>window.fadiPlanche.modele().annotations?.fluides);
    assert.equal((await etat()).equipements.length,1);
    const panel=page.locator("[data-fluides]");
    const creer=panel.getByRole("button",{name:langue==="fr"?"Créer un réseau":"Create network"});
    await creer.click({timeout:5000});
    for(const [name,value] of [["nom","R"],["nature","Essai"],["couleur","#123456"]])
      await panel.locator("input[name="+name+"]").fill(value);
    await panel.locator("select[name=ecoulement]").selectOption("oui");
    await creer.click();
    const f=await etat();
    assert.equal(f.reseaux[0].nom,"R");
    assert.match(await panel.locator("article").first().innerText(),langue==="fr"?/0 conduit · 0 m/:/0 conduits · 0 m/);
    const enTete=page.locator("[data-planche-panneau=reseaux-electriques] > header");
    assert.equal(await enTete.locator("[data-planche-panneau-raccourci]").count(),0,"Le raccourci reste dans l'info-bulle");
    assert.match(await enTete.getAttribute("title"),/B, (Maj|Shift)\+/);
    const [a,b,c]=f.equipements[0].ports;
    const pas=()=>page.evaluate(()=>window.fadiPlanche.pas());
    const avant=await pas();
    const fermer=()=>page.locator("[data-planche-panneau=reseaux-electriques] .canevas-fermer").click();
    const viser=async p=>{
      const q=await page.evaluate(p=>window.fadiPlanche.versEcran({...p,z:p.z??0}),p);
      assert(q && q.x>0 && q.x<box.width && q.y>0 && q.y<box.height,JSON.stringify(q));
      await page.mouse.move(box.x+q.x,box.y+q.y,{steps:3});
      await page.mouse.click(box.x+q.x,box.y+q.y);
    };
    const valider=panel.getByRole("button",{name:langue==="fr"?"Valider le tracé":"Confirm route"});
    const saisir=async (nom,v)=>panel.locator("input[name="+nom+"]").fill(v);
    await fermer();
    await viser(a);
    await viser(b);
    await valider.waitFor({timeout:5000});
    await saisir("section","42");
    assert.match(await panel.innerText(),/pente absente|missing slope/);
    await valider.click();
    assert.equal((await etat()).conduits[0].pente,null);
    await porte("Shift+Digit3");
    // Règle des cartes : chaque section naît pliée, son résumé d'une ligne reste visible.
    const deplier=async racine=>{
      assert.equal(await racine.locator("details[open]").count(),0);
      for(const s of await racine.locator("details > summary").all()) await s.click();
    };
    assert.match(await page.locator("[data-section-pliable=fluides-pente-inconnue] summary").innerText(),/pente non saisie.*1 constat|no slope entered.*1 finding/s);
    await page.locator("[data-planche-reseaux-onglet=nomenclature]").click();
    await deplier(page.locator("[data-nomenclature-fluides]"));
    assert.match(await page.locator("[data-nomenclature-fluides]").innerText(),/pente absente|missing slope/);
    await vue.focus();
    await page.keyboard.press("Control+z");
    assert.deepEqual(await etat(),f);
    await porte("Shift+Digit2");
    await panel.locator("select[aria-label]").first().selectOption(f.reseaux[0].id,{timeout:5000});
    await fermer();
    await viser(a);
    await viser(b);
    await valider.waitFor({timeout:5000});
    await saisir("section","42");
    await saisir("pente","0");
    assert.equal(await pas(),avant);
    assert.equal(await panel.locator("article svg[role=img]").count(),1);
    assert.match(await panel.innerText(),/Positive si le conduit monte du départ vers l’arrivée|Positive if the conduit rises from start to end/);
    assert.match(await panel.locator("article").first().innerText(),/^\s*R Essai/);
    assert.match(await panel.innerText(),/(Équipement|Equipment) 1, port A[\s\S]*(Équipement|Equipment) 1, port B/);
    assert(await panel.evaluate(n=>n.scrollWidth<=n.clientWidth));
    assert.equal(await panel.locator("button:not(:has(svg))").count(),0);
    if(process.env.OUT){
      mkdirSync(process.env.OUT,{recursive:true});
      await page.screenshot({path:process.env.OUT+"/conduit-"+width+".png"});
    }
    await valider.click();
    assert.equal(await pas(),avant+1);
    const droit=await etat();
    assert.equal(droit.conduits[0].pente,0);
    assert.equal(droit.conduits[0].section.diametre,42);
    assert(await panel.getByRole("button",{name:langue==="fr"?"Supprimer":"Delete",exact:true}).first().isDisabled());
    await page.waitForFunction(()=>window.fadiPlanche.reseaux().conduits>0);
    await fermer();
    await viser(c);
    await viser({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
    await valider.waitFor({timeout:5000});
    await saisir("section","56");
    await saisir("pente","1,5");
    await valider.click();
    const te=await etat();
    assert.equal(await pas(),avant+2);
    assert.equal(te.conduits.length,3);
    assert.equal(te.conduits[2].depart.port,"c");
    assert.equal(te.conduits[2].arrivee.piquage,te.piquages[0].id);
    assert.equal(te.conduits[2].pente,1.5);
    const controle=page.locator("[data-controle-fluides]");
    await porte("Shift+Digit3");
    await page.waitForFunction(()=>document.activeElement?.hasAttribute("data-controle-fluides"),null,{timeout:5000});
    assert(await page.locator("[data-planche-panneau=reseaux-electriques] .canevas-fermer").isVisible());
    const tete=await page.locator("[data-planche-panneau=reseaux-electriques]").evaluate(n=>{
      const croix=n.querySelector(".canevas-fermer").getBoundingClientRect(),cadre=n.getBoundingClientRect();
      const onglets=[...n.querySelectorAll("[role=tab]")].map(o=>Math.round(o.getBoundingClientRect().top));
      return {croix:croix.top>=cadre.top&&croix.right<=cadre.right,lignes:new Set(onglets).size};
    });
    assert.deepEqual(tete,{croix:true,lignes:1});
    if(process.env.OUT) await page.screenshot({path:process.env.OUT+"/controle-plie-"+width+".png"});
    await deplier(controle);
    assert.doesNotMatch(await controle.innerText(),/fluide\d/);
    assert.equal(await controle.locator("[data-constat=contre-pente]").count(),1);
    const ecart=controle.locator("[data-constat=sections-differentes]");
    assert.match(await ecart.innerText(),langue==="fr"?/Raccord 1.*Diamètre 42 mm.*Diamètre 56 mm/s:/Fitting 1.*Diameter 42 mm.*Diameter 56 mm/s);
    assert.doesNotMatch(await controle.innerText(),/[Ø×]/);
    // Le sens du tracé est rappelé dans le constat ; une altitude absente reste « non évaluée », jamais zéro.
    assert.match(await controle.locator("[data-constat=contre-pente]").innerText(),langue==="fr"?/Monte depuis Équipement 1, port C vers Raccord 1 : \+1,5 %/:/Rises from Equipment 1, port C to Fitting 1: \+1\.5%/);
    assert.match(await controle.locator("[data-constat=altitude-inconnue]").first().innerText(),/altitude inconnue|unknown elevation/);
    assert.equal(await controle.locator("[data-constat=altitudes-differentes]").count(),0);
    assert.equal((await ecart.locator("button").innerText()).trim(),langue==="fr"?"Voir":"View");
    assert.match(await controle.innerText(),/Contre-pente|Adverse slope/);
    assert.equal(await controle.locator("button:not(:has(svg))").count(),0);
    assert(await controle.evaluate(n=>n.scrollWidth<=n.clientWidth));
    await ecart.locator("button").click();
    assert.deepEqual(await etat(),te);
    assert.equal(await pas(),avant+2);
    if(process.env.OUT) await page.screenshot({path:process.env.OUT+"/controle-"+width+".png"});
    await page.locator("[data-planche-reseaux-onglet=nomenclature]").click();
    const liste=page.locator("[data-nomenclature-fluides]");
    await deplier(liste);
    // Aucun porteur déclaré : la coordination n'est pas évaluée, aucun conduit compté « non évalué » (constat à part).
    assert.equal(await liste.locator("[data-fluides-non-evalues]").count(),0);
    assert.match(await liste.innerText(),/Tés 1|Tees 1/);
    assert.doesNotMatch(await liste.innerText(),/[Ø×]|fluide\d/);
    const exporter=page.locator("[data-planche-reseaux-exporter-csv]");
    assert.equal((await exporter.innerText()).trim(),langue==="fr"?"Exporter en CSV":"Export as CSV");
    assert.equal(await exporter.locator("svg").count(),1);
    assert(await liste.evaluate(n=>n.scrollWidth<=n.clientWidth));
    if(process.env.OUT) await page.screenshot({path:process.env.OUT+"/liste-"+width+".png"});
    const [download]=await Promise.all([page.waitForEvent("download"),exporter.click()]);
    const lignes=readFileSync(await download.path(),"utf8").split(/\r?\n/).filter(l=>l.startsWith('"Fluides";'));
    assert.equal(lignes.length,3);
    assert(lignes.every(l=>l.split(";").length===7));
    assert(lignes.every(l=>l.split(";")[1]==='"R"'));
    const numeros=te.conduits.map(c=>+c.id.match(/\d+$/)[0]).sort((x,y)=>x-y),rang=id=>numeros.indexOf(+id.match(/\d+$/)[0])+1;
    const reperes=diametre=>te.conduits.filter(c=>c.section.diametre===diametre).map(c=>"Conduit "+rang(c.id)).join(", ");
    assert(lignes.some(l=>l.includes(`42 mm";"${reperes(42)}";2;`)));
    assert(lignes.some(l=>l.includes(`56 mm";"${reperes(56)}";1;`)));
    assert(lignes.some(l=>l.includes(`"Té";"Raccord 1";1;`)));
    assert.equal(await pas(),avant+2);
    // Suppression : les autres conduits gardent leur numéro, le raccord est signalé, « Annuler » rend tout.
    await porte("Shift+Digit2");
    const poses=panel.locator("[data-section-pliable=fluides-conduits]"),supprimer=(n)=>panel.getByRole("button",{name:(langue==="fr"?"Supprimer : ":"Delete: ")+n});
    await poses.locator("summary").click();
    assert.match(await poses.innerText(),/Conduit 1[\s\S]*Conduit 2[\s\S]*Conduit 3/);
    const equipements=panel.locator("[data-section-pliable=fluides-equipements]");
    await equipements.locator("summary").click();
    assert(await equipements.locator("[data-fluide-pose] button").last().isDisabled());
    assert.match(await equipements.innerText(),/Supprimez d’abord ses conduits|Delete its conduits first/);
    const hauteurs=await panel.locator("[data-fluide-pose] button").evaluateAll(b=>b.map(n=>n.getBoundingClientRect().height));
    assert(hauteurs.every(h=>h>=44),JSON.stringify(hauteurs));
    if(process.env.OUT){await poses.scrollIntoViewIfNeeded();await page.screenshot({path:process.env.OUT+"/poses-"+width+".png"});}
    await supprimer("Conduit 2").click();
    assert.deepEqual((await etat()).conduits.map(c=>c.numero).sort(),[1,3]);
    assert.doesNotMatch(await poses.innerText(),/Conduit 2/);
    assert.match(await poses.innerText(),/Conduit 1[\s\S]*Conduit 3/);
    assert.equal((await etat()).piquages.length,1);
    assert.equal(await pas(),avant+3);
    await porte("Shift+Digit3");
    const orphelin=page.locator("[data-section-pliable=fluides-raccord-incomplet]");
    await orphelin.locator("summary").click();
    assert.match(await orphelin.innerText(),langue==="fr"?/Raccord 1[\s\S]*Deux conduits reliés sur trois/:/Fitting 1[\s\S]*Two conduits of three/);
    if(process.env.OUT){await orphelin.scrollIntoViewIfNeeded();await page.screenshot({path:process.env.OUT+"/raccord-incomplet-"+width+".png"});}
    await vue.focus();
    await page.keyboard.press("Control+z");
    assert.deepEqual(await etat(),te);
    await page.keyboard.press("Control+z");
    assert.deepEqual(await etat(),droit);
    await porte("Shift+Digit3");
    assert.equal(await controle.locator("[data-constat=port-libre]").count(),1);
    assert.equal(await controle.locator("[data-constat=contre-pente]").count(),0);
    console.log(width,langue,"tracé, té, sens et annulation OK");
    assert.deepEqual(erreurs,[]);
    await page.close();
  }
  // Un composant du dessin devient un équipement : ports cliqués sur lui, conduit tracé, composant retenu.
  for (const [width,langue] of [[1280,"fr"],[390,"en"],...(process.env.QUATRE_VUES?[[1280,"en"],[390,"fr"]]:[])]) {
    const fr=langue==="fr";
    const {page,erreurs}=await ouvrir(width,langue);
    const vue=page.locator("[data-planche-vue]"),panel=page.locator("[data-fluides]");
    const porte=async touche=>{ await vue.focus(); for (const k of ["Control+Shift+Space","Shift+B",touche]) await page.keyboard.press(k); };
    const fermer=()=>page.locator("[data-planche-panneau=reseaux-electriques] .canevas-fermer").click();
    const fluides=()=>page.evaluate(()=>window.fadiPlanche.modele().annotations?.fluides);
    const pas=()=>page.evaluate(()=>window.fadiPlanche.pas());
    const photo=async nom=>{ if(process.env.OUT){ mkdirSync(process.env.OUT,{recursive:true}); await page.screenshot({path:`${process.env.OUT}/composant-${nom}-${width}-${langue}.png`}); } };
    const viser=async(p,clic=true)=>{
      const box=await page.locator("[data-planche-vue] canvas").boundingBox(),q=await page.evaluate(p=>window.fadiPlanche.versEcran(p),p);
      assert(q&&q.x>0&&q.x<box.width&&q.y>0&&q.y<box.height,JSON.stringify(q));
      await page.mouse.move(box.x+q.x,box.y+q.y,{steps:3});
      if(clic) await page.mouse.click(box.x+q.x,box.y+q.y);
    };
    const survoler=p=>viser(p,false);
    const enregistreA=new Date().toISOString();
    const modele=JSON.stringify({format:"sandbox-planche-brouillon/1",enregistreA,modele:await page.evaluate(()=>window.deuxComposants())});
    await vue.focus();
    await page.keyboard.press("Alt+F1");
    const [choix]=await Promise.all([page.waitForEvent("filechooser"),page.locator("[data-planche-natif-importer]").click()]);
    await choix.setFiles({name:"composants.planche",mimeType:"application/json",buffer:Buffer.from(JSON.stringify({format:"fadi-planche/1",nom:"Composants",
      exporteLe:enregistreA,empreinte:createHash("sha256").update(modele).digest("hex"),modele}))});
    await page.waitForFunction(()=>Object.keys(window.fadiPlanche.modele().racine.occurrences).length===2);
    await page.locator("[data-planche-panneau='natif-image'] .canevas-fermer").first().evaluate(b=>b.click());
    const bouton=panel.locator("[data-fluides-declarer] button");
    const choisir=async p=>{ await vue.focus(); await page.keyboard.press("Space"); await viser(p); };
    const declarer=async(p,ports)=>{
      await choisir(p);
      await porte("Shift+Digit2");
      await bouton.click();
      await fermer();
      for(const q of ports) await viser(q);
      await porte("Shift+Digit2");
    };
    // Sans composant choisi, le bouton est éteint et dit quoi faire.
    await porte("Shift+Digit2");
    assert(await bouton.isDisabled());
    assert.match(await panel.innerText(),fr?/Sélectionnez un composant du dessin/:/Select a component in the drawing/);
    await fermer();
    const depart=await pas();
    await choisir({x:.5,y:.5,z:1});
    await porte("Shift+Digit2");
    assert.match(await panel.locator("[data-fluides-declarer]").innerText(),fr?/Composant choisi : Pompe/:/Selected component: Pompe/);
    await bouton.scrollIntoViewIfNeeded();
    await photo("choix");
    await bouton.click();
    await fermer();
    await viser({x:.3,y:.5,z:1});
    await viser({x:.7,y:.5,z:1});
    await viser({x:2,y:-1,z:0});
    assert.equal(await page.evaluate(()=>window.fadiPlanche.etatOutil().declaration.ports.length),2,"Un point hors du composant n'est pas un port");
    assert.match(await page.locator("[data-planche-message]").innerText(),fr?/Ce point n’est pas sur le composant/:/This point is not on the component/);
    await photo("hors-composant");
    // De retour sur le composant, seule la consigne reste.
    await survoler({x:.5,y:.6,z:1});
    await page.waitForFunction(()=>!document.querySelector("[data-planche-message]"));
    await photo("ports");
    await porte("Shift+Digit2");
    const lignes=panel.locator("[data-port-declare]");
    assert.equal(await lignes.count(),2);
    await lignes.nth(0).locator("input[name=nomPort]").fill(fr?"Refoulement":"Outlet");
    await lignes.nth(0).locator("input[name=sectionPort]").fill("42");
    assert.match(await lignes.nth(0).innerText(),/Altitude 1 m|Elevation 1 m/);
    assert.match(await lignes.nth(1).innerText(),fr?/Section non évaluée/:/not assessed/i);
    assert(await panel.evaluate(n=>n.scrollWidth<=n.clientWidth));
    assert.equal(await panel.locator("button:not(:has(svg))").count(),0);
    await photo("formulaire");
    assert.equal(await pas(),depart);
    await panel.getByRole("button",{name:fr?"Déclarer l’équipement":"Declare equipment"}).click();
    assert.equal(await pas(),depart+1);
    const pompe=(await fluides()).equipements[0];
    assert.equal(pompe.origine.genre,"composant");
    assert.deepEqual(pompe.ports.map(p=>[p.id,Math.round(p.z*1e6)/1e6,p.section]),[[fr?"Refoulement":"Outlet",1,{forme:"tuyau",diametre:42}],["B",1,null]]);
    await panel.locator("[data-section-pliable=fluides-equipements] summary").click();
    assert.match(await panel.locator("[data-fluide-pose=equipement]").innerText(),/Pompe[\s\S]*(Refoulement|Outlet), B/);
    assert(await bouton.isDisabled(),"Un composant ne se déclare qu'une fois");
    await panel.locator("[data-fluide-pose=equipement]").scrollIntoViewIfNeeded();
    await photo("liste");
    await fermer();
    // Le composant déclaré ne disparaît pas sous l'équipement : suppression refusée, avec le motif.
    await choisir({x:.5,y:.3,z:1});
    await page.keyboard.press("Delete");
    await page.getByText(fr?/Ce composant est déclaré comme équipement/:/This component is declared as equipment/).first().waitFor();
    assert.equal(await pas(),depart+1);
    const barre=page.locator("[data-planche-etat]");
    assert(await barre.evaluate(n=>n.scrollWidth<=n.clientWidth&&n.scrollHeight<=n.clientHeight+1),"Motif du refus coupé");
    await photo("retenu");
    // Le grouper est refusé de la même façon : aucun « Groupe créé », la sélection reste sur lui.
    await page.keyboard.press("Control+g");
    await page.waitForTimeout(200);
    assert.equal(await pas(),depart+1);
    assert.doesNotMatch(await barre.innerText(),/Groupe créé|Group created/);
    assert.match(await barre.innerText(),fr?/déclaré comme équipement/:/declared as equipment/);
    assert.deepEqual(await page.evaluate(()=>window.fadiPlanche.selection()),[pompe.origine.instance]);
    // Déplacer, puis corriger la distance au clavier : le port reste sur le composant.
    await page.keyboard.press("m");
    await viser({x:0,y:0,z:1});
    await viser({x:.3,y:0,z:1});
    await page.waitForFunction(p=>window.fadiPlanche.pas()===p,depart+2);
    await page.keyboard.type(fr?"0,6":"0.6");
    await page.keyboard.press("Enter");
    const place=()=>page.evaluate(id=>{ const m=window.fadiPlanche.modele(); return [m.racine.occurrences[id].transformation[3],m.annotations.fluides.equipements[0].ports[0].x].map(v=>Math.round(v*1e4)/1e4); },pompe.origine.instance);
    await page.waitForFunction(id=>Math.abs(window.fadiPlanche.modele().racine.occurrences[id].transformation[3]-.6)<1e-6,pompe.origine.instance);
    const portX=Math.round(pompe.ports[0].x*1e4)/1e4;
    assert.deepEqual(await place(),[.6,Math.round((portX+.6)*1e4)/1e4]);
    await page.keyboard.press("Control+z");
    assert.deepEqual(await place(),[0,portX]);
    // Second composant, puis conduit entre les deux.
    await declarer({x:3.5,y:.5,z:1},[{x:3.5,y:.5,z:1}]);
    await panel.getByRole("button",{name:fr?"Déclarer l’équipement":"Declare equipment"}).click();
    await panel.getByRole("button",{name:fr?"Créer un réseau":"Create network"}).click();
    for(const [n,v] of [["nom","R"],["nature","Essai"],["couleur","#123456"]]) await panel.locator("input[name="+n+"]").fill(v);
    await panel.locator("select[name=ecoulement]").selectOption("oui");
    await panel.getByRole("button",{name:fr?"Créer un réseau":"Create network"}).click();
    await fermer();
    await viser(pompe.ports[0]);
    await viser({x:3.5,y:.5,z:1});
    await panel.locator("input[name=section]").fill("42");
    await panel.locator("input[name=pente]").fill("0");
    await panel.getByRole("button",{name:fr?"Valider le tracé":"Confirm route"}).click();
    assert.deepEqual((await fluides()).conduits.map(c=>[c.depart.equipement,c.depart.port]),[[pompe.id,pompe.ports[0].id]]);
    assert.equal((await fluides()).equipements.length,2);
    await page.waitForFunction(()=>window.fadiPlanche.reseaux().conduits>0);
    await photo("conduit");
    // Vue de dessus : un port cliqué sur un bord ou un coin prend l'altitude du dessus, seule chose montrée.
    await fermer().catch(()=>{});
    await vue.focus();
    while((await fluides())?.equipements.length>1) await page.keyboard.press("Control+z");
    await choisir({x:3.5,y:.5,z:1});
    await page.locator("[data-planche-panneau-icone=scenes]").evaluate(b=>b.click());
    await page.locator("[data-planche-vue-standard=dessus]").first().evaluate(b=>b.click());
    await page.locator("[data-planche-panneau=scenes] .canevas-fermer").first().evaluate(b=>b.click());
    await porte("Shift+Digit2");
    await bouton.click();
    await fermer();
    await page.waitForTimeout(1200);
    for(const q of [{x:3,y:.4,z:1},{x:3.4,y:1,z:1},{x:4,y:1,z:1},{x:3.5,y:.5,z:1}]) await viser(q);
    const altitudes=await page.evaluate(()=>window.fadiPlanche.etatOutil().declaration.ports.map(p=>Math.round(p.z*1e6)/1e6));
    assert.deepEqual(altitudes,[1,1,1,1]);
    await photo("dessus");
    // Une face du composant déclaré est tirée dans son édition : le port reste où il est, et le contrôle le dit.
    await vue.focus();
    await page.keyboard.press("Space");
    await viser({x:.5,y:.91,z:1},false);
    await page.mouse.down({clickCount:1}); await page.mouse.up({clickCount:1});
    await page.mouse.down({clickCount:2}); await page.mouse.up({clickCount:2});
    await page.waitForFunction(id=>window.fadiPlanche.dans()===id,pompe.origine.instance);
    await page.keyboard.press("p");
    await survoler({x:.5,y:.91,z:1});
    await viser({x:.5,y:.91,z:1});
    await page.keyboard.type("1");
    await page.keyboard.press("Enter");
    await page.waitForFunction(d=>{ const m=window.fadiPlanche.modele(); return Object.values(m.definitions[m.racine.occurrences[d].definition].contenu.sommets).some(s=>s.position.z>1.5); },pompe.origine.instance);
    await porte("Shift+Digit3");
    const hors=page.locator("[data-section-pliable=fluides-port-hors-composant]");
    await hors.locator("summary").click();
    assert.equal(await hors.locator("[data-constat=port-hors-composant]").count(),2);
    assert.match(await hors.innerText(),fr?/Port hors du composant[\s\S]*Le port n’a pas été déplacé/:/Port off the component[\s\S]*The port was not moved/);
    await hors.scrollIntoViewIfNeeded();
    await photo("hors-forme");
    console.log(width,langue,"composant déclaré équipement OK");
    assert.deepEqual(erreurs,[]);
    await page.close();
  }
} finally { server.close();await browser.close(); }
