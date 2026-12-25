// Vrai codec BCF et vrai modèle. Le projet accessible et la feuille sont des témoins locaux.
import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
import {chromium} from "playwright";
import {crc32,deflateRawSync} from "node:zlib";

/** Archive écrite octet par octet : un fichier piégé peut mentir sur ses tailles, ses noms ou son contenu. */
function archive(entrees){
  const locaux=[],index=[];
  let pos=0;
  for(const {nom,donnees,annonce} of entrees){
    const n=Buffer.from(nom),brut=Buffer.from(donnees),corps=deflateRawSync(brut);
    const commun=Buffer.alloc(26);
    commun.writeUInt16LE(20,0);commun.writeUInt16LE(0x800,2);commun.writeUInt16LE(8,4);commun.writeUInt32LE(crc32(brut),10);
    commun.writeUInt32LE(corps.length,14);commun.writeUInt32LE(annonce??brut.length,18);commun.writeUInt16LE(n.length,22);
    const local=Buffer.concat([Buffer.from("PK\x03\x04","latin1"),commun,n,corps]);
    const suite=Buffer.alloc(14);suite.writeUInt32LE(pos,10);
    index.push(Buffer.concat([Buffer.from("PK\x01\x02","latin1"),Buffer.from([20,0]),commun,suite,n]));
    locaux.push(local);pos+=local.length;
  }
  const table=Buffer.concat(index),fin=Buffer.alloc(18);
  fin.writeUInt16LE(entrees.length,4);fin.writeUInt16LE(entrees.length,6);fin.writeUInt32LE(table.length,8);fin.writeUInt32LE(pos,12);
  return Buffer.concat([...locaux,table,Buffer.from("PK\x05\x06","latin1"),fin]);
}

