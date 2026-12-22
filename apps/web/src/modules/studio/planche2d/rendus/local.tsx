/**
 * Local de la Planche dans le plan (IP-4b) : contour léger, vides compris, sous les autres formes ; numéro, nom et surface
 * calculée au milieu de la pièce, à taille d'écran constante, réduits à ce qui s'y lit sans toucher un mur. L'intérieur ne prend aucun clic : seuls le trait et le nom désignent le local.
 */
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { studioPlaceNomLocal, studioPlanArchitecture, studioPolylinePath, studioSurfaceLocal, studioSvgPath, type StudioDocument, type StudioPolyline } from "@parcours/atelier-model";
import { ecrireLocal, LIGNE_NOM_PLAN, m2, segmentsDe, TAILLE_NOM_PLAN, type Segment } from "../../locaux/locaux-ui";
import { proprietesNom } from "../../noms-objets";
import { aLEndroit, type Cadre } from "../geometrie-2d";
import type { PropsElement } from "./formes";
import "../../locaux/locaux.css";

const nano = (v: number): string => String(Math.round(v * 1e9) / 1e9 || 0);
const SANS_TRADUCTION = { translate: "no" } as Record<string, string>;

type OLocal = StudioPolyline & { local: NonNullable<StudioPolyline["local"]> };
export const estLocal = (o: { type: string }): o is OLocal => o.type === "polyline" && !!(o as StudioPolyline).local && !(o as StudioPolyline).extrusion;

/** Locaux visibles ; l'échelle affichée (px par mètre) suit le cadre et la taille de la planche. */
export function Locaux({ locaux, architecture, cadre, sansNoms, proprietes }: { locaux: readonly OLocal[]; architecture: StudioDocument["architecture"]; cadre: Cadre; sansNoms: boolean; proprietes: (o: OLocal) => Omit<PropsElement, "o"> }) {
  const g = useRef<SVGGElement>(null), [taille, setTaille] = useState({ l: 0, h: 0 });
  useLayoutEffect(() => {
    const svg = g.current?.ownerSVGElement;
    if (!svg) return;
    const lire = () => setTaille((t) => (t.l === svg.clientWidth && t.h === svg.clientHeight ? t : { l: svg.clientWidth, h: svg.clientHeight }));
    lire();
    if (typeof ResizeObserver === "undefined") return;
    const obs = new ResizeObserver(lire);
    obs.observe(svg);
    return () => obs.disconnect();
  }, []);
  const obstacles = useMemo(() => {
    try { const p = studioPlanArchitecture(architecture); return segmentsDe([...p.murs.flatMap((m) => m.morceaux), ...(p.structure ?? []).filter((e) => e.element.type === "column").map((e) => e.emprise)]); } catch { return []; }
  }, [architecture]);
  const px = Math.min(taille.l / cadre.w, taille.h / cadre.h);
  return <g ref={g}>{locaux.map((o) => <Local key={o.id} o={o} px={px} obstacles={obstacles} sansNom={sansNoms} {...proprietes(o)} />)}</g>;
}

function Local({ o, px, obstacles, sansNom, noms, choisie, selectionnable, surSelection, versPlanche }: Omit<PropsElement, "o"> & { o: OLocal; px: number; obstacles: readonly Segment[]; sansNom: boolean }) {
  const { centre, contour, d, surface } = useMemo(() => ({
    centre: studioPlaceNomLocal(o).position, contour: segmentsDe([studioPolylinePath(o), ...o.local.vides]), surface: studioSurfaceLocal(o),
    d: [studioSvgPath(o, false, nano), ...o.local.vides.map((points) => studioSvgPath({ id: o.id, type: "polyline", points, closed: true }, false, nano))].join(" "),
  }), [o]);
  const ecrit = useMemo(() => sansNom ? null : ecrireLocal({ numero: o.local.numero, nom: o.local.nom, surface: surface === null ? null : m2(surface) }, { contour, obstacles, centre }, px), [o, surface, contour, obstacles, centre, px, sansNom]);
  const h = TAILLE_NOM_PLAN / (px || 1);
  return (
    <g role="button" tabIndex={selectionnable ? 0 : -1} aria-disabled={!selectionnable || undefined} {...proprietesNom(noms, o.id)} aria-pressed={choisie}
      data-studio-calque={o.layerId ?? "default"} data-studio-objet={o.id} data-studio-type={o.type} data-studio-local-plan data-studio-selectionnable={selectionnable || undefined}
      onKeyDown={(e) => { if (selectionnable && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); surSelection(o.id, e.shiftKey); } }}
      onClick={(e) => { if (versPlanche) return; e.stopPropagation(); if (selectionnable) surSelection(o.id, e.shiftKey); }}
      className={`studio-shape studio-local-plan${choisie ? " selected" : ""}${selectionnable ? "" : " verrouille"}`}>
      <path d={d} />
      {ecrit && <text transform={aLEndroit(ecrit.centre)} fontSize={h} {...SANS_TRADUCTION}>{ecrit.lignes.map((t, i) => <tspan key={i} x={ecrit.centre.x} y={ecrit.centre.y + h * (0.35 + LIGNE_NOM_PLAN * (i - (ecrit.lignes.length - 1) / 2))}>{t}</tspan>)}</text>}
    </g>
  );
}
