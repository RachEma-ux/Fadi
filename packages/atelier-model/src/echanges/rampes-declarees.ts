import { altitudesSommets, penteSommets } from "../altitudes-sommets.js";
import type { OccurrenceQuelconque } from "../modele.js";

/**
 * Rampe dont la source déclare chaque morceau (rôle `basement-ramp`) : ceux d'un même niveau et d'un même calque forment une
 * rampe. Rien n'est déduit d'une forme : sans altitudes lisibles sur chaque morceau, ou sans aucune pente, il n'y a pas de rampe.
 */
export interface RampeDeclaree {
  readonly cle: string;
  readonly niveauId: string | null;
  readonly calqueId: string | null;
  /** Pente en pourcentage : 0 pour un palier. */
  readonly parties: readonly { readonly id: string; readonly pente: number }[];
}

export function rampesDeclarees(objets: readonly OccurrenceQuelconque[]): RampeDeclaree[] {
  const groupes = new Map<string, { niveauId: string | null; calqueId: string | null; parties: { id: string; pente: number | null }[] }>();
  for (const o of objets) {
    if (o.classe !== "solide" || o.params.role !== "basement-ramp") continue;
    const a = altitudesSommets(o), cle = `${o.niveauId ?? ""}|${o.calqueId ?? ""}`;
    const g = groupes.get(cle) ?? { niveauId: o.niveauId, calqueId: o.calqueId, parties: [] };
    g.parties.push({ id: o.id, pente: a && a !== "non-evaluees" ? penteSommets(o.params.contour, a) : null });
    groupes.set(cle, g);
  }
  const rampes: RampeDeclaree[] = [];
  for (const [cle, g] of groupes) {
    const parties = g.parties.filter((p): p is { id: string; pente: number } => p.pente !== null);
    if (parties.length === g.parties.length && parties.some((p) => p.pente > 0)) rampes.push({ ...g, cle, parties });
  }
  return rampes;
}
