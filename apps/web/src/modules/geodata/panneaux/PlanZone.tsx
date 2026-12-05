import { useMemo, useState } from "react";
import { diagrammeZone, libelleDistance } from "@parcours/geodata-model";
import type { ZoneRecue } from "../client";

export function PlanZone({ zone }: { zone: ZoneRecue }) {
  const [ouvert, ouvrir] = useState(false);
  const plan = useMemo(() => ouvert ? diagrammeZone(zone) : null, [ouvert, zone]);
  return <details onToggle={e => ouvrir(e.currentTarget.open)}>
    <summary>Plan de situation 2D</summary>
    {ouvert && (plan ? <figure>
      <svg role="img" aria-label={zone.nom} viewBox="0 0 220 246" width="220" style={{ maxWidth: "100%" }}>
        <g data-zone={plan.definition.zoneId} data-revision={plan.definition.revision} fillRule="evenodd" fill="currentColor" fillOpacity=".18" stroke="currentColor">
          {plan.chemins.map((d, i) => <path key={i} d={d} />)}
        </g>
        <path d="M10 225v5h50v-5" fill="none" stroke="currentColor" />
        <text x="68" y="232" fontSize="12" fill="currentColor">≈ {libelleDistance(plan.barreMetres)}</text>
      </svg>
      <figcaption><span>Contour de la zone · nord en haut</span>{" · "}<span translate="no">{zone.nom}</span></figcaption>
    </figure> : <p>Plan indisponible pour cette géométrie.</p>)}
  </details>;
}
