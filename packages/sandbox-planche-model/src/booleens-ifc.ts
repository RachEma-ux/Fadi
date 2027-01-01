/**
 * (FA-103) Découpes d'un autre logiciel (`IfcBooleanResult`, `IfcBooleanClippingResult`) : le second opérande, solide ou
 * demi-espace, est retiré du premier par le moteur booléen injecté. Pur. Un demi-espace, infini, devient un prisme qui
 * dépasse le premier opérande ; une opération qui ne se calcule pas est annoncée et laisse le corps tel qu'il était.
 */
import { percerCorpsIfc, trianglesFaceIfc, type BornesLectureIfc, type CorpsIfc, type MoteurDecoupe, type MotifDecoupeIfc } from "./decoupes-ifc.js";
import { add, cross, dot, len, normalize, scale, sub, v3, type Vec3 } from "./vecteur.js";

/** Demi-espace dans le repère du projet, en mètres ; `normale` sort de la matière. */
export interface DemiEspaceIfc {
  readonly origine: Vec3;
  readonly normale: Vec3;
  /** Contour qui le borne et direction de ses côtés (`IfcPolygonalBoundedHalfSpace`). */
  readonly borne?: { readonly contour: readonly Vec3[]; readonly axe: Vec3 };
}

/** Plus grande dimension (m) d'un prisme de découpe : au-delà, la simple précision du moteur ne suffit plus. */
const ETENDUE_MAX = 1_000;

const sommetsDe = (c: CorpsIfc): Vec3[] => Array.from({ length: c.positions.length / 3 }, (_, i) => v3(c.positions[3 * i]!, c.positions[3 * i + 1]!, c.positions[3 * i + 2]!));

/** Plan d'un `IfcPlane` après transformation quelconque : trois points et le côté de l'axe z ; `accord` = AgreementFlag. */
export function planDemiEspace(o: Vec3, x: Vec3, y: Vec3, z: Vec3, accord: boolean): { readonly origine: Vec3; readonly normale: Vec3 } | null {
  const n = cross(sub(x, o), sub(y, o));
  if (!(len(n) > 1e-12)) return null;
  const versZ = normalize(dot(n, sub(z, o)) >= 0 ? n : scale(n, -1));
  // AgreementFlag vrai : la normale du plan sort de la matière.
  return { origine: o, normale: accord ? versZ : scale(versZ, -1) };
}

/** Prisme du demi-espace, assez grand pour traverser `corps` ; `null` s'il ne se construit pas. */
export function corpsDemiEspace(d: DemiEspaceIfc, corps: CorpsIfc): CorpsIfc | null {
  const s = sommetsDe(corps);
  if (!s.length) return null;
  const n = d.normale;
  let axe = n, contour: readonly Vec3[];
  if (d.borne) {
    axe = normalize(d.borne.axe);
    contour = d.borne.contour;
  } else {
    const [min, max] = [Math.min, Math.max].map((f) => v3(s.reduce((a, p) => f(a, p.x), s[0]!.x), s.reduce((a, p) => f(a, p.y), s[0]!.y), s.reduce((a, p) => f(a, p.z), s[0]!.z))) as [Vec3, Vec3];
    const c = scale(add(min, max), 0.5), r = len(sub(max, min)) / 2 + 1;
    const pied = sub(c, scale(n, dot(n, sub(c, d.origine))));
    const u = normalize(cross(n, Math.abs(n.z) < 0.9 ? v3(0, 0, 1) : v3(1, 0, 0))), v = cross(n, u);
    contour = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => add(pied, add(scale(u, i * r), scale(v, j * r))));
  }
  const pente = dot(n, axe);
  // Côtés parallèles au plan : le prisme ne serait pas fermé par lui.
  if (contour.length < 3 || !(Math.abs(pente) > 1e-6)) return null;
  if (pente < 0) axe = scale(axe, -1);
  const plan = contour.map((p) => add(p, scale(axe, dot(n, sub(d.origine, p)) / dot(n, axe))));
  const niveaux = [...s, ...plan].map((p) => dot(axe, p));
  const bas = niveaux.reduce((a, b) => Math.min(a, b), Infinity) - 1;
  const fond = plan.map((p) => add(p, scale(axe, bas - dot(axe, p))));
  const large = (["x", "y", "z"] as const).some((k) => {
    const [a, z] = [...plan, ...fond].reduce(([i, j], p) => [Math.min(i, p[k]), Math.max(j, p[k])] as const, [Infinity, -Infinity] as readonly [number, number]);
    return !(z - a < ETENDUE_MAX);
  });
  if (large) return null;
  const dessus = trianglesFaceIfc(plan.map((p) => [p.x, p.y, p.z]), []);
  if (!dessus) return null;
  const k = plan.length, triangles = [...dessus];
  for (let i = 0; i < dessus.length; i += 3) triangles.push(k + dessus[i + 2]!, k + dessus[i + 1]!, k + dessus[i]!);
  for (let i = 0; i < k; i++) {
    const j = (i + 1) % k;
    triangles.push(j, i, k + i, j, k + i, k + j);
  }
  return { positions: [...plan, ...fond].flatMap((p) => [p.x, p.y, p.z]), triangles };
}

/**
 * Premier opérande moins (ou, pour un demi-espace sans contour, inter) le second. `motif` : l'opération n'est pas faite,
 * `corps` est le premier opérande entier. Un second opérande qui ne touche pas le premier ne lui retire rien : c'est fait.
 */
export function decouperBooleenIfc(operation: string | null, premier: CorpsIfc, second: CorpsIfc | DemiEspaceIfc | null, moteur: MoteurDecoupe | undefined, bornes: BornesLectureIfc): { readonly corps: CorpsIfc; readonly motif: MotifDecoupeIfc | null } {
  const refus = (motif: MotifDecoupeIfc = "operation-non-calculee") => ({ corps: premier, motif });
  if (!second || !moteur) return refus();
  let outil: CorpsIfc | null;
  if ("normale" in second) {
    const inter = operation === "INTERSECTION" && !second.borne;
    if (operation !== "DIFFERENCE" && !inter) return refus();
    outil = corpsDemiEspace(inter ? { ...second, normale: scale(second.normale, -1) } : second, premier);
  } else outil = operation === "DIFFERENCE" ? second : null;
  if (!outil) return refus();
  const r = percerCorpsIfc(premier, [outil], moteur, bornes), motif = r.motifs[0] ?? null;
  if (motif === null || motif === "sans-contact") return { corps: r.corps, motif: null };
  return refus(motif === "corps-non-ferme" || motif === "limite-atteinte" ? motif : "operation-non-calculee");
}
