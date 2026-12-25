import { DEFINITIONS_IMAGES_SCENES, listeScenes, type Modele, type ReglagesImagesScenes } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
type Props={
  modele:Modele; ouvert:boolean; reglage:ReglagesImagesScenes;
  maj:(r:ReglagesImagesScenes)=>void; basculer:()=>void;
  exporter:()=>void; annuler:()=>void; occupe:boolean; possible:boolean;
  progression:string|null; erreur:string|null; exemple:string|null;
};
export function ExportImagesScenes({modele,ouvert,reglage,maj,basculer,exporter,annuler,occupe,possible,progression,erreur,exemple}:Props) {
  const liste=listeScenes(modele), scenes=liste.flatMap(e=>e.genre==="scene"?[e.scene]:e.scenes);
  const dossiers=liste.flatMap(e=>e.genre==="dossier"?[e.dossier]:[]);
  const decocher=(id:string,cocher:boolean)=>maj({...reglage,selection:cocher?[...new Set([...reglage.selection,id])]:reglage.selection.filter(x=>x!==id)});
  return <section data-planche-export-images-scenes>
    <button type="button" aria-expanded={ouvert} aria-controls="planche-reglages-images-scenes" data-planche-commande="exporter-images-scenes" onClick={basculer}>{t("planche.scene.exporter-images-scenes")}</button>
    {ouvert&&<div id="planche-reglages-images-scenes">
      <fieldset disabled={occupe}>
        <legend>{t("planche.f14.3.reglages")}</legend>
        <label>{t("planche.f14.3.portee")} <select data-planche-images-scenes-portee value={reglage.portee} onChange={e=>maj({...reglage,portee:e.currentTarget.value as ReglagesImagesScenes["portee"]})}>
          <option value="toutes">{t("planche.f14.3.toutes")}</option><option value="dossier">{t("planche.f14.3.dossier")}</option><option value="selection">{t("planche.f14.3.selection")}</option>
        </select></label>
        {reglage.portee==="dossier"&&<label>{t("planche.f14.3.dossier")} <select value={reglage.dossier} onChange={e=>maj({...reglage,dossier:e.currentTarget.value})}>
          <option value="">{t("planche.f14.3.choisir")}</option>{dossiers.map(d=><option key={d.id} value={d.id} translate="no">{d.nom}</option>)}
        </select></label>}
        {reglage.portee==="selection"&&scenes.map(s=><label key={s.id}><input type="checkbox" checked={reglage.selection.includes(s.id)} onChange={e=>decocher(s.id,e.currentTarget.checked)} /><span translate="no">{s.nom}</span></label>)}
        <label>{t("planche.f14.3.format")} <select value={reglage.format} data-planche-images-scenes-format onChange={e=>maj({...reglage,format:e.currentTarget.value==="jpeg"?"jpeg":"png"})}><option value="png">PNG</option><option value="jpeg">JPEG</option></select></label>
        <label>{t("planche.f14.3.definition")} <select value={reglage.definition} data-planche-images-scenes-definition onChange={e=>maj({...reglage,definition:e.currentTarget.value==="a4"?"a4":"hd"})}>
          {Object.entries(DEFINITIONS_IMAGES_SCENES).map(([k,d])=><option key={k} value={k}>{d.largeur} x {d.hauteur}</option>)}
        </select></label>
        <label><input type="checkbox" disabled={reglage.format!=="png"} checked={reglage.transparent&&reglage.format==="png"} onChange={e=>maj({...reglage,transparent:e.currentTarget.checked})}/>{t("planche.f14.3.transparent")}</label>
        <label>{t("planche.f14.3.motif")} <input value={reglage.motif} maxLength={96} onChange={e=>maj({...reglage,motif:e.currentTarget.value})} /></label>
        <label><input type="checkbox" checked={reglage.filigrane} onChange={e=>maj({...reglage,filigrane:e.currentTarget.checked})}/>{t("planche.f14.3.filigrane")}</label>
        {reglage.filigrane&&<label>{t("planche.f14.3.feuille")} <select value={reglage.feuille} onChange={e=>maj({...reglage,feuille:e.currentTarget.value})}>
          <option value="">{t("planche.f14.3.choisir")}</option>{Object.values(modele.annotations?.feuilles??{}).map(f=><option key={f.id} value={f.id} translate="no">{f.numero} {f.nom}</option>)}
        </select></label>}
      </fieldset>
      {exemple&&<p data-planche-images-scenes-nom>{t("planche.f14.3.apercu")} <span translate="no">{exemple}</span></p>}
      {progression&&<p role="status">{progression}</p>}
      {erreur&&<p role="status">{erreur}</p>}
      <button type="button" data-planche-images-scenes-zip disabled={occupe||!possible} onClick={exporter}>{t("planche.f14.3.zip")}</button>
      {occupe&&<button type="button" onClick={annuler}>{t("planche.f14.3.annuler")}</button>}
    </div>}
  </section>;
}

export async function encoderImageScene(image:Blob,format:"png"|"jpeg",transparent:boolean,lignes:readonly string[]):Promise<Blob|null> {
  if(format==="png"&&!lignes.length)return image;
  const bmp=await createImageBitmap(image);
  try {
    const canvas=document.createElement("canvas");canvas.width=bmp.width;canvas.height=bmp.height;
    const ctx=canvas.getContext("2d",{alpha:transparent&&format==="png"});
    if(!ctx)return null;
    ctx.drawImage(bmp,0,0);
    if(lignes.length){
      const taille=Math.max(14,Math.round(bmp.width*.011)), marge=taille*1.2, ligne=Math.ceil(taille*1.35);
      ctx.fillStyle="rgba(0,0,0,.68)";
      ctx.fillRect(0,bmp.height-ligne*(lignes.length+1),bmp.width,ligne*(lignes.length+1));
      ctx.fillStyle="white";ctx.font=`600 ${taille}px system-ui, sans-serif`;
      lignes.forEach((texte,i)=>ctx.fillText(texte,marge,bmp.height-ligne*(lignes.length-i),bmp.width-2*marge));
    }
    const mime=format==="jpeg"?"image/jpeg":"image/png";
    const blob=await new Promise<Blob|null>(ok=>canvas.toBlob(ok,mime,.92));
    return blob?.type===mime?blob:null;
  } finally {bmp.close();}
}
