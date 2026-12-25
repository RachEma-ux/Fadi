/**
 * Lecture d'un solide exact à l'écran (X-221) : dimensions prises sur son maillage, grandeur trop petite pour trois
 * décimales, solides issus d'un import STEP fait avant que l'unité du fichier soit lue.
 */
import type { ModeleAtelier, Occurrence } from "@parcours/atelier-model";
import { NOMBRES } from "../../../../lib/i18n";

/** Nombre à trois décimales ; une grandeur non nulle qui s'écrirait « 0 » garde trois chiffres significatifs. */
export function fmtGrandeur(v: number): string {
  const petit = v !== 0 && Math.abs(v) < 0.0005;
  return v.toLocaleString(NOMBRES, petit ? { maximumSignificantDigits: 3 } : { maximumFractionDigits: 3 });
}

/** « 3 × 2 × 1 m », ou en millimètres si le plus grand côté est sous 10 cm ; null si le maillage est vide. */
export function dimensionsSolide(positions: readonly number[]): string | null {
  if (positions.length < 3) return null;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const axe = i % 3;
    min[axe] = Math.min(min[axe]!, positions[i]!);
    max[axe] = Math.max(max[axe]!, positions[i]!);
  }
  const cotes = max.map((v, i) => v - min[i]!);
  const enMm = Math.max(...cotes) < 0.1;
  return `${cotes.map((c) => fmtGrandeur(Number((enMm ? c * 1000 : c).toPrecision(6)))).join(" × ")} ${enMm ? "mm" : "m"}`;
}

/** Le solide, ou l'un de ceux dont il est tiré, vient d'un STEP importé sans que son unité soit lue. */
export function importSansUnite(etat: ModeleAtelier, o: Occurrence<"solide-exact">): boolean {
  const vus = new Set<string>();
  const reste = [o.id];
  while (reste.length) {
    const id = reste.pop()!;
    if (vus.has(id)) continue;
    vus.add(id);
    const x = etat.objets[id];
    if (x?.classe !== "solide-exact") continue;
    const op = x.params.operation;
    if (op.type === "import-step" && !op.unite) return true;
    reste.push(...op.sources);
  }
  return false;
}
