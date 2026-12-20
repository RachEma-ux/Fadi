/** Détection de recouvrement d'intérieurs sur les triangles du patron, sans exclure les contacts de bord. */
export type PointPatron = Readonly<{ x: number; y: number }>;
export type TrianglePatron = readonly [PointPatron, PointPatron, PointPatron];
const coord = (p: PointPatron, x: number, y: number) => p.x*x+p.y*y;

/** Les axes sont unitaires : la tolérance représente une distance en mètres, non une aire. */
export function trianglesSeRecouvrent(a: TrianglePatron, b: TrianglePatron, tolerance = 1e-7): boolean {
  const origine = a[0];
  for (const poly of [a, b]) for (let i=0;i<3;i++) {
    const p=poly[i]!, q=poly[(i+1)%3]!;
    const dx=q.x-p.x, dy=q.y-p.y;
    const L=Math.hypot(dx,dy);
    if (L<=tolerance) continue;
    const [x,y]=[-dy/L,dx/L];
    const projeter=(pts: TrianglePatron)=>pts.map((s)=>coord({x:s.x-origine.x,y:s.y-origine.y},x,y));
    const pa=projeter(a), pb=projeter(b);
    const borne=Math.min(Math.max(...pa),Math.max(...pb))-Math.max(Math.min(...pa),Math.min(...pb));
    if (borne<=tolerance) return false;
  }
  return true;
}
