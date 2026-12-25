import { readFileSync } from "node:fs";
// Recette autonome, sans compte ni réseau. La vraie Planche est montée dans une page éphémère.
// CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/planche-c3-site.mjs
import { build } from "esbuild";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";

const OUT = process.env.OUT ?? "/tmp/planche-c3-programme";
mkdirSync(OUT, { recursive: true });

const { outputFiles } = await build({
  absWorkingDir: fileURLToPath(new URL("../", import.meta.url)),
  stdin: { resolveDir: fileURLToPath(new URL("../src/", import.meta.url)), loader: "tsx", contents: `
    import { createRoot } from "react-dom/client";
    import SandboxPlanche from "./modules/sandbox/SandboxPlanche";
    import "./style.css";
    import "./modules/sandbox/sandbox.css";
    import { LANGUE } from "./lib/i18n";
    import { Traducteur } from "./lib/i18n/traduire";
    import { demarrerTraductionDom } from "./lib/i18n/dom";
    import en from "./lib/i18n/en.json";
    if (LANGUE === "en") demarrerTraductionDom(new Traducteur(en));
    import { useState } from "react";
    import { ajouterFaceContour, ajouterNiveau, ajouterRectangle, boiteOccurrence, creerLocal, deplacer, grouper, modeleVide,
      modifierAnnotations, modifierDefinition, modifierFauxPlafond, modifierSolFini, pousserTirer, rattacherOccurrencesNiveau, v3 } from "@parcours/sandbox-planche-model";
    import { ProgrammeC3 } from "./modules/sandbox/planche/planche-c3-programme";
    // Cinq locaux d'essai : poutre, gaine, table sans classe, rampant et local sans rien au-dessus.
    window.maisonHauteurs = (fluides) => {
      const ok = r => { if (!r.ok) throw new Error(JSON.stringify(r)); return r; };
      const rdc = ok(ajouterNiveau(modeleVide(), { nom:"RDC", altitude:0, hauteur:2.85 }));
      const r1 = ok(ajouterNiveau(rdc.modele, { nom:"R+1", altitude:2.85, hauteur:2.85 }));
      let m = ok(modifierSolFini(r1.modele, rdc.id, 0)).modele;
      const neuves = (a,b) => Object.keys(b.racine.faces).filter(f => !a.racine.faces[f]);
      const grouperNeuves = (avant, apres, nom, classe) => {
        const g = grouper(apres, neuves(avant,apres));
        m = modifierDefinition(g.modele, g.modele.racine.occurrences[g.occurrence].definition, { nom, ...(classe ? { classeIfc:{ classe } } : {}) }).modele;
        return g.occurrence;
      };
      const boite = (nom, x, y, z, l, p, h, classe) => {
        const r = ajouterRectangle(m, v3(x,y,50), v3(l,0,0), v3(0,p,0)).modele;
        const id = grouperNeuves(m, pousserTirer(r, neuves(m,r)[0], h).modele, nom, classe);
        m = deplacer(m, [id], v3(0,0,z-boiteOccurrence(m,id).min.z)).modele;
        return id;
      };
      for (const [numero,nom,x,l] of [["101","Séjour",0,5],["102","Cuisine",5.2,3],["103","Bureau",8.4,3],["104","Chambre",11.6,4],["105","Local technique",15.8,2]]) {
        const r = ajouterRectangle(m, v3(x,0,0), v3(l,0,0), v3(0,4,0)).modele;
        const c = ok(creerLocal(r, neuves(m,r)[0], { numero, nom }));
        m = ok(modifierFauxPlafond(c.modele, c.id, 0)).modele;
      }
      const dalle = boite("Dalle R+1", -0.2, -0.2, 2.6, 11.7, 4.4, 0.25, "IfcSlab");
      m = rattacherOccurrencesNiveau(m, [dalle], r1.id).modele;
      boite("Poutre P1", 0, 3.2, 2.3, 5, 0.3, 0.3, "IfcBeam");
      boite("Tuyau T1", 2, 3, 0, 0.1, 0.7, 0.1, "IfcPipeSegment");
      boite("Gaine VMC", 5.2, 1, 2.12, 3, 0.4, 0.3, "IfcDuctSegment");
      const plateau = boite("Plateau", 9, 1, 0.72, 1.6, 0.8, 0.03);
      const pied = boite("Pied", 9.7, 1.3, 0, 0.2, 0.2, 0.72);
      const table = grouper(m, [plateau, pied]);
      m = modifierDefinition(table.modele, table.modele.racine.occurrences[table.occurrence].definition, { nom:"Table" }).modele;
      grouperNeuves(m, ajouterFaceContour(m, [v3(11.6,0,1.4),v3(15.6,0,3),v3(15.6,4,3),v3(11.6,4,1.4)], v3(-1.6,0,4)).modele, "Toit", "IfcRoof");
      // Une gaine de fluides sous la poutre du séjour ; un tuyau sans altitude au-dessus de la cuisine.
      if (fluides) m = modifierAnnotations(m, a => {
        const port = (id,x,y) => ({ id, x, y, section:null });
        const bout = port => ({ equipement:"e1", port });
        a.fluides = { reseaux:[{ id:"r1", nom:"Soufflage", nature:"air", couleur:"#336699", ecoulement:false }], piquages:[],
          equipements:[{ id:"e1", origine:{ genre:"equipement", element:"essai", version:1, source:"Essai" }, ports:[port("a",0.5,1),port("b",4.5,1),port("c",5.5,3),port("d",8,3)] }],
          conduits:[
            { id:"c1", numero:3, reseau:"r1", depart:bout("a"), arrivee:bout("b"), coins:[], section:{ forme:"gaine", largeur:400, hauteur:200 }, altitude:2.2, pente:0 },
            { id:"c2", balise:"EU-1", reseau:"r1", depart:bout("c"), arrivee:bout("d"), coins:[], section:{ forme:"tuyau", diametre:100 }, altitude:null, pente:0 }] };
      }).modele;
      return JSON.stringify(m);
    };
    function Essai() {
      const [m,set] = useState(()=>{
        const sol = ajouterRectangle(modeleVide(), v3(0,0,0), v3(5,0,0), v3(0,4,0)).modele;
        return creerLocal(sol,Object.keys(sol.racine.faces)[0],{numero:"1",nom:"Essai",hauteur:3}).modele;
      });
      const [commande,ouvrir] = useState("hauteurs-libres");
      return <ProgrammeC3 commande={commande} ouvrir={ouvrir} modele={m} lecture={false} appliquer={set}/>;
    }
    createRoot(document.querySelector("#root")).render(location.pathname==="/" ? <SandboxPlanche/> : <Essai/>);
  ` },
  external: ["node:module"],
  plugins: [{name:"assets", setup(b) { b.onLoad({filter:/.*/}, args => args.suffix === "?url" ? { contents:readFileSync(args.path), loader:"file" } : undefined); }}],
  jsx: "automatic", outfile: "recette.js", format: "esm", bundle: true, write: false,
  define: { "process.env.NODE_ENV": '"production"' },
});
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args:["--enable-unsafe-swiftshader"] });
try {
  for (const [width, langue] of [[1280,"fr"], [390,"en"], ...(process.env.QUATRE_VUES ? [[1280,"en"], [390,"fr"]] : [])]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, deviceScaleFactor: 2 });
    const erreurs = [];
    page.on("pageerror", e => { console.error(e.message); erreurs.push(e.message); });
    await page.addInitScript(l => localStorage.setItem("fadi.langue",l),langue);
    page.setDefaultTimeout(45000);
    await page.route("**/*", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/" || path === "/essai") return route.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>*{box-sizing:border-box}body{margin:0;font:14px Arial}</style><link rel="stylesheet" href="/recette.css"><div id="root"></div><script type="module" src="/recette.js"></script>'});
      const fichier = outputFiles.find(f=>f.path.endsWith(path));
      if (fichier) return route.fulfill({body:fichier.text,contentType:path.endsWith(".css")?"text/css":"application/javascript"});
      return route.fulfill({status:404,body:"{}"});
    });
    await page.goto("http://localhost/");
    await page.waitForFunction(()=>!!window.fadiPlanche);
    const panneau = page.locator(".c3-programme");
    const deplier = nom=>panneau.locator(`[data-section-pliable='${nom}']:not([open]) > summary`).click();
    for (const [lettre,index] of [["W",0],["B",1]]) {
      await page.locator("[data-planche-vue]").focus();
      for (const touche of ["Control+Shift+Space","Shift+B","Shift+"+lettre]) await page.keyboard.press(touche);
      await panneau.waitFor();
      assert.equal(await panneau.locator("nav button").nth(index).getAttribute("aria-pressed"),"true");
      assert.ok(await panneau.locator("[data-c3-enregistrer]").isDisabled());
    }
    // La vraie Planche, avec un dessin importé : hauteur la plus basse, obstacle, lieu dans la vue, relevé CSV.
    const importer = async (fluides) => {
      const enregistreA = new Date().toISOString();
      const modele = JSON.stringify({ format:"sandbox-planche-brouillon/1", enregistreA, modele:JSON.parse(await page.evaluate(f=>window.maisonHauteurs(f),fluides)) });
      await page.locator("[data-planche-vue]").focus();
      await page.keyboard.press("Alt+F1");
      const [choix] = await Promise.all([page.waitForEvent("filechooser"),page.locator("[data-planche-natif-importer]").click()]);
      await choix.setFiles({ name:"hauteurs.planche", mimeType:"application/json", buffer:Buffer.from(JSON.stringify({ format:"fadi-planche/1", nom:"Hauteurs",
        exporteLe:enregistreA, empreinte:createHash("sha256").update(modele).digest("hex"), modele })) });
      await page.waitForFunction(f=>{
        const a = window.fadiPlanche.modele().annotations;
        return Object.keys(a?.locaux ?? {}).length===5 && !!a.fluides===f;
      },fluides);
      await page.locator("[data-planche-panneau='natif-image'] .canevas-fermer").first().evaluate(b=>b.click());
      await page.locator("[data-planche-vue]").focus();
      for (const touche of ["Control+Shift+Space","Shift+B","Shift+W"]) await page.keyboard.press(touche);
    };
    await importer(false);
    const ligne = n=>panneau.locator(`[data-c3-hauteur-local='${n}']`);
    // Les deux sections sont pliées au départ, avec leur résumé.
    const resume = nom=>panneau.locator(`[data-section-pliable='${nom}'] > summary`);
    await resume("hauteurs-releve").waitFor();
    // Les hauteurs sont calculées local par local : le relevé le dit, puis donne son résumé.
    await page.waitForFunction(()=>!/calcul/i.test(document.querySelector("[data-section-pliable='hauteurs-releve'] > summary").innerText));
    assert.equal(await panneau.locator("[data-section-pliable][open]").count(),0);
    assert.match(await resume("hauteurs-releve").innerText(),langue==="fr"?/5 locaux, le plus bas 1[,.]40 m, 2 non évalués/:/5 rooms, lowest 1[,.]40 m, 2 not evaluated/);
    assert.match(await resume("hauteurs-controle").innerText(),langue==="fr"?/aucun critère saisi/:/no criterion entered/);
    assert.ok(await resume("hauteurs-releve").locator(".planche-section-resume").evaluate(e=>e.scrollWidth<=e.clientWidth),"résumé coupé");
    await page.screenshot({ path:`${OUT}/plie-${width}-${langue}.png` });
    await deplier("hauteurs-releve");
    await deplier("hauteurs-controle");
    await ligne("105").waitFor();
    const lu = async n=>(await ligne(n).innerText()).replace(/\s+/g," ");
    // Un tuyau au sol passe sous la poutre : la hauteur se lit entre les deux, il est nommé. Le réglage change la lecture.
    const surTuyau = langue==="fr"?/2[,.]20 m Tuyau T1 · au sol, hauteur lue au-dessus/:/2[,.]20 m Pipe · Tuyau T1 · on the floor, height read above it/;
    assert.match(await lu("101"),surTuyau);
    const reglage = panneau.locator("[data-c3-obstacle-bas]"), origine = panneau.locator("[data-c3-obstacle-bas-origine]");
    assert.equal(await reglage.inputValue(),langue==="fr"?"0,50":"0.50");
    assert.match(await origine.innerText(),langue==="fr"?/Valeur de départ 0,50 m, choix de Fadi à confirmer/:/Starting value 0[.]50 m, Fadi’s choice to be confirmed/);
    const regler = async (texte,attendu)=>{ await reglage.fill(texte); await reglage.press("Enter"); await panneau.locator(`[data-c3-obstacle-bas-origine='${attendu}']`).waitFor(); await page.waitForFunction(()=>!/calcul/i.test(document.querySelector("[data-section-pliable='hauteurs-releve'] > summary").innerText)); };
    await reglage.fill("9"); await reglage.press("Enter");
    assert.match(await panneau.getByRole("alert").innerText(),langue==="fr"?/de 0 à 2,00 m/:/from 0 to 2[.]00 m/);
    await regler("0,05","projet");
    assert.match(await lu("101"),langue==="fr"?/Non évalué : objet plein posé au sol, plus haut qu’un obstacle bas · Tuyau T1/:/Not evaluated: solid object standing on the floor, higher than a low obstacle · Tuyau T1/);
    await regler("","fadi");
    assert.match(await lu("101"),surTuyau);
    await reglage.evaluate(e=>e.scrollIntoView({block:"center"}));
    await page.screenshot({ path:`${OUT}/obstacle-bas-${width}-${langue}.png` });
    assert.match(await lu("102"),langue==="fr"?/2[,.]12 m Gaine VMC/:/2[,.]12 m Duct · Gaine VMC/);
    assert.match(await lu("103"),langue==="fr"?/Non évalué : objet posé au sol sans classe · Table/:/Not evaluated: unclassified object standing on the floor · Table/);
    assert.match(await lu("104"),langue==="fr"?/1[,.]40 m Rampant · Toit/:/1[,.]40 m Sloping roof · Toit/);
    assert.match(await lu("105"),langue==="fr"?/Non évalué : aucune dalle rattachée/:/Not evaluated: no slab attached/);
    await ligne("102").locator("button").click();
    await panneau.locator("section select").nth(2).selectOption("minimum");
    await panneau.locator("[data-section-pliable='hauteurs-controle'] input").nth(0).fill("2,2");
    await panneau.locator("[data-section-pliable='hauteurs-controle'] input").nth(1).fill("Texte d’essai, art. 4");
    await panneau.locator("[data-c3-enregistrer]").click();
    await panneau.locator("[data-c3-marge]").waitFor();
    assert.match(await panneau.locator("[data-c3-marge]").innerText(),langue==="fr"?/Marge −0,08 m · 1,20 m² sous 2,20 m/:/Margin −0[.]08 m · 1[.]20 m² under 2[.]20 m/);
    // L'intitulé donné par Fadi se traduit ; la mesure et le seuil portent leur unité.
    assert.match(await panneau.locator("section article").innerText(),langue==="fr"
      ? /102 · Hauteur libre \(m\)\s+2,12 m · au moins 2,20 m · Critère non satisfait/ : /102 · Clear height \(m\)\s+2[.]12 m · at least 2[.]20 m · Criterion not met/);
    const capture = async nom=>{
      await panneau.locator("[data-c3-hauteurs]").evaluate(e=>e.scrollIntoView({block:"start"}));
      await page.screenshot({ path:`${OUT}/${nom}-${width}-${langue}.png` });
    };
    const marque = page.locator("[data-planche-marque-hauteur]");
    assert.match(await resume("hauteurs-controle").innerText(),langue==="fr"?/102 · au moins 2[,.]20 m · Critère non satisfait/:/102 · at least 2[,.]20 m · Criterion not met/);
    await capture("hauteurs");
    const controle = panneau.locator("[data-section-pliable='hauteurs-controle']");
    assert.deepEqual(await controle.locator("h4").allInnerTexts(),langue==="fr"?["Critères enregistrés","Ajouter un critère"]:["Saved criteria","Add a criterion"]);
    assert.match(await controle.locator("div:has(> span)").last().innerText(),langue==="fr"?/critère à compléter/:/criterion to complete/);
    await panneau.locator("[data-section-pliable='hauteurs-controle']").evaluate(e=>e.scrollIntoView({block:"start"}));
    await page.screenshot({ path:`${OUT}/controle-${width}-${langue}.png` });
    const [csv] = await Promise.all([page.waitForEvent("download"),panneau.locator("[data-c3-hauteurs-csv]").click()]);
    const texte = readFileSync(await csv.path(),"utf8");
    assert.match(texte,/102;Cuisine;RDC;2,12;/);
    assert.match(texte,/;2,2;-0,08;1,2;/);
    await ligne("103").locator("button").click();
    assert.match(await marque.innerText(),langue==="fr"?/À vérifier/:/To check/);
    await capture("a-verifier");
    await ligne("102").locator("button").click();
    await panneau.locator("[data-c3-hauteur-aller]").click();
    assert.match(await marque.innerText(),langue==="fr"?/2[,.]12 m · gaine/:/2[,.]12 m · duct/);
    // La marque se voit : ni sous le panneau, ni hors de la vue. Au téléphone le panneau s'est fermé.
    if (width<600) await panneau.waitFor({state:"detached"});
    await page.waitForFunction(()=>{
      const r = document.querySelector("[data-planche-marque-hauteur]").getBoundingClientRect();
      const p = document.querySelector(".c3-programme")?.getBoundingClientRect();
      const v = document.querySelector("[data-planche-vue]").getBoundingClientRect();
      return r.width>0 && r.left>=v.left && r.right<=v.right && r.top>=v.top && r.bottom<=v.bottom && (!p || r.right<=p.left || r.left>=p.right || r.top>=p.bottom);
    });
    await page.screenshot({ path:`${OUT}/point-${width}-${langue}.png` });
    // Conduits de fluides : lus à leur section et à leur altitude saisies ; incomplets, la hauteur n'est pas donnée.
    await importer(true);
    if (!await panneau.locator("[data-section-pliable='hauteurs-releve'][open]").count()) await deplier("hauteurs-releve");
    assert.match(await lu("101"),langue==="fr"?/2[,.]10 m Gaine 3/:/2[,.]10 m Duct 3/);
    assert.match(await lu("102"),langue==="fr"?/Non évalué : conduit de fluide sans section, altitude ou pente · EU-1/:/Not evaluated: fluid pipe or duct without section, altitude or slope · EU-1/);
    await ligne("101").locator("button").click();
    await capture("fluides");
    await page.goto("http://localhost/essai");
    const section = panneau.locator("section");
    await deplier("hauteurs-controle");
    const choisir = (i,valeur)=>section.locator("select").nth(i).selectOption(valeur);
    const saisir = (i,valeur)=>section.locator("input:not([data-c3-obstacle-bas])").nth(i).fill(valeur);
    const bouton = section.locator("[data-c3-enregistrer]");
    await choisir(0,{index:1});
    await choisir(1,"hauteur");
    await choisir(2,"minimum");
    await saisir(0,"2,8");
    assert.ok(await bouton.isDisabled());
    await saisir(1,"Essai p. 1");
    await bouton.click();
    await section.locator("article").waitFor();
    assert.match(await section.locator("article").innerText(),langue==="fr"?/3,00 m · au moins 2,80 m/:/3[.]00 m · at least 2[.]80 m/);
    await panneau.locator("nav button").nth(1).click();
    await choisir(0,{index:1});
    await saisir(0,"Essai");
    await choisir(1,"volume");
    await choisir(2,"maximum");
    await saisir(1,"0");
    await saisir(2,"Fiche 1");
    await bouton.click();
    await section.locator("article").waitFor();
    assert.match(await section.locator("article").innerText(),langue==="fr"?/Volume · 60,00 m³ · au plus 0,00 m³/:/Volume · 60[.]00 m³ · at most 0[.]00 m³/);
    await section.locator("article button").click();
    assert.equal(await section.locator("article").count(),0);
    await panneau.locator("nav button").first().click();
    await deplier("hauteurs-controle");
    assert.equal(await section.locator("article").count(),1);
    assert.deepEqual(erreurs,[]);
    console.log(width,langue,"OK");
    await page.close();
  }
} finally { await browser.close(); }
