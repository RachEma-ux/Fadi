import { lireBrouillon, serialiserBrouillon } from "./brouillon";
import { annuler, enregistrer, historiqueInitial, pasDOrigine } from "./historique";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect,it } from "vitest";
import { ajouterNiveau, poserEscalier, v3, modeleVide, modifierSolFini, type PaquetExtension } from "@parcours/sandbox-planche-model";
import { empreinteEscaliersActifs, lireEtudeEscalierDepuisCarte, modifierEscalierDroitDepuisCarte, poserEscalierDroitDepuisCarte } from "./escaliers-droit-raccord-hote";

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
      "Départ : RDC", "Arrivée : R+1", "Hauteur à franchir (niveaux finis) : 3,200 m", "Hauteur simulée dans la carte : 2,850 m",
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

it("pose, rouvre et annule avec les vraies sources et déclarations du dialogue, sans peinture",async()=>{
  const f=fixture();
  const m=f.etat.modele;
  f.etat.modele={...m,annotations:{...m.annotations!,materiaux:{ma7:{id:"ma7",nom:"Béton du projet",couleur:"#aabbcc"}}}};
  const avant=f.etat.modele;
  let h=historiqueInitial(avant);
  let selection: string[] = [];
  expect(await poserEscalierDroitDepuisCarte({...f.o,
    dialoguer:async(d)=>{
      if (d.champs.some(c=>c.id==="confirme")) return {confirme:true};
      const mat=d.champs.find(c=>c.id==="materiau");
      expect(mat).toMatchObject({genre:"choix",valeur:"",choix:[{valeur:"",libelle:"Non renseigné"},{valeur:"ma7",libelle:"Béton du projet"}]});
      return {...f.valeurs,materiau:"ma7",usage:"bureaux",exposition:"interieur"};
    },
    appliquerSiCourant:(_e, modele, occ)=>{h=enregistrer(h,modele,"pose escaliers");f.etat.modele=modele;selection=[occ];return true;},
  })).toMatchObject({ok:true});
  expect(h.passe).toHaveLength(1);
  expect(f.etat.modele.racine.occurrences[selection[0]!]!.materiau).toBeUndefined();
  expect(await lireEtudeEscalierDepuisCarte({...f.o,selection:()=>selection,panneauActif:()=>true})).toMatchObject({
    ok:true,resultat:{type:"droit",contexteDroit:{
      depart:{id:f.valeurs.depart,nom:"RDC",solFiniM:0.08},
      arrivee:{id:f.valeurs.arrivee,nom:"R+1",solFiniM:3 + 0.28},
      materiau:{id:"ma7",nom:"Béton du projet"},usage:"bureaux",exposition:"interieur",
    }},
  });
  expect(pasDOrigine(annuler(h)!.present).modele).toBe(avant);
});

it("refuse matière inconnue, code d’usage ou d’exposition non reconnu; ne devine pas par défaut",async()=>{
  const declarations: Record<string, string>[] = [{materiau:"ma-inconnue"},{usage:"improvise"},{exposition:"invalide"}];
  for(const declaration of declarations){
    const f=fixture();
    expect(await poserEscalierDroitDepuisCarte({...f.o,dialoguer:async()=>({...f.valeurs,...declaration})})).toMatchObject({ok:false});
    expect(f.commits()).toBe(0);
  }
  const f=fixture();
  expect(await poserEscalierDroitDepuisCarte({...f.o,dialoguer:async()=>({...f.valeurs,materiau:"",usage:"",exposition:""})})).toMatchObject({ok:true});
  const [e]=Object.values(f.etat.modele.annotations?.escaliers ?? {});
  expect(e).toBeDefined();
  expect(Object.hasOwn(e!,"contexteV2")).toBe(false);
});


function droitOuvert() {
  const f = fixture();
  const r = poserEscalier(f.etat.modele, v3(0,0,0), v3(4.5,0,0), {
    depart:f.valeurs.depart, arrivee:f.valeurs.arrivee, largeur:1, contremarches:16, paillasse:0.18,
  });
  if (!r.ok) throw Error(r.erreur);
  const relu = lireBrouillon(serialiserBrouillon(r.modele));
  if (!relu) throw Error("brouillon");
  const occ = relu.annotations?.escaliers?.[r.id]?.occurrence;
  if (!occ) throw Error("occurrence native persistée absente");
  f.etat.modele = relu;
  let h = historiqueInitial(relu);
  const selection = [occ];
  let ouvertures = 0;
  const o = { ...f.o, donnees:{ occurrence:occ, revision:f.etat.revision }, selection:()=>selection, panneauActif:()=>true,
    dialoguer:async()=>{ ouvertures++; return { largeur:1.2, contremarches:16, paillasse:0.18, confirme:true }; },
    appliquerSiCourant:(_e:unknown,m:typeof relu, occurrence:string)=>{
      expect(occurrence).toBe(occ); h=enregistrer(h,m,"modifier l’escalier"); f.etat.modele=m; return true;
    } };
  return { f, o, occ, id:r.id, relu, selection, ouverts:()=>ouvertures, historique:()=>h };
}

