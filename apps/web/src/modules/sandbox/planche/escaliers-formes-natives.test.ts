import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { ajouterNiveau, effacerEntites, lireModelePlanche, modeleVide, modifierSolFini, poserObjetEscalierV2, v3, ajouterCourbeControlee,
  ouvrirObjetEscalierV2, type Modele, type PaquetExtension, type ParametresTypologieEscalierV2 } from "@parcours/sandbox-planche-model";
import { empreinteEscaliersActifs, type ContextePose } from "./escaliers-droit-raccord-hote";
import { ACTION_EDITER_FORME_NATIF, poserOuModifierFormeNative, reeditionAppliquee } from "./escaliers-formes-natives";
import { preparerActionsBimEscalier, type CibleBimEscalier } from "./escaliers-v2-bim-actions";
import { capacitesLectureBimNatives } from "./escaliers-v2-bim-hote";

const ok=<T extends {ok:boolean}>(r:T):Extract<T,{ok:true}>=>{if(!r.ok)throw Error(JSON.stringify(r));return r as Extract<T,{ok:true}>;};
const p=JSON.parse(readFileSync(new URL("../../../../extensions/escaliers/escaliers.fadi-addon.json",import.meta.url),"utf8")) as PaquetExtension;
const p0=p;

it("F07.4 : la carte officielle n'engage la forme qu'avec la preuve et le même contexte qu'à l'aperçu",async()=>{
  const a=ok(ajouterNiveau(modeleVide(),{nom:"RDC",altitude:0,hauteur:3}));
  const b=ok(ajouterNiveau(a.modele,{nom:"R+1",altitude:3,hauteur:3}));
  const modele=ok(modifierSolFini(ok(modifierSolFini(b.modele,a.id,0)).modele,b.id,0)).modele;
  const canalOfficiel={},planche={};let revision=1, prises:Modele[]=[];
  const empreinte=(await empreinteEscaliersActifs(p))!;
  let preuve="a".repeat(64), changer=false;
  const dialoguer: ContextePose["dialoguer"] = async (_demande, _recap, apercu) => {
    expect(apercu?.planFoulee?.marches).toHaveLength(15);
    const ligne = apercu!.planFoulee!.ligne;
    expect(ligne).toHaveLength(3);
    expect(ligne[0]).toEqual([0, 0]);
    expect(ligne[1]![0]).toBeCloseTo(7 * .24 + .5);
    expect(ligne[2]![1]).toBeCloseTo(7 * .24 + .5);
    if (changer) revision++;
    return { confirme:true };
  };
  const o={paquet:p,canalOfficiel,langue:"fr",donnees:{conception:{type:"l",depart:a.id,arrivee:b.id,largeur:"1",nombre:"16",
    giron:"0,24",epaisseurMarche:"0,12",implantationX:"2",implantationY:"4",sens:"gauche",
    materiau:"beton",exposition:"interieur",implantationAngle:"0"}},
    lire:()=>({planche,revision,canalActif:canalOfficiel,modele,lectureSeule:false,racine:true}), selection:()=>[],
    lirePreuve:async()=>preuve, dialoguer,
    appliquerSiCourant:(_e:unknown,m:Modele)=>{prises=[...prises,m];return true;},
  };
  await expect(poserOuModifierFormeNative(o,false)).resolves.toMatchObject({ok:false});
  expect(prises).toHaveLength(0);
  preuve=empreinte;changer=true;
  await expect(poserOuModifierFormeNative(o,false)).resolves.toMatchObject({ok:false});
  expect(prises).toHaveLength(0);
  changer=false;
  // Matière, exposition et orientation laissées vides : jamais complétées (« autre », « intérieur », 0 rad), pose refusée.
  const conception=o.donnees.conception as Record<string,string>;
  for(const [vide,motif] of [["materiau",/Famille de matière non évaluée/],["exposition",/Exposition non évaluée/],["implantationAngle",/Orientation de pose non évaluée/]] as const){
    const sans={...o,donnees:{conception:{...conception,[vide]:""}}};
    const r=await poserOuModifierFormeNative(sans,false);
    expect(r).toMatchObject({ok:false,erreur:"pose_native_indisponible"});
    expect((r as {detail:string}).detail).toMatch(motif);
    expect(prises).toHaveLength(0);
  }
  // Un zéro explicite d'orientation (« 0 ») est une saisie : la pose ci-dessous est acceptée.
  await expect(poserOuModifierFormeNative(o,false)).resolves.toMatchObject({ok:true});
  expect(prises).toHaveLength(1);
  expect(Object.values(prises[0]!.annotations!.escaliersV2!)[0]).toMatchObject({version:2,parametres:{type:"l"}});
  expect(modele.annotations?.escaliersV2).toBeUndefined();
});

