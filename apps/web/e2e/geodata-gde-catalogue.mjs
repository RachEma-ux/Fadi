// T07 après archivage L09.0 et raccord L04-R. Base locale jetable uniquement.
// FADI_RECETTE_JETABLE=oui node --import tsx apps/web/e2e/geodata-gde-catalogue.mjs
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { COMPOSITION_INITIALE } from "@parcours/geodata-model";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { deplierSection } from "./lib-gde-sections.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const base = process.env.BASE_URL ?? "http://127.0.0.1:3001";
assert.ok(process.env.FADI_RECETTE_JETABLE === "oui" && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base));
const serveur = await createServer({
  appType: "custom",
  root:fileURLToPath(new URL("../",import.meta.url)),configFile:false,esbuild:{jsx:"automatic"},
  server:{host:"127.0.0.1",port:0,hmr:false},optimizeDeps:{force:true,entries:["e2e/geodata-gde-catalogue-hote.tsx"]},
});
// Node ferme une connexion gardée ouverte après environ six secondes sans demande. Une lecture de module partie au même
// instant tombait en « read ECONNRESET » (deux fois en CI) : ce serveur de recette garde ses connexions jusqu'à la fin.
serveur.httpServer.keepAliveTimeout = 0;
const browser = interceptionStable(await chromium.launch({ args:["--enable-unsafe-swiftshader"],executablePath: process.env.CHROMIUM_PATH || undefined }));
try {
  const page = await browser.newPage();
  const email = process.env.FADI_T07_EMAIL, password = process.env.FADI_T07_PASSWORD;
  if (email && password) {
    const session = await page.request.post(base + "/auth/login", {
      headers: { origin: base }, data: { email, password }, maxRedirects: 0,
    });
    assert.equal(session.status(), 200);
  } else {
    const compte = { email: `t07-${randomUUID()}@example.com`, password: "gde-t07-" + randomUUID() };
    assert.equal((await inscrireAvecContexte(page.request, base, compte)).status, 201, "Inscription du compte jetable T07");
  }
  assert.equal((await page.goto(base + "/geodata/api/espace")).status(), 200);
  // Effectuer les appels dans Chromium, cookie réel et attente des réponses, sans minuterie.
  const post = async (path, data, attendu = 200) => {
    const { statut, corps } = await page.evaluate(async ({ path, data }) => {
      const r = await fetch("/geodata/api/" + path, { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      return { statut: r.status, corps: await r.json() };
    }, { path, data });
    assert.equal(statut, attendu, path + " " + JSON.stringify(corps).slice(0, 300));
    return corps;
  };
  const xy = (x,y) => [x * 180 / (Math.PI * 6378137), y * 180 / (Math.PI * 6335439.32729282)];
  const boite = (a,b,c,d) => [xy(a,b), xy(c,b), xy(c,d), xy(a,d), xy(a,b)];
  const importer = async features => {
    const contenu = JSON.stringify({ type: "FeatureCollection", features });
    const fichier = await post("imports", { requestId: randomUUID(), nomFichier: "t07-synthetique.geojson", contenu }, 201);
    assert.equal(fichier.etat, "valide");
    return post("imports/" + fichier.id + "/confirmer", { titre: "T07 synthétique" }, 201);
  };
  const imports = [];
  for (const largeur of [10, 15]) {
    imports.push(await importer([{ type: "Feature", properties: { code: "test" },
      geometry: { type: "Polygon", coordinates: [boite(-largeur,-largeur,largeur,largeur)] } }]));
  }
  const composition = { ...COMPOSITION_INITIALE, couches: imports.map(({ coucheId,versionId }) =>
    ({ coucheId, versionId, visible: true, opacite: 1, filtre: null, style: { mode: "categories" } })) };
  const carte = await post("cartes", { nom: "T07", composition }, 201);
  const definition = (zone, tolerance = 0) => ({
    format: "geospatial-diagram/1", id: "t07", revision: 1, gabarit: { id: "superposition", version: "1" },
    demande: { format: "geospatial-diagram-reference/1", zone,
      composition: { carteId: carte.id, revision: carte.revision }, methode: { id: "gde-intersection-laea", version: "2" } },
    sources: imports.map(({ coucheId,versionId,empreinte }) => ({ coucheId, versionId, empreinte, analytique: true,
      spatial: { crsSource: "OGC:CRS84", unite: "deg", vertical: { etat: "sans objet" },
        repereLocal: { id: "laea-zone", origine: [0,0,0], axes: ["E","N","Z"], unite: "m",
          transformation: { id: "laea-wgs84-zone", version: "1" } } } })),
    decoupage: { mode: "zone", tolerance, unite: "m" }, disponibilite: { etat: "disponible" }, resultats: [],
    presentation: { carte: composition, legende: [], masque: null, projection: "orthographique", espacementM: 0, annotations: [] },
  });
  const zone = (forme, statut = 201) => post("decoupages/zones", { nom: "T07", forme }, statut);
  const z = await zone({ type: "Polygon", coordinates: [boite(-5,-5,5,5)] });
  const d = definition(z);
  const recu = await post("decoupages", d);
  d.resultats = [recu.reference];
  const lire = definition => post("catalogue-thematique", { definition });
  const vide = await lire(null);
  assert.equal(new Set(vide.familles.map(f => f.famille)).size,36);
  assert.ok(vide.familles.every(f => !f.disponible && f.motif && f.condition));
  const catalogue = await lire(d);
  const disponibles = catalogue.familles.filter(f => f.disponible);
  assert.equal(disponibles.length,1,"Superposition L04-R attendue");
  const [choix] = disponibles;
  assert.equal(choix.famille,"superposition");
  assert.equal(choix.preuve.unite,recu.resultat.uniteAire);
  assert.deepEqual(choix.preuve.resultat,recu.reference);
  assert.deepEqual(choix.preuve.methode,d.demande.methode);
  assert.deepEqual(choix.preuve.sources.map(s => s.versionId),imports.map(i => i.versionId));
  for (const modifier of [
    x => { x.resultats[0].empreinte = "0".repeat(64); },
    x => { x.resultats[0].empreinteEntrees = "0".repeat(64); },
    x => { x.demande.composition.revision++; },
    x => { x.demande.zone.revision++; },
    x => { x.demande.methode.version = "999"; },
    x => { x.gabarit.version = "999"; },
    x => { x.presentation.carte.couches[0].visible = false; },
    x => { x.resultats = []; },
  ]) {
    const faux = structuredClone(d);
    modifier(faux);
    assert.deepEqual(await lire(faux),vide);
  }
  const etranger = await browser.newPage();
  const compte = { email: "t07-" + randomUUID() + "@example.com", password: "gde-t07-" + randomUUID() };
  assert.equal((await inscrireAvecContexte(etranger.request,base,compte)).status,201);
  const refuse = await etranger.request.post(base+"/geodata/api/catalogue-thematique",{
    data:{definition:d},headers:{origin:base} });
  assert.equal(refuse.status(),200);
  assert.deepEqual(await refuse.json(),vide);
  await etranger.close();

  // Styles admis par la carte mais refusés à la mise en page.
  for (const reglage of [
    {style:{mode:"raster"}},
    {style:{mode:"thematique",indicateurId:"absent",methode:"manuel",seuils:[1],couleurs:["#224466","#448866"]}},
    {filtre:{propriete:"absente",operateur:"egal",valeur:"test"}},
  ]) {
    const autre = definition(z);
    autre.presentation.carte = structuredClone(composition);
    Object.assign(autre.presentation.carte.couches[0], reglage);
    const copie = await post("cartes", {nom:"T07 synthétique",composition:autre.presentation.carte},201);
    autre.demande.composition = {carteId:copie.id,revision:copie.revision};
    autre.resultats = [(await post("decoupages",autre)).reference];
    assert.deepEqual(await lire(autre),vide);
  }

  // Analyses branchées : sans relief publié sur la zone, chaque fiche dit pourquoi et ne donne aucune valeur.
  const analyses = ["topographie","courbes de niveau","pentes"];
  const ici = await post("catalogue-thematique",{definition:null,selection:{zoneId:z.zoneId,revision:z.revision,carte:composition}});
  for (const nom of analyses) {
    const f = ici.familles.find(f => f.famille === nom);
    assert.deepEqual([f.disponible,f.motif,f.analyse],[false,"Aucun relief publié et autorisé ne couvre cette zone.",undefined]);
  }

  // Le même calcul refait depuis une autre carte de même contenu (« Préparer la vue 3D » en crée une par diagramme) reste un seul
  // résultat, le plus récent ; deux calculs qui diffèrent n'en désignent aucun ; un autre compte ne retrouve rien.
  {
    const jumelle = await zone({type:"Polygon",coordinates:[boite(-3,-3,3,3)]});
    const parSelection = () => post("catalogue-thematique",{definition:null,selection:{zoneId:jumelle.zoneId,revision:jumelle.revision,carte:composition}});
    const calculer = async (tolerance = 0) => {
      const copie = await post("cartes",{nom:"T07 même contenu",composition},201);
      const calcul = definition(jumelle, tolerance);
      calcul.demande.composition = {carteId:copie.id,revision:copie.revision};
      return post("decoupages",calcul);
    };
    const superposition = c => c.familles.find(f => f.famille === "superposition");
    const premier = await calculer(), second = await calculer();
    const contenu = ({composition: _c, ...reste}) => reste;
    assert.deepEqual(contenu(second.resultat),contenu(premier.resultat),"témoin : même contenu, seule la carte diffère");
    assert.notEqual(second.reference.id,premier.reference.id);
    const retrouvee = superposition(await parSelection());
    assert.equal(retrouvee.disponible,true,"même calcul fait deux fois : la famille reste ouverte");
    assert.deepEqual(retrouvee.preuve.resultat,second.reference,"le plus récent des calculs identiques");
    const ailleurs = await browser.newPage();
    assert.equal((await inscrireAvecContexte(ailleurs.request,base,{email:"t07-"+randomUUID()+"@example.com",password:"gde-t07-"+randomUUID()})).status,201);
    const autreCompte = await ailleurs.request.post(base+"/geodata/api/catalogue-thematique",{headers:{origin:base},
      data:{definition:null,selection:{zoneId:jumelle.zoneId,revision:jumelle.revision,carte:composition}}});
    assert.equal(superposition(await autreCompte.json()).disponible,false,"aucun résultat d'un autre compte");
    await ailleurs.close();
    await calculer(0.5);
    const ambigue = superposition(await parSelection());
    assert.deepEqual([ambigue.disponible,ambigue.motif],[false,"Aucun résultat qualifié pour cette sélection."],"deux résultats différents : aucun n'est choisi");
  }

  const autreZone=await zone({type:"Polygon",coordinates:[boite(-4,-4,4,4)]});
  const autreCarte=await post("cartes",{nom:"T07 retrait",composition:{...composition,couches:composition.couches.slice(1)}},201);
  // Le panneau réel retrouve la référence L02 sans la recevoir du banc.
  await serveur.listen();
  const origine = serveur.resolvedUrls.local[0];
  // Garder le même domaine pour la session et les POST. Vite ne sert que les modules de recette.
  await page.route(base+"/**", async route=>{
    const chemin = route.request().url().slice(base.length);
    if(chemin.startsWith("/geodata/api/")) return route.continue();
    if(chemin.startsWith("/t07-catalogue?")) return route.fulfill({contentType:"text/html",
      body:'<!doctype html><html><head><meta charset="UTF-8"></head><body style="margin:0"><script type="module" src="/e2e/geodata-gde-catalogue-hote.tsx"></script></body></html>'});
    const reponse = await page.request.get(origine+chemin.slice(1));
    await route.fulfill({response:reponse});
  });
  const monter = async lang => {
    await page.evaluate(lang => localStorage.setItem("fadi.langue",lang),lang);
    await page.goto(base+"/t07-catalogue?"+new URLSearchParams({zoneId:z.zoneId,carteId:carte.id}));
    await page.locator("[data-gd-diagramme]").click();
    const dialogue=page.getByRole("dialog");
    await dialogue.locator("svg[role=img]").waitFor();
    await dialogue.getByRole("button",{name:lang==="en"?"Thematic catalogue":"Catalogue thématique",exact:true}).click();
    await dialogue.locator(".gd-thematique").waitFor();
  };
  const panneau=page.locator(".gd-thematique");
  for(const [lang,width,height] of [["fr",1280,900],["en",390,844]]) {
    await page.setViewportSize({width,height});
    await monter(lang);
    const en = lang === "en";
    const recherche = panneau.getByRole("searchbox",{name:en?"Find a family":"Rechercher une famille"});
    const filtre = panneau.getByRole("combobox",{name:en?"Domain":"Domaine"});
    const boutons = panneau.locator("button[aria-pressed]:visible");
    const action = panneau.getByRole("button",{name:en?"Use this template":"Utiliser ce gabarit"});
    assert.equal(await boutons.count(),36);
    assert.equal(await action.isDisabled(),true);
    assert.equal(await action.locator("svg[data-tabler]").count(),1);
    if(process.env.T07_CAPTURES) {
      await mkdir(process.env.T07_CAPTURES,{recursive:true});
      await page.screenshot({path:process.env.T07_CAPTURES+"/"+lang+".png"});
    }
    for (let i=0;i<36;i++) {
      await boutons.nth(i).click();
      assert.ok(await page.getByRole("dialog").evaluate(el=>el.scrollWidth<=el.clientWidth));
      const famille=catalogue.familles[i];
      assert.equal(await action.isDisabled(),!famille.disponible);
      if (!famille.disponible) {
        const detail = await panneau.locator("aside:visible").innerText();
        // Le panneau lit la zone affichée : son motif est celui des producteurs, pas la condition générale de la table.
        assert.equal(detail.includes(ici.familles[i].motif),!en,famille.famille);
        assert.equal(detail.includes(en?"Not evaluated":"Non évalué"),false,"un seul motif, sans liste de champs vides");
      }
    }
    await filtre.selectOption("Environnement");
    assert.equal(await boutons.count(),12);
    await filtre.selectOption("");
    await recherche.fill(en?"overlay":"superposition");
    assert.equal(await boutons.count(),1);
    assert((await panneau.locator("aside:visible").innerText()).includes(recu.reference.id));
    const dialogue=page.getByRole("dialog");
    const bouton=(fr,anglais)=>dialogue.getByRole("button",{name:en?anglais:fr,exact:true});
    const sauver=bouton("Enregistrer le brouillon","Save draft");
    const url=base+"/geodata/api/diagrammes";
    const pret=async cible=>{await cible.waitFor();await page.waitForFunction(el=>!el.matches(":disabled"),await cible.elementHandle());};
    const differer=async (chemin,cible,verifier)=>{
      await pret(cible);
      let debloquer,notifier;
      const attente=new Promise(resolve=>{debloquer=resolve;});
      const prete=new Promise(resolve=>{notifier=resolve;});
      await page.route(chemin,async route=>{
        const response=await route.fetch();
        notifier(response.status());
        await attente;
        await route.fulfill({response});
      },{times:1});
      const retour=page.waitForResponse(chemin);
      await cible.focus();
      await page.keyboard.press("Enter");
      try {
        assert.equal(await Promise.race([prete,retour.then(r=>r.status())]),200);
        await verifier();
      } finally { debloquer(); }
      return (await retour).json();
    };
    // Réponses réelles retenues après calcul. Aucune deuxième écriture concurrente.
    const initial=await differer(url,sauver,async()=>{
      assert(await action.isDisabled());
      assert(await sauver.isDisabled());
    });
    assert.equal(initial.definition,undefined);
    await differer(base+"/geodata/api/catalogue-thematique",action,async()=>{
      assert(await sauver.isDisabled());
      assert(await filtre.isDisabled());
      assert(await recherche.isDisabled());
      assert(await action.isDisabled());
      assert.equal(await boutons.count(),1);
      assert(await bouton("Publier","Publish").isDisabled());
    });
    await page.locator('.gd-diagramme-grille[data-vue="feuille"]').waitFor();
    await page.locator('.gd-feuille[data-orientation]').waitFor();
    const enregistrer=async attendue=>{
      const retour=page.waitForResponse(url);
      await sauver.click();
      const reponse=await retour;
      const corps=await reponse.json();
      assert.equal(reponse.status(),200,JSON.stringify(corps));
      const envoyee=reponse.request().postDataJSON().definition;
      if(attendue)assert.deepEqual(envoyee,attendue);
      assert.deepEqual(corps.definition.resultats,[recu.reference]);
      assert.equal(corps.feuille.gabarit,"superposition");
      await pret(sauver);
      return corps;
    };
    const brouillon=await enregistrer();
    assert.equal(brouillon.id,initial.id);
    await bouton("Révisions","Revisions").click();await deplierSection(dialogue,"revisions");
    await bouton("Rouvrir","Reopen").click();
    const ouverture=page.waitForResponse(url+"/"+brouillon.id+"/"+brouillon.revision);
    await dialogue.locator(".gd-choix-revision").first().click();
    const rouvert=await (await ouverture).json();
    assert.deepEqual(rouvert.definition,brouillon.definition);
    await pret(sauver);
    await bouton("Mise en page","Page layout").click();
    const appliquer=bouton("Appliquer le gabarit","Apply template");
    await dialogue.locator(".gd-edition details summary").first().click();
    await dialogue.locator('.gd-edition details select').first().selectOption("portrait");
    await appliquer.click();
    await page.locator('.gd-feuille[data-orientation="portrait"]').waitFor();
    const portrait=await enregistrer(rouvert.definition);
    assert.equal(portrait.feuille.orientation,"portrait");
    await bouton("Calques","Layers").click();
    const visible=dialogue.locator('[data-gd-reglage="carte"] button[id]').first();
    await visible.click();
    await dialogue.locator('[data-gd-reglage="carte"] button[id][aria-pressed="false"]').first().waitFor();
    assert.equal(await dialogue.locator("[data-gd-preuve]").count(),0);
    await visible.click();
    await pret(sauver);
    const opacite=dialogue.locator('[data-gd-reglage="carte"] input[type=range]').first();
    await opacite.press("ArrowLeft");
    const modifie=await enregistrer(portrait.definition);
    assert(modifie.carte.couches.some(k=>k.opacite<1));
    const alteree=structuredClone(modifie.definition);
    alteree.resultats=[];
    const refus=await page.request.post(url,{headers:{origin:base},data:{
      nom:modifie.nom,carte:modifie.carte,traces:modifie.traces,mode:modifie.mode,feuille:modifie.feuille,
      zoneId:z.zoneId,revisionZone:z.revision,definition:alteree,precedent:{id:modifie.id,revision:modifie.revision},
    }});
    assert.equal(refus.status(),422);
    assert.equal((await refus.json()).motif,"preuve_alteree");
    await bouton("Mise en page","Page layout").click();
    // GDE-L04-R5 (garde gabaritCompatible) : le gabarit de la preuve est gardé avant envoi. Seul le gabarit requis
    // reste activable ; tout autre gabarit est désactivé, le motif « gabarit » n'est donc plus atteignable depuis
    // l'interface (couvert par revisions-diagramme.test.ts).
    const gabarits=dialogue.locator(".gd-gabarit button");
    await gabarits.first().waitFor();
    const etats=await gabarits.evaluateAll(bs=>bs.map(b=>b.disabled));
    assert(etats.length>1 && etats.filter(d=>!d).length<=1 && etats.some(d=>d),JSON.stringify(etats));
    const verifierMotif=async (motif,texte)=>{
      const avis=dialogue.locator('[data-gd-preuve="'+motif+'"]');
      await avis.waitFor();
      assert((await avis.innerText()).includes(texte));
      assert((await avis.innerText()).includes(en?"Evidence not assessed.":"Preuve non évaluée."));
      assert(await sauver.isDisabled());
      assert(await bouton("Publier","Publish").isDisabled());
    };
    await bouton("Catalogue thématique","Thematic catalogue").click();
    await panneau.getByRole("searchbox").fill(en?"overlay":"superposition");
    await action.click();
    await dialogue.locator('[data-gd-preuve]').waitFor({state:"detached"});
    await pret(sauver);
    const selection=async (zoneId,carteId)=>page.evaluate(detail=>
      window.dispatchEvent(new CustomEvent("t07-selection",{detail})),{zoneId,carteId});
    await selection(z.zoneId,autreCarte.id);
    await verifierMotif("sources",en?"The sources have changed.":"Les sources ont changé.");
    await selection(autreZone.zoneId,autreCarte.id);
    await verifierMotif("zone",en?"The zone has changed.":"La zone a changé.");
    console.log(lang,width,"DiagrammeEtude, 36 familles, deux ordres différés, réouverture, orientation, visibilité restaurée, opacité, refus 422, garde du gabarit, deux motifs et relecture vérifiés");
  }
  // Fiche d'une analyse prouvée : réponse réelle, avec un résultat témoin posé sur la topographie.
  const temoin = {forme:"geodata.analyse/1",analyse:"topographie",mention:null,methode:{id:"terrain-altitude-zone",version:"1"},
    portee:{genre:"zone",id:z.zoneId,revision:z.revision},rubriques:[
      {id:"altitude-minimale",etat:"évalué",valeur:1502.5,unite:"m",motif:null,manques:["Référence verticale non déclarée."],
        sources:[{nom:"Relief témoin",edition:"édition 2",publieeLe:"2026-12-01T12:00:00Z",version:"relief-temoin",empreinte:"a".repeat(64),periode:null,licence:"Licence témoin",attribution:"Producteur témoin"}]},
      {id:"part-couverte",etat:"évalué",valeur:99.9999,unite:"%",motif:null,manques:[],
        sources:[{nom:"Relief témoin",edition:"édition 2",publieeLe:"2026-12-01T12:00:00Z",version:"relief-temoin",empreinte:"a".repeat(64),periode:null,licence:"Licence témoin",attribution:"Producteur témoin"}]},
      {id:"altitude-maximale",etat:"non évalué",valeur:null,unite:"m",motif:"Le relief n’a aucune valeur dans cette zone.",manques:[],sources:[]}]};
  const poser = async route => {
    const response = await route.fetch(), corps = await response.json();
    corps.familles = corps.familles.map(({motif,...f}) => f.famille === "topographie" ? {...f,disponible:true,analyse:temoin} : {...f,...(motif !== undefined && {motif})});
    await route.fulfill({response,json:corps});
  };
  await page.route(base+"/geodata/api/catalogue-thematique",poser);
  for (const [lang,width,textes] of [["fr",1280,["Altitude minimale","1 502,5 m","99,99 %","Non évalué","Contour exact de la zone","Altitudes du relief dans la zone","Relief témoin, édition 2","Mise en ligne dans Fadi le 1 décembre 2026","Référence verticale non déclarée."]],
    ["en",390,["Lowest elevation","1,502.5 m","99.99 %","Not evaluated","Exact outline of the zone","Terrain elevations within the area","Posted online in Fadi on","1 December 2026","No vertical reference has been declared."]]]) {
    await page.setViewportSize({width,height:900});
    await monter(lang);
    await panneau.getByRole("searchbox").fill("topogra");
    const fiche = panneau.locator('aside[data-gd-analyse="topographie"]:visible');
    await fiche.waitFor();
    const lu = (await fiche.innerText()).replace(/[\u00a0\u202f]/g," ");
    assert.ok(!lu.includes("relief-temoin") && !lu.includes("terrain-altitude-zone"),"identifiants repliés");
    const premiere = await fiche.locator("h3").evaluate(h=>[getComputedStyle(h).display,getComputedStyle(h,"::first-letter").textTransform]);
    assert.deepEqual(premiere,["block","uppercase"]);
    await fiche.locator("[data-gd-references-techniques] summary").click();
    await fiche.getByText("relief-temoin").waitFor();
    for (const t of [...textes,"Producteur témoin (Licence témoin)"]) assert.ok(lu.includes(t),lang+" : "+t+"\n"+lu);
    assert.equal(await fiche.getByRole("button").count(),0,"une analyse ne compose pas de plan");
    assert.ok(await page.getByRole("dialog").evaluate(el=>el.scrollWidth<=el.clientWidth));
    if(process.env.T07_CAPTURES) await page.screenshot({path:process.env.T07_CAPTURES+"/analyse-"+lang+".png"});
  }
  await page.unroute(base+"/geodata/api/catalogue-thematique",poser);
  // Plein et vide sans couverture déclarée : la part inconnue est hachurée, et une seule ligne dit ce qui manque.
  const motifCouverture = "La source ne déclare pas la partie qu’elle couvre : l’absence de bâtiment ne prouve pas un vide.";
  const carre = "M 0 200 L 200 200 200 0 0 0 Z";
  const plein = {...temoin,analyse:"plein/vide",methode:{id:"bati-plein-vide",version:"1"},
    dessin:{forme:"plan-plein-vide/1",largeurM:200,hauteurM:200,zone:carre,plein:"M 20 20 L 80 20 80 80 20 80 Z",inconnu:carre,couverture:"non déclarée"},
    rubriques:[{...temoin.rubriques[0],id:"emprise-batie",valeur:3600.4,unite:"m²",manques:[]},
      ...["part-couverte","surface-vide","cours"].map(id=>({id,etat:"non évalué",valeur:null,unite:null,motif:motifCouverture,manques:[],sources:[]}))]};
  const poserPlein = async route => {
    const response = await route.fetch(), corps = await response.json();
    corps.familles = corps.familles.map(({motif,...f}) => f.famille === "plein/vide" ? {...f,etat:"producteur-raccorde",disponible:true,analyse:plein} : {...f,...(motif !== undefined && {motif})});
    await route.fulfill({response,json:corps});
  };
  await page.route(base+"/geodata/api/catalogue-thematique",poserPlein);
  for (const [lang,recherche,textes,absent] of [["fr","plein/vide",["3 600 m²","Bâti","Couverture non déclarée",motifCouverture,"Cours intérieures"],"Sans bâtiment"],
    ["en","figure",["3,600 m²","Buildings","Coverage not declared","Inner courtyards"],"No building"]]) {
    await monter(lang);
    await panneau.getByRole("searchbox").fill(recherche);
    const fiche = panneau.locator('aside[data-gd-analyse="plein/vide"]:visible');
    await fiche.waitFor();
    const lu = (await fiche.innerText()).replace(/[\u00a0\u202f]/g," ");
    for (const t of textes) assert.ok(lu.includes(t),lang+" : "+t+"\n"+lu);
    assert.ok(!lu.split("\n").includes(absent),"aucun vide annoncé sans couverture");
    assert.equal(lu.split(lang === "en" ? "Not evaluated" : "Non évalué").length-1,1,"une seule ligne non évaluée");
    const parts = await fiche.locator("figure svg").evaluate(s=>["inconnu","plein"].map(p=>getComputedStyle(s.querySelector(`[data-gd-part=${p}]`)).fill));
    assert.match(parts[0],/^url/); assert.equal(parts[1],"rgb(22, 22, 22)");
    await fiche.locator("[data-gd-references-techniques] summary").click();
    await fiche.getByText(lang === "en" ? /3600\.4\sm²/ : /3600,4\sm²/).waitFor();
  }
  await page.unroute(base+"/geodata/api/catalogue-thematique",poserPlein);
  await monter("en");
  await panneau.getByRole("searchbox").fill("overlay");
  const action = panneau.locator("aside:visible button");
  assert(await action.isEnabled());
  await post("zones/"+z.zoneId+"/archiver",{});
  assert.deepEqual(await lire(d),vide);
  await action.click();
  await panneau.getByRole("alert").waitFor();
  assert(await action.isDisabled());
  console.log("T07 : refus après archivage, styles, isolation et empreinte contrôlés.");
} finally { await browser.close(); await serveur.close(); }
