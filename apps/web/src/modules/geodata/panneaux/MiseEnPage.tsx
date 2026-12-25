import { useEffect, useState } from "react";
import { gabaritsPlan, composerPlan, motifsPlan, PALETTE_ALTITUDE, type Composition, type FeuillePlan } from "@parcours/geodata-model";
import { appeler, type SourceTerrainRecue } from "../client";
import type { DiagrammeLu } from "../etat/diagramme";
import { gabaritCompatible, lireActualisationRequise, type ActualisationRequise, type Etat } from "../etat/revisions-diagramme";
import { LIBELLE_VERSION_INDISPONIBLE, libelleVersion } from "../etat/libelles-couche";
import { degrade } from "../terrain-ops";
import { NOUVELLE_EDITION_SOURCE } from "./diagramme/messages";
import { IconeTabler } from "./IconeTabler";

export type Relief = SourceTerrainRecue & { equidistance: number };
type Choix = typeof gabaritsPlan[number];

export function repereValide(lu: DiagrammeLu) {
  return lu.zone.geometrieReparee === false && Number.isFinite(lu.plan.barreMetres) && lu.plan.barreMetres > 0;
}

export function usePlan(lu: DiagrammeLu | undefined, feuille: FeuillePlan | undefined, editer: boolean, carte:Composition) {
  const [lecture, recevoir] = useState<{ lu: DiagrammeLu; jeux: Relief[]; actualisation: ActualisationRequise | undefined }>();
  const demander = editer || !!feuille?.terrain;
  useEffect(() => {
    recevoir(undefined);
    if (!lu || !demander) return;
    let actif = true;
    const params = new URLSearchParams({zoneId:lu.zone.id,revisionZone:String(lu.zone.revision)});
    void appeler<{jeux:Relief[]}>("/diagrammes/terrains?"+params).then(({jeux})=>{
      if (actif) recevoir({lu, jeux, actualisation: undefined});
    }).catch((e: unknown)=>{
      if (actif) recevoir({lu, jeux:[], actualisation: lireActualisationRequise(e)});
    });
    return ()=>{ actif=false; };
  }, [lu, demander]);
  const jeux = lecture && lecture.lu===lu && demander ? lecture.jeux : undefined;
  const t = feuille?.terrain;
  const terrain = jeux?.find(j=>j.versionId===t?.versionId && j.equidistance===t.equidistance);
  const preuves = carte.couches.filter(k=>k.visible).map(({coucheId,versionId})=>{
    const v=lu?.couches.get(coucheId)?.version;
    return { coucheId,versionId,crs:v?.crsSource,empreinte:v?.empreinte,qualification:v?.qualification?.etat };
  });
  const resoudre = (id:Choix["id"], relief:boolean, version:string) =>
    composerPlan(id,!!lu && repereValide(lu),preuves,relief,version);
  const verdict = feuille && resoudre(feuille.gabarit,!!terrain,feuille.version);
  const actif = verdict?.ok && (!t || terrain) ? verdict.definition : undefined;
  const primitives = actif && verdict?.ok ? verdict.primitives : undefined;
  const actualisation = lecture?.lu===lu ? lecture?.actualisation : undefined;
  return { actualisation, jeux, terrain, actif, primitives, motif:verdict && !verdict.ok ? motifsPlan[verdict.motif] : undefined, attente:!!t && !jeux, resoudre };
}

export function AvisActualisationDiagramme({ actualisation, dansEditeur }: {
  actualisation: ActualisationRequise | undefined;
  dansEditeur?: boolean;
}) {
  if (!actualisation) return null;
  const classe = dansEditeur ? "gd-diagramme-avis" : undefined;
  if (actualisation.cause === "couche") {
    return <p role="alert" className={classe} data-gd-couche-perimee>
      <strong>{NOUVELLE_EDITION_SOURCE}</strong>
    </p>;
  }
  if (actualisation.cause === "composition") {
    return <p role="alert" className={classe} data-gd-composition-perimee>
      <strong>La carte d'origine a changé : relancez le calcul</strong>
    </p>;
  }
  return <p role="alert" className={classe} data-gd-zone-perimee>
    <span><strong>La zone a changé depuis la saisie.</strong>{" "}
      <span>Révision courante de la zone</span>{" : "}{actualisation.revisionZone}.
      {dansEditeur && <>{" "}<span>Rouvrez la zone avant d’enregistrer. Les modifications locales sont conservées.</span></>}</span>
  </p>;
}

