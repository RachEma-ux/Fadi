import {facadesEchelleCommune,titreFacadePlacee,type FacadePlacee} from "./facades-communes.js";
import {disposerFacadesC24,type RectanglePapierC24} from "./disposition-facades-c24.js";
import {ajouterFenetre,composerFeuille,largeurTexteFeuille,type LibellesFeuille} from "./feuilles.js";
import type {Id,Modele} from "./geometrie-libre.js";

export function preparerFacadesC24(m: Modele, feuille: Id, echelle: number, libelles: LibellesFeuille) {
  const f=m.annotations?.feuilles?.[feuille];
  const non=(erreur:"absent"|"occupee"|"format"|"vide"|"echelle")=>({ok:false as const,erreur,modele:m});
  if (!f) return non("absent");
  // Une feuille déjà habillée (note, symbole, flèche, tableau de points, cote de contrôle) n'est pas vide : la pose
  // des quatre façades ne sait pas éviter ces habillages, elle est donc refusée plutôt que de les chevaucher.
  const habillee=!!(f.habillages?.length || f.symboles?.length || f.fleches?.length || f.controles?.length || f.tableauPoints);
  if (f.fenetres.length || f.rouleau !== undefined || habillee) return non("occupee");
  const zone=composerFeuille(m,{...f,reperes:true},libelles).zones?.dessin;
  if (!zone) return non("format");
  const r=facadesEchelleCommune(m,echelle);
  if (!r.ok) return non(r.erreur);
  const [a,b,c,d]=r.facades.vues.map(({id,axeVue,cadre}):FacadePlacee=>({id,axeVue,cadre,repere:r.facades.repere}));
  if (!a || !b || !c || !d) return non("vide");
  const taille=f.sortie?.style==="permis"?f.sortie.permis?.titres ?? 3.5:f.textes?.titres ?? 3.5;
  const largeur=(x:FacadePlacee,i:number)=>largeurTexteFeuille(`${i} — ${titreFacadePlacee(x,libelles.facadesPlacees)} · 1:${echelle}`,taille);
  const h=4+taille*2;
  const poses=disposerFacadesC24(zone,a.cadre.largeur*1000/echelle,a.cadre.hauteur*1000/echelle,[h,h,h,h],[largeur(a,1),largeur(b,2),largeur(c,3),largeur(d,4)]);
  if (!poses) return non("format");
  let courant=m;
  const apercu:{fenetre:string;cadre:RectanglePapierC24;titre:string}[]=[];
  for(const [i,facade] of [a,b,c,d].entries()){
    const cadre=poses[i]!;
    const w=ajouterFenetre(courant,feuille,{scene:null,coupe:"aucune",nature:"facade",facade,echelle,x:cadre.x,y:cadre.y,cotesModele:false});
    if (!w.ok) return non(w.erreur==="echelle"?"echelle":"format");
    courant=w.modele;
    apercu.push({fenetre:w.id,cadre,titre:titreFacadePlacee(facade,libelles.facadesPlacees)});
  }
  const rendu=composerFeuille(courant,courant.annotations!.feuilles![feuille]!,libelles);
  if (rendu.fenetres.length!==4 || rendu.fenetres.some(v=>v.depasse||v.vide)) return non("format");
  return {ok:true as const,modele:courant,zone,apercu,echelle,repere:r.facades.repere};
}
