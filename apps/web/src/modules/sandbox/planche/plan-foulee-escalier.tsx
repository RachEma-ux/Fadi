import { useId } from "react";
import { t } from "../messages";
import type { PlanFouleeEscalier } from "./escaliers-droit-raccord-hote";

/** Projection des contours et de la foulée déjà calculés, orientée comme l’implantation. */
export function PlanFoulee({ plan }: { plan: PlanFouleeEscalier }) {
  const id = useId();
  const c = Math.cos(plan.angleRad), s = Math.sin(plan.angleRad);
  const projeter = ([x, y]: readonly [number, number]) => [x*c - y*s, -x*s - y*c] as const;
  const marches = plan.marches.map(contour => contour.map(projeter));
  const ligne = plan.ligne.map(projeter);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const contour of [...marches, ligne]) {
    for (const [x, y] of contour) {
      x0 = Math.min(x0,x); x1 = Math.max(x1,x);
      y0 = Math.min(y0,y); y1 = Math.max(y1,y);
    }
  }
  const echelle = Math.min(256 / (x1-x0), 98 / (y1-y0));
  if (!Number.isFinite(echelle) || echelle <= 0 || ligne.length < 2) return null;
  const points = (contour: typeof ligne) => contour.map(([x,y]) =>
    [140 + (x-(x0+x1)/2)*echelle, 61 + (y-(y0+y1)/2)*echelle].join(",")).join(" ");
  const titre = t("planche.escalier.foulee");
  return (
    <figure data-planche-foulee style={{ margin: 0, textAlign: "center" }}>
      <svg role="img" aria-label={titre} viewBox="0 0 280 122" width="100%" height="122"
        style={{ display: "block", background: "var(--plan-fond)", borderRadius: 4 }}>
        <defs>
          <marker id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto">
            <path d="M0 0L10 5 0 10 2 5Z" fill="var(--atelier-accent)" />
          </marker>
        </defs>
        <g stroke="var(--atelier-doux)" strokeWidth=".8" fill="none">
          {marches.map((m,i) => <polygon key={i} points={points(m)} />)}
        </g>
        <polyline points={points(ligne)} stroke="var(--atelier-accent)" fill="none" strokeWidth="2.4"
          strokeDasharray="5 3" strokeLinejoin="round" markerEnd={`url(#${id})`} />
      </svg>
      <figcaption>{titre}</figcaption>
    </figure>
  );
}
