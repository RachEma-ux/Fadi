import { useMemo, useState } from "react";
import { bornesAxes, zoneDansBornes, memeRepereTerrain, axesSurTerrain, contexteSiteDe, terrainSiteDe, type Modele, type Emplacement, type ContexteLu, type RoleCouche, type ZoneAxes } from "@parcours/sandbox-planche-model";
import { t } from "../messages";

/** Le jeu peut porter un identifiant interne sans préfixe OSM. */
export function voirieOsm(lu?: ContexteLu | null): boolean {
  return !!lu && (lu.coucheId.startsWith("osm-") || !!lu.ficheConnecteur?.cle.startsWith("osm-") ||
    [lu.source, lu.attribution].some(texte => /\b(?:OpenStreetMap|OSM)\b/i.test(texte ?? "")));
}

interface Props {
  modele: Modele;
  e: Emplacement;
  lu: ContexteLu;
  cote: number;
  role?: RoleCouche;
  lecture: boolean;
  bati: boolean;
  poser: (zone: ZoneAxes) => void;
}

export function AxesSurTerrain({ modele, e, lu, cote, role, lecture, bati, poser }: Props) {
  const bornes = bornesAxes(e,lu,cote,role!==undefined);
  const [xmin,ymin,xmax,ymax] = bornes;
  const d = Math.max(xmax-xmin,ymax-ymin)/2;
  const complet = bornes.map(String);
  const [champs, saisir] = useState(complet);
  const [coin, choisir] = useState<[number,number] | null>(null);
  const [x,y,u,v] = champs.map(s => Number(s.trim().replace(",", "."))) as [number,number,number,number];
  const zone = useMemo<ZoneAxes>(() => [x,y,u,v], [x,y,u,v]);
  const erreur = champs.some(s => !s.trim()) ? t("planche.axesTerrain.vide")
    : !zone.every(Number.isFinite) ? t("planche.axesTerrain.nombre")
    : x>=u || y>=v ? t("planche.axesTerrain.ordre")
    : !zoneDansBornes(zone,bornes) ? t("planche.axesTerrain.hors") : null;
  const r = useMemo(() => erreur ? null : axesSurTerrain(modele,e,lu,cote,zone,role), [erreur,modele,e,lu,cote,zone,role]);
  const terrain = terrainSiteDe(modele);
  const n = r?.lacunes.length ?? 0;
  function modifier(valeurs: string[]) { saisir(valeurs); choisir(null); }
  return <section data-axes-terrain="" style={{display:"grid",gap:10,minWidth:0,overflowWrap:"anywhere"}}>
    <strong>{t("planche.axesTerrain.titre")}</strong>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%, 240px),1fr))",gap:12}}>
      <fieldset style={{minWidth:0,margin:0}}>
        <legend>{t("planche.axesTerrain.zone")}</legend>
        <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8}}>
          {([0,2,1,3] as const).map(i => <label key={i} style={{display:"grid",gap:4}}>
            {t((["planche.axesTerrain.xmin","planche.axesTerrain.ymin","planche.axesTerrain.xmax","planche.axesTerrain.ymax"] as const)[i])}
            <input style={{width:"100%",minWidth:0,boxSizing:"border-box"}} value={champs[i]} onChange={ev => modifier(champs.map((s,j)=>i===j?ev.target.value:s))}/>
          </label>)}
        </div>
        <button type="button" style={{marginTop:10}} onClick={()=>modifier(complet)}>{t("planche.axesTerrain.tout")}</button>
        {erreur && <p role="alert">{erreur}</p>}
      </fieldset>
      <div>
        <svg role="img" aria-label={t("planche.axesTerrain.apercu")} viewBox={[xmin,-ymax,xmax-xmin,ymax-ymin].join(" ")}
          style={{display:"block",width:"100%",aspectRatio:"1",cursor:"crosshair",background:"var(--plan-fond)",outline:"1px solid currentColor"}}
          onClick={ev=>{
            const matrice = ev.currentTarget.getScreenCTM();
            if (!matrice) return;
            const p = new DOMPoint(ev.clientX,ev.clientY).matrixTransform(matrice.inverse());
            const borne = (v:number,min:number,max:number)=>Math.max(min,Math.min(max,Number(v.toFixed(6))));
            const a = borne(p.x,xmin,xmax), b = borne(-p.y,ymin,ymax);
            if (!coin) choisir([a,b]);
            else modifier([Math.min(a,coin[0]),Math.min(b,coin[1]),Math.max(a,coin[0]),Math.max(b,coin[1])].map(String));
          }}>
          {!erreur && <rect x={x} y={-v} width={u-x} height={v-y} stroke="currentColor" strokeWidth={d/70} fill="currentColor" fillOpacity=".06"/>}
          {r && [r.segments,r.lacunes].map((lignes,i)=><path key={i} fill="none" stroke="currentColor" strokeWidth={d/60}
            strokeDasharray={i ? [d/18,d/28].join(" ") : undefined}
            d={lignes.map(ligne=>"M"+ligne.map(p=>p.x+" "+(-p.y)).join("L")).join("")}/>)}
          {coin && <circle cx={coin[0]} cy={-coin[1]} r={d/25} fill="currentColor"/>}
        </svg>
        <small role="status">{t(coin?"planche.axesTerrain.second":"planche.axesTerrain.coins")}</small>
      </div>
    </div>
    {!erreur && (!r ? <p role="alert">{t(terrain?.info.produit==="MNT" && !memeRepereTerrain(e,terrain.info.repere) ? "planche.axesTerrain.repere" : "planche.axesTerrain.absent")}</p> : <>
      <small>{t("planche.axesTerrain.legende")}</small>
      <div>{t("planche.axesTerrain.sol")} <span translate="no">{terrain?.info.sources.map(s=>s.titre || s.versionId).join(", ") || r.relief.charge}</span></div>
      <div aria-live="polite" style={{display:"grid",gap:4}}>
        <div>{t(r.axes<2?"planche.axesTerrain.axe":"planche.axesTerrain.axes",{n:String(r.axes)})}</div>
        <div>{t(n<2?"planche.axesTerrain.trou":"planche.axesTerrain.trous",{n:String(n)})}</div>
        {!r.axes ? t("planche.axesTerrain.aucun") : n>0 && t("planche.axesTerrain.partiel")}
      </div>
    </>)}
    {bati && <small>{t("planche.axesTerrain.bati")}</small>}
    {contexteSiteDe(modele) && <small>{t("planche.axesTerrain.remplace")}</small>}
    <span translate="no">{[lu.source,lu.libelle || lu.versionId,lu.licence,lu.attribution].filter(Boolean).join(" · ")}</span>
    <button type="button" className="est-principal" disabled={lecture || !r?.axes || !!coin} onClick={()=>poser(zone)}>{t("planche.axesTerrain.poser")}</button>
  </section>;
}
