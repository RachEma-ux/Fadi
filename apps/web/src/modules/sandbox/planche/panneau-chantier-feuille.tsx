import { useState } from "react";
import { CHANTIER_VIDE, type ActionChantier, type CompositionFeuille, type Feuille, type Modele } from "@parcours/sandbox-planche-model";
import { t } from "../messages";

export function PanneauChantierFeuille({modele,feuille,composition,lecture,agir,ouvrirReserve,choisirFenetre}:{
  modele:Modele; feuille:Feuille;composition:CompositionFeuille|null;lecture:boolean;
  agir:(a:ActionChantier)=>boolean; ouvrirReserve:(id:string)=>void; choisirFenetre:(id:string)=>void;
}){
  const [vue,setVue]=useState("");
  const [reserve,setReserve]=useState("");
  const [sommet,setSommet]=useState("");
  const [texte,setTexte]=useState("");
  const [filtre,setFiltre]=useState("visibles");
  const [selection,setSelection]=useState<readonly string[]|null>(null);
  const [photo,setPhoto]=useState<string|null>(null);
  const c=feuille.chantier??CHANTIER_VIDE;
  const selectionnee=selection??c.pv;
  const vueActive=feuille.fenetres.some(w=>w.id===vue)?vue:"";
  const r=modele.annotations?.reserves??{};
  const reperes=composition?.reperesChantier??[];
  const fenetres=composition?.fenetres??[];
  const wc=fenetres.find(w=>w.id===vueActive&&!w.perimee&&!w.vide&&!w.depasse&&w.vue);
  const sommets=wc?.sommets?.filter(s=>s.x>=wc.x-1e-6&&s.x<=wc.x+(wc.mesurePapier?.largeur??0)+1e-6&&s.y>=wc.y-1e-6&&s.y<=wc.y+(wc.mesurePapier?.hauteur??0)+1e-6)??[];
  const visibles = new Set(reperes.filter(x=>x.genre==="reserve"&&x.point).map(x=>x.id));
  const change=(id:string)=>setSelection(selectionnee.includes(id)?selectionnee.filter(x=>x!==id):[...selectionnee,id]);
  const liste=c.epingles.filter(x=>{
    if(filtre==="toutes")return true;
    if(!visibles.has(x.reserve)) return false;
    return filtre==="visibles"||r[x.reserve]?.statut===filtre;
  });
  const photoVue=photo&&visibles.has(photo)?r[photo]?.photo:null;
  return <details data-planche-chantier-feuille onKeyDown={e=>{ if (e.target instanceof HTMLElement && e.target.matches("input,select,textarea")) e.stopPropagation(); }}>
    <summary>{t("planche.d8.titre")}</summary>
    <p>{feuille.numero} · {feuille.indice || t("planche.d7.non-emis")}</p>
    {!lecture && <fieldset>
      <legend>{t("planche.d8.lier")}</legend>
      <label>{t("planche.d8.vue")} <select value={vueActive} onChange={e=>{setVue(e.currentTarget.value);setSommet("");}}>
        <option value="">—</option>
        {fenetres.filter(w=>w.vue&&!w.vide&&!w.perimee&&!w.depasse).map(w=><option value={w.id} key={w.id} translate="no">{w.titre} ({w.id})</option>)}
      </select></label>
      <label>{t("planche.d8.reserve")} <select value={reserve} onChange={e=>setReserve(e.currentTarget.value)}>
        <option value="">—</option>
        {Object.values(r).sort((a,b)=>a.numero-b.numero).map(a=><option key={a.id} value={a.id}>R-{a.numero} · {a.lot}</option>)}
      </select></label>
      <button type="button" disabled={!wc||!r[reserve]} onClick={()=>agir({type:"lier",reserve,fenetre:vueActive})}>{t("planche.d8.epingler")}</button>
      <label>{t("planche.d8.ancre")} <select value={sommet} onChange={e=>setSommet(e.currentTarget.value)}>
        <option value="">—</option>{sommets.map(s=><option value={s.id} key={s.id}>{s.id} · {s.x.toFixed(1)}, {s.y.toFixed(1)} mm</option>)}
      </select></label>
      <label>{t("planche.d8.remarque")} <input value={texte} onChange={e=>setTexte(e.currentTarget.value)} maxLength={240}/></label>
      <button type="button" disabled={!texte.trim()||!sommets.some(s=>s.id===sommet)} onClick={()=>{
        if(agir({type:"remarque",fenetre:vueActive,sommet,texte}))setTexte("");
      }}>{t("planche.d8.ajouter")}</button>
    </fieldset>}
    <label>{t("planche.d8.filtre")} <select value={filtre} onChange={e=>setFiltre(e.currentTarget.value)}>
      {(["visibles","ouverte","levee","toutes"] as const).map(x=><option key={x} value={x}>{t(`planche.d8.${x}`)}</option>)}
    </select></label>
    {liste.length===0&&<p>{t("planche.d8.vide")}</p>}
    <ul>
      {liste.map(e=>{
        const a=r[e.reserve],visible=visibles.has(e.reserve);
        return <li key={e.reserve} data-planche-reserve-feuille={e.reserve} data-repere-visible={visible?"oui":"non"}>
          {a?`R-${a.numero} · ${t(`planche.d8.${a.statut}`)} · ${a.creee} · ${a.description}`:e.reserve}
          {!visible&&<span> · {t("planche.d8.source-absente")}</span>}
          {visible&&<><button type="button" onClick={()=>choisirFenetre(e.fenetre)}>{t("planche.d8.voir-repere")}</button>
            <button type="button" onClick={()=>ouvrirReserve(e.reserve)}>{t("planche.d8.fiche")}</button>
            {a?.photo&&<button type="button" onClick={()=>setPhoto(photo===a.id?null:a.id)}>{t("planche.d8.photo")}</button>}
            <label><input type="checkbox" disabled={lecture} checked={selectionnee.includes(e.reserve)} onChange={()=>change(e.reserve)}/>{t("planche.d8.inclure")}</label></>}
          {!lecture&&<button type="button" onClick={()=>{if(agir({type:"delier",reserve:e.reserve}))setSelection(null);}}>{t("planche.d8.retirer")}</button>}
        </li>;
      })}
      {c.remarques.map(x=><li key={x.id} data-planche-remarque-feuille={x.id}>
        V-{x.id.slice(1)} · {x.texte}{x.indice?` · ${t("planche.d8.indice-reference")}: ${x.indice}`:""}
        {reperes.some(a=>a.genre==="remarque"&&a.id===x.id&&a.point)
          ? <button type="button" onClick={()=>choisirFenetre(x.fenetre)}>{t("planche.d8.voir-repere")}</button>
          : <span> · {t("planche.d8.source-absente")}</span>}
        {!lecture&&<button type="button" onClick={()=>agir({type:"retirer-remarque",id:x.id})}>{t("planche.d8.retirer")}</button>}
      </li>)}
    </ul>
    {photoVue&&<img src={photoVue} alt={t("planche.d8.photo")} style={{maxWidth:"100%",maxHeight:240}} data-planche-photo-chantier/>}
    <p role="status">{t("planche.d8.pv-selection",{n:String(c.pv.length)})}</p>
    {c.pv.length>0&&<details data-planche-pv-apercu>
      <summary>{t("planche.d8.pv-apercu")}</summary>
      <ol>{c.pv.map(id=>{
        const a=r[id];
        return <li key={id}>{a&&visibles.has(id)?<>
          R-{a.numero} · {t(`planche.d8.${a.statut}`)} · <time dateTime={a.creee}>{a.creee}</time> · {a.description}
          {a.levee&&<> · <time dateTime={a.levee}>{a.levee}</time></>}
          {a.photo&&<button type="button" onClick={()=>setPhoto(photo===a.id?null:a.id)}>{t("planche.d8.photo")}</button>}
        </>:t("planche.d8.source-absente")}</li>;
      })}</ol>
      <p>{t(c.pv.every(id=>visibles.has(id))?"planche.d8.pv-aide":"planche.d8.pv-refus")}</p>
    </details>}
    {!lecture&&<button type="button" disabled={selection===null||!selectionnee.every(id=>visibles.has(id))}
      onClick={()=>{if(agir({type:"pv",reserves:selectionnee}))setSelection(null);}}>{t("planche.d8.pv-preparer")}</button>}
    {!lecture&&c.pv.length>0&&<button type="button" onClick={()=>{if(agir({type:"pv",reserves:[]}))setSelection(null);}}>{t("planche.d8.pv-retirer")}</button>}
  </details>;
}