it("rouvre la même occurrence depuis le brouillon et l’édite en un pas sans remplacer sa définition",async()=>{
  const a = droitOuvert();
  const reponse = await lireEtudeEscalierDepuisCarte(a.o);
  expect(reponse).toMatchObject({ok:true,resultat:{ type:"droit", largeurM:1, gironM:0.3, paillasseM:0.18,
    longueurM:4.5, cibleEdition:a.o.donnees }});
  if (!reponse.ok) throw Error(reponse.detail);
  const resultat = reponse.resultat as { hauteurM: number; hauteurNiveauxM: number };
  expect(resultat.hauteurM).toBeCloseTo(3.2);
  expect(resultat.hauteurNiveauxM).toBeCloseTo(3.2);
  expect(a.historique().passe).toHaveLength(0);
  expect(await modifierEscalierDroitDepuisCarte(a.o)).toMatchObject({ok:true,resultat:{change:true}});
  expect(a.historique().passe).toHaveLength(1);
  const nouveau = lireBrouillon(serialiserBrouillon(a.f.etat.modele));
  expect(nouveau?.annotations?.escaliers?.[a.id]).toMatchObject({ occurrence:a.occ, largeur:1.2 });
  expect(nouveau?.racine.occurrences[a.occ]).toEqual(a.relu.racine.occurrences[a.occ]);
  expect(pasDOrigine(annuler(a.historique())!.present).modele).toBe(a.relu);
});

it("refuse les cibles forgées, paquet altéré, canal tiers ou sélection périmée ; ne commet rien",async()=>{
  const a = droitOuvert();
  expect(await modifierEscalierDroitDepuisCarte({...a.o, donnees:{...a.o.donnees,occurrence:"forgee"}})).toMatchObject({ok:false});
  expect(await modifierEscalierDroitDepuisCarte({...a.o, donnees:{...a.o.donnees,revision:-1}})).toMatchObject({ok:false});
  expect(await modifierEscalierDroitDepuisCarte({...a.o, paquet:{...paquet,code:paquet.code+"// altéré"}})).toMatchObject({ok:false});
  expect(await modifierEscalierDroitDepuisCarte({...a.o, canalOfficiel:{}})).toMatchObject({ok:false});
  expect(await modifierEscalierDroitDepuisCarte({...a.o, lirePreuve:async()=>null})).toMatchObject({ok:false});
  expect(a.ouverts()).toBe(0);
  expect(await modifierEscalierDroitDepuisCarte({...a.o, dialoguer:async()=>{a.selection[0]="autre";return a.o.dialoguer();}})).toMatchObject({ok:false});
  expect(a.historique().passe).toHaveLength(0);
});

it("annule ou refuse l’édition si les droits ou la preuve changent au dialogue, et ignore des cotes identiques",async()=>{
  const a = droitOuvert();
  expect(await modifierEscalierDroitDepuisCarte({...a.o, dialoguer:async()=>null})).toMatchObject({ok:true,resultat:{annule:true}});
  expect(await modifierEscalierDroitDepuisCarte({...a.o, dialoguer:async()=>({...await a.o.dialoguer(),largeur:1})})).toMatchObject({ok:true,resultat:{change:false}});
  let n=0;
  expect(await modifierEscalierDroitDepuisCarte({...a.o, lirePreuve:async()=>++n===1 ? preuve : null})).toMatchObject({ok:false});
  expect(await modifierEscalierDroitDepuisCarte({...a.o, dialoguer:async()=>{a.f.etat.lectureSeule=true;return a.o.dialoguer();}})).toMatchObject({ok:false});
  expect(await lireEtudeEscalierDepuisCarte(a.o)).toMatchObject({ok:true,resultat:{type:"droit"}});
  const rep = await lireEtudeEscalierDepuisCarte(a.o);
  if (!rep.ok) throw Error(rep.detail);
  expect(rep.resultat).not.toHaveProperty("cibleEdition");
  expect(a.historique().passe).toHaveLength(0);
});
