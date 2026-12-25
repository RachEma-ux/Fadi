import { useMemo,useState } from "react";
import { preparerComparaisonDocumentaire,rendreComparaisonDocumentaire,type Modele,type Variante,type SourceComparaison } from "@parcours/sandbox-planche-model";
import { t } from "../messages";

export function ComparaisonDocumentaireUi({modele,variantes}:{modele:Modele;variantes:readonly Variante[]}){
  const [ouvert,setOuvert]=useState(false);
  const [mode,setMode]=useState<"vue"|"plan">("vue");
  const [g,setG]=useState("base"),[d,setD]=useState(variantes[0]?.id??"");
  const [sync,setSync]=useState(true);
  const [sourceG,setSourceG]=useState(""),[sourceD,setSourceD]=useState("");
  const [angleG,setAngleG]=useState(45),[angleD,setAngleD]=useState(45);
  const [zoomG,setZoomG]=useState(1),[zoomD,setZoomD]=useState(1);
  const [fenG,setFenG]=useState(""),[fenD,setFenD]=useState("");
  const plans=Object.values(modele.annotations?.feuilles??{}).flatMap(f=>f.fenetres.map(w=>({id:`${f.id}/${w.id}`,nom:`${f.numero} · ${f.nom} · ${w.id}`})));
  const scenes=Object.values(modele.annotations?.scenes??{});
  const lire=(c:"g"|"d"):SourceComparaison=>{
    const a=c==="g";
    const zoom=1;
    if(mode==="plan"){
      const [feuilleId="",fenetre=""]=(a?fenG:fenD).split("/");
      return {type:"plan",feuilleId,fenetre,zoom};
    }
    return {type:"vue",scene:(a?sourceG:sourceD)||null,angle:a?angleG:angleD,zoom};
  };
  const projections=useMemo(()=>ouvert?preparerComparaisonDocumentaire(modele,g==="base"?null:g,d==="base"?null:d,lire("g"),lire("d"),sync):null,
    [ouvert,modele,g,d,mode,sync,sourceG,sourceD,angleG,angleD,fenG,fenD]); // eslint-disable-line react-hooks/exhaustive-deps
  const resultats=useMemo(()=>projections?rendreComparaisonDocumentaire(projections,zoomG,zoomD,sync):[null,null],
    [projections,zoomG,zoomD,sync]);
  const reel=(s:string)=>s==="base"?t("planche.variantes.base"):variantes.find(v=>v.id===s)?.nom??"—";
  const choix=(c:"g"|"d")=>{
    const a=c==="g";
    return <div>
      <label>{t(a?"planche.d8.gauche":"planche.d8.droite")} <select value={a?g:d} onChange={e=>(a?setG:setD)(e.currentTarget.value)}>
        {!a&&!d&&<option value="">—</option>}
        {["base",...variantes.map(v=>v.id)].map(o=><option key={o} value={o} disabled={o===(a?d:g)}>{reel(o)}</option>)}
      </select></label>
      {(!sync||a)&&(mode==="plan" ? <label>{t("planche.d8.source-plan")} <select value={a?fenG:fenD} onChange={e=>(a?setFenG:setFenD)(e.currentTarget.value)}>
        <option value="">—</option>{plans.map(v=><option value={v.id} key={v.id} translate="no">{v.nom}</option>)}</select></label>
        : <>
          <label>{t("planche.d8.source-camera")} <select value={a?sourceG:sourceD} onChange={e=>(a?setSourceG:setSourceD)(e.currentTarget.value)}>
            <option value="">{t("planche.d8.axo")}</option>{scenes.map(s=><option value={s.id} key={s.id} disabled={s.projection!=="parallele"} translate="no">{s.nom}</option>)}
          </select></label>
          {!(a?sourceG:sourceD)&&<label>{t("planche.d8.direction")} <input type="range" min={0} max={360} value={a?angleG:angleD}
            onChange={e=>(a?setAngleG:setAngleD)(Number(e.currentTarget.value))}/></label>}
        </>)}
      {(!sync||a)&&<label>{t("planche.d8.zoom")} <input type="range" min={.5} max={4} step={.1} value={a?zoomG:zoomD}
        onChange={e=>(a?setZoomG:setZoomD)(Number(e.currentTarget.value))}/></label>}
    </div>;
  };
  return <details data-planche-comparaison-documentaire onToggle={e=>setOuvert(e.currentTarget.open)}>
    <summary>{t("planche.d8.comparaison")}</summary>
    {ouvert&&<>
    <div role="group" aria-label={t("planche.d8.comparaison")}>
      <button type="button" aria-pressed={mode==="vue"} onClick={()=>setMode("vue")}>{t("planche.d8.vues")}</button>
      <button type="button" aria-pressed={mode==="plan"} onClick={()=>setMode("plan")}>{t("planche.d8.plans")}</button>
      <label><input type="checkbox" checked={sync} onChange={e=>setSync(e.currentTarget.checked)}/>{t("planche.d8.synchro")}</label>
    </div>
    {mode==="vue"&&<p>{t("planche.d8.perspective")}</p>}
    <div style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) minmax(0,1fr)",gap:12}}>
      {(["g","d"] as const).map((c,i)=>{
        const r=resultats[i],nom=reel(c==="g"?g:d);
        return <section key={c} aria-label={nom} data-planche-comparaison-cote={c}>
          {choix(c)}
          {r?<figure style={{margin:"8px 0"}}>
            <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(r.svg)}`} alt={nom}
              style={{display:"block",width:"100%",maxHeight:250,objectFit:"contain"}}/>
            <figcaption>{nom}{mode==="plan"?` · 1:${r.echelle}`:""}</figcaption>
          </figure>:<p>{t("planche.d8.aucune-vue")}</p>}
        </section>;
      })}
    </div>
    </>}
  </details>;
}
