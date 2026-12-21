/** F08.6 : pose de caissons sourcés et pièces longitudinales dans un seul groupe de la scène. */
import { ajouterSegment, contexte, definirDonneesDefinition, effacerAretes, grouperVide, peindreOccurrences, poserPiecesSurAretes, remplacerFaces, transformer, type FaceExplicite, type Id, type Matrice4, type Modele } from "./geometrie-libre.js";
import { poserCaissonNatif, type MatiereCaisson } from "./caissons-bois-natif.js";
import { poserPanneau } from "./panneaux-bois.js";
import { ajusterFileursNiche, planifierLineaire, type CotesLineaire, type LargeurSourcable } from "./lineaire-caissons.js";
import { contourReservations, panneauAdapteAuPlan, type PointPlanBois, type ReservationPlateau } from "./panneaux-decoupes-bois.js";
import { v3, cross, len, normalize, sub, AXE_Z, type Vec3 } from "./vecteur.js";
import { PLACEMENT_DEFAUT } from "./profiles.js";
import type { CotesCaisson } from "./caissons-bois.js";

export interface LignePosee {
  readonly a:Vec3;
  readonly b:Vec3;
}
export interface PieceLongitudinale {
  readonly epaisseur:number;
  readonly profondeur:number;
}
export interface PiecesContinues {
  readonly plateau?:PieceLongitudinale & { readonly reserves?: readonly ReservationPlateau[] };
  readonly plinthe?:{ readonly epaisseur:number; readonly hauteur:number };
  readonly corniche?:{ readonly epaisseur:number; readonly hauteur:number };
  readonly credence?:{ readonly epaisseur:number; readonly hauteur:number };
  readonly socle?:PieceLongitudinale;
}
export interface ConfigurationLineaire {
  readonly cotes: Omit<CotesLineaire,"longueur">;
  readonly refs: readonly LargeurSourcable[];
  readonly module: Omit<CotesCaisson,"largeur">;
  readonly matiere:MatiereCaisson;
  readonly pieces:PiecesContinues;
  /** Épaisseur choisie des planches de fileur ; aucune valeur implicite si le reste est positif. */
  readonly epaisseurFileur?:number;
  /** Mesure de l’arrière de la niche, déportée le long de l’axe du linéaire. */
  readonly niche?:{ readonly largeurArriere:number; readonly deportGaucheArriere:number; readonly profondeur:number };
}
export type ResultatLineaireNatif = { readonly ok:true; readonly modele:Modele; readonly occurrence:Id; readonly alerteSeuil:boolean }
  | { readonly ok:false; readonly motif:"cotes"|"catalogue"|"emprise"|"complexite"|"module"|"fileur"|"piece"|"niche"|"reservations" };

function dansLigne(l:LignePosee): { readonly longueur:number; readonly M:Matrice4 } | null {
  if (![l.a.x,l.a.y,l.a.z,l.b.x,l.b.y,l.b.z].every(Number.isFinite) || Math.abs(l.a.z-l.b.z)>1e-7) return null;
  const u=sub(l.b,l.a), longueur=len(u);
  if (!(longueur>1e-7)) return null;
  const x=normalize(v3(u.x,u.y,0)),y=cross(AXE_Z,x);
  const a=l.a;
  return { longueur, M:[x.x,y.x,0,a.x,x.y,y.y,0,a.y,0,0,1,a.z,0,0,0,1] };
}

/** Prisme vertical d'un fileur : épaisseur d'origine conservée dans les métadonnées de débit. */
function taillerFileur(m:Modele,id:Id,h:number,e:number,points:readonly PointPlanBois[]):Modele|null {
  if(!(h>0)||!(e>0))return null;
  // Le contour arrive cyclé pour (x, z) ; x × z = -y. Poser le bas, le haut et les faces d'enveloppe.
  const uniques=points.filter((q,i)=>!i || Math.hypot(q[0]-points[i-1]![0],q[1]-points[i-1]![1])>1e-7);
  if(uniques.length>3 && Math.hypot(uniques[0]![0]-uniques.at(-1)![0],uniques[0]![1]-uniques.at(-1)![1])<=1e-7)uniques.pop();
  if(uniques.length<3)return null;
  const bas=uniques.map(p=>v3(p[0],0,p[1])),haut=uniques.map(p=>v3(p[0],h,p[1]));
  // Le flip e-y de l'appelant inverse la boucle et la normale initiale pointe +y.
  const faces:FaceExplicite[]=[{boucles:[[...bas].reverse()],normale:v3(0,-1,0)},{boucles:[haut],normale:v3(0,1,0)}];
  for(let i=0;i<bas.length;i++){
    const j=(i+1)%bas.length;
    faces.push({boucles:[[bas[i]!,bas[j]!,haut[j]!,haut[i]!]],normale:normalize(cross(sub(bas[j]!,bas[i]!),sub(haut[i]!,bas[i]!)))});
  }
  return remplacerFaces(m,Object.keys(contexte(m,id).faces),faces,[],{dans:id}).modele;
}

