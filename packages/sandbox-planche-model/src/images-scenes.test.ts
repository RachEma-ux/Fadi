import { describe,expect,it } from "vitest";
import { modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { creerFeuille } from "./feuilles.js";
import { ecrireLot } from "./lot-echange.js";
import { planifierImagesScenes,REGLAGES_IMAGES_SCENES } from "./images-scenes.js";
import { v3 } from "./vecteur.js";

const scene=(id:string, nom:string, dossier?:string)=>({id,nom,...(dossier?{dossier}:{}),position:v3(2,3,4),cible:v3(0,0,0),champDeVision:35,projection:"perspective" as const});
function exemple(){
  return modifierAnnotations(modeleVide(),a=>{
    a.reglages={...a.reglages!,dossiersScenes:[{id:"d",nom:"Vues",ordre:2}]};
    a.scenes={a:{...scene("a","REZ"),ordre:1},b:{...scene("b","réz","d"),ordre:1},c:{...scene("c","RÉZ","d"),ordre:2}};
  }).modele;
}
describe("F14.3 · plan d’export des images",()=>{
  it("conserve l'ordre natif et produit des noms uniques dans le ZIP",()=>{
    const r=planifierImagesScenes(exemple(),"Plan A",{...REGLAGES_IMAGES_SCENES,motif:"{planche}-{scene}",format:"jpeg"});
    expect(r.ok).toBe(true);if(!r.ok)return;
    expect(r.lignes.map(x=>x.scene.id)).toEqual(["a","b","c"]);
    expect(r.lignes.map(x=>x.nom)).toEqual(["Plan-A-REZ.jpg","Plan-A-réz.jpg","Plan-A-RÉZ-2.jpg"]);
  });
  it("sépare dossier et sélection, même si la sélection arrive en ordre inverse",()=>{
    const m=exemple();
    const d=planifierImagesScenes(m,"P",{...REGLAGES_IMAGES_SCENES,portee:"dossier",dossier:"d"});
    const s=planifierImagesScenes(m,"P",{...REGLAGES_IMAGES_SCENES,portee:"selection",selection:["c","a"]});
    expect(d.ok&&d.lignes.map(x=>x.scene.id)).toEqual(["b","c"]);
    expect(s.ok&&s.lignes.map(x=>x.scene.id)).toEqual(["a","c"]);
  });
  it("refuse motif inconnu, traversée de chemin, sélection vide et filigrane sans feuille",()=>{
    const m=exemple();
    for(const motif of ["{inconnu}","../{scene}","a/b","a\\b","\u001b{scene}"])
      expect(planifierImagesScenes(m,"P",{...REGLAGES_IMAGES_SCENES,motif})).toEqual({ok:false,motif:"motif"});
    expect(planifierImagesScenes(m,"P",{...REGLAGES_IMAGES_SCENES,portee:"selection"})).toEqual({ok:false,motif:"vide"});
    expect(planifierImagesScenes(m,"P",{...REGLAGES_IMAGES_SCENES,filigrane:true,feuille:"f-invalide"})).toEqual({ok:false,motif:"feuille"});
    const f=creerFeuille(m,{numero:"A01",nom:"Dossier",cartouche:{projet:"Test"}});
    expect(f.ok&&planifierImagesScenes(f.modele,"P",{...REGLAGES_IMAGES_SCENES,filigrane:true,feuille:f.id}).ok).toBe(true);
  });
  it("le format du lot accepte la sortie images sans supprimer une sortie ancienne",()=>{
    const r=ecrireLot([{sortie:"images-scenes",nom:"scene-01.jpg",donnees:new Uint8Array([1,2,3]),details:"Témoin"}],{
      jeu:"DCE",planche:"P",empreinteModele:"0".repeat(64),destinataire:"",date:new Date("2026-12-06T06:00:00Z"),
    });
    expect(r.ok).toBe(true);if(r.ok){expect(r.lot.manifeste).toContain("scene-01.jpg");expect(r.lot.fichiers).toBe(3);}
  });
});
