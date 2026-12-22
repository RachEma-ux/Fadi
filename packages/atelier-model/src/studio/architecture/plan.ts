import { contoursUnion } from "../../documents/visibilite.js";
import type { DxfWriter } from "../exporteurs/dxf.js";
import { nb, svgY, xml } from "../exporteurs/texte.js";
import type { StudioPoint } from "../noyau/types.js";
import { contourOuverture, montantsOuverture, morceauxPlan, vantauxOuverture, type VantailEnPlan } from "./geometrie.js";
import type { StudioArchitectureItem, StudioLadder, StudioStructuralElement, StudioWall } from "./types.js";
import { empriseStructurelle } from "./structure.js";
import { geometrieEchelle } from "./echelle.js";
import { lireArchitecture } from "./validation.js";

/**
 * Représentation en plan des objets architecturaux (exports SVG / DXF, planche 2D) : le mur est dessiné par les
 * contours de ses parties pleines, **interrompus** par chaque ouverture déclarée (quelle que soit son allège : aucune
 * hauteur de coupe n'est supposée) ; une ouverture est dessinée par ses deux montants à travers l'épaisseur, et par ses
 * vantaux ouverts avec leur arc quand ils sont déclarés. Pur.
 */
export interface PlanArchitectural {
  murs: { mur: StudioWall; morceaux: StudioPoint[][]; emprise: StudioPoint[] }[];
  ouvertures: { id: string; hostId: string; kind?: string; layerId?: string; montants: [StudioPoint, StudioPoint][]; contour: StudioPoint[]; vantaux?: VantailEnPlan[] }[];
  /** Échelles d'accès (EX-027) : sections des montants, contour des échelons (superposés en plan), emprise. */
  echelles?: { echelle: StudioLadder; montants: StudioPoint[][]; echelons: StudioPoint[]; emprise: StudioPoint[] }[];
  /** Éléments structurels typés (lot W3-B) : emprise en plan (section d'un poteau, emprise d'une poutre, contour d'une dalle). */
  structure?: { element: StudioStructuralElement; emprise: StudioPoint[]; vides?: StudioPoint[][] }[];
}

export function studioPlanArchitecture(items: readonly StudioArchitectureItem[] | undefined): PlanArchitectural {
  const lue = lireArchitecture(items);
  const murs: PlanArchitectural["murs"] = [];
  const ouvertures: PlanArchitectural["ouvertures"] = [];
  for (const { mur, geometrie, ouvertures: placees } of lue.murs.values()) {
    murs.push({ mur, morceaux: morceauxPlan(mur, geometrie, placees), emprise: geometrie.anneau });
    for (const p of placees) {
      ouvertures.push({
        id: p.ouverture.id, hostId: mur.id, ...(p.ouverture.kind ? { kind: p.ouverture.kind } : {}), ...(mur.layerId !== undefined ? { layerId: mur.layerId } : {}),
        montants: montantsOuverture(mur, p), contour: contourOuverture(mur, p), ...(p.ouverture.swing ? { vantaux: vantauxOuverture(mur, p) } : {}),
      });
    }
  }
  // Échelles (EX-027) : présentes seulement quand le document en porte (sorties antérieures inchangées).
  const echelles = (items ?? []).flatMap((it) => {
    if (it.type !== "ladder") return [];
    const g = geometrieEchelle(it);
    return [{ echelle: it, montants: [g.montants[0], g.montants[1]], echelons: g.echelons, emprise: g.emprise }];
  });
  // Vides d'une dalle (LOD-S2) : contours distincts, présents seulement quand la dalle en porte (sorties antérieures inchangées).
  const structure = (items ?? []).flatMap((it) => (it.type === "column" || it.type === "beam" || it.type === "slab"
    ? [{ element: it, emprise: empriseStructurelle(it), ...(it.type === "slab" && it.holes?.length ? { vides: it.holes.map((h) => h.map((q) => ({ ...q }))) } : {}) }] : []));
  return { murs, ouvertures, ...(echelles.length ? { echelles } : {}), ...(structure.length ? { structure } : {}) };
}

const points = (pts: readonly StudioPoint[]) => pts.map((p) => `${nb(p.x)},${svgY(p.y)}`).join(" ");

/**
 * Contour des murs réunis : aux angles et aux croisements, les traits intérieurs à un autre mur disparaissent. Seuls des
 * murs d'un même calque et d'un même niveau se réunissent ; chaque trait garde l'identifiant de son mur.
 */
export function contoursMursReunis(murs: PlanArchitectural["murs"]): Map<string, [StudioPoint, StudioPoint][]> {
  const groupes = new Map<string, { points: StudioPoint[]; objetId: string }[]>();
  for (const m of murs) {
    const cle = JSON.stringify([m.mur.layerId ?? null, m.mur.niveauId ?? null]), g = groupes.get(cle) ?? [];
    groupes.set(cle, g);
    for (const points of m.morceaux) g.push({ points: [...points], objetId: m.mur.id });
  }
  const out = new Map<string, [StudioPoint, StudioPoint][]>(murs.map((m) => [m.mur.id, []]));
  for (const g of groupes.values()) for (const t of contoursUnion(g)) out.get(t.objetId)!.push([t.a, t.b]);
  return out;
}

