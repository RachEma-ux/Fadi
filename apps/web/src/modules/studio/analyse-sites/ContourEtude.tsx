import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { diagrammeZone, libelleDistance } from "@parcours/geodata-model";
import { lireGeo } from "./Globe";

type Zone = Parameters<typeof diagrammeZone>[0] & { nom: string; nature: string };
export function ContourEtude({ vue }: { vue: string }) {
  const [cle, choisir] = useState("");
  const zones = useQuery({
    queryKey: ["studio05", "zones-gde"],
    queryFn: ({signal}) => lireGeo<{zones: Zone[]}>("zones", signal),
  });
  const cleZone = (z: Zone) => z.id + ":" + z.revision;
  const zone = zones.data?.zones.find(z => cleZone(z) === cle);
  const plan = useMemo(() => zone ? diagrammeZone(zone) : null, [zone]);

  return <section aria-label="Contour GeoData">
    <label>Zone de contexte<select aria-label="Zone de contexte" value={cle} onChange={e => choisir(e.target.value)}>
      <option value="">Choisir une zone</option>
      {zones.data?.zones.filter(z => z.nature === "zone").map(z =>
        <option value={cleZone(z)} key={cleZone(z)}>{z.nom} · r{z.revision}</option>)}
    </select></label>
    {zones.isError && <p role="alert">Lecture des zones impossible.</p>}
    {cle && !zone && <p>La révision choisie est indisponible.</p>}
    {zone && (vue !== "Plan 2D" ? <p>Le contour de cette zone est disponible en Plan 2D.</p> :
      plan ? <figure><svg role="img" aria-label={zone.nom} viewBox="0 0 220 246" width="220">
        <g fill="currentColor" fillOpacity=".18" fillRule="evenodd" stroke="currentColor">
          {plan.chemins.map((d,i)=><path key={i} d={d}/>)}</g>
        <path d="M10 225v5h50v-5" fill="none" stroke="currentColor"/>
        <text x="68" y="232" fontSize="12">≈ {libelleDistance(plan.barreMetres)}</text>
      </svg><figcaption>{zone.nom} · révision {plan.definition.revision} · nord en haut</figcaption></figure>
      : <p>Plan indisponible pour cette géométrie.</p>)}
  </section>;
}
