import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect,it } from "vitest";
import { ajouterNiveau, modeleVide, modifierSolFini, type PaquetExtension } from "@parcours/sandbox-planche-model";
import { empreinteEscaliersActifs, poserEscalierDroitDepuisCarte } from "./escaliers-droit-raccord-hote";

const paquet=JSON.parse(readFileSync(new URL("../../../../extensions/escaliers/escaliers.fadi-addon.json",import.meta.url),"utf8")) as PaquetExtension;
const canon=(v:unknown):unknown=>Array.isArray(v)?v.map(canon):v&&typeof v==="object"?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a===b?0:1).map(([k,y])=>[k,canon(y)])):v;
const preuve=createHash("sha256").update(JSON.stringify(canon(paquet))).digest("hex");

function fixture(){
  const r=ajouterNiveau(modeleVide(),{nom:"RDC",altitude:0,hauteur:3});
  if(!r.ok) throw Error("niveau");
  const s=ajouterNiveau(r.modele,{nom:"R+1",altitude:3,hauteur:3});
  if(!s.ok) throw Error("niveau");
  const p=modifierSolFini(s.modele,r.id,0.08);
  if(!p.ok) throw Error("sol fini");
  const q=modifierSolFini(p.modele,s.id,0.14);
  if(!q.ok) throw Error("sol fini");
  const outil={};
  const etat={planche:{},revision:0,canalActif:outil,modele:q.modele,racine:true,lectureSeule:false};
  const valeurs={confirme:true,piedX:0,piedY:0,arriveeX:4.2,arriveeY:0,paillasse:0.18,depart:r.id,arrivee:s.id};
  let dialogues=0, commits=0;
  const o={
    paquet,canalOfficiel:outil,donnees:{largeur:1,contremarches:16,giron:0.28},langue:"fr",
    lire:()=>({...etat}),
    lirePreuve:async()=>preuve,
    dialoguer:async()=>{dialogues++;return valeurs;},
    appliquerSiCourant:(_e:unknown,m:typeof etat.modele)=>{etat.modele=m;commits++;return true;},
  };
  return {o,etat,valeurs,dialogues:()=>dialogues,commits:()=>commits};
}

it("compare la forme canonique officielle, puis confirme effectivement une pose native en un commit",async()=>{
  expect(await empreinteEscaliersActifs(paquet)).toBe(preuve);
  const f=fixture();
  expect(await poserEscalierDroitDepuisCarte(f.o)).toMatchObject({ok:true});
  expect(f.dialogues()).toBe(1);
  expect(f.commits()).toBe(1);
  const [e]=Object.values(f.etat.modele.annotations?.escaliers ?? {});
  expect(e?.a.z).toBe(0.08);
});

it("refuse même ID/code altéré, preuve absente ou hors ligne sans ouvrir le dialogue",async()=>{
  const f=fixture();
  expect(await poserEscalierDroitDepuisCarte({...f.o,paquet:{...paquet,code:paquet.code+"\n// altéré"}})).toMatchObject({ok:false});
  expect(await poserEscalierDroitDepuisCarte({...f.o,lirePreuve:async()=>null})).toMatchObject({ok:false});
  expect(f.dialogues()).toBe(0);
  expect(f.commits()).toBe(0);
});

it("refuse au commit un changement de Planche, de révision, de droit, de carte ou une preuve expirée",async()=>{
  for(const changer of [
    (f:ReturnType<typeof fixture>)=>{f.etat.planche={};},
    (f:ReturnType<typeof fixture>)=>{f.etat.revision++;},
    (f:ReturnType<typeof fixture>)=>{f.etat.lectureSeule=true;},
    (f:ReturnType<typeof fixture>)=>{f.etat.canalActif={};},
  ]){
    const f=fixture();
    expect(await poserEscalierDroitDepuisCarte({...f.o,dialoguer:async()=>{changer(f);return f.valeurs;}})).toMatchObject({ok:false});
    expect(f.commits()).toBe(0);
  }
  const f=fixture();
  let appels=0;
  expect(await poserEscalierDroitDepuisCarte({...f.o,lirePreuve:async()=>++appels===1?preuve:null})).toMatchObject({ok:false});
  expect(f.commits()).toBe(0);
});

it("annule sans écrire et refuse une confirmation native non cochée",async()=>{
  const f=fixture();
  expect(await poserEscalierDroitDepuisCarte({...f.o,dialoguer:async()=>null})).toEqual({ok:true,resultat:{annule:true}});
  expect(await poserEscalierDroitDepuisCarte({...f.o,dialoguer:async()=>({...f.valeurs,confirme:false})})).toMatchObject({ok:false});
  expect(f.commits()).toBe(0);
});
