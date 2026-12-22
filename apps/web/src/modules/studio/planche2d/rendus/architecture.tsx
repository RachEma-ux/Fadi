/**
 * Rendu en plan des objets architecturaux (A.4) sur la planche 2D : parties pleines du mur (interrompues par ses
 * ouvertures, `studioPlanArchitecture`) et ouvertures (montants, vide, vantaux déclarés et leur arc). Chaque mur et chaque ouverture est un élément
 * désignable portant son identifiant (`data-studio-architecture`), le même que dans la vue 3D. Un document dont
 * l'architecture serait incohérente n'est pas dessiné (le modèle l'aurait refusé).
 */
import { useMemo, type ReactNode } from "react";
import { studioPlanArchitecture, type StudioDocument, type StudioPoint } from "@parcours/atelier-model";
import { estSelectionnable, estVisible } from "../calques";
import { proprietesNom, type NomsObjets } from "../../noms-objets";
import "./architecture.css";

const points = (pts: readonly StudioPoint[]) => pts.map((p) => `${p.x},${p.y}`).join(" ");

/** Flèche dans l'épaisseur du mur, du bord de début au bord de fin de l'ouverture : le sens de l'axe. */
function flecheAxe([debut, fin]: readonly [StudioPoint, StudioPoint][]): string {
  if (!debut || !fin) return "";
  const milieu = ([a, b]: readonly [StudioPoint, StudioPoint]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), m = milieu(debut), n = milieu(fin), l = Math.hypot(n.x - m.x, n.y - m.y);
  const u = { x: (n.x - m.x) / l, y: (n.y - m.y) / l }, t = Math.min(l / 4, Math.hypot(debut[1].x - debut[0].x, debut[1].y - debut[0].y) / 2);
  const p = (s: number, e: number) => `${m.x + u.x * s - u.y * e},${m.y + u.y * s + u.x * e}`;
  return `M${p(l * 0.1, 0)}L${p(l * 0.9, 0)}M${p(l * 0.9 - t, t * 0.8)}L${p(l * 0.9, 0)}L${p(l * 0.9 - t, -t * 0.8)}`;
}

export interface PropsArchitecture2D {
  doc: StudioDocument;
  noms: NomsObjets;
  /** Murs et ouvertures choisis (sélection de la planche et objet du panneau Architecture). */
  selection: ReadonlySet<string>;
  /** `ajouter` : Maj tenue (bascule du mur dans la sélection). */
  surSelection: (id: string, ajouter: boolean) => void;
  /** Les clics vont à la planche (outil Ouverture : désigner le mur). */
  versPlanche: boolean;
}

export function Architecture2D({ doc, noms, selection, surSelection, versPlanche }: PropsArchitecture2D) {
  const plan = useMemo(() => { try { return studioPlanArchitecture(doc.architecture); } catch { return null; } }, [doc.architecture]);
  if (!plan || !doc.architecture?.length) return null;
  const element = (id: string, layerId: string | undefined, type: "wall" | "opening" | "ladder" | "column" | "beam" | "slab", contenu: ReactNode) => {
    const selectionnable = estSelectionnable(doc, layerId);
    return (
      <g key={id} role="button" tabIndex={selectionnable ? 0 : -1} {...proprietesNom(noms, id)} aria-pressed={selection.has(id)} aria-disabled={!selectionnable || undefined}
        className={`studio-architecture studio-architecture-${type}${selection.has(id) ? " selected" : ""}${selectionnable ? "" : " verrouille"}`}
        data-studio-architecture={id} data-studio-type={type} data-studio-calque={layerId ?? "default"}
        onKeyDown={(e) => { if (selectionnable && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); surSelection(id, e.shiftKey); } }}
        onClick={(e) => { if (versPlanche) return; e.stopPropagation(); if (selectionnable) surSelection(id, e.shiftKey); }}>
        {contenu}
      </g>
    );
  };
  return <g data-studio-architecture-plan="">
    {plan.murs.filter((m) => estVisible(doc, m.mur.layerId)).map((m) => element(m.mur.id, m.mur.layerId, "wall",
      <>{m.morceaux.map((q, i) => <polygon key={i} points={points(q)} />)}</>))}
    {plan.ouvertures.filter((o) => estVisible(doc, o.layerId)).map((o) => element(o.id, o.layerId, "opening",
      <><polygon className="studio-architecture-vide" points={points(o.contour)} />{o.montants.map(([a, b], i) => <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />)}
        {o.vantaux?.map((v, i) => <path key={`v${i}`} data-studio-vantail={i} d={`M${v.charniere.x},${v.charniere.y}L${v.ouvert.x},${v.ouvert.y}A${v.rayon},${v.rayon} 0 0 ${v.trigonometrique ? 0 : 1} ${v.ferme.x},${v.ferme.y}`} />)}
        {selection.has(o.id) && <path className="studio-architecture-sens" data-studio-sens-axe="" d={flecheAxe(o.montants)} />}</>))}
    {(plan.echelles ?? []).filter((e) => estVisible(doc, e.echelle.layerId)).map((e) => element(e.echelle.id, e.echelle.layerId, "ladder",
      <>{[...e.montants, e.echelons].map((q, i) => <polygon key={i} points={points(q)} />)}</>))}
    {/* Lot W3-B : poteaux, poutres et dalles, par leur emprise (une dalle sous les autres, translucide). */}
    {(plan.structure ?? []).filter((e) => estVisible(doc, e.element.layerId)).map((e) => element(e.element.id, e.element.layerId, e.element.type,
      e.vides?.length
        // Dalle percée (LOD-S2) : surface nette en pair-impair (les vides restent vides), bord de chaque vide tireté.
        ? <><path className="studio-architecture-dalle" fillRule="evenodd" d={[e.emprise, ...e.vides].map((r) => `M${points(r)}Z`).join(" ")} />
          {e.vides.map((v, i) => <polygon key={i} className="studio-architecture-dalle-vide" points={points(v)} data-studio-dalle-vide={i} />)}</>
        : <polygon className={e.element.type === "slab" ? "studio-architecture-dalle" : undefined} points={points(e.emprise)} />))}
  </g>;
}
