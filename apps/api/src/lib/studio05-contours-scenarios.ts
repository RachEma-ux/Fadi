import { depuisDessin, estEmplacement, type Emplacement, type StatutValeur } from "@parcours/sandbox-planche-model";
import { segmentsScenario, type ProducteurScenario, type SegmentScenario } from "./studio05-scenarios.js";

/**
 * Contours fermés d'une source Sandbox (00) ou Dessin (01), placés dans le repère du site pour devenir des variantes.
 * Un contour est une suite de segments horizontaux, au même niveau, dont chaque extrémité en joint exactement deux ; les
 * segments montants ne comptent pas, et le contour le plus bas vaut pour ceux qui le répètent au-dessus. Le placement ne se
 * fait que si la source déclare sa position et la direction du nord avec leur statut ; sinon il est « non évalué », avec
 * son motif : rien n'est supposé. La source n'est jamais écrite.
 */
export type MotifRepere = "position_absente" | "statut_nord_absent";
export type RepereSource = { etat: "qualifie"; nordStatut: StatutValeur } | { etat: "non_evalue"; motif: MotifRepere };
export interface ContoursSource {
  repere: RepereSource;
  /** Sommets en longitude et latitude, sans répéter le premier ; vide tant que le repère n'est pas qualifié. */
  contours: { id: string; points: [number, number][] }[];
  /** Contours trouvés, y compris ceux qui ne sont pas rendus. */
  trouves: number;
}

const CONTOURS_MAX = 50;
const SOMMETS_MAX = 500;
/** Deux extrémités à moins d'un millimètre sont le même point : c'est l'arrondi d'écriture, pas un raccord. */
const PAS_M = 0.001;

const emplacementDe = (document: unknown): Emplacement | null => {
  const saisi = (document as { annotations?: { reglages?: { emplacement?: unknown } } } | null)?.annotations?.reglages?.emplacement;
  return estEmplacement(saisi) ? saisi : null;
};

function repereDe(producteur: ProducteurScenario, document: unknown): { repere: RepereSource; emplacement: Emplacement | null } {
  // Un document de Dessin et modélisation (`local-2d`) ne déclare aucune position.
  const emplacement = producteur === "00" ? emplacementDe(document) : null;
  if (!emplacement) return { repere: { etat: "non_evalue", motif: "position_absente" }, emplacement: null };
  if (!emplacement.nordStatut) return { repere: { etat: "non_evalue", motif: "statut_nord_absent" }, emplacement: null };
  return { repere: { etat: "qualifie", nordStatut: emplacement.nordStatut }, emplacement };
}

interface Boucle { id: string; points: { x: number; y: number }[] }
type Extremite = SegmentScenario["debut"];

const pas = (v: number) => Math.round(v / PAS_M);
const cleXY = ({ x, y }: { x: number; y: number }) => `${pas(x)} ${pas(y)}`;

export function bouclesDe(segments: readonly SegmentScenario[]): Boucle[] {
  const niveaux = new Map<number, SegmentScenario[]>();
  for (const segment of segments) {
    const z = pas(segment.debut.z ?? 0);
    if (z === pas(segment.fin.z ?? 0) && cleXY(segment.debut) !== cleXY(segment.fin)) niveaux.set(z, [...niveaux.get(z) ?? [], segment]);
  }
  const connues = new Set<string>();
  return [...niveaux].sort(([a], [b]) => a - b).flatMap(([, niveau]) => bouclesDuNiveau(niveau)).filter(({ points }) => {
    const cle = points.map(cleXY).sort().join("|");
    return !connues.has(cle) && connues.add(cle);
  });
}

function bouclesDuNiveau(segments: readonly SegmentScenario[]): Boucle[] {
  const voisins = new Map<string, { segment: SegmentScenario; autre: Extremite; ici: Extremite }[]>();
  const ajouter = (ici: Extremite, autre: Extremite, segment: SegmentScenario) => {
    const liste = voisins.get(cleXY(ici));
    if (liste) liste.push({ segment, autre, ici }); else voisins.set(cleXY(ici), [{ segment, autre, ici }]);
  };
  for (const segment of segments) { ajouter(segment.debut, segment.fin, segment); ajouter(segment.fin, segment.debut, segment); }
  const vus = new Set<string>();
  const boucles: Boucle[] = [];
  for (const depart of voisins.keys()) {
    if (vus.has(depart)) continue;
    // Tout ce qui touche ce point est lu d'un bloc : une branche ou un bout libre écarte le groupe entier.
    const groupe: string[] = [];
    const attente = [depart];
    vus.add(depart);
    while (attente.length) {
      const point = attente.pop()!;
      groupe.push(point);
      for (const { autre } of voisins.get(point)!) if (!vus.has(cleXY(autre))) { vus.add(cleXY(autre)); attente.push(cleXY(autre)); }
    }
    if (groupe.length < 3 || groupe.some(point => voisins.get(point)!.length !== 2)) continue;
    const points: Boucle["points"] = [];
    const ids: string[] = [];
    for (let point = depart, venu: SegmentScenario | null = null; points.length < groupe.length;) {
      const { ici, autre, segment }: { ici: Extremite; autre: Extremite; segment: SegmentScenario } = voisins.get(point)!.find(v => v.segment !== venu)!;
      points.push({ x: ici.x, y: ici.y });
      ids.push(segment.id);
      venu = segment;
      point = cleXY(autre);
    }
    boucles.push({ id: ids.sort()[0]!, points });
  }
  return boucles;
}

export function contoursScenario(producteur: ProducteurScenario, document: unknown): ContoursSource {
  const boucles = bouclesDe(segmentsScenario(producteur, document));
  const { repere, emplacement } = repereDe(producteur, document);
  const rendues = emplacement ? boucles.filter(({ points }) => points.length <= SOMMETS_MAX).slice(0, CONTOURS_MAX) : [];
  return {
    repere, trouves: boucles.length,
    contours: rendues.map(({ id, points }) => ({ id, points: points.map(({ x, y }) => [...depuisDessin(emplacement!, x, y)] as [number, number]) })),
  };
}