// F07.4 P4 : la réédition de la carte part de l'objet natif ; la courbe garde son instantané, même sans source.
it.each(["courbe","helicoidal"] as const)("F07.4 P4 : « %s » rééditée deux fois par la carte, identité et instantané constants", async type=>{
  expect(ACTION_EDITER_FORME_NATIF).toBe("modifier-forme-escalier-native");
  const a=ok(ajouterNiveau(modeleVide(),{nom:"RDC",altitude:0,hauteur:3}));
  const b=ok(ajouterNiveau(a.modele,{nom:"R+1",altitude:3,hauteur:3}));
  let modele=ok(modifierSolFini(ok(modifierSolFini(b.modele,a.id,0)).modele,b.id,0)).modele;
  const commun={hauteurM:3,contremarches:12,gironM:.27,largeurM:1,epaisseurM:.12,materiau:"beton",contexte:"interieur"} as const;
  let source: string|undefined;
  if(type==="courbe"){
    modele=ajouterCourbeControlee(modele,{type:"points",fermee:false,points:[v3(0,0,0),v3(2,0,0),v3(3,1.5,0)]},8).modele;
    source=Object.keys(modele.racine.courbes)[0]!;
  }
  const p:ParametresTypologieEscalierV2=type==="courbe"
    ?{...commun,type,sens:"gauche",fouleeM:.5,trajetM:[[0,0],[2,0],[3,1.5]]}
    :{...commun,contremarches:16,largeurM:.9,type,sens:"droite",rayonInterieurM:.4,fouleeM:.45,degagementEntreToursM:2.1};
  const pose=ok(poserObjetEscalierV2(modele,p,{depart:a.id,arrivee:b.id,xM:1,yM:1,angleRad:0},2,source));
  // La courbe d'origine disparaît avant toute réédition : aucun lien vivant n'est relu.
  modele=lireModelePlanche(JSON.parse(JSON.stringify(source?effacerEntites(pose.modele,pose.modele.racine.courbes[source]!.aretes).modele:pose.modele)))!;
  if(source)expect(Object.keys(modele.racine.courbes)).toEqual([]);
  const canalOfficiel={},planche={},empreinte=(await empreinteEscaliersActifs(p0))!;
  let revision=1;
  for(const largeur of [1.05,1.1]){
    const avant=modele.annotations!.escaliersV2![pose.id]!;
    let prise:Modele|null=null;
    const champs:string[]=[];
    const dialoguer: ContextePose["dialoguer"]=async d=>{
      if(d.champs.some(c=>c.id==="confirme"))return {confirme:true} as Record<string,boolean>;
      champs.push(...d.champs.map(c=>c.id));
      return {largeur} as Record<string,number>;
    };
    const r=await poserOuModifierFormeNative({paquet:p0,canalOfficiel,langue:"fr",donnees:{occurrence:pose.occurrence,revision},
      lire:()=>({planche,revision,canalActif:canalOfficiel,modele,lectureSeule:false,racine:true}),selection:()=>[pose.occurrence],
      lirePreuve:async()=>empreinte,dialoguer,appliquerSiCourant:(_e:unknown,m:Modele)=>{prise=m;return true;}},true);
    expect(r).toMatchObject({ok:true,resultat:{change:true}});
    expect(champs).not.toContain("rotation");
    modele=lireModelePlanche(JSON.parse(JSON.stringify(prise!)))!;
    revision++;
    const apres=modele.annotations!.escaliersV2![pose.id]!;
    expect(Object.keys(modele.annotations!.escaliersV2!)).toEqual([pose.id]);
    expect(apres).toMatchObject({id:pose.id,version:2,occurrence:pose.occurrence,pose:avant.pose,...(source?{sourceCourbe:source}:{})});
    expect(apres.parametres).toEqual({...avant.parametres,largeurM:largeur,...(type==="courbe"?{gironM:apres.parametres.gironM}:{})});
    if(type==="courbe")expect(apres.parametres.type==="courbe"&&apres.parametres.trajetM).toEqual(p.type==="courbe"&&p.trajetM);
    expect(ouvrirObjetEscalierV2(modele,pose.occurrence)?.geometrie).toBe("intacte");
  }
});