export function MiseEnPage({ plan, feuille, requis, appliquer }: {
  requis?: NonNullable<Etat["definition"]>["gabarit"];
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
  const choixActuel = selection && plan.resoudre(selection.id,!!relief,selection.version);
  const pret = choixActuel?.ok && gabaritCompatible(requis,selection?.id,selection?.version) && choixActuel.definition;
  return <>
    <AvisActualisationDiagramme actualisation={plan.actualisation} />
    {gabaritsPlan.map(g=>{
      const verdict = plan.resoudre(g.id,g.relief && !!plan.jeux?.length,g.version);
      const admis=verdict.ok;
      return <div key={g.id} className="gd-gabarit">
        <button type="button" disabled={!admis || !gabaritCompatible(requis,g.id,g.version)} aria-pressed={choix===g.id} onClick={()=>choisir(g.id)}>
          <IconeTabler nom={g.icone}/><span>{g.titre}</span></button>
        {!admis && (g.relief && !plan.jeux ? <p>Vérification des sources</p> :
          <p><strong>Indisponible</strong> <span>{verdict.motif==="couches"?g.motif:motifsPlan[verdict.motif]}</span></p>)}
        {admis && g.relief && <label><IconeTabler nom="map-2"/> Terrain
          <select disabled={!gabaritCompatible(requis,g.id,g.version)} value={jeu?cle(jeu):""} onChange={e=>selectionner(e.target.value)}>
            <option value="" disabled>Choisir une version</option>
            {plan.jeux?.map(j=><option translate="no" key={cle(j)} value={cle(j)}>{j.produit} / {j.niveau} / {j.etiquette && j.etiquette+" / "}{j.titre} / {j.versionId} / {j.equidistance} m</option>)}
          </select></label>}
        {admis && g.relief && jeu?.etiquette && <p translate="no"><strong>{jeu.etiquette}</strong></p>}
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
      gabarit:pret.id,version:pret.version,orientation,legende,
      terrain:relief?{versionId:relief.versionId,equidistance:relief.equidistance}:null,
    })}><IconeTabler nom="circle-check"/> Appliquer le gabarit</button>
  </>;
}

/** Une feuille sort de l'application : elle porte le libellé d'une version, jamais son identifiant. */
function LibelleVersion({ libelle, id }: { libelle: string | null | undefined; id: string }) {
  const texte = libelleVersion(libelle, id);
  return <span translate={texte === LIBELLE_VERSION_INDISPONIBLE ? undefined : "no"}>{texte}</span>;
}

export function CreditsPlan({ lu, terrain, couches }: { couches:readonly {coucheId:string}[]; lu: DiagrammeLu; terrain: Relief | undefined }) {
  return <div className="gd-credits">
    <p><span>Révision de la zone</span> {lu.zone.revision} / {lu.plan.definition.crsSource} / Mercator</p>
    {[...couches].reverse().flatMap(k=>lu.couches.get(k.coucheId)??[]).map(({id,titre,version:v})=>
      <p key={id}><span translate="no">{titre} / {v.source.titre}</span> / <LibelleVersion libelle={v.libelle} id={v.id} /> / <span translate="no">{v.attribution} / {v.licence}</span></p>)}
    {terrain && <>
      {terrain.etiquette && <p translate="no"><strong>{terrain.etiquette}</strong></p>}
      <p translate="no">{terrain.produit} / {terrain.niveau}</p>
      <p translate="no">{terrain.titre} / {terrain.attribution} / {terrain.licence.nom}</p>
      <p><span>Pas du terrain</span> {terrain.pas.metres} m / <span>Équidistance</span> {terrain.equidistance} m</p>
      {terrain.referenceVerticale.statut==="declaree" && <p translate="no">{terrain.referenceVerticale.libelle}</p>}
      <p>Lacunes du terrain non évaluées</p>
    </>}
  </div>;
}

// Styles de dessin du moteur TER-05, sans classes ni bornes déduites.
export function LegendeRelief({terrain}:{terrain:Relief}) {
  const trait=(epaisseur:number)=><i aria-hidden="true" style={{
    display:"inline-block",width:36,height:epaisseur,background:"#6b4423",opacity:0.9,
  }}/>;
  return <div data-gd-relief="">
    {terrain.etiquette && <p translate="no"><strong>{terrain.etiquette}</strong></p>}
    <p translate="no">{terrain.produit} / {terrain.niveau}</p>
    <p>{trait(1.6)} <span>Courbes maîtresses</span></p>
    <p>{trait(0.6)} <span>Courbes de niveau</span></p>
    <p><i aria-hidden="true" style={{display:"inline-block",width:64,height:10,background:degrade(PALETTE_ALTITUDE)}}/> <span>Altitude</span></p>
  </div>;
}