const {outputFiles}=await build({
  stdin:{resolveDir:fileURLToPath(new URL("../src/",import.meta.url)),loader:"tsx",contents:`
    import {createRoot} from "react-dom/client";
    import {useState} from "react";
    import {LANGUE} from "./lib/i18n";
    import {Traducteur} from "./lib/i18n/traduire";
    import {demarrerTraductionDom} from "./lib/i18n/dom";
    import en from "./lib/i18n/en.json";
    import {echangeBcf} from "./lib/bcf-planche";
    import {RemarquesBcfC5} from "./modules/sandbox/planche/planche-c3-c5-bcf";
    import {BcfC5} from "./modules/sandbox/planche-c3-c5-bcf-hote";
    import {ecrireZip,lireZip,ajouterRectangle,creerFeuille,ajouterFenetre,modeleVide,v3,modifierAnnotations,
      chantierRevueC5,grouperVide,recevoirBcfC5,revisionBcfC5,empreintePlanche} from "@parcours/sandbox-planche-model";
    if(LANGUE==="en")demarrerTraductionDom(new Traducteur(en));
    const sol=ajouterRectangle(modeleVide(),v3(0,0,0),v3(5,0,0),v3(0,4,0)).modele;
    const groupe=grouperVide(sol);
    const m=structuredClone(groupe.modele);
    m.racine.occurrences[groupe.occurrence].ifc={classe:"IfcWall",globalId:"0abcdefghij12345678901"};
    const scene=modifierAnnotations(m,a=>{
      a.scenes.s1={id:"s1",nom:"Vue de coordination",position:v3(0,3,0),cible:v3(0,0,0),champDeVision:50,projection:"perspective"};
    });
    const f=creerFeuille(scene.modele,{numero:"D8",nom:"PRIVE"});
    const w=ajouterFenetre(f.modele,f.id,{scene:"s1",coupe:"aucune",echelle:100,x:40,y:30});
    const base=chantierRevueC5(w.modele,f.id,{type:"remarque",fenetre:w.id,sommet:Object.keys(m.racine.sommets)[0],texte:"Angle & mur"}).modele;
    const adresse={projet:"projet",planche:"p1",revision:revisionBcfC5(base)};
    const historique=[base];
    window.etat=()=>[historique.length,empreintePlanche(historique.at(-1))];
    function Banc(){
      const [courant,poser]=useState(base);
      window.annuler=()=>{historique.pop();poser(historique.at(-1));};
      return <BcfC5.Provider value={async()=>echangeBcf}><RemarquesBcfC5 demande={1} modele={courant} planche="p1"
        telecharger={async b=>{
          const zip=new Uint8Array(await b.arrayBuffer());
          const fichiers=lireZip(zip);
          const info=fichiers.find(f=>f.nom==="fadi/bcf-revisions.json");
          const json=JSON.parse(new TextDecoder().decode(info.donnees));
          const refus=[];
          for(const cle of ["revision","planche","projet"]){
            const copie=structuredClone(json);
            delete copie.liens[0].source[cle];
            const brut=ecrireZip(fichiers.map(f=>f===info?{nom:f.nom,donnees:new TextEncoder().encode(JSON.stringify(copie))}:f),new Date());
            try{await echangeBcf.lire(adresse,new Blob([brut]));refus.push(false);}catch{refus.push(true);}
          }
          try{await echangeBcf.lire({...adresse,revision:"autre"},b);refus.push(false);}catch{refus.push(true);}
          for(const changer of [
            fs=>fs.concat([info]),
            fs=>fs.map(x=>x.nom.endsWith("markup.bcf")?{...x,donnees:new TextEncoder().encode("<Markup>")}:x),
            fs=>fs.map(x=>x.nom.endsWith(".bcfv")?{...x,donnees:new TextEncoder().encode(new TextDecoder().decode(x.donnees).replace("0abcdefghij12345678901","invalide"))}:x),
          ]){
            const brut=ecrireZip(changer(fichiers),new Date());
            try{await echangeBcf.lire(adresse,new Blob([brut]));refus.push(false);}catch{refus.push(true);}
          }
          window.sortie={zip:[...zip],refus,source:json.liens[0].source,
            fichiers:fichiers.map(f=>[f.nom,new TextDecoder().decode(f.donnees)])};
          window.lireBcf=async octets=>{
            const debut=performance.now();
            let etat="lu";
            try{await echangeBcf.lire(adresse,new Blob([new Uint8Array(octets)]));}catch{etat="refus";}
            return [etat,Math.round(performance.now()-debut)];
          };
        }}
        appliquer={s=>{
          const r=recevoirBcfC5(courant,s);
          if(r.etat!=="pret")return false;
          historique.push(r.modele);poser(r.modele);return true;
        }}/></BcfC5.Provider>;
    }
    createRoot(document.querySelector("main")).render(<Banc/>);
  `},jsx:"automatic",bundle:true,write:false,outfile:"test.js",format:"esm",external:["node:module"],define:{"process.env.NODE_ENV":'"production"'},
});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try{
  for(const [width,langue] of [[1280,"fr"],[390,"en"]]){
    const page=await browser.newPage({viewport:{width,height:844}});
    const erreurs=[],demandes=[];
    page.on("request",r=>demandes.push(r.url()));
    page.on("pageerror",e=>{erreurs.push(e.message);console.error(e.message);});
    await page.addInitScript(l=>localStorage.setItem("fadi.langue",l),langue);
    await page.route("**/*",route=>{
      const path=new URL(route.request().url()).pathname;
      if(path==="/")return route.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/test.css"><main></main><script type="module" src="/test.js"></script>'});
      if(path==="/test.js")return route.fulfill({contentType:"application/javascript",body:outputFiles.find(f=>f.path.endsWith(".js")).text});
      if(path==="/test.css")return route.fulfill({contentType:"text/css",body:outputFiles.find(f=>f.path.endsWith(".css")).text});
      if(path==="/projects")return route.fulfill({json:[{id:"projet",code:"A",name:"Essai",role:"proprietaire"}]});
      return route.fulfill({status:404,json:{}});
    });
    await page.goto("http://localhost/");
    const panel=page.locator("[data-c5-bcf]"),select=panel.locator("select");
    const bouton=(fr,en)=>panel.getByRole("button",{name:langue==="fr"?fr:en,exact:true});
    const cache=/IfcWall|0abcdefghij|[a-f0-9]{64}|D8|\bf\d+\//;
    const exporter=bouton("Exporter en BCF","Export as BCF");
    await select.first().selectOption("projet");
    assert(await exporter.isDisabled());
    const avant=await page.evaluate(()=>window.etat());
    await select.nth(1).selectOption({index:1});
    await select.nth(2).selectOption({index:0});
    assert.equal(await panel.locator("input[type=file]").isVisible(),false,"le bouton natif du navigateur reste caché");
    await panel.locator("input:not([type=file])").first().fill("Essai");
    await panel.locator("input:not([type=file])").last().fill("Coordination <A>");
    assert.match((await select.nth(1).locator("option").nth(1).innerText()).trim(),/^Angle & mur · Vue de coordination$/);
    assert.match((await select.nth(2).locator("option").first().innerText()).trim(),langue==="fr"?/groupe/i:/group/i);
    assert.doesNotMatch(await panel.innerText(),cache,"Aucun identifiant hors des références techniques");
    const commentaire=panel.locator("input:not([type=file])").last();
    await commentaire.fill("X = 111111,11 Y = 222222,22");
    await exporter.click();
    await panel.getByText(langue==="fr"?"Un texte ou la vue porte une position":"A text or the view carries a position").waitFor();
    assert.equal(await page.evaluate(()=>window.sortie),undefined,"Un texte qui porte des coordonnées ne part pas dans le fichier");
    await commentaire.fill("Coordination <A>");
    await exporter.click();
    await page.waitForFunction(()=>!!window.sortie);
    const sortie=await page.evaluate(()=>window.sortie);
    assert.deepEqual(sortie.refus,Array(7).fill(true));
    assert.deepEqual(sortie.source,{flux:"planche",projet:"projet",planche:"p1",revision:avant[1]});
    // Vrais fichiers piégés, donnés au vrai lecteur du navigateur. Le premier, sain, prouve que l'archive est bien écrite.
    const sains=sortie.fichiers.map(([nom,donnees])=>({nom,donnees}));
    const changer=(fin,f)=>sains.map(x=>x.nom.endsWith(fin)?{...x,...f(x)}:x);
    const balisage=f=>changer("markup.bcf",x=>({donnees:f(x.donnees)}));
    const vide=Buffer.alloc(64*1024*1024),entites='<!DOCTYPE Markup [<!ENTITY x SYSTEM "http://localhost/fuite">]>';
    const rires='<!DOCTYPE Markup [<!ENTITY a "'+"ha".repeat(50)+'">'+[..."bcdefgh"].map((n,i)=>`<!ENTITY ${n} "${`&${"abcdefg"[i]};`.repeat(10)}">`).join("")+"]>";
    const apresEntete=(x,t)=>x.replace("?>","?>"+t);
    const cas={
      sain:sains,
      "bombe annoncée":changer("project.bcfp",()=>({donnees:vide})),
      "bombe qui ment sur sa taille":changer("project.bcfp",()=>({donnees:vide,annonce:300})),
      "chemin remontant":changer("markup.bcf",x=>({nom:"../"+x.nom})),
      "chemin absolu":changer("markup.bcf",x=>({nom:"/"+x.nom})),
      "chemin Windows":changer("markup.bcf",x=>({nom:x.nom.replace("/","\\")})),
      "entité externe":balisage(x=>apresEntete(x,entites).replace("Coordination","&x;")),
      "entités en cascade":balisage(x=>apresEntete(x,rires).replace("Coordination","&h;")),
      "feuille de style externe":balisage(x=>apresEntete(x,'<?xml-stylesheet href="http://localhost/fuite"?>')),
      "texte démesuré":balisage(x=>x.replace("Coordination","A".repeat(10001))),
      "imbrication profonde":balisage(x=>x.replace("</Markup>","<a>".repeat(200000)+"</a>".repeat(200000)+"</Markup>")),
      "commentaires sans fin":balisage(x=>x.replace(/<Comment Guid[\s\S]*?<\/Comment>(?=<(?:Comment Guid|Viewpoints))/,c=>c.repeat(501))),
    };
    for(const [nom,entrees] of Object.entries(cas)){
      const [etat,duree]=await page.evaluate(o=>window.lireBcf(o),[...archive(entrees)]);
      assert.equal(etat,nom==="sain"?"lu":"refus",nom);
      assert(duree<3000,nom+" : "+duree+" ms");
    }
    assert.deepEqual(demandes.filter(u=>u.includes("fuite")),[],"Aucune adresse d'un fichier reçu n'est appelée");
    const buffer=Buffer.from(sortie.zip);
    assert(!buffer.includes("PRIVE"));
    const importer=()=>panel.locator("input[type=file]").setInputFiles({name:"essai.bcfzip",mimeType:"application/zip",buffer});
    await importer();
    const confirmer=bouton("Importer cette remarque","Import this comment");
    await confirmer.waitFor();
    assert.deepEqual(await page.evaluate(()=>window.etat()),avant);
    assert.match(await panel.locator("article").innerText(),/Coordination <A>/);
    assert.doesNotMatch(await panel.innerText(),cache);
    await confirmer.click();
    await confirmer.waitFor({state:"hidden"});
    assert.equal((await page.evaluate(()=>window.etat()))[0],2);
    await importer();
    await panel.getByText(langue==="fr"?"Ce sujet est déjà présent.":"This topic is already present.").waitFor();
    assert.equal((await page.evaluate(()=>window.etat()))[0],2);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.evaluate(()=>window.annuler());
    assert.deepEqual(await page.evaluate(()=>window.etat()),avant);
    assert.deepEqual(erreurs,[]);await page.close();
    console.log(width,langue,Object.keys(cas).length-1,"fichiers piégés refusés, BCF, provenance, aperçu, commentaire, réimport et annulation OK");
  }
}finally{await browser.close();}