/** Même calcul en aperçu et au moment de la pose, sans référence à la scène. */
export function planLineaireDansNiche(L:number,p:ConfigurationLineaire){
  const niche=p.niche;
  if(niche && (![niche.largeurArriere,niche.deportGaucheArriere,niche.profondeur].every(Number.isFinite)
      || niche.profondeur < p.module.profondeur || niche.largeurArriere<=0)) return {ok:false as const,motif:"niche" as const};
  const debut=niche?Math.max(0,niche.deportGaucheArriere):0;
  const fin=niche?Math.min(L,niche.deportGaucheArriere+niche.largeurArriere):L;
  if(fin<=debut)return {ok:false as const,motif:"niche" as const};
  const plan=planifierLineaire({...p.cotes,longueur:Math.round((fin-debut)*1e6)/1e6},p.refs);
  if(!plan.ok)return plan;
  const emprise={debut:debut+plan.gauche,fin:fin-plan.droite};
  const fileurs=niche?ajusterFileursNiche({largeurAvant:L,largeurArriere:niche.largeurArriere,deportGaucheArriere:niche.deportGaucheArriere},emprise):null;
  if(niche && !fileurs)return {ok:false as const,motif:"niche" as const};
  return {ok:true as const,plan,emprise,debut,fileurs};
}

