/** F08.5 — représentation native des tiroirs, coulisses et poignées. Les perçages sont traités par F08.7. */
import { contexte, definirDonneesDefinition, effacerEntites, grouperVide, remplacerContenuDefinition, transformer, type Id, type Matrice4, type Modele } from "./geometrie-libre.js";
import { mesurerBoitePourCaisson, type AxesBoiteCaisson } from "./caissons-bois-natif.js";
import { cotesTiroir, referenceFacadeQualifiee, type ReferenceFacade } from "./facades-caisson.js";
import { bloc } from "./poignees-caisson-natif.js";
import { v3, type Vec3 } from "./vecteur.js";

const OK = (x:number) => Number.isFinite(x) && x > 1e-7;
type Pose = { readonly ok:true; readonly modele:Modele; readonly occurrence:Id } | { readonly ok:false; readonly motif:"selection"|"cotes"|"source" };
const ids = (m:Modele, materiaux:readonly Id[]) => materiaux.every(id=>!!m.annotations?.materiaux[id]);

export interface CoulisseTiroir {
  readonly reference: ReferenceFacade;
  readonly jeuLateral:number;
  readonly jeuHaut:number;
  readonly recul:number;
  readonly longueur:number;
  readonly epaisseur:number;
  readonly hauteur:number;
  readonly altitude:number;
}
export interface ParametresTiroir {
  readonly coulisse: CoulisseTiroir;
  readonly matiere:Id;
  readonly matiereCoulisses:Id;
  readonly epaisseurParois:number;
  readonly epaisseurFond:number;
}

export function convertirBoiteEnTiroir(m:Modele, id:Id, axes:AxesBoiteCaisson, p:ParametresTiroir, dans?:Id):Pose {
  const b=mesurerBoitePourCaisson(m,id,axes,dans);
  const o=dans===undefined?{}:{dans};
  const occ=contexte(m,dans).occurrences[id];
  if(!b || !occ)return {ok:false,motif:"selection"};
  if(!referenceFacadeQualifiee(p.coulisse.reference) || !ids(m,[p.matiere,p.matiereCoulisses]))return {ok:false,motif:"source"};
  const c=cotesTiroir(b,p.coulisse), e=p.epaisseurParois, f=p.epaisseurFond, a=p.coulisse;
  if(!c || ![e,f,a.longueur,a.epaisseur,a.hauteur].every(OK) || !Number.isFinite(a.altitude) || a.altitude<0 ||
     c.largeur<=2*e || c.profondeur<=2*e || c.hauteur<=f || a.longueur>c.profondeur || a.altitude+a.hauteur>c.hauteur || a.epaisseur>a.jeuLateral)
    return {ok:false,motif:"cotes"};
  const g=grouperVide(m,{...o,genre:"composant",nom:"Tiroir"});
  let modele:Modele|null=g.modele;
  const x=a.jeuLateral, L=c.largeur,P=c.profondeur,H=c.hauteur;
  const parois: readonly [string,Vec3,Vec3,0|1|2][]=[
    ["Fond du tiroir",v3(x,0,0),v3(L,P,f),2],
    ["Joue gauche du tiroir",v3(x,0,f),v3(e,P,H-f),0],
    ["Joue droite du tiroir",v3(x+L-e,0,f),v3(e,P,H-f),0],
    ["Traverse avant du tiroir",v3(x+e,0,f),v3(L-2*e,e,H-f),1],
    ["Traverse arrière du tiroir",v3(x+e,P-e,f),v3(L-2*e,e,H-f),1],
  ];
  for(const [nom,origine,dimensions,mince] of parois) modele=modele&&bloc(modele,g.occurrence,origine,dimensions,p.matiere,nom,undefined,mince);
  for(const t of [x-a.epaisseur,x+L]) modele=modele&&bloc(modele,g.occurrence,v3(t,0,a.altitude),v3(a.epaisseur,a.longueur,a.hauteur),p.matiereCoulisses,"Coulisse",a.reference);
  if(!modele)return {ok:false,motif:"cotes"};
  const {origine:r,x:u,y:v,z:w}=b.repere;
  const M:Matrice4=[u.x,v.x,w.x,r.x,u.y,v.y,w.y,r.y,u.z,v.z,w.z,r.z,0,0,0,1];
  modele=transformer(modele,Object.keys(contexte(modele,g.occurrence).occurrences),M,{dans:g.occurrence}).modele;
  modele=remplacerContenuDefinition(modele,id,contexte(modele,g.occurrence),o).modele;
  modele=effacerEntites(modele,[g.occurrence],o).modele;
  modele=definirDonneesDefinition(modele,occ.definition,{...(modele.definitions[occ.definition]?.donnees??{}),bois:{format:"tiroir/1",cotes:c,coulisse:a.reference}}).modele;
  return {ok:true,modele,occurrence:id};
}

export { poserPoigneeNative, type ProfilPoignee } from "./poignees-caisson-natif.js";
