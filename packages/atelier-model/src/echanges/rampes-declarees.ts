import { altitudesSommets, penteSommets } from "../altitudes-sommets.js";
import { projectionSurSegment } from "../geometrie.js";
import { aireCommune } from "../interferences.js";
import type { Occurrence, OccurrenceQuelconque } from "../modele.js";
import type { Point2 } from "../unites.js";

/**
 * Rampe dont la source déclare chaque morceau (rôle `basement-ramp`) : ceux d'un même niveau et d'un même calque qui se
 * touchent forment une rampe. Rien n'est déduit d'une forme : sans altitudes lisibles sur chaque morceau, ou sans aucune pente, il n'y a pas de rampe.
 */
export interface RampeDeclaree {
  readonly cle: string;
  readonly niveauId: string | null;
  readonly calqueId: string | null;
  /** Pente en pourcentage : 0 pour un palier. */
  readonly parties: readonly { readonly id: string; readonly pente: number }[];
}

const JOINT = 0.01;

/** Deux morceaux se touchent en plan : un sommet de l'un est sur le bord de l'autre, ou ils se recouvrent (un seuil dans son palier). */
function seTouchent(a: readonly Point2[], b: readonly Point2[]): boolean {
  const surBord = (ps: readonly Point2[], c: readonly Point2[]) => ps.some((p) => c.some((q, i) => projectionSurSegment(p, q, c[(i + 1) % c.length]!).distance < JOINT));
  return surBord(a, b) || surBord(b, a) || aireCommune(a, b) > 0;
}

export function rampesDeclarees(objets: readonly OccurrenceQuelconque[]): RampeDeclaree[] {
  const groupes = new Map<string, Occurrence<"solide">[]>();
  for (const o of objets) {
    if (o.classe !== "solide" || o.params.role !== "basement-ramp") continue;
    const cle = `${o.niveauId ?? ""}|${o.calqueId ?? ""}`;
    groupes.set(cle, [...(groupes.get(cle) ?? []), o]);
  }
  const rampes: RampeDeclaree[] = [];
  for (const [cle, morceaux] of groupes) {
    // Un même calque peut porter deux rampes : chaque suite de morceaux qui se touchent en est une.
    const reste = new Set(morceaux);
    for (const premier of morceaux) {
      if (!reste.delete(premier)) continue;
      const suite = [premier];
      for (const m of suite) for (const x of reste) if (seTouchent(m.params.contour, x.params.contour)) { reste.delete(x); suite.push(x); }
      const parties = morceaux.filter((m) => suite.includes(m)).flatMap((o) => {
        const a = altitudesSommets(o), pente = a && a !== "non-evaluees" ? penteSommets(o.params.contour, a) : null;
        return pente === null ? [] : [{ id: o.id, pente }];
      });
      if (parties.length === suite.length && parties.some((p) => p.pente > 0)) rampes.push({ cle: premier === morceaux[0] ? cle : `${cle}|${premier.id}`, niveauId: premier.niveauId, calqueId: premier.calqueId, parties });
    }
  }
  return rampes;
}
