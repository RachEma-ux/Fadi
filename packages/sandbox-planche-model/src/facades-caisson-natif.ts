/** F08.5 — matérialise les façades calculées dans la scène et conserve leur occurrence en cas de remplacement. */
import { contexte, definirDonneesDefinition, effacerEntites, grouperVide, IDENTITE, remplacerContenuDefinition, transformer, type Id, type Matrice4, type Modele } from "./geometrie-libre.js";
import { poserPanneau } from "./panneaux-bois.js";
import { calculerFacades, type CadreFacade, type JeuxFacade, type RecouvrementFacade, type ReferenceFacade } from "./facades-caisson.js";
import { poserPoigneeNative, type ProfilPoignee } from "./poignees-caisson-natif.js";
import { v3 } from "./vecteur.js";

export interface ParametresFacadesNatives {
  readonly profil: ReferenceFacade;
  readonly matiere: Id;
  readonly jeux: JeuxFacade;
  readonly recouvrement: RecouvrementFacade;
  readonly epaisseur: number;
  readonly rangs: readonly number[];
  readonly colonnes: readonly number[];
  readonly cadre?: CadreFacade;
  readonly poignee?: ProfilPoignee;
}
export type ResultatFacadesNatives = { readonly ok:true; readonly modele:Modele; readonly occurrence:Id }
  | { readonly ok:false; readonly motif:"caisson"|"matiere"|"parametres"|"verrouille"|"structure" };

function repereLocal(d: Readonly<Record<string, unknown>>): Matrice4 | null {
  const M = d.repereLocal;
  if (M === undefined) return IDENTITE;
  return Array.isArray(M) && M.length === 16 && M.every(x=>typeof x==="number" && Number.isFinite(x)) ? M : null;
}

/** Change uniquement la sous-définition Façades. Un caisson sans façade ne reçoit aucun élément lors d'une prévisualisation. */
export function poserFacadesNatives(
  modele:Modele, id:Id, p:ParametresFacadesNatives, dans?:Id,
): ResultatFacadesNatives {
  const occ = contexte(modele,dans).occurrences[id];
  if (!occ || occ.verrouille) return {ok:false,motif:occ ? "verrouille" : "caisson"};
  const d = modele.definitions[occ.definition], meta = d?.donnees?.bois;
  if (!d || meta?.format !== "caisson/1" || typeof meta.cotes!=="object" || meta.cotes===null) return {ok:false,motif:"caisson"};
  if (!modele.annotations?.materiaux[p.matiere]) return {ok:false,motif:"matiere"};
  const { largeur, hauteur } = meta.cotes as Record<string,unknown>;
  const M=repereLocal(meta);
  if (!M || typeof largeur!=="number" || typeof hauteur!=="number") return {ok:false,motif:"structure"};
  const calcul=calculerFacades({largeur,hauteur,rangs:p.rangs,colonnes:p.colonnes},p.jeux,p.recouvrement,p.profil,p.epaisseur,p.cadre);
  if (!calcul.ok) return {ok:false,motif:"parametres"};
  const anciens=Object.values(d.contenu.occurrences).filter(x=>modele.definitions[x.definition]?.donnees?.bois?.format==="facades/1");
  if (anciens.length>1) return {ok:false,motif:"structure"};
  const ancien=anciens[0];
  if (ancien?.verrouille) return {ok:false,motif:"verrouille"};
  const g=grouperVide(modele,{dans:id,genre:"composant",nom:"Façades"});
  let m=g.modele;
  for(const facade of calcul.facades){
    const a=grouperVide(m,{dans:g.occurrence,nom:"Façade"});
    m=a.modele;
    for(const pce of facade.pieces){
      const pose=poserPanneau(m,
        {origine:v3(pce.x.debut,0,pce.z.debut),x:v3(1,0,0),y:v3(0,0,1),z:v3(0,-1,0)},
        {longueur:pce.x.fin-pce.x.debut,largeur:pce.z.fin-pce.z.debut,epaisseur:pce.epaisseur},
        {dans:a.occurrence,materiau:p.matiere,nom:pce.genre});
      if(!pose.ok) return {ok:false,motif:"structure"};
      m=pose.modele;
    }
    if(p.poignee){
      const poignée=poserPoigneeNative(m,a.occurrence,facade,p.poignee);
      if(!poignée.ok)return {ok:false,motif:"parametres"};
      m=poignée.modele;
    }
  }
  m=transformer(m,Object.keys(contexte(m,g.occurrence).occurrences),M,{dans:g.occurrence}).modele;
  const cible=ancien?.definition ?? g.definition;
  if (ancien) {
    m=remplacerContenuDefinition(m,ancien.id,contexte(m,g.occurrence),{dans:id}).modele;
    m=effacerEntites(m,[g.occurrence],{dans:id}).modele;
  }
  m=definirDonneesDefinition(m,cible,{ ...(m.definitions[cible]!.donnees??{}),bois:{format:"facades/1",parametres:p} }).modele;
  return {ok:true,modele:m,occurrence:ancien?.id??g.occurrence};
}