export function poserLineaireNatif(m:Modele, l:LignePosee, p:ConfigurationLineaire, dans?:Id): ResultatLineaireNatif {
  const mesure=dansLigne(l);
  if(!mesure)return {ok:false,motif:"cotes"};
  const L=mesure.longueur;
  const previs=planLineaireDansNiche(L,p);
  if(!previs.ok)return previs;
  const { plan, emprise, debut, fileurs }=previs, niche=p.niche;
  if ((emprise.debut>1e-7 || L-emprise.fin>1e-7 || (fileurs && (fileurs.gauche.arriere>1e-7 || fileurs.droite.arriere>1e-7))) && !(Number.isFinite(p.epaisseurFileur) && p.epaisseurFileur!>0)) return {ok:false,motif:"fileur"};
  const mat=p.matiere;
  if(!m.annotations?.materiaux[mat.id])return {ok:false,motif:"module"};
  const o=dans===undefined?{}:{dans};
  const g=grouperVide(m,{...o,genre:"composant",nom:"Linéaire de caissons"});
  let modele=g.modele;
  for(const x of plan.modules){
    const r={origine:v3(x.debut+debut,0,0),x:v3(1,0,0),y:v3(0,1,0),z:AXE_Z};
    const caisson=poserCaissonNatif(modele,r,{...p.module,largeur:x.fin-x.debut},mat,g.occurrence);
    if(!caisson.ok)return {ok:false,motif:"module"};
    modele=definirDonneesDefinition(caisson.modele,caisson.definition,{...caisson.modele.definitions[caisson.definition]!.donnees,
      "bois-lineaire":{format:"reference-module/1",largeur:x.fin-x.debut,reference:x.ref}}).modele;
  }
  const piece=(nom:string, x:number, y:number, z:number, L:number, h:number, e:number, verticale=false)=>{
    const u=v3(1,0,0),v=verticale?AXE_Z:v3(0,1,0);
    const r=poserPanneau(modele,{origine:v3(x,y,z),x:u,y:v,z:cross(u,v)},{longueur:L,largeur:h,epaisseur:e},{dans:g.occurrence,materiau:mat.id,nom});
    if(!r.ok)return null;
    modele=r.modele;
    return r.occurrence;
  };
  /** Chemin commun à « Profilés depuis des arêtes » ; le segment de construction est retiré. */
  const profil=(nom:string, y:number,z:number,L:number,epaisseur:number,hauteur:number)=>{
    if(![L,epaisseur,hauteur].every(x=>Number.isFinite(x)&&x>1e-7))return false;
    const avant=ajouterSegment(modele,v3(0,y-epaisseur/2,z+hauteur/2),v3(L,y-epaisseur/2,z+hauteur/2),{dans:g.occurrence});
    const c=contexte(avant.modele,g.occurrence);
    const aretes=avant.rapport.crees.filter(id=>!!c.aretes[id]);
    if(aretes.length!==1)return false;
    const Y=epaisseur/2,Z=hauteur/2;
    const r=poserPiecesSurAretes(avant.modele,aretes,
      {exterieur:[{y:-Y,z:-Z},{y:Y,z:-Z},{y:Y,z:Z},{y:-Y,z:Z}],trous:[]},PLACEMENT_DEFAUT,
      {dans:g.occurrence,designation:nom,source:{genre:"saisie"},lier:false,onglets:false});
    const couleur=peindreOccurrences(r.modele,r.occurrences,mat.id,{dans:g.occurrence});
    modele=effacerAretes(couleur.modele,aretes,{dans:g.occurrence}).modele;
    return r.occurrences.length===1;
  };
  const H=p.module.hauteur, P=p.module.profondeur;
  if(fileurs && niche){
    const e=p.epaisseurFileur ?? 0;
    if(e > niche.profondeur)return {ok:false,motif:"fileur"};
    for(const cote of ["gauche","droite"] as const){
      const a=fileurs[cote].avant, b=a+(fileurs[cote].arriere-a)*e/niche.profondeur;
      const largeur=Math.max(a,b);
      if(largeur<=1e-7)continue;
      const c=cote==="gauche"?[[0,0],[a,0],[a,e],[a-b,e]]:[[0,0],[a,0],[b,e],[0,e]];
      const xMin=Math.min(...c.map(q=>q[0]!));
      // Fileur de façade : le trait débillardé suit l'interpolation du mur dans la vraie épaisseur.
      const origine=cote==="gauche"?xMin:emprise.fin+xMin;
      const po=poserPanneau(modele,{origine:v3(origine,e,0),x:v3(1,0,0),y:AXE_Z,z:v3(0,-1,0)},
        {longueur:largeur,largeur:H,epaisseur:e},{dans:g.occurrence,materiau:mat.id,nom:cote==="gauche"?"Fileur gauche de niche":"Fileur droit de niche"});
      if(!po.ok)return {ok:false,motif:"fileur"};
      // À z locale 0/e (arrière/avant de pièce), les coupes verticales ont des largeurs différentes.
      // Construire le profil de l'épaisseur dans le repère du dessin, puis le remettre vers le panneau arbitré.
      const modeleFileur=taillerFileur(po.modele,po.occurrence,H,e,c.map(q=>[q[0]!-xMin,e-q[1]!] as const));
      if(!modeleFileur)return {ok:false,motif:"fileur"};
      modele=modeleFileur;
    }
  }else{
    if(plan.gauche>1e-7 && !piece("Fileur gauche",0,0,0,plan.gauche,H,p.epaisseurFileur!,true))return {ok:false,motif:"fileur"};
    if(plan.droite>1e-7 && !piece("Fileur droit",L-plan.droite,0,0,plan.droite,H,p.epaisseurFileur!,true))return {ok:false,motif:"fileur"};
  }
  const { plateau,plinthe,corniche,credence,socle }=p.pieces;
  if(plateau){
    const id=piece("Plan de travail",0,0,H,L,plateau.profondeur,plateau.epaisseur);
    if(!id)return {ok:false,motif:"piece"};
    if(plateau.reserves?.length){
      const trous=contourReservations(L,plateau.profondeur,plateau.reserves);
      if(!trous)return {ok:false,motif:"reservations"};
      const couronne=panneauAdapteAuPlan(modele,id,plateau.epaisseur,[[0,0],[L,0],[L,plateau.profondeur],[0,plateau.profondeur]],trous);
      if(!couronne)return {ok:false,motif:"reservations"};
      modele=couronne;
    }
  }
  if(socle && !piece("Socle continu",0,0,-socle.epaisseur,L,socle.profondeur,socle.epaisseur))return {ok:false,motif:"piece"};
  if(plinthe && !profil("Plinthe continue",0,-plinthe.hauteur,L,plinthe.epaisseur,plinthe.hauteur))return {ok:false,motif:"piece"};
  if(corniche && !profil("Corniche continue",0,H+(plateau?.epaisseur??0),L,corniche.epaisseur,corniche.hauteur))return {ok:false,motif:"piece"};
  if(credence && !piece("Crédence continue",0,P,H+(plateau?.epaisseur??0),L,credence.hauteur,credence.epaisseur,true))return {ok:false,motif:"piece"};
  modele=transformer(modele,[g.occurrence],mesure.M,o).modele;
  modele=definirDonneesDefinition(modele,g.definition,{bois:{format:"lineaire/1",mesure:mesure.longueur,modules:plan.modules,pieces:p.pieces}}).modele;
  if(Object.keys(contexte(modele,g.occurrence).occurrences).length<plan.modules.length)return {ok:false,motif:"piece"};
  return {ok:true,modele,occurrence:g.occurrence,alerteSeuil:plan.alerteSeuil};
}
