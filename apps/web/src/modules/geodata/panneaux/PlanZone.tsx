import { IconeTabler } from "./IconeTabler";
import { useId, useMemo, useState } from "react";
import { CADRES_DIAGRAMME, cadreDiagramme, diagrammeZone, libelleDistance, lireModeCadreDiagramme, type CadreDiagramme, type ModeCadreDiagramme } from "@parcours/geodata-model";
import type { ZoneRecue } from "../client";

// Textes source en français ; l'anglais vient du dictionnaire en.json (D-163).
export const LIBELLES = {
  titre: "Plan de situation 2D", cadre: "Cadre d’affichage", orientation: "Contour de la zone · nord en haut",
  avis: "Masque visuel : la zone et ses mesures ne changent pas.", vide: "Plan indisponible pour cette géométrie.",
  modes: { rectangle: "Rectangulaire", cercle: "Circulaire", polygone: "Polygonal (hexagone)" },
};
function FormeCadre({forme,bord=false}:{forme:CadreDiagramme;bord?:boolean}){
  const style=bord?{fill:"none",stroke:"currentColor",strokeOpacity:.35}:undefined;
  if(forme.type==="cercle")return <circle cx={forme.x} cy={forme.y} r={forme.rayon} {...style}/>;
  if(forme.type==="polygone")return <polygon points={forme.sommets.map(p=>p.join(",")).join(" ")} {...style}/>;
  return <rect x={forme.x} y={forme.y} width={forme.largeur} height={forme.hauteur} {...style}/>;
}

export function DessinPlanZone({plan,nom,mode}:{plan:NonNullable<ReturnType<typeof diagrammeZone>>;nom:string;mode:ModeCadreDiagramme}){
  const identifiant=useId();
  const forme=cadreDiagramme(mode);
  return <svg role="img" aria-label={nom} viewBox="0 0 220 246" width="220" style={{ maxWidth: "100%" }} data-geodata-plan-cadre={mode}>
    <defs><clipPath id={identifiant}><FormeCadre forme={forme}/></clipPath></defs>
    <FormeCadre forme={forme} bord/>
    <g clipPath={`url(#${identifiant})`} data-zone={plan.definition.zoneId} data-revision={plan.definition.revision}
      fillRule="evenodd" fill="currentColor" fillOpacity=".18" stroke="currentColor">
      {plan.chemins.map((d, i) => <path key={i} d={d} />)}
    </g>
    <path d="M10 225v5h50v-5" fill="none" stroke="currentColor" />
    <text x="68" y="232" fontSize="12" fill="currentColor">≈ {libelleDistance(plan.barreMetres)}</text>
  </svg>;
}

export function PlanZone({ zone }: { zone: ZoneRecue }) {
  const [ouvert, ouvrir] = useState(false);
  const [mode,setMode]=useState<ModeCadreDiagramme>("rectangle");
  // Le changement de cadre est de la présentation : pas de nouvelle extraction ni de nouveau calcul de plan.
  const plan = useMemo(() => ouvert ? diagrammeZone(zone) : null, [ouvert, zone]);
  return <details onToggle={e => ouvrir(e.currentTarget.open)}>
    <summary className="gd-jeu-sommaire"><span className="gd-jeu-chevron"><IconeTabler nom="chevron-right" /></span>{LIBELLES.titre}</summary>
    {ouvert && (plan ? <>
      <label>{LIBELLES.cadre} <select value={mode} onChange={e=>{
        const cadre=lireModeCadreDiagramme(e.currentTarget.value);if(cadre)setMode(cadre);
      }}>{CADRES_DIAGRAMME.map(id=><option key={id} value={id}>{LIBELLES.modes[id]}</option>)}</select></label>
      <figure>
        <DessinPlanZone plan={plan} nom={zone.nom} mode={mode}/>
        <figcaption><span>{LIBELLES.orientation}</span>{" · "}<span translate="no">{zone.nom}</span>
          {mode!=="rectangle"&&<span>{" · "}{LIBELLES.avis}</span>}
        </figcaption>
      </figure>
    </> : <p>{LIBELLES.vide}</p>)}
  </details>;
}
