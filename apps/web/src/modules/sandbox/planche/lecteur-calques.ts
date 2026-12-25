import { Vector3, type Object3D } from "three";
import { cleDuPlan, preparerCalquesC2, progressionDuPlan, type SceneLecteur } from "@parcours/sandbox-planche-model";

/** Calques et éclairages du lecteur seulement. Ne change ni les données du modèle ni la direction du soleil. */
export function brancherCalquesLecteur(s:SceneLecteur,racine:Object3D,lampes:ReadonlyMap<string,Object3D>) {
  const animation=s.animationCalquesC2;
  if(!animation)return null;
  const connus=new Set(animation.calques.map(c=>c.id));
  const poses=preparerCalquesC2(s,connus,animation.chapitres);
  if(!poses)return null;
  const noeuds=new Map<string,Object3D[]>();
  let incoherent=false;
  racine.traverse(o=>{
    const id:unknown=o.userData.fadi?.calquePresentation;
    if(id===undefined)return;
    if(typeof id!=="string"||!connus.has(id)||o===racine){incoherent=true;return;}
    // Plusieurs objets peuvent porter la même balise : ils bougent ensemble.
    noeuds.set(id,[...(noeuds.get(id)??[]),o]);
  });
  if(incoherent||noeuds.size!==connus.size)return null;
  for(const o of [...noeuds.values()].flat()){
    for(let p=o.parent;p&&p!==racine;p=p.parent)if(p.userData.fadi?.calquePresentation!==undefined)return null;
  }
  const base=(o:Object3D)=>{
    const visible=o.visible, origine=o.position.clone(), parent=o.parent;
    if(parent&&(!Number.isFinite(parent.matrixWorld.determinant())||Math.abs(parent.matrixWorld.determinant())<1e-12)) return null;
    const axe=parent?parent.worldToLocal(new Vector3(0,1,0)).sub(parent.worldToLocal(new Vector3())):new Vector3(0,1,0);
    return {bouger:(decalage:number,afficher:boolean)=>{
      o.position.copy(origine).addScaledVector(axe,decalage);
      o.visible=visible&&afficher;
    }};
  };
  const groupes=new Map<string,NonNullable<ReturnType<typeof base>>[]>();
  const localVersCalque=new Map<string,string>();
  for(const ref of animation.calques){
    const l:NonNullable<ReturnType<typeof base>>[]=[];
    for(const o of noeuds.get(ref.id)!){const b=base(o);if(!b)return null;l.push(b);}
    for(const local of ref.locaux){
      localVersCalque.set(local,ref.id);
      const lampe=lampes.get(local);
      if(lampe){const assise=base(lampe);if(!assise)return null;l.push(assise);}
    }
    groupes.set(ref.id,l);
  }
  const cles=s.plans.map(cleDuPlan);
  let dernierePose:number|undefined, dernierMode:boolean|undefined;
  let courant=new Map<string,{readonly visible:boolean;readonly decalageM:number}>();
  return {
    poser(t:number,reduit:boolean){
      if(dernierePose===t&&dernierMode===reduit)return null;
      dernierePose=t;dernierMode=reduit;
      courant=new Map(poses(t,reduit).map(p=>[p.calqueId,p]));
      for(const [id,ensemble] of groupes){
        const p=courant.get(id);
        for(const o of ensemble)o.bouger(p?.decalageM??0,p?.visible??true);
      }
      // Témoin observable, comme celui de la caméra : ce qui est réellement posé.
      return [...courant].map(([id,p])=>`${id}:${p.visible?p.decalageM.toFixed(2):"-"}`).join(" ");
    },
    /** Où ce plan mène les calques, à la fin de leur mouvement. */
    arrivee(p:SceneLecteur["plans"][number]){return poses(s.vol.plans.length===1?1:progressionDuPlan(s,cles.indexOf(cleDuPlan(p))),true);},
    /** Pose du calque `id` en ce moment ; `undefined` : à sa place. */
    pose(id:string){return courant.get(id);},
    parLocal(local:string){const id=localVersCalque.get(local);return id?courant.get(id):undefined;},
  };
}
