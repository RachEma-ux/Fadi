import { ecrireRacineEtAnnotations, newell, nombreOccurrences, rendreUnique, type Id, type Matrice4, type Modele } from "./geometrie-libre.js";
import { boiteDefinition, contexteFormule, definirDynamique, estAvisDynamique, estComposantDynamique, evaluerParametres, type ErreurDynamique } from "./composants-dynamiques.js";
import { cross,dot,len,normalize,sub,v3,type Vec3 } from "./vecteur.js";

/** Boucle extérieure et repère de pose, en unités natives de la Planche. */
export interface FaceAjustement {
  readonly contour: readonly Vec3[];
  readonly direction?: Vec3;
}
export interface CadreAjustement {
  readonly origine:Vec3;
  readonly x:Vec3;
  readonly y:Vec3;
  readonly z:Vec3;
  readonly largeur:number;
  readonly hauteur:number;
}
export type MotifAjustement="face-invalide"|"faces-non-paralleles"|"faces-confondues";
export type ResultatAjustement= {readonly ok:true;readonly cadre:CadreAjustement} | {readonly ok:false;readonly raison:MotifAjustement};
const tol=1e-7;
const mult=(u:Vec3,a:number)=>v3(u.x*a,u.y*a,u.z*a);
const add=(a:Vec3,b:Vec3)=>v3(a.x+b.x,a.y+b.y,a.z+b.z);
const finite=(p:Vec3)=>[p.x,p.y,p.z].every(Number.isFinite);
const invalide={ok:false,raison:"face-invalide"} as const;

/** Mesure de la face dans son plan réel, sans projection écran ni hypothèse horizontale/verticale. */
export function mesurerFaceAjustement(f:FaceAjustement):ResultatAjustement {
  if(f.contour.length<3||!f.contour.every(finite)||(f.direction&&!finite(f.direction)))return invalide;
  const ancre=f.contour[0]!;
  const relatif=f.contour.map(p=>sub(p,ancre)); // robuste aux grandes coordonnées de projet
  const n=newell(relatif), puissance=len(n);
  if(!Number.isFinite(puissance)||puissance<tol*tol)return invalide;
  const z=normalize(n);
  if(relatif.some(p=>Math.abs(dot(p,z))>tol))return invalide;
  const tangent=f.direction?sub(f.direction,mult(z,dot(f.direction,z))):relatif.find(p=>len(p)>tol);
  if(!tangent||len(tangent)<=tol)return invalide;
  const x=normalize(tangent), y=cross(z,x);
  let xmin=Infinity,ymin=Infinity,xmax=-Infinity,ymax=-Infinity;
  for(const p of relatif){
    const u=dot(p,x),v=dot(p,y);
    xmin=Math.min(xmin,u);xmax=Math.max(xmax,u);ymin=Math.min(ymin,v);ymax=Math.max(ymax,v);
  }
  if(!(xmax-xmin>tol&&ymax-ymin>tol))return invalide;
  return {ok:true,cadre:{origine:add(ancre,add(mult(x,xmin),mult(y,ymin))),x,y,z,largeur:xmax-xmin,hauteur:ymax-ymin}};
}

/** Largeur entre deux faces parallèles, dans la normale de la première ; ne mesure jamais l’écart entre deux coins. */
export function mesurerEntreFaces(a:FaceAjustement,b:FaceAjustement):
  {readonly ok:true;readonly distance:number;readonly normale:Vec3}|{readonly ok:false;readonly raison:MotifAjustement} {
  const r=mesurerFaceAjustement(a),s=mesurerFaceAjustement(b);
  if(!r.ok)return r;if(!s.ok)return s;
  if(len(cross(r.cadre.z,s.cadre.z))>tol)return {ok:false,raison:"faces-non-paralleles"};
  const delta=dot(sub(b.contour[0]!,a.contour[0]!),r.cadre.z);
  if(!Number.isFinite(delta)||Math.abs(delta)<=tol)return {ok:false,raison:"faces-confondues"};
  return {ok:true,distance:Math.abs(delta),normale:mult(r.cadre.z,Math.sign(delta))};
}

export type CibleAjustementDynamique =
  | {readonly type:"face";readonly face:FaceAjustement}
  | {readonly type:"entre";readonly premiere:FaceAjustement;readonly seconde:FaceAjustement};
export type MotifPoseDynamique = MotifAjustement | "selection" | "geometrie" | "regle" | "dimension";
export type ResultatPoseDynamique =
  | {readonly ok:true;readonly modele:Modele;readonly cadre:CadreAjustement;readonly largeur:number;readonly hauteur?:number}
  | {readonly ok:false;readonly raison:MotifPoseDynamique;readonly erreurs?:readonly ErreurDynamique[]};
const cleX="LenX", cleY="LenY";
const colonne=(m:Matrice4,i:number)=>v3(m[i]!,m[i+4]!,m[i+8]!);
const egal=(x:unknown,y:number)=>typeof x==="number"&&Number.isFinite(x)&&Math.abs(x-y)<=tol*Math.max(1,y);

