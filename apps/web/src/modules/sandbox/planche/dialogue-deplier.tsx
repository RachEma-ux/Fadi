import { useEffect } from "react";
import type { ApercuDepliage, CibleDepliage, MotifDepliage } from "@parcours/sandbox-planche-model";
import { t } from "../messages";

/** Une palette non modale : le clic dans la scène choisit lui aussi la face. */
export function DialogueDeplier({ cible, depart, apercu, refus, choisir, poser, fermer }: {
  cible: CibleDepliage;
  depart: string | null;
  apercu: ApercuDepliage | null;
  refus: MotifDepliage | null;
  choisir: (id:string|null)=>void;
  poser: ()=>void;
  fermer: ()=>void;
}) {
  useEffect(()=>{
    const echap=(e:KeyboardEvent)=>{
      if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();fermer();}
    };
    window.addEventListener("keydown",echap,true);
    return ()=>window.removeEventListener("keydown",echap,true);
  },[fermer]);
  return <section role="dialog" aria-label={t("planche.fabrication.deplier")} className="planche-controle"
    data-planche-deplier style={{position:"absolute",left:"1rem",bottom:"4rem",maxWidth:"min(23rem, calc(100% - 2rem))",maxHeight:"55%",overflowY:"auto",zIndex:8,padding:".75rem",background:"var(--couleur-fond, Canvas)",color:"var(--couleur-texte, CanvasText)",border:"1px solid currentColor",borderRadius:8}}>
    <h3>{t("planche.fabrication.deplier")}</h3>
    <p>{t("planche.deplier.source",{nom:cible.nom})}</p>
    <label>{t("planche.deplier.depart")}{" "}
      <select value={depart??""} data-planche-deplier-depart onChange={e=>choisir(e.currentTarget.value||null)} onKeyDown={e=>e.stopPropagation()}>
        <option value="">{t("planche.deplier.choix")}</option>
        {cible.faces.map((f,i)=><option key={f.id} value={f.id}>{t("planche.deplier.face",{n:String(i+1)})}</option>)}
      </select>
    </label>
    <p>{t("planche.deplier.aide")}</p>
    {refus&&<p role="alert" data-planche-deplier-refus>{t(`planche.deplier.err.${refus}`)}</p>}
    {apercu&&<output data-planche-deplier-apercu data-ilots={apercu.ilots} data-plis={apercu.plis.length}>{t("planche.deplier.apercu",{ilots:String(apercu.ilots),faces:String(apercu.faces.length),plis:String(apercu.plis.length)})}</output>}
    <div>
      <button type="button" data-planche-deplier-poser onClick={poser} disabled={!apercu}>{t("planche.deplier.poser")}</button>{" "}
      <button type="button" onClick={fermer}>{t("planche.deplier.annuler")}</button>
    </div>
  </section>;
}