// Revue de A sur #890 (P2, P4) : fermer l'un ou l'autre dialogue de la réédition est une annulation, jamais « effectuée ».
it("F07.4 P4 : fermer le dialogue d'édition ou de confirmation annule la réédition, la carte ne la dit pas effectuée", async()=>{
  const a=ok(ajouterNiveau(modeleVide(),{nom:"RDC",altitude:0,hauteur:3}));
  const b=ok(ajouterNiveau(a.modele,{nom:"R+1",altitude:3,hauteur:3}));
  const base=ok(modifierSolFini(ok(modifierSolFini(b.modele,a.id,0)).modele,b.id,0)).modele;
  const p:ParametresTypologieEscalierV2={hauteurM:3,contremarches:16,gironM:.27,largeurM:.9,epaisseurM:.12,materiau:"beton",contexte:"interieur",
    type:"helicoidal",sens:"droite",rayonInterieurM:.4,fouleeM:.45,degagementEntreToursM:2.1};
  const pose=ok(poserObjetEscalierV2(base,p,{depart:a.id,arrivee:b.id,xM:1,yM:1,angleRad:0},2));
  const modele=lireModelePlanche(JSON.parse(JSON.stringify(pose.modele)))!;
  const canalOfficiel={},planche={},empreinte=(await empreinteEscaliersActifs(p0))!;
  const reeditionAvec=async(fermer:"edition"|"confirmation"|null)=>{
    let prises=0;
    const dialoguer: ContextePose["dialoguer"]=async d=>{
      const confirmation=d.champs.some(c=>c.id==="confirme");
      if(fermer===(confirmation?"confirmation":"edition"))return null;
      return (confirmation?{confirme:true}:{largeur:1}) as Record<string,number|boolean>;
    };
    const r=await poserOuModifierFormeNative({paquet:p0,canalOfficiel,langue:"fr",donnees:{occurrence:pose.occurrence,revision:1},
      lire:()=>({planche,revision:1,canalActif:canalOfficiel,modele,lectureSeule:false,racine:true}),selection:()=>[pose.occurrence],
      lirePreuve:async()=>empreinte,dialoguer,appliquerSiCourant:()=>{prises++;return true;}},true);
    return {r,prises};
  };
  for(const fermer of ["edition","confirmation"] as const){
    const {r,prises}=await reeditionAvec(fermer);
    expect(r).toEqual({ok:true,resultat:{annule:true}});
    expect(prises).toBe(0);
    expect(reeditionAppliquee(r)).toBe(false);
    // La carte hôte reçoit le même verdict : « Action annulée », pas « Action effectuée ».
    const c={modele,occurrence:pose.occurrence,revision:1,planche:"P1",lecture:false,objetV2Identifie:true} satisfies CibleBimEscalier;
    const carte=preparerActionsBimEscalier(c,()=>c,{...capacitesLectureBimNatives(c.modele,c.occurrence),modifierFormeNative:async()=>reeditionAppliquee(r)})!;
    expect(await carte.modifierForme()).toMatchObject({etat:"refusee",raison:"non-confirmee"});
  }
  const {r,prises}=await reeditionAvec(null);
  expect(reeditionAppliquee(r)).toBe(true);
  expect(prises).toBe(1);
  expect(reeditionAppliquee({ok:false,erreur:"x",detail:"y"})).toBe(false);
});
