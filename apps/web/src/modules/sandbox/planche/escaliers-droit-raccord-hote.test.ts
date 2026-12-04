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
  const q=modifierSolFini(p.modele,s.id,0.28);
  if(!q.ok) throw Error("sol fini");
  const outil={};
  const etat={planche:{},revision:0,canalActif:outil,modele:q.modele,racine:true,lectureSeule:false};
  const valeurs={confirme:true,piedX:0,piedY:0,arriveeX:4.5,arriveeY:0,paillasse:0.18,depart:r.id,arrivee:s.id};
  let dialogues=0, commits=0;
  const o={
    paquet,canalOfficiel:outil,donnees:{hauteur:2.85,largeur:1,contremarches:16,giron:0.28},langue:"fr",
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
  expect(f.dialogues()).toBe(2);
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

it("présente les cotes natives recalculées sans rien poser, puis pose exactement la proposition consentie", async () => {
  const f = fixture();
  const modele = f.etat.modele;
  let etapes = 0;
  const resultat = await poserEscalierDroitDepuisCarte({ ...f.o, dialoguer: async (d, recap, apercu) => {
    expect(f.commits()).toBe(0);
    expect(f.etat.modele).toBe(modele);
    if (++etapes === 1) {
      expect(d.champs.find(c => c.id === "confirme")).toBeUndefined();
      expect(recap).toBeUndefined();
      expect(apercu).toBeUndefined();
      return f.valeurs;
    }
    expect(d.champs).toMatchObject([{ id: "confirme", valeur: false }]);
    expect(apercu?.courant()).toBe(true);
    const sommets = (apercu?.faces ?? []).flatMap(f => f.exterieur);
    expect(sommets.length).toBeGreaterThan(30);
    expect(Math.max(...sommets.map(p => p.x))).toBeCloseTo(4.5);
    expect(Math.max(...sommets.map(p => p.z))).toBeCloseTo(0.08 + 3.20 - 0.20);
    expect(recap).toEqual([
      "Départ: RDC", "Arrivée: R+1", "Hauteur à franchir (niveaux finis) : 3,200 m", "Hauteur simulée dans la carte : 2,850 m",
      "Longueur de volée : 4,500 m", "Hauteur de contremarche : 0,200 m", "Giron : 0,300 m", "Largeur : 1,000 m", "2h + g : 0,700 m",
    ]);
    return { confirme: true, arriveeX: 999 }; // Une réponse de confirmation ne peut modifier la proposition.
  } });
  expect(resultat).toMatchObject({ok:true});
  expect(f.commits()).toBe(1);
  expect(Object.values(f.etat.modele.annotations?.escaliers ?? {})[0]?.b.x).toBe(4.5);
});

it("ne pose pas si le second dialogue est annulé, ni si le droit ou la preuve change pendant le récapitulatif", async () => {
  for (const mode of ["annuler", "lecture", "preuve"] as const) {
    const f = fixture();
    let preuveActuelle: string | null = preuve;
    const r = await poserEscalierDroitDepuisCarte({ ...f.o, lirePreuve: async () => preuveActuelle, dialoguer: async (_d, recap, apercu) => {
      if (!recap) return f.valeurs;
      expect(f.commits()).toBe(0);
      if (mode === "annuler") return null;
      if (mode === "lecture") {
        f.etat.lectureSeule = true;
        expect(apercu?.courant()).toBe(false);
      }
      if (mode === "preuve") preuveActuelle = null;
      return { confirme: true };
    } });
    expect(r).toMatchObject({ ok: mode === "annuler" });
    expect(f.commits()).toBe(0);
  }
});