export function definirPoseDynamique(m:Modele,id:Id,cible:CibleAjustementDynamique):ResultatPoseDynamique {
  const o=m.racine.occurrences[id],d=o?m.definitions[o.definition]:undefined;
  if(!o||o.verrouille||o.masquee||o.copieDe||!d?.dynamique||d.genre!=="composant")return {ok:false,raison:"selection"};
  const M=o.transformation, echelles=[len(colonne(M,0)),len(colonne(M,1)),len(colonne(M,2))] as const;
  if(echelles.some(s=>!(s>tol)||!Number.isFinite(s))||!M.every(Number.isFinite))return {ok:false,raison:"geometrie"};
  let cadre:CadreAjustement, cotes:Readonly<Record<string,number>>;
  if(cible.type==="face"){
    const r=mesurerFaceAjustement(cible.face);
    if(!r.ok)return r;
    cadre=r.cadre;cotes={[cleX]:cadre.largeur,[cleY]:cadre.hauteur};
  }else{
    const r=mesurerEntreFaces(cible.premiere,cible.seconde);
    if(!r.ok)return r;
    const x=r.normale;
    const proj=(p:Vec3)=>sub(p,mult(x,dot(x,p)));
    const ancienY=proj(colonne(M,1)), alternate=proj(colonne(M,2));
    const base=len(ancienY)>tol?ancienY:alternate;
    if(len(base)<=tol)return {ok:false,raison:"geometrie"};
    const y=normalize(base),z=cross(x,y);
    const terme=colonne(M,3),p=cible.premiere.contour[0]!;
    // L'axe X part de la première joue ; position d'origine conservée tangentiellement.
    const origine=add(terme,mult(x,dot(x,sub(p,terme))));
    cadre={origine,x,y,z,largeur:r.distance,hauteur:0};cotes={[cleX]:r.distance};
  }
  let unique:Modele;
  try{unique=nombreOccurrences(m,d.id)>1?rendreUnique(m,id).modele:m;}catch{return {ok:false,raison:"selection"};}
  const definition=unique.racine.occurrences[id]!.definition;
  const dyn=unique.definitions[definition]?.dynamique;
  if(!dyn)return {ok:false,raison:"selection"};
  const choix=new Map(Object.entries(cotes).map(([k,v])=>[k.toLowerCase(),v]));
  const parametres=dyn.parametres.map(p=>{
    const n=choix.get(p.nom.toLowerCase());
    if(n===undefined||p.valeur.trimStart().startsWith("="))return p;
    return {...p,valeur:String(n)};
  });
  for(const [nom,n] of Object.entries(cotes))if(!parametres.some(p=>p.nom.toLowerCase()===nom.toLowerCase()))parametres.push({nom,valeur:String(n)});
  const nouveau={...dyn,parametres};
  if(!estComposantDynamique(nouveau))return {ok:false,raison:"regle"};
  const p=evaluerParametres(nouveau,contexteFormule(unique,definition));
  if(p.erreurs.length)return {ok:false,raison:"regle",erreurs:p.erreurs};
  for(const [nom,n] of Object.entries(cotes)){
    const entree=parametres.find(p=>p.nom.toLowerCase()===nom.toLowerCase())!;
    if(!egal(p.valeurs[entree.nom],n))return {ok:false,raison:"dimension"};
    if(entree.option?.choix&&!entree.option.choix.some(c=>egal(Number(c.valeur),n)))return {ok:false,raison:"dimension"};
  }
  const sorti=definirDynamique(unique,definition,nouveau);
  const refusees=sorti.erreurs.filter(e=>!estAvisDynamique(e));
  if(refusees.length)return {ok:false,raison:"regle",erreurs:refusees};
  // (DC-0) Une taille affichée reprise ramène l'échelle de son axe à 1 : c'est l'échelle après redessin qui compte.
  const M2=sorti.modele.racine.occurrences[id]!.transformation;
  const echellesApres=[len(colonne(M2,0)),len(colonne(M2,1)),len(colonne(M2,2))] as const;
  const boite=boiteDefinition(sorti.modele,definition);
  if(!boite)return {ok:false,raison:"geometrie"};
  const longueurs=sub(boite.max,boite.min);
  const sx=(axe:"x"|"y",nom:typeof cleX|typeof cleY,ancienne:number)=>{
    const mesure=cotes[nom];
    if(mesure===undefined)return ancienne;
    const longueur=longueurs[axe];
    if(!(longueur>tol)||!Number.isFinite(longueur))return null;
    // Une règle absolue de cette dimension ne doit pas être contournée par une deuxième mise à l'échelle.
    if(nouveau.regles.some(r=>r.attribut===nom))return egal(longueur,mesure)?1:null;
    return mesure/longueur;
  };
  const ex=sx("x",cleX,echellesApres[0]),ey=sx("y",cleY,echellesApres[1]);
  if(ex===null||ey===null)return {ok:false,raison:"dimension"};
  const X=mult(cadre.x,ex),Y=mult(cadre.y,ey),Z=mult(cadre.z,echellesApres[2]);
  const decalage=cible.type==="face"
    ?add(add(mult(X,boite.min.x),mult(Y,boite.min.y)),mult(Z,boite.min.z))
    :mult(X,boite.min.x);
  const t=sub(cadre.origine,decalage);
  const transformation=[X.x,Y.x,Z.x,t.x,X.y,Y.y,Z.y,t.y,X.z,Y.z,Z.z,t.z,0,0,0,1];
  if(!transformation.every(Number.isFinite)||ex*ey*echellesApres[2]<=1e-12)return {ok:false,raison:"geometrie"};
  const fini=ecrireRacineEtAnnotations(sorti.modele,occurrences=>{
    const v=occurrences.get(id)!;
    occurrences.set(id,{...v,transformation});
  }).modele;
  return {ok:true,modele:fini,cadre,largeur:cadre.largeur,...(cible.type==="face"?{hauteur:cadre.hauteur}:{})};
}
