import { useEffect, useId, useMemo, useState } from "react";
import { cadreDiagramme, libelleDistance, type Composition, type ModeCadreDiagramme } from "@parcours/geodata-model";
import type { DiagrammeLu } from "../etat/diagramme";
import type { Etat } from "../etat/revisions-diagramme";
import { webglDisponible } from "../carte/moteur";
import { IconeTabler } from "./IconeTabler";
import { ReperesSVG, type useAnnotations } from "./AnnotationsPlan";
import { repereValide, type Relief } from "./MiseEnPage";
import { FondDiagramme } from "./FondDiagramme";
import { FondDiagrammeSvg, avisFondSvg, useFondSvg } from "./FondDiagrammeSvg";
import "./diagramme-etude.css";

// Dessin 2D d'un diagramme (fond, tracés de zone, repères), partagé par l'éditeur
// et par l'entrée publique en lecture seule (D6, modules/geodata/public).
/** Repli SVG du fond (GDE-L04b) ; l'avis est aussi rendu hors du masque du plan, lisible en entier. */
function RepliSvg({ terrain, lu, composition, refuser, definirAvis }: {
  terrain: Relief | undefined; lu: DiagrammeLu; composition: Composition; refuser(motif: string): void; definirAvis(avis: string): void;
}) {
  const fond = useFondSvg(lu, composition, refuser);
  const avis = avisFondSvg(fond, !!terrain);
  useEffect(() => { definirAvis(avis); }, [avis, definirAvis]);
  return <FondDiagrammeSvg fond={fond} avis={avis} nom={lu.zone.nom} />;
}

export function DessinDiagramme({ notes, terrain, lu, etat, mode, refuser }: {
  notes:ReturnType<typeof useAnnotations>; terrain: Relief | undefined; lu: DiagrammeLu; etat: Etat; mode: ModeCadreDiagramme; refuser(motif: string): void;
}) {
  const id = useId();
  // GDE-L04b : sans WebGL, le fond 2D passe au repli SVG ; MapLibre n'est alors jamais chargé. Détecté une fois.
  const sansWebgl = useMemo(() => !webglDisponible(), []);
  const [avis, definirAvis] = useState("");
  const avecFond = etat.carte.couches.some(c=>c.visible) || !!terrain;
  const forme = cadreDiagramme(mode);
  const pct = (n: number) => n * 100 / 220 + "%";
  const clipPath = forme.type === "cercle" ? `circle(${pct(forme.rayon)})`
    : forme.type === "polygone" ? `polygon(${forme.sommets.map(([x,y]) => pct(x) + " " + pct(y)).join(",")})`
    : `inset(${pct(forme.x)})`;
  // B8 : un diagramme découpé ne montre rien hors de sa zone, comme sa géométrie calculée.
  const decoupe = etat.definition?.decoupage.mode === "zone";
  return <figure>
    <div className="gd-diagramme-plan" style={{ clipPath }}>
      {(etat.carte.couches.some(c=>c.visible) || terrain) && <div className="gd-fond-decoupe" data-gd-decoupe={decoupe ? "zone" : undefined}
        style={decoupe ? { clipPath: `url("#${id}-zone")` } : undefined}>{sansWebgl
        ? <RepliSvg terrain={terrain} lu={lu} composition={etat.carte} refuser={refuser} definirAvis={definirAvis} />
        : <FondDiagramme terrain={terrain} lu={lu} composition={etat.carte} refuser={refuser} />}</div>}
      <svg viewBox="0 0 220 220" role={notes.visibles.length?"group":"img"} aria-label={lu.zone.nom}>
        <defs><marker id={id} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" markerUnits="userSpaceOnUse">
          <circle cx="5" cy="5" r="4" fill="#ffe7b6" stroke="#913e13" strokeWidth="1.5" />
        </marker>{decoupe && <clipPath id={id + "-zone"} clipPathUnits="objectBoundingBox">
          <path transform={`scale(${1 / 220})`} clipRule="evenodd" d={lu.plan.chemins.join(" ")} />
        </clipPath>}</defs>
        {etat.traces.slice().reverse().filter(t => t.visible).map(t =>
          <g key={t.type} data-gd-trace={t.type} opacity={t.opacite}>
            {lu.plan.chemins.map((d, i) => t.type === "contour"
              ? <path key={i} d={d} fillRule="evenodd" stroke="#1a6b70" fill="#88cbc0" fillOpacity=".52" />
              : <path key={i} d={d} fill="none" markerStart={`url(#${id})`} markerMid={`url(#${id})`} />)}
          </g>)}
        {!!notes.visibles.length&&<ReperesSVG outils={notes} lu={lu}/>}
      </svg>
    </div>
    {sansWebgl && avecFond && avis && <p role="status" className="gd-diagramme-avis" data-gd-fond-avis="">{avis}</p>}
    <figcaption>{lu.zone.geometrieReparee ? <span>Nord non évalué</span> : <><IconeTabler nom="navigation" /><span>Nord en haut</span></>}
      {repereValide(lu) ? <><i style={{ width: (50 / 220 * 100) + "%" }} /><span>Environ</span> {libelleDistance(lu.plan.barreMetres)}</> : <span>Échelle non évaluée</span>}
    </figcaption>
  </figure>;
}
