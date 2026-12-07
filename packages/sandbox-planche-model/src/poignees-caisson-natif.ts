import { definirDonneesDefinition, definirPanneau, grouperVide, type Id, type Modele } from "./geometrie-libre.js";
import { pointsPoignee, referenceFacadeQualifiee, type PoigneeFacade, type RectangleFacade, type ReferenceFacade } from "./facades-caisson.js";
import { poserPanneau } from "./panneaux-bois.js";
import { v3, type Vec3 } from "./vecteur.js";

const OK = (x:number) => Number.isFinite(x) && x > 1e-7;
const AXES=[v3(1,0,0),v3(0,1,0),v3(0,0,1)] as const;
const ids = (m:Modele, materiaux:readonly Id[]) => materiaux.every(id=>!!m.annotations?.materiaux[id]);
type Pose = { readonly ok:true; readonly modele:Modele; readonly occurrence:Id } | { readonly ok:false; readonly motif:"selection"|"cotes"|"source" };
export function bloc(m:Modele, dans:Id, origine:Vec3, dimensions:Vec3, matiere:Id, nom:string, reference?:ReferenceFacade, mince:0|1|2=2):Modele|null {
  const L=(mince+1)%3, l=(mince+2)%3, d=[dimensions.x,dimensions.y,dimensions.z];
  const r=poserPanneau(m,{origine,x:AXES[L]!,y:AXES[l]!,z:AXES[mince]},{longueur:d[L]!,largeur:d[l]!,epaisseur:d[mince]!},{dans,materiau:matiere,nom});
  if(!r.ok)return null;
  if(!reference)return r.modele;
  return definirDonneesDefinition(definirPanneau(r.modele,r.definition,undefined).modele,r.definition,
    {bois:{format:"quincaillerie/1",reference}}).modele;
}

export interface ProfilPoignee extends PoigneeFacade {
  readonly reference:ReferenceFacade;
  readonly largeurPied:number;
  readonly hauteurPied:number;
  readonly projection:number;
  readonly hauteurBarre:number;
  readonly epaisseurBarre:number;
  readonly matiere:Id;
}

/** Les points d'attache restent des métadonnées d'implantation, sans perçage supposé. */
export function poserPoigneeNative(m:Modele, facade:Id, face:RectangleFacade, p:ProfilPoignee):Pose {
  if(!referenceFacadeQualifiee(p.reference) || !ids(m,[p.matiere]))return {ok:false,motif:"source"};
  const a=pointsPoignee(face,p);
  if(!a || ![p.largeurPied,p.hauteurPied,p.projection,p.hauteurBarre,p.epaisseurBarre].every(OK)
    || p.epaisseurBarre>=p.projection || p.largeurPied>p.entraxe || a[0].x-p.largeurPied/2<face.x.debut || a[1].x+p.largeurPied/2>face.x.fin
    || a[0].z-Math.max(p.hauteurPied,p.hauteurBarre)/2<face.z.debut || a[0].z+Math.max(p.hauteurPied,p.hauteurBarre)/2>face.z.fin)
    return {ok:false,motif:"cotes"};
  const cible=Object.values(m.racine.occurrences).some(x=>x.id===facade)
    || Object.values(m.definitions).some(d=>!!d.contenu.occurrences[facade]);
  if(!cible)return {ok:false,motif:"selection"};
  const g=grouperVide(m,{dans:facade,nom:"Poignée"});
  let modele:Modele|null=g.modele;
  for(const pied of a){
    modele=modele&&bloc(modele,g.occurrence,v3(pied.x-p.largeurPied/2,-(p.projection-p.epaisseurBarre),pied.z-p.hauteurPied/2),
     v3(p.largeurPied,p.projection-p.epaisseurBarre,p.hauteurPied),p.matiere,"Fixation de poignée",p.reference);
  }
  modele=modele&&bloc(modele,g.occurrence,v3(a[0].x-p.largeurPied/2,-p.projection,a[0].z-p.hauteurBarre/2),
    v3(p.entraxe+p.largeurPied,p.epaisseurBarre,p.hauteurBarre),p.matiere,"Barre de poignée",p.reference);
  if(!modele)return {ok:false,motif:"cotes"};
  return {ok:true,modele:definirDonneesDefinition(modele,g.definition,{bois:{format:"poignee/1",reference:p.reference,attaches:a}}).modele,occurrence:g.occurrence};
}
