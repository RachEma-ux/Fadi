/** F15.R : témoin synthétique GLB, aucune donnée fournisseur ni réduction de maillage recodée. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { coqueF15R } from "./lib-f15r-coque.mjs";

const base=(process.env.BASE_URL??"http://localhost:3001").replace(/\/$/,"");
const out=process.env.OUT??"atelier-captures/planche-f15r";
mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
async function session(width,height){
  const ctx=await browser.newContext({viewport:{width,height},locale:"fr-CH"});
  // Observer le vrai Worker d’import, sans remplacer son traitement, son budget, sa réponse ou ses délais.
  await ctx.addInitScript(()=>{
    window.__f15r=[];
    const W=window.Worker;
    window.Worker=class extends W{
      constructor(url,opts){super(url,opts); this.f15r=opts?.name==="fadi-planche-import";}
      postMessage(d,...args){
        // Protocole commun des Workers : demande { id, nature, charge }, puis { id, progression } et { id, valeur }.
        if(this.f15r&&d?.nature==="planche.import.scene"&&d.charge.alleger){
          const e={debut:performance.now(),frames:0};
          window.__f15r.push(e);
          this.addEventListener("message",({data:r})=>{
            if(r?.id!==d.id)return;
            if(r.progression?.etape==="lu"){e.lu=r.progression.total;e.lecture=performance.now()-e.debut;return;}
            const m=r.valeur;
            if(["fini-scene","trop-gros","erreur"].includes(m?.genre)){
              e.fin=performance.now()-e.debut;e.genre=m.genre;e.borne=m.borne;
              if(m.bilan)e.bilan=m.bilan;
            }
          });
          const frame=()=>{if(e.fin===undefined){e.frames++;requestAnimationFrame(frame);}};
          requestAnimationFrame(frame);
        }
        return super.postMessage(d,...args);
      }
    };
  });
  const p=await ctx.newPage(), erreurs=[];
  p.on("pageerror",e=>erreurs.push(e.message));
  p.setDefaultTimeout(30_000);
  await inscrireDansLaPage(p,`f15r-${width}-${Date.now()}@example.com`,randomBytes(18).toString("hex")+"Z1!",base);
  await p.waitForURL(/\/(accueil|projets)$/);
  await p.goto(`${base}/sandbox`);
  await p.waitForFunction(()=>!!window.fadiPlanche);
  return {p,ctx,erreurs};
}
const vue=p=>p.locator("[data-planche-vue]");
const modele=p=>p.evaluate(()=>window.fadiPlanche.modele());
const pas=p=>p.evaluate(()=>window.fadiPlanche.pas());
async function raccourci(p,lettre,prefixe){
  await vue(p).focus();await p.keyboard.press("Control+Shift+Space");
  await p.locator("[data-planche-deux-temps]").waitFor();
  if(prefixe)await p.keyboard.press(prefixe);
  if(prefixe)await p.locator("[data-planche-deux-temps-commande='reduire-maillage']").waitFor();
  await p.keyboard.press(lettre);
}
async function charger(p,f){
  await raccourci(p,"n");
  const panneau=p.locator("[data-planche-fabricant]");
  await panneau.waitFor();
  const input=p.locator("[data-planche-import-fabricant-entree]");
  await input.setInputFiles({name:"Coque-F15R.glb",mimeType:"model/gltf-binary",buffer:f.buffer});
  await panneau.locator("[data-planche-alleger-case]").waitFor({timeout:120_000});
  return panneau;
}
const occurrences=m=>Object.values(m.racine.occurrences);
const bornes=def=>{
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(const {position:p} of Object.values(def.contenu.sommets))["x","y","z"].forEach((k,i)=>{
    lo[i]=Math.min(lo[i],p[k]);hi[i]=Math.max(hi[i],p[k]);
  });
  return [...lo,...hi];
};
try{
  // Charge réelle avant pose : cette mesure ne mélange pas l’aperçu léger et l’import initial.
  const {p,ctx,erreurs}=await session(1440,960);
  const lourd=coqueF15R(384,288,false);
  const pan=await charger(p,lourd);
  const avant=await pas(p);
  await pan.locator("[data-planche-alleger-case]").check();
  await p.waitForFunction(()=>window.__f15r.some(m=>m.fin!==undefined),null,{timeout:120_000});
  const m=await p.evaluate(()=>window.__f15r.filter(x=>x.fin!==undefined).at(-1));
  assert.equal(await pas(p),avant,"L’aperçu d'allègement n'écrit pas dans la Planche");
  assert(!occurrences(await modele(p)).length);
  assert.equal(m.lu,lourd.triangles);
  assert(lourd.triangles>=200_000);
  assert(m.frames>0,"Aucune image du fil principal n’a été rendue pendant le travail lourd");
  assert.equal(m.genre,"fini-scene",`F15.R : limite native, non contournée : ${JSON.stringify(m)}`);
  assert(m.bilan.trianglesApres>0&&m.bilan.trianglesApres<m.bilan.trianglesAvant);
  assert(m.bilan.ecart<=0.005,"Le vrai calcul a dépassé les 5 mm demandés");
  await pan.locator("[data-planche-alleger-bilan]").waitFor();
  console.log("F15.R charge :",JSON.stringify({triangles:m.lu,lectureMs:m.lecture,finMs:m.fin,raf:m.frames,bilan:m.bilan}));
  await p.screenshot({path:`${out}/charge-bureau.png`});
  assert.deepEqual(erreurs,[]);await ctx.close();

  // Mobile : deux nœuds par maille partagent la même définition. Les deux primitives du GLB portent deux matières.
  const mobile=await session(412,860),q=mobile.p;
  const fp=await charger(q,coqueF15R());
  await fp.locator("[data-planche-fabricant-repetes]").waitFor();
  await raccourci(q,"Shift+N");
  await q.waitForFunction(()=>Object.values(window.fadiPlanche.modele().racine.occurrences).length===4);
  const m0=await modele(q), pas0=await pas(q), occ=occurrences(m0), d=occ[0].definition;
  const paire=occ.filter(x=>x.definition===d);
  assert.equal(paire.length,2);
  assert.notDeepEqual(paire[0].transformation,paire[1].transformation);
  assert.equal(new Set(occ.map(x=>x.materiau)).size,2);
  assert(occ.every(x=>x.materiau&&m0.annotations.materiaux[x.materiau]));
  await q.keyboard.press("Escape");
  await q.evaluate(id=>window.fadiPlanche.choisir([id]),paire[0].id);
  await raccourci(q,"r","Shift+I");
  const rq=q.locator("[data-planche-reduire]");
  await rq.waitFor();
  const regler=async (k,v)=>rq.locator(`[data-planche-reduire-saisie="${k}"]`).fill(v);
  await regler("part","5");await regler("ecart","1");
  const refus=rq.locator("[data-planche-reduire-erreur]");
  await refus.filter({hasText:/au-delà de l'écart maximal admis/}).waitFor();
  assert(await rq.locator("[data-planche-reduire-valider]").isDisabled());
  assert.equal(await pas(q),pas0);assert.deepEqual(await modele(q),m0);
  await q.screenshot({path:`${out}/refus-412.png`});
  await regler("part","40");await regler("ecart","40");
  await q.locator("[data-planche-reduire='pret']").waitFor();
  const valeur=(cle,i)=>rq.locator(`[data-planche-reduire-ligne="${cle}"] td`).nth(i).getAttribute("data-valeur");
  const ecart=Number(await valeur("ecart",2));
  const n0=Number(await valeur("faces",1)),n1=Number(await valeur("faces",2));
  assert(n0>0&&n1>0&&n1<n0&&ecart>0&&ecart<=40);
  assert(await rq.evaluate(e=>e.scrollWidth<=e.clientWidth+1),"Panneau hors écran à 412 px");
  await rq.locator("[data-planche-reduire-valider]").click();
  await q.waitForFunction(x=>window.fadiPlanche.pas()===x+1,pas0);
  const m1=await modele(q);
  for(const o of paire){
    assert.deepEqual(m1.racine.occurrences[o.id],o,"Pose et matière de chaque occurrence conservées");
    assert.equal(Object.keys(m1.definitions[o.definition].contenu.faces).length,n1);
  }
  const b0=bornes(m0.definitions[d]),b1=bornes(m1.definitions[d]);
  assert(b0.every((v,i)=>Math.abs(v-b1[i])<=0.04),"Enveloppe dans la tolérance requise");
  assert.deepEqual(m1.annotations.materiaux,m0.annotations.materiaux);
  for(const o of occ.filter(x=>x.definition!==d))assert.deepEqual(m1.definitions[o.definition],m0.definitions[o.definition]);
  await q.screenshot({path:`${out}/composant-412.png`});
  await vue(q).focus();await q.keyboard.press("Control+Z");
  await q.waitForFunction(x=>window.fadiPlanche.pas()===x,pas0);
  assert.deepEqual(await modele(q),m0);
  assert.deepEqual(mobile.erreurs,[]);
  await mobile.ctx.close();
  console.log("F15.R : deux matières, deux poses, refus motivé, géométrie réduite en un pas et restaurée, 412 px.");
}finally{await browser.close();}
