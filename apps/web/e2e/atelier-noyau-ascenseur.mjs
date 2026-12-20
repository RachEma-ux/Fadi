/**
 * Recette Chromium isolée de l’entrée Outils et de l’inspecteur LOD-6 : composant React et réducteur natif,
 * modèle fictif, aucun accès API, aucun P.118. FR/EN à 390 px, commandes et focus.
 * CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/atelier-noyau-ascenseur.mjs
 */
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";

const web = fileURLToPath(new URL("..", import.meta.url));
const temporaire = await mkdtemp(join(web, ".recette-lod6-"));
let vite;
let browser;
try {
  await writeFile(join(temporaire, "index.html"), `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="fixture"></div><script type="module" src="./temoin.tsx"></script>`);
  await writeFile(join(temporaire, "temoin.tsx"), `
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { appliquerLot, CONTRAT_COMMANDES, m, modeleVide, pt } from "@parcours/atelier-model";
import { demarrerLangue } from "../src/lib/i18n/demarrer";
import { EntreeOutilsNoyauAscenseur, NoyauAscenseur } from "../src/modules/atelier/nouveau/panneaux/NoyauAscenseur";
import "../src/modules/atelier/nouveau/atelier-nouveau.css";

const pol = (a,b,c,d) => [pt(a,b),pt(c,b),pt(c,d),pt(a,d)];
const initial = modeleVide();
initial.niveaux = Object.fromEntries([["bas",0],["milieu",3],["haut",6]].map(([id, elevation], ordre) =>
  [id,{ id, nom: "N-" + id, elevation, hauteur: 3, ordre }]));
const objet = (id,classe,niveauId,params) => ({ id, classe, niveauId, definitionId:null, calqueId:null, groupeId:null, phase:null, proprietes:{}, params });
const espace = objet("gaine-a","espace","bas",{ nom:"GAINE-A", code:null, categorie:null, aireDeclaree:null, notes:null, etiquette:null, niveauHautId:"haut", polygones:[{ contour:pol(1,1,5,5), trous:[] }] });
const mur = (id,niveauId,y) => objet(id,"mur",niveauId,{ nom:id, a:pt(1,y), b:pt(5,y), epaisseur:m(.2), hauteur:m(3), niveauHautId:null, alignement:"axe", exterieur:false });
const dalle = (id,niveauId,trous) => objet(id,"dalle",niveauId,{ nom:id, contour:pol(0,0,10,10), trous, epaisseur:m(.25), decalageBase:m(0) });
const objets = [espace, mur("MUR-A","bas",1), mur("MUR-B","milieu",4), mur("MUR-HORS-NIVEAU","haut",4),
  dalle("DALLE-INTER","milieu",[pol(2,2,3,3),pol(7,7,8,8)]), dalle("DALLE-ARRIVEE","haut",[pol(2,2,3,3)])];
initial.objets = Object.fromEntries(objets.map(o=>[o.id,o]));
const originals = JSON.stringify(initial.objets);
let lot = 0;
const recette = { state: initial, writes: 0, originals, inverse: null, erreur: null };
window.__lod6 = recette;
function Temoin() {
  const [etat,setEtat] = useState(initial);
  const [readOnly,setReadOnly] = useState(false);
  const [ouvrir,setOuvrir] = useState(false);
  recette.lecture = () => setReadOnly(true);
  recette.deplacerTrou = () => {
    const d = etat.objets["DALLE-INTER"];
    setEtat({ ...etat, objets: { ...etat.objets, [d.id]: { ...d, params: { ...d.params, trous: [pol(3,3,4,4),d.params.trous[1]] } } } });
  };
  recette.annuler = () => {
    const r = appliquerLot(etat, { requestId: "inverse-" + ++lot, baseRevision: lot, contract: CONTRAT_COMMANDES, label:"annuler", commands:[recette.inverse] });
    recette.state = r.etat;
    setEtat(r.etat);
  };
  return <><div role="toolbar" aria-label="Outils">
    <EntreeOutilsNoyauAscenseur readOnly={readOnly} onOuvrir={() => setOuvrir(true)} />
  </div><aside style={{ maxWidth:"min(100%, 340px)" }}>
    <NoyauAscenseur etat={etat} readOnly={readOnly} demandeOutils={ouvrir ? () => setOuvrir(false) : undefined} onCommandes={(commands,label)=>{
    try {
      const result = appliquerLot(etat,{requestId:"instance-" + ++lot, baseRevision:lot, contract:CONTRAT_COMMANDES,label,commands});
      recette.state = result.etat;
      recette.inverse = result.inverse;
      recette.writes++;
      setEtat(result.etat);
    } catch (e) {
      recette.erreur = String(e);
    }
  }} /></aside></>;
}
await demarrerLangue();
createRoot(document.getElementById("fixture")!).render(<Temoin />);
`);
  vite = await createServer({
    root: web, configFile: false, server: { host: "127.0.0.1", port: 0 },
    optimizeDeps: { noDiscovery: true, include: ["react", "react-dom/client", "react/jsx-dev-runtime"] },
  });
  await vite.listen();
  const base = vite.resolvedUrls.local[0];
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  for (const langue of ["fr", "en"]) {
    const fr = langue === "fr";
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
    await page.goto(new URL(`${basename(temporaire)}/index.html`, base).toString());
    const panneau = page.getByRole("region", { name: fr ? "Noyau d’ascenseur" : "Lift core" });
    const debut = panneau.getByRole("button", { name: fr ? "Définir un noyau d’ascenseur" : "Define a lift core" });
    await debut.waitFor();
    const outil = page.getByRole("toolbar", {name: fr ? "Outils" : "Tools"}).getByRole("button", { name: fr ? "Ouvrir le noyau d’ascenseur" : "Open lift core" });
    await outil.waitFor();
    assert.equal(await outil.locator('svg[data-tabler-icon="elevator"]').count(), 1);
    assert.equal(await outil.getAttribute("data-raccourci"), null);
    await outil.press("Enter");
    assert.equal(await page.evaluate(() => window.__lod6.writes), 0, "ouvrir depuis Outils ne crée rien");
    const gaine = panneau.getByRole("combobox", { name: fr ? "Gaine d’ascenseur" : "Lift shaft" });
    await gaine.waitFor();
    assert.equal(await gaine.evaluate(el=>el===document.activeElement),true,"focus sur le premier champ");
    await gaine.press("Escape");
    await debut.click();
    await gaine.waitFor();
    const valider = panneau.getByRole("button", { name: fr ? "Confirmer les liens" : "Confirm links" });
    assert.equal(await valider.isDisabled(),true);
    await gaine.selectOption("gaine-a");
    await panneau.getByRole("checkbox",{name:/MUR-A/}).check();
    assert.equal(await panneau.getByRole("checkbox",{name:/MUR-HORS-NIVEAU/}).count(), 0);
    assert.equal(await panneau.getByText(/DALLE-ARRIVEE/).count(), 0);
    const tr = panneau.getByRole("checkbox", { name: fr ? "Trémie 1" : "Slab opening 1" });
    assert.equal(await panneau.getByRole("checkbox", { name: fr ? "Trémie 2" : "Slab opening 2" }).count(),0,"le trou hors gaine n’est pas proposé");
    assert.equal(await valider.isDisabled(),true,"pas de confirmation sans trémie");
    await tr.check();
    await valider.click();
    const editer = panneau.getByRole("button",{name:fr ? "Modifier les liens" : "Edit links"});
    await editer.waitFor();
    assert.equal(await editer.evaluate(el=>el===document.activeElement),true);
    assert.equal(await page.evaluate(() => window.__lod6.writes),1);
    assert.equal(await page.evaluate(() => {
      const {state,originals} = window.__lod6;
      const metier = Object.fromEntries(Object.entries(state.objets).filter(([,o])=>o.classe!=="noyau:ascenseur"));
      return JSON.stringify(metier) === originals;
    }),true,"aucune mutation des objets sources");
    await editer.click();
    assert.equal(await gaine.inputValue(),"gaine-a");
    await panneau.getByRole("checkbox", {name:/MUR-B/}).check();
    await valider.click();
    await editer.waitFor();
    assert.equal(await page.evaluate(() => window.__lod6.writes),2);
    assert.equal(await page.evaluate(() => Object.values(window.__lod6.state.objets).find(o=>o.classe==="noyau:ascenseur")?.params.murIds.length),2);
    await editer.click();
    await gaine.press("Escape");
    await editer.waitFor();
    const retirer = panneau.getByRole("button",{name:fr ? "Retirer le noyau" : "Remove lift core"});
    await retirer.click();
    await gaine.waitFor();
    assert.equal(await gaine.evaluate(el=>el===document.activeElement),true);
    assert.equal(await page.evaluate(() => JSON.stringify(window.__lod6.state.objets) === window.__lod6.originals),true);
    await page.evaluate(() => window.__lod6.annuler());
    const consulter = panneau.getByRole("combobox",{name:fr ? "Noyaux existants" : "Existing lift cores"});
    await consulter.selectOption({ index: 1 });
    await editer.waitFor();
    await page.evaluate(() => window.__lod6.deplacerTrou());
    await panneau.getByText(fr ? "Liens non évalués. Aucun rattachement automatique." : "Links not assessed. Nothing is linked automatically.").waitFor();
    await page.evaluate(() => window.__lod6.lecture());
    await editer.waitFor({state:"hidden"});
    assert.equal(await outil.isDisabled(), true, "Outils ne lance pas une écriture en lecture seule");
    assert.equal(await retirer.count(),0,"aucune écriture en lecture seule");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= 390),true,"aucun débordement horizontal");
    assert.equal(await page.evaluate(() => window.__lod6.erreur),null);
    assert.deepEqual(erreurs,[]);
    console.log(`LOD-6 ${langue} · 390 px : Outils et inspecteur, choix filtré, confirmation, édition, focus, retrait, annulation, lien périmé et lecture seule OK`);
    await context.close();
  }
} finally {
  await browser?.close();
  await vite?.close();
  await rm(temporaire,{recursive:true,force:true});
}
