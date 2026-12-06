import { useId, useState } from "react";
import { CATALOGUE_AGENT,GROUPES_ACTIONS_NATIVES,estActionNative, type IdActionAgent } from "@parcours/sandbox-planche-model";
import { LANGUE_INTERFACE } from "../messages";
type Duo=readonly [fr:string,en:string];
const langue = LANGUE_INTERFACE==="en"?1:0;
const dire=(x:Duo)=>x[langue];
const CATEGORIES:Record<string,Duo>={
  locaux:["Locaux","Rooms"],niveaux:["Niveaux et étages","Storeys and levels"],
  baies:["Baies","Openings"],dalles:["Dalles","Slabs"],toitures:["Toitures","Roofs"],
  escaliers:["Escaliers","Stairs"],dessin:["Dessin et édition","Drawing and editing"],
};
const EN:Record<IdActionAgent,readonly [titre:string,effet:string]> = {
  ligne:["Line","Draw a segment, closing a face where possible."],
  rectangle:["Rectangle","Draw a face from a corner and two sides."],
  boite:["Box","Extrude a horizontal rectangle upwards."],
  pousser:["Push / Pull","Move a face along its normal."],
  deplacer:["Move","Translate selected geometry."],
  copier:["Copy","Create equally spaced copies."],
  tourner:["Rotate","Rotate geometry about an axis."],
  grouper:["Group","Group geometry into an object."],
  composant:["Component","Create a component definition."],
  effacer:["Delete","Remove geometry permitted by the proposal scope."],
  declarerlocal:["Declare a room","Attach a room to a horizontal face in scope."],
  rattacherniveau:["Assign a storey","Assign an object to an existing storey without moving it."],
  dimensionnerbaie:["Resize an opening","Rebuild the native wall with the specified opening dimensions."],
  epaissirdalle:["Set slab thickness","Rebuild the native slab, keeping its voids and storey."],
  epaissirtoiture:["Set roof thickness","Rebuild the native roof without changing its pitch or shape."],
  elargirescalier:["Set stair width","Rebuild an unchanged native straight flight without moving it."],
};
const ENTREES:Record<string,Duo>={
  de:["Départ","Start"],a:["Arrivée","End"],coin:["Coin","Corner"],cote1:["Côté 1","Side 1"],cote2:["Côté 2","Side 2"],
  largeur:["Largeur","Width"],profondeur:["Profondeur","Depth"],hauteur:["Hauteur","Height"],face:["Face","Face"],
  distance:["Distance","Distance"],elements:["Éléments","Elements"],vecteur:["Vecteur","Vector"],nombre:["Nombre","Count"],
  centre:["Centre","Centre"],axe:["Axe","Axis"],degres:["Angle","Angle"],nom:["Nom","Name"],numero:["Numéro","Number"],
  usage:["Usage","Use"],objet:["Objet","Object"],niveau:["Niveau existant","Existing storey"],mur:["Mur","Wall"],
  baie:["Baie de ce mur","Opening on this wall"],dalle:["Dalle","Slab"],epaisseur:["Épaisseur","Thickness"],
  toiture:["Toiture","Roof"],escalier:["Escalier","Stair"],
};
const OUTILS_LOCAUX:readonly {id:string;titre:Duo;detail:Duo}[]=[
  {id:"booleens",titre:["Booléens","Booleans"],detail:["Outils natifs sur la Planche ; le moteur booléen local n’est pas exposé aux propositions.","Native drawing tools; the local boolean engine is not exposed to proposals."]},
  {id:"scenes",titre:["Scènes","Scenes"],detail:["La liste est disponible dans Mes scènes. Les réglages globaux ne sont pas modifiables sous une portée d’objets.","See My Scenes. Global scene settings cannot be changed within an object scope."]},
  {id:"debit",titre:["Débit","Cut list"],detail:["La liste de débit reste dans son panneau natif ; les quantités de la Planche enregistrée sont consultables séparément.","Use the native cutting-list panel; quantities from the saved drawing are available separately."]},
  {id:"exports",titre:["Exports","Exports"],detail:["La personne exporte depuis la Planche. Aucun fichier n’est émis par la proposition.","Export from the drawing. A proposal cannot publish a file."]},
  {id:"controle",titre:["Contrôle de la maquette","Model checks"],detail:["Le rapport de contrôle est consultable dans la Planche, sans opération de dessin.","View the native checks in the drawing; this is not a drawing operation."]},
];
const normal=(x:string)=>x.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().trim();
function cherche(requete:string,chaine:string):boolean{
  const base=normal(chaine);
  return normal(requete).split(/\s+/u).every(m=>base.includes(m));
}

export function CatalogueAgents(){
  const id=useId();
  const [filtre,filtrer]=useState("");
  const groupes=new Map<string,typeof CATALOGUE_AGENT[number][]>();
  for(const a of CATALOGUE_AGENT){
    const cle=estActionNative(a.id)?GROUPES_ACTIONS_NATIVES[a.id]:"dessin";
    const [titre,effet]=langue?EN[a.id]:[a.titre,a.description];
    if(!cherche(filtre,`${cle} ${a.id} ${titre} ${effet} ${dire(CATEGORIES[cle]!)} ${a.parametres.map(p=>dire(ENTREES[p.nom]??[p.nom,p.nom])).join(" ")}`))continue;
    groupes.set(cle,[...(groupes.get(cle)??[]),a]);
  }
  const locaux=OUTILS_LOCAUX.filter(o=>cherche(filtre,`${o.id} ${dire(o.titre)} ${dire(o.detail)}`));
  return <details data-planche-catalogue-agents>
    <summary>{dire(["Catalogue des propositions","Proposal catalogue"])}</summary>
    <p>{dire(["Ce catalogue n’exécute rien. Toute modification exige une portée et votre accord.","The catalogue runs nothing. Any change requires a scope and your approval."])}</p>
    <label htmlFor={id}>{dire(["Rechercher dans le catalogue","Search the catalogue"])}</label>{" "}
    <input id={id} value={filtre} onChange={e=>filtrer(e.target.value)} type="search" />
    {!groupes.size&&!locaux.length&&<p role="status">{dire(["Aucun résultat","No results"])}</p>}
    {[...groupes].map(([cle,actions])=><section aria-label={dire(CATEGORIES[cle]!)} key={cle}>
      <h4>{dire(CATEGORIES[cle]!)}</h4>
      <ul>{actions.map(a=>{
        const [titre,effet]=langue?EN[a.id]:[a.titre,a.description];
        return <li key={a.id} data-planche-catalogue-action={a.id}>
          <strong>{titre}</strong>{" "}<code>{a.id}</code>
          <p>{effet}</p>
          <ul>{a.parametres.map(p=><li key={p.nom}>{dire(ENTREES[p.nom]??[p.nom,p.nom])}{" "}
            {p.unite?<span>({p.unite==="m"?"m":dire(["degrés","degrees"])})</span>:null}
            {!p.requis?<span> · {dire(["facultatif","optional"])}</span>:null}</li>)}</ul>
        </li>;
      })}</ul>
    </section>)}
    {!!locaux.length&&<section aria-label={dire(["Dans la Planche seulement","In the drawing only"])}>
      <h4>{dire(["Dans la Planche seulement","In the drawing only"])}</h4>
      <ul>{locaux.map(o=><li key={o.id} data-planche-catalogue-local={o.id}><strong>{dire(o.titre)}</strong> : {dire(o.detail)}</li>)}</ul>
    </section>}
  </details>;
}
