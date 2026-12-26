import { useEffect, useRef, useState } from "react";
import { type Composition, type CoucheComposee, type ValeurIndicateur } from "@parcours/geodata-model";
import { api, type CoucheRecue } from "../client";
import { basculerEtiquettes, definirFiltre, definirStyle } from "../composition-ops";
import { reglageDuStyle, styleDuReglage } from "../classement-ops";
import { styleIndicateurDiagramme, valeursDiagramme } from "../etat/diagramme";
import { ClassesCouleurs } from "./ClassesCouleurs";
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
  // Valeurs de l'indicateur, lues quand la carte des propriétés est ouverte : les classes se recalculent sur elles.
  const [ouvert,ouvrir]=useState(false);
  const [lues,retenir]=useState<{id:string;valeurs:ValeurIndicateur[]}|null>(null);
  const indicateurId=style.mode==="thematique"?style.indicateurId:null;
  const valeurs=lues&&lues.id===indicateurId?lues.valeurs:null;
  useEffect(()=>{
    if(!ouvert||!indicateurId||valeurs)return;
    let actif=true;
    api.valeurs(indicateurId).then(r=>{if(actif)retenir({id:indicateurId,valeurs:valeursDiagramme(r.valeurs)});})
      .catch(()=>{if(actif)signaler("Indicateur indisponible");});
    return()=>{actif=false;};
  },[ouvert,indicateurId,valeurs]);
  async function appliquer(indicateurId:string){
    const tour=++requete.current;
    signaler("");
    if(indicateurId==="")return changer(definirStyle(carte,id,{mode:"categories"}));
    try{
      const lignes = (await api.valeurs(indicateurId)).valeurs;
      if (tour !== requete.current) return;
      const styleIndicateur = styleIndicateurDiagramme(indicateurId, lignes);
      if (!styleIndicateur) return signaler("Valeur non évaluée");
      changer(definirStyle(carte, id, styleIndicateur));
    }catch{if(tour===requete.current)signaler("Indicateur indisponible");}
  }
  return <details onToggle={e=>{if(e.target===e.currentTarget)ouvrir(e.currentTarget.open);}}>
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
      {style.mode==="thematique"&&valeurs&&<ClassesCouleurs cle={id} valeurs={valeurs} indicateurId={style.indicateurId}
        reglage={reglageDuStyle(style,valeurs)} onReglage={r=>{
          const suivant=styleDuReglage(style.indicateurId,valeurs,r);
          if(suivant)changer(definirStyle(carte,id,suivant));
        }}/>}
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