/** Éléments SVG du calque `layer` (`layerKey` : calque d'un mur) ; `reunis` : contours de `contoursMursReunis`. */
export function architectureSvg(plan: PlanArchitectural, layer: string, layerKey: (o: { layerId?: string }) => string, reunis?: ReadonlyMap<string, readonly [StudioPoint, StudioPoint][]>): string[] {
  const out: string[] = [];
  for (const m of plan.murs) {
    if (layerKey(m.mur) !== layer) continue;
    out.push(`<g data-architecture="wall" data-id="${xml(m.mur.id)}">`);
    if (reunis) out.push(`<path d="${(reunis.get(m.mur.id) ?? []).map(([a, b]) => `M ${nb(a.x)} ${svgY(a.y)} L ${nb(b.x)} ${svgY(b.y)}`).join(" ")}" stroke-linecap="square" vector-effect="non-scaling-stroke"/>`);
    else for (const q of m.morceaux) out.push(`<polygon points="${points(q)}" vector-effect="non-scaling-stroke"/>`);
    out.push("</g>");
  }
  for (const o of plan.ouvertures) {
    if (layerKey(o) !== layer) continue;
    out.push(`<g data-architecture="opening" data-id="${xml(o.id)}" data-host="${xml(o.hostId)}"${o.kind ? ` data-kind="${o.kind}"` : ""}>`);
    for (const [a, b] of o.montants) out.push(`<line x1="${nb(a.x)}" y1="${svgY(a.y)}" x2="${nb(b.x)}" y2="${svgY(b.y)}" vector-effect="non-scaling-stroke"/>`);
    for (const v of o.vantaux ?? []) {
      out.push(`<path data-vantail="" d="M ${nb(v.charniere.x)} ${svgY(v.charniere.y)} L ${nb(v.ouvert.x)} ${svgY(v.ouvert.y)} A ${nb(v.rayon)} ${nb(v.rayon)} 0 0 ${v.trigonometrique ? 1 : 0} ${nb(v.ferme.x)} ${svgY(v.ferme.y)}" fill="none" vector-effect="non-scaling-stroke"/>`);
    }
    out.push("</g>");
  }
  for (const e of plan.echelles ?? []) {
    if (layerKey(e.echelle) !== layer) continue;
    out.push(`<g data-architecture="ladder" data-id="${xml(e.echelle.id)}" data-rungs="${e.echelle.rungs}">`);
    for (const q of [...e.montants, e.echelons]) out.push(`<polygon points="${points(q)}" vector-effect="non-scaling-stroke"/>`);
    out.push("</g>");
  }
  for (const e of plan.structure ?? []) {
    if (layerKey(e.element) !== layer) continue;
    const vides = (e.vides ?? []).map((v) => `<polygon data-vide="" points="${points(v)}" vector-effect="non-scaling-stroke"/>`).join("");
    out.push(`<g data-architecture="${e.element.type}" data-id="${xml(e.element.id)}"><polygon points="${points(e.emprise)}" vector-effect="non-scaling-stroke"/>${vides}</g>`);
  }
  return out;
}

/** Entités DXF R12 : POLYLINE fermée par partie pleine de mur, LINE par montant d'ouverture, LINE et ARC par vantail, sur le calque du mur. */
export function architectureDxf(plan: PlanArchitectural, nomCalque: (o: { layerId?: string }) => string, w: DxfWriter): void {
  for (const m of plan.murs) for (const q of m.morceaux) w.closedPolyline(nomCalque(m.mur), q);
  for (const o of plan.ouvertures) {
    for (const [a, b] of o.montants) w.line(nomCalque(o), a, b);
    for (const v of o.vantaux ?? []) {
      const angle = (p: StudioPoint) => (Math.atan2(p.y - v.charniere.y, p.x - v.charniere.x) + 2 * Math.PI) % (2 * Math.PI);
      const [debut, fin] = v.trigonometrique ? [v.ferme, v.ouvert] : [v.ouvert, v.ferme];
      w.line(nomCalque(o), v.charniere, v.ouvert);
      w.arc(nomCalque(o), v.charniere, v.rayon, angle(debut), angle(fin));
    }
  }
  for (const e of plan.echelles ?? []) for (const q of [...e.montants, e.echelons]) w.closedPolyline(nomCalque(e.echelle), q);
  for (const e of plan.structure ?? []) for (const q of [e.emprise, ...(e.vides ?? [])]) w.closedPolyline(nomCalque(e.element), q);
}

/** Points d'emprise (bornes de la vue SVG) par calque. */
export function architecturePoints(plan: PlanArchitectural): { layerId?: string; points: StudioPoint[] }[] {
  return [
    ...plan.murs.map((m) => ({ ...(m.mur.layerId !== undefined ? { layerId: m.mur.layerId } : {}), points: m.emprise })),
    ...plan.ouvertures.flatMap((o) => (o.vantaux ? [{ ...(o.layerId !== undefined ? { layerId: o.layerId } : {}), points: o.vantaux.flatMap((v) => [v.ouvert, v.ferme]) }] : [])),
    ...(plan.echelles ?? []).map((e) => ({ ...(e.echelle.layerId !== undefined ? { layerId: e.echelle.layerId } : {}), points: e.emprise })),
    ...(plan.structure ?? []).map((e) => ({ ...(e.element.layerId !== undefined ? { layerId: e.element.layerId } : {}), points: e.emprise })),
  ];
}
