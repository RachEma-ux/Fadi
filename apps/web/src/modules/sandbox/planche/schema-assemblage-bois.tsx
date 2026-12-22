/** F08.10 : schémas écartés et icônes des quatre assemblages bois. Dessin de principe, sans aucune cote ; couleurs du thème
 *  (`assemblage-bois.css`). */
import type { ReactNode } from "react";
import type { TypeAssemblageBois } from "@parcours/sandbox-planche-model";

type P3 = readonly [number, number, number];
type P2 = readonly [number, number];
const TEINTES = { a: ["var(--a0)", "var(--a1)", "var(--a2)"], b: ["var(--b0)", "var(--b1)", "var(--b2)"] } as const;
const CREUX = "var(--creux)";
const TRAIT = "var(--trait)";
const COS = Math.cos(Math.PI / 6);
/** Isométrie : x vers la droite et le bas, y vers la droite et le haut, z vers le haut. */
const iso = (p: P3): string => `${((p[0] + p[1]) * COS).toFixed(1)},${((p[0] - p[1]) / 2 - p[2]).toFixed(1)}`;
const face = (pts: readonly P3[], fond: string, cle: string): ReactNode => <polygon key={cle} points={pts.map(iso).join(" ")} fill={fond} stroke={TRAIT} strokeWidth={0.8} strokeLinejoin="round" />;

/** Prisme vertical (contour direct), faces visibles seulement, de l'arrière vers l'avant. */
function prisme(contour: readonly P2[], z0: number, z1: number, piece: "a" | "b", cle: string): ReactNode {
  const T = TEINTES[piece];
  const cotes = contour
    .map((p, i) => ({ p, q: contour[(i + 1) % contour.length] as P2 }))
    .map(({ p, q }) => ({ p, q, n: [q[1] - p[1], p[0] - q[0]] as P2, d: p[0] + q[0] - p[1] - q[1] }))
    .filter((c) => c.n[0] - c.n[1] > 1e-6)
    .sort((x, y) => x.d - y.d);
  return <g key={cle}>
    {cotes.map(({ p, q, n }, i) => face([[...p, z0], [...q, z0], [...q, z1], [...p, z1]], n[0] > Math.abs(n[1]) ? T[2] : T[1], String(i)))}
    {face(contour.map((p): P3 => [...p, z1]), T[0], "dessus")}
  </g>;
}
const boite = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, piece: "a" | "b", cle: string): ReactNode => prisme([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1, piece, cle);
const rond = (x: number, y: number, r: number): P3[] => Array.from({ length: 24 }, (_, i): P3 => [x, y + r * Math.cos((i * Math.PI) / 12), r * Math.sin((i * Math.PI) / 12)]);

function aronde(): ReactNode {
  const e = 24;
  const contour: P2[] = [[e, 0], [120, 0], [120, 120], [e, 120], ...[82, 44, 6].flatMap((y): P2[] => [[e, y + 26], [0, y + 32], [0, y], [e, y + 6]])];
  const montants = [[108, 120, 114, 120], [70, 88, 76, 82], [32, 50, 38, 44], [0, 12, 0, 6]] as const;
  return <>
    {boite(0, e, 0, 120, -78, -24, "b", "socle")}
    {montants.map(([b0, b1, a0, a1], i) => prisme([[0, a0], [e, b0], [e, b1], [0, a1]], -24, 0, "b", `m${i}`))}
    <g transform="translate(0 -44)">{prisme(contour, 0, e, "a", "queues")}</g>
  </>;
}
const SCHEMAS: Readonly<Record<TypeAssemblageBois, { readonly cadre: string; readonly dessin: () => ReactNode }>> = {
  tenon: { cadre: "-6 -96 212 226", dessin: () => <>
    {boite(0, 40, 0, 40, -70, 70, "b", "montant")}
    {face([[40, 13, -16], [40, 27, -16], [40, 27, 16], [40, 13, 16]], CREUX, "mortaise")}
    {boite(74, 104, 14, 26, -14, 14, "a", "tenon")}
    {boite(104, 190, 0, 40, -24, 24, "a", "traverse")}
  </> },
  aronde: { cadre: "-6 -136 222 232", dessin: aronde },
  "mi-bois": { cadre: "-92 -122 184 212", dessin: () => <>
    {boite(-80, -18, -18, 18, -36, 0, "b", "b1")}{boite(-18, 18, -18, 18, -36, -18, "b", "b2")}{boite(18, 80, -18, 18, -36, 0, "b", "b3")}
    <g transform="translate(0 -44)">{boite(-18, 18, 18, 80, -18, 18, "a", "a1")}{boite(-18, 18, -18, 18, 0, 18, "a", "a2")}{boite(-18, 18, -80, -18, -18, 18, "a", "a3")}</g>
  </> },
  tourillons: { cadre: "-6 -118 252 222", dessin: () => <>
    {boite(0, 24, 0, 100, -60, 60, "b", "cote")}
    {[75, 50, 25].map((y) => face(rond(24, y, 5.5), CREUX, `t${y}`))}
    {[75, 50, 25].map((y) => <g key={y}>
      <polygon points={[...rond(56, y, 5).slice(9, 22), ...rond(88, y, 5).slice(9, 22).reverse()].map(iso).join(" ")} fill="var(--a1)" stroke={TRAIT} strokeWidth={0.7} />
      {face(rond(88, y, 5), "var(--a0)", "bout")}
    </g>)}
    {boite(88, 180, 0, 100, -12, 12, "a", "tablette")}
  </> },
};

export function SchemaAssemblageBois({ type, nom }: { readonly type: TypeAssemblageBois; readonly nom: string }) {
  const s = SCHEMAS[type];
  return <svg className="planche-assemblage-schema" viewBox={s.cadre} role="img" aria-label={nom}>{s.dessin()}</svg>;
}

const TRAITS: Readonly<Record<TypeAssemblageBois, string>> = {
  tenon: "M3 4h6v16H3zM21 8h-6v8h6M15 10.5h-3.500v3h3.500",
  aronde: "M3 5h18v5h-3l1.500 6h-6l1.500 -6h-6l1.500 6h-6l1.500 -6h-3z",
  "mi-bois": "M3 9h6v6H3zM15 9h6v6h-6zM9 3h6v18H9z",
  tourillons: "M3 4h6v16H3zM15 4h6v16h-6zM9 9h6M9 15h6",
};
export function IconeAssemblageBois({ type }: { readonly type: TypeAssemblageBois }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={TRAITS[type]} /></svg>;
}
