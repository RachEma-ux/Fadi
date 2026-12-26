import { describe, it, expect } from "vitest";
import { Group, PointLight, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { accepterPlanDeVol, creerGroupeDepuisFaces, glbDeScene, lireSceneLecteur, modeleVide, preparerScenePresentation, v3, type AnimationCalquesC2, type SceneLecteur } from "@parcours/sandbox-planche-model";
import { brancherCalquesLecteur } from "./lecteur-calques";

const animation:AnimationCalquesC2={calques:[{id:"terrain",locaux:["local1"]}],chapitres:[
  {clePlan:"arrivee",calques:[{calqueId:"terrain",visible:true,decalageDebutM:0,decalageFinM:10}]},
  {clePlan:"entree",calques:[{calqueId:"terrain",visible:false,decalageDebutM:10,decalageFinM:10}]},
]};
const plansNative=[{nature:"arrivee" as const,position:v3(1,2,4),cible:v3(0,0,0),duree:1},{nature:"entree" as const,position:v3(1,1,3),cible:v3(0,0,0),duree:1},
  {nature:"ensemble" as const,position:v3(2,1,5),cible:v3(0,0,0),duree:1}];
const scene:SceneLecteur={nom:"Test",version:"complete",plans:plansNative.map((p,i)=>({...p,camera:i,debut:i/3,fin:(i+1)/3})),
  vol:{plans:plansNative,champDeVision:50},etiquettes:[],objets:[],animationCalquesC2:animation};
function montage(){
  const monde=new Group(), parent=new Group(), maillage=new Group(), lampe=new PointLight(), indep=new PointLight();
  parent.rotation.x=-Math.PI/2;parent.scale.set(2,3,4);
  maillage.position.set(1,2,3); maillage.userData.fadi={calquePresentation:"terrain"};
  monde.add(parent,lampe,indep); parent.add(maillage);
  lampe.position.set(4,5,6); indep.position.set(1,2,3);
  monde.updateMatrixWorld(true);
  return {monde,maillage,lampe,indep};
}
describe("C2 : raccord au rendu et aux éclairages",()=>{
  it("déplace le calque et sa lampe en Y monde, sans effet sur une lampe voisine ou l'original",()=>{
    const {monde,maillage,lampe,indep}=montage(), y=maillage.getWorldPosition(new Vector3()).y;
    const controle=brancherCalquesLecteur(scene,monde,new Map([["local1",lampe]]))!;
    controle.poser(1/6,false);
    expect(maillage.getWorldPosition(new Vector3()).y).toBeCloseTo(y+5);
    expect(lampe.position.y).toBeCloseTo(10);
    expect(indep.position.y).toBe(2);
    expect(controle.parLocal("local1")?.decalageM).toBeCloseTo(5);
    controle.poser(.5,false);
    expect(maillage.visible).toBe(false);expect(lampe.visible).toBe(false);expect(indep.visible).toBe(true);
    controle.poser(1/6,true);expect(lampe.position.y).toBe(15);
    controle.poser(1/6,false);expect(lampe.position.y).toBeCloseTo(10);
    controle.poser(1,false);expect(lampe.position.y).toBe(5);expect(lampe.visible).toBe(true);
    expect(maillage.position.toArray()).toEqual([1,2,3]);expect(controle.parLocal("local1")).toBeUndefined();
  });
  it("une référence manquante, imbriquée ou non déclarée ne change rien",()=>{
    const {monde,maillage,lampe}=montage(), lampes=new Map([["local1",lampe]]);
    const inconnu=new Group();inconnu.userData.fadi={calquePresentation:"autre"};monde.add(inconnu);
    expect(brancherCalquesLecteur(scene,monde,lampes)).toBeNull();
    const imbrique=new Group();imbrique.userData.fadi={calquePresentation:"terrain"};monde.remove(inconnu);maillage.add(imbrique);
    expect(brancherCalquesLecteur(scene,monde,lampes)).toBeNull();
    maillage.remove(imbrique); maillage.removeFromParent();
    expect(brancherCalquesLecteur(scene,monde,lampes)).toBeNull();
    expect(lampe.position.y).toBe(5);
  });
  it("les objets d'une même balise bougent ensemble",()=>{
    const {monde,maillage}=montage(), second=new Group();
    second.userData.fadi={calquePresentation:"terrain"};monde.add(second);monde.updateMatrixWorld(true);
    const y=maillage.getWorldPosition(new Vector3()).y;
    brancherCalquesLecteur(scene,monde,new Map())!.poser(1/6,false);
    expect(maillage.getWorldPosition(new Vector3()).y).toBeCloseTo(y+5);
    expect(second.position.y).toBeCloseTo(5);
  });
  it("le producteur natif et le vrai chargeur glTF donnent la même clé en versions complète/allégée",async()=>{
    const g=creerGroupeDepuisFaces(modeleVide(),[[[v3(0,0,0),v3(1,0,0),v3(1,1,0),v3(0,1,0)]]],{nom:"Témoin",tolerance:1e-6});
    const m=accepterPlanDeVol(g.modele,{plans:plansNative,champDeVision:50});
    const a={...animation,calques:[{id:"terrain",locaux:[]}]};
    const originale=preparerScenePresentation(m);
    const produite=preparerScenePresentation(m,{calquesC2:{animation:a,occurrences:new Map([[g.occurrence,"terrain"]])}});
    for(const v of [produite.complete,produite.allegee]){
      const s=lireSceneLecteur(v.json)!;
      expect(s.animationCalquesC2).toEqual(a);
      const octets=glbDeScene(v);
      const result=await new GLTFLoader().parseAsync(octets.buffer.slice(octets.byteOffset,octets.byteOffset+octets.byteLength) as ArrayBuffer,"");
      const controle=brancherCalquesLecteur(s,result.scene,new Map());
      expect(controle).not.toBeNull();controle?.poser(1/6,false);
      let position:number|undefined;
      result.scene.traverse(o=>{if(o.userData.fadi?.calquePresentation==="terrain")position=o.getWorldPosition(new Vector3()).y;});
      expect(position).toBeCloseTo(5);
    }
    const impossible=preparerScenePresentation(m,{calquesC2:{animation:a,occurrences:new Map([["absent","terrain"]])}});
    expect(glbDeScene(impossible.complete)).toEqual(glbDeScene(originale.complete));
  });
});
