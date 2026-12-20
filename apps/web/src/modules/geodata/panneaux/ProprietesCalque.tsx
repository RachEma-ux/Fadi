import { useRef, useState } from "react";
import { calculerSeuils, couleursPalette, type Composition, type CoucheComposee } from "@parcours/geodata-model";
import { api, type CoucheRecue } from "../client";
import { basculerEtiquettes, definirFiltre, definirStyle } from "../composition-ops";
import { valeursDiagramme } from "../etat/diagramme";
import { IconeTabler } from "./IconeTabler";

export function ProprietesCalque({source,k,carte,changer}:{
  source:CoucheRecue;k:CoucheComposee;carte:Composition;changer:(c:Composition)=>void;
}){
  const [champ,choisir]=useState(k.filtre?.propriete??"");
  const [valeur,saisir]=useState(k.filtre?.valeur??"");
  const [avis,signaler]=useState("");
  const requete=useRef(0);
  const id=k.coucheId;
  const style=k.style;
  const noms={ligne:"Ligne",point:"Point",polygone:"Polygone",mixte:"Mixte",raster:"Raster"};
  async function appliquer(indicateurId:string){
    const tour=++requete.current;
    signaler("");
    if(indicateurId==="")return changer(definirStyle(carte,id,{mode:"categories"}));
    try{
      const valeurs=valeursDiagramme((await api.valeurs(indicateurId)).valeurs);
      if(tour!==requete.current)return;
      if(!valeurs.some(v=>v.valeur!==null))return signaler("Valeur non évaluée");
      const seuils=calculerSeuils(valeurs,"quantiles",5);
      const couleurs=couleursPalette("jaune-rouge",seuils.length+1);
      changer(definirStyle(carte,id,{mode:"thematique",indicateurId,methode:"quantiles",seuils,couleurs}));
    }catch{if(tour===requete.current)signaler("Indicateur indisponible");}
  }
  return <details>
    <summary><IconeTabler nom="palette"/> Propriétés du calque <IconeTabler nom="chevron-down"/></summary>
    <div><span>Nature</span> <span>{noms[source.typeGeometrie]}</span></div>
    <div><span>CRS</span> <span>{source.version.crsSource||"Non évalué"}</span></div>
    {!source.raster&&<>
      <label>Style<select value={style.mode==="thematique"?style.indicateurId:style.mode==="simple"?"-":""}
        onChange={e=>void appliquer(e.target.value)}>
        {style.mode==="simple"&&<option value="-">Couleur unie</option>}
        <option value="">Par catégorie</option>
        {(source.indicateurs??[]).map(i=><option key={i.id} value={i.id} translate="no">{i.titre} {i.unite}</option>)}
      </select></label>
      {avis&&<p role="status">{avis}</p>}
      {style.mode==="simple"&&<label>Couleur<input type="color" value={style.couleur}
        onChange={e=>changer(definirStyle(carte,id,{...style,couleur:e.target.value}))}/></label>}
      {style.mode==="thematique"&&style.couleurs.map((c,i)=><label key={i}>Couleur de classe {i+1}
        <input type="color" value={c} onChange={e=>changer(definirStyle(carte,id,{...style,
          couleurs:style.couleurs.map((v,j)=>j===i?e.target.value:v)}))}/></label>)}
      <button type="button" aria-pressed={!!k.etiquettes} onClick={()=>changer(basculerEtiquettes(carte,id))}>
        <IconeTabler nom="list-details"/> Étiquettes</button>
      {!!source.proprietesExposees?.length&&<>
        <label>Attribut<select value={champ} onChange={e=>choisir(e.target.value)}>
          <option value="">Choisir un attribut</option>
          {source.proprietesExposees.map(v=><option translate="no" key={v}>{v}</option>)}
        </select></label>
        <label>Valeur<input value={valeur} maxLength={120} onChange={e=>saisir(e.target.value)}/></label>
        <button type="button" disabled={!champ||!valeur.trim()} onClick={()=>changer(definirFiltre(carte,id,
          {propriete:champ,operateur:"egal",valeur:valeur.trim()}))}><IconeTabler nom="circle-check"/> Appliquer le filtre</button>
        <button type="button" disabled={!k.filtre} onClick={()=>{choisir("");saisir("");changer(definirFiltre(carte,id,null));}}>
          <IconeTabler nom="x"/> Effacer le filtre</button>
      </>}
    </>}
  </details>;
}
