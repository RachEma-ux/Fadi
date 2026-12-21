import { useEffect, useState } from "react";
import { gabaritsPlan, resoudrePlan, type FeuillePlan } from "@parcours/geodata-model";
import { appeler, ErreurGeoData, type SourceTerrainRecue } from "../client";
import type { DiagrammeLu } from "../etat/diagramme";
import { IconeTabler } from "./IconeTabler";

export type Relief = SourceTerrainRecue & { equidistance: number };
type Choix = typeof gabaritsPlan[number];

export function repereValide(lu: DiagrammeLu) {
  return lu.zone.geometrieReparee === false && Number.isFinite(lu.plan.barreMetres) && lu.plan.barreMetres > 0;
}

export function usePlan(lu: DiagrammeLu | undefined, feuille: FeuillePlan | undefined, editer: boolean) {
  const [lecture, recevoir] = useState<{ lu: DiagrammeLu; jeux: Relief[]; perimee?: number }>();
  const demander = editer || !!feuille?.terrain;
  useEffect(() => {
    recevoir(undefined);
    if (!lu || !demander) return;
    let actif = true;
    const params = new URLSearchParams({zoneId:lu.zone.id,revisionZone:String(lu.zone.revision)});
    void appeler<{jeux:Relief[]}>("/diagrammes/terrains?"+params).then(({jeux})=>{
      if (actif) recevoir({lu, jeux});
    }).catch((e: unknown)=>{
      if (!actif) return;
      const perimee = e instanceof ErreurGeoData && e.statut===409 && e.code==="actualisation_requise"
        ? Number(e.corps.revisionZone) : undefined;
      recevoir({lu,jeux:[],...(perimee!==undefined?{perimee}:{})});
    });
    return ()=>{ actif=false; };
  }, [lu, demander]);
  const jeux = lecture && lecture.lu===lu && demander ? lecture.jeux : undefined;
  const t = feuille?.terrain;
  const terrain = jeux?.find(j=>j.versionId===t?.versionId && j.equidistance===t.equidistance);
  const preuves = [...(lu?.couches.values()??[])].map(({version:v})=>({
    crs:v.crsSource, empreinte:v.empreinte, qualification:v.qualification?.etat,
  }));
  const resoudre = (id:Choix["id"], relief:boolean) =>
    resoudrePlan(id,!!lu && repereValide(lu),preuves,relief);
  const actif = feuille && (!t || terrain) && resoudre(feuille.gabarit,!!terrain);
  const zonePerimee = lecture && lecture.lu===lu ? lecture.perimee : undefined;
  return { jeux, terrain, actif, attente:!!t && !jeux, resoudre, zonePerimee };
}

export function MiseEnPage({ plan, feuille, appliquer }: {
  plan: ReturnType<typeof usePlan>; feuille: FeuillePlan | undefined; appliquer(f:FeuillePlan):void;
}) {
  const [choix, choisir] = useState<Choix["id"]|undefined>(feuille?.gabarit);
  const [orientation, orienter] = useState<FeuillePlan["orientation"]>(feuille?.orientation??"paysage");
  const [legende, placer] = useState<FeuillePlan["legende"]>(feuille?.legende??"droite");
  const cle = (t:NonNullable<FeuillePlan["terrain"]>)=>JSON.stringify([t.versionId,t.equidistance]);
  const [source, selectionner] = useState(feuille?.terrain?cle(feuille.terrain):"");
  const jeu = source ? plan.jeux?.find(j=>cle(j)===source) : plan.jeux?.length===1 ? plan.jeux[0] : undefined;
  const selection = gabaritsPlan.find(g=>g.id===choix);
  const relief = selection?.relief ? jeu : undefined;
  const pret = selection && plan.resoudre(selection.id,!!relief);
  return <>
    {plan.zonePerimee!==undefined && <p role="alert" data-gd-zone-perimee><strong>La zone a changé depuis la saisie.</strong>
      {" "}<span>Révision courante de la zone</span> {plan.zonePerimee}</p>}
    {gabaritsPlan.map(g=>{
      const admis = plan.resoudre(g.id,g.relief && !!plan.jeux?.length);
      return <div key={g.id} className="gd-gabarit">
        <button type="button" disabled={!admis} aria-pressed={choix===g.id} onClick={()=>choisir(g.id)}>
          <IconeTabler nom={g.icone}/><span>{g.titre}</span></button>
        {!admis && (g.relief && !plan.jeux ? <p>Vérification des sources</p> :
          <p><strong>Indisponible</strong> <span>{g.motif}</span></p>)}
        {admis && g.relief && <label><IconeTabler nom="map-2"/> Terrain
          <select value={jeu?cle(jeu):""} onChange={e=>selectionner(e.target.value)}>
            <option value="" disabled>Choisir une version</option>
            {plan.jeux?.map(j=><option translate="no" key={cle(j)} value={cle(j)}>{j.titre} / {j.versionId} / {j.equidistance} m</option>)}
          </select></label>}
      </div>;
    })}
    <details><summary><IconeTabler nom="chevron-down"/> Feuille et légende</summary>
      <label><IconeTabler nom="file-description"/> Orientation
        <select value={orientation} onChange={e=>orienter(e.target.value==="portrait"?"portrait":"paysage")}>
          <option value="paysage">Paysage</option><option value="portrait">Portrait</option>
        </select></label>
      <label><IconeTabler nom="stack-2"/> Légende
        <select value={legende} onChange={e=>placer(e.target.value==="dessous"?"dessous":"droite")}>
          <option value="droite">À droite</option><option value="dessous">Sous le plan</option>
        </select></label>
    </details>
    <button type="button" disabled={!pret} onClick={()=>pret && appliquer({
      gabarit:pret.id,version:"1",orientation,legende,
      terrain:relief?{versionId:relief.versionId,equidistance:relief.equidistance}:null,
    })}><IconeTabler nom="circle-check"/> Appliquer le gabarit</button>
  </>;
}

export function CreditsPlan({ lu, terrain }: { lu: DiagrammeLu; terrain: Relief | undefined }) {
  return <div className="gd-credits">
    <p><span>Révision de la zone</span> {lu.zone.revision} / {lu.plan.definition.crsSource} / Mercator</p>
    {[...lu.couches.values()].reverse().map(({id,titre,version:v})=>
      <p key={id} translate="no">{titre} / {v.source.titre} / {v.id} / {v.attribution} / {v.licence}</p>)}
    {terrain && <>
      <p translate="no">{terrain.titre} / {terrain.versionId} / {terrain.attribution} / {terrain.licence.nom}</p>
      <p><span>Pas du terrain</span> {terrain.pas.metres} m / <span>Équidistance</span> {terrain.equidistance} m</p>
      {terrain.referenceVerticale.statut==="declaree" && <p translate="no">{terrain.referenceVerticale.libelle}</p>}
      <p>Lacunes du terrain non évaluées</p>
    </>}
  </div>;
}
