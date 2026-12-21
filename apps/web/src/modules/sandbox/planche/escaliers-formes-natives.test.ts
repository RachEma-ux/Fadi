import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { ajouterNiveau, modeleVide, modifierSolFini, type Modele, type PaquetExtension } from "@parcours/sandbox-planche-model";
import { empreinteEscaliersActifs, type ContextePose } from "./escaliers-droit-raccord-hote";
import { poserOuModifierFormeNative } from "./escaliers-formes-natives";

const ok=<T extends {ok:boolean}>(r:T):Extract<T,{ok:true}>=>{if(!r.ok)throw Error(JSON.stringify(r));return r as Extract<T,{ok:true}>;};
const p=JSON.parse(readFileSync(new URL("../../../../extensions/escaliers/escaliers.fadi-addon.json",import.meta.url),"utf8")) as PaquetExtension;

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
