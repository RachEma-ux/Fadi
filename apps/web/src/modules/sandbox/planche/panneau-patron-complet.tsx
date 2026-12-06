import { useMemo, useState } from "react";
import type { ActionPatron, ApercuDepliage, MotifDepliage } from "@parcours/sandbox-planche-model";
import { t } from "../messages";

const coord = (p:{x:number;y:number})=>`${p.x},${-p.y}`;
function DessinPatron({ patron, selection }: { patron:ApercuDepliage;selection:string }) {
  const points=[...patron.faces.flat(2),...patron.languettes.flat()];
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  for(const p of points){x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);y0=Math.min(y0,-p.y);y1=Math.max(y1,-p.y);}
  const taille=Math.max(x1-x0,y1-y0);
  if(!Number.isFinite(taille)||taille<=0)return null;
  const marge=taille*.08;
  const etendre=(a:number,b:number)=>Math.max(b-a,taille*.03)+2*marge;
  const trace=(boucles:ApercuDepliage["faces"][number])=>boucles.map(b=>`M${b.map(coord).join(" L")}Z`).join(" ");
  const segment=(p:readonly {x:number;y:number}[])=>`M${p.map(coord).join(" L")}`;
  const plis=patron.plis.map(segment).join(" ");
  const decoupe=patron.decoupe.map(segment).join(" ");
  return <svg data-patron-dessin role="img" aria-label={t("planche.patron.apercu")}
    viewBox={`${x0-marge} ${y0-marge} ${etendre(x0,x1)} ${etendre(y0,y1)}`}
    width="100%" height="170">
    <g fill="currentColor" fillOpacity=".08" fillRule="evenodd">
      {patron.faces.map((b,i)=><path key={i} d={trace(b)} />)}
      {patron.languettes.map((b,i)=><path key={i} data-patron-languette d={trace([b])} />)}
    </g>
    <path d={decoupe} data-patron-coupe fill="none" stroke="currentColor" strokeWidth={taille*.003}/>
    <path d={plis} data-patron-pli fill="none" stroke="currentColor" strokeWidth={taille*.004} strokeDasharray={`${taille*.014} ${taille*.008}`} />
    {patron.paires.filter(p=>!p.reunie||p.cle===selection).flatMap(p=>p.bords.map(b=>{
      const dx=b.b.x-b.a.x,dy=b.b.y-b.a.y,L=Math.hypot(dx,dy);
      const h=Math.min(taille*.035,L*.2),pres=h*1.3*b.exterieur;
      const x=(b.a.x+b.b.x)/2+pres*dy/L,y=-(b.a.y+b.b.y)/2+pres*dx/L;
      return <g key={`${p.cle}/${b.face}`} color={p.cle===selection?"var(--couleur-accent, #156bb8)":"currentColor"}>
        {p.cle===selection&&<path d={`M${coord(b.a)} L${coord(b.b)}`} stroke="currentColor" strokeWidth={taille*.008} />}
        {!p.reunie&&<text data-patron-repere={p.numero} x={x} y={y} fontSize={h} fill="currentColor" textAnchor="middle" dominantBaseline="central">{p.numero}</text>}
      </g>;
    }))}
  </svg>;
}

type Modifier = (a:ActionPatron)=>MotifDepliage|null;
export function PanneauPatronComplet({ patron, modifier, separateur }: {
  patron:ApercuDepliage; modifier?: Modifier; separateur:"."|",";
}) {
  const [id,setId]=useState(patron.paires[0]?.cle??"");
  const [erreur,setErreur]=useState<MotifDepliage|null>(null);
  const paire=patron.paires.find(p=>p.cle===id)??patron.paires[0];
  const l=patron.etat.languettes.find(x=>x.paire===paire?.cle);
  const initial=useMemo(()=>({face:l?.face??paire?.bords[0].face??"",forme:l?.forme??"",largeur:l?String(l.largeur*1000).replace(".",separateur):""}),
    [paire?.cle,l?.face,l?.forme,l?.largeur,separateur]); // eslint-disable-line react-hooks/exhaustive-deps
  return <section data-patron-complet>
    <h4>{t("planche.patron.titre")}</h4>
    <DessinPatron patron={patron} selection={paire?.cle??""} />
    {paire&&<>
      <label>{t("planche.patron.paires")}{" "}
        <select data-patron-paire value={paire.cle} onChange={e=>{setId(e.currentTarget.value);setErreur(null);}}>
          {patron.paires.map(p=><option key={p.cle} value={p.cle}>
            {t(p.reunie?"planche.patron.paire-pliee":"planche.patron.paire-coupee",{n:String(p.numero)})}
          </option>)}
        </select>
      </label>
      {modifier&&<div>
        <button data-patron-liaison type="button" onClick={()=>setErreur(modifier({type:paire.reunie?"separer":"reunir",paire:paire.cle}))}>
          {t(paire.reunie?"planche.patron.separer":"planche.patron.reunir")}
        </button>
        {!paire.reunie&&<Reglage key={JSON.stringify([paire.cle,initial])} initial={initial} faces={paire.bords.map(b=>b.face)} modifier={r=>setErreur(modifier({type:"languette",paire:paire.cle,reglage:r}))} />}
      </div>}
    </>}
    {erreur&&<p role="alert" data-patron-refus>{t(`planche.deplier.err.${erreur}`)}</p>}
  </section>;
}

function Reglage({initial,faces,modifier}:{
  initial:{face:string;forme:string;largeur:string};faces:readonly string[];
  modifier(r:{face:string;forme:"triangle"|"trapeze";largeur:number}|null):void;
}){
  const [f,setF]=useState(initial.forme),[d,setD]=useState(initial.largeur),[c,setC]=useState(initial.face);
  const n=Number(d.trim().replace(",","."));
  return <fieldset>
    <legend>{t("planche.patron.languette")}</legend>
    <label>{t("planche.patron.forme")}{" "}<select data-patron-forme value={f} onChange={e=>setF(e.currentTarget.value)}>
      <option value="">{t("planche.patron.aucune")}</option>
      <option value="triangle">{t("planche.patron.triangle")}</option><option value="trapeze">{t("planche.patron.trapeze")}</option>
    </select></label>
    {f&&<>
      <label>{t("planche.patron.cote")}{" "}<select data-patron-cote value={c} onChange={e=>setC(e.currentTarget.value)}>
        {faces.map((id,i)=><option key={id} value={id}>{t("planche.patron.cote-n",{n:String(i+1)})}</option>)}
      </select></label>
      <label>{t("planche.patron.largeur")}{" "}<input data-patron-largeur inputMode="decimal" value={d}
        onChange={e=>setD(e.currentTarget.value)} /></label>
    </>}
    <button data-patron-appliquer type="button" disabled={!!f&&(!Number.isFinite(n)||n<=0)}
      onClick={()=>modifier(f==="triangle"||f==="trapeze"?{face:c,forme:f,largeur:n/1000}:null)}>{t("planche.patron.appliquer")}</button>
  </fieldset>;
}
