/**
 * Ce qu'un fichier IFC disait d'une toiture ou d'un escalier et que la Planche n'a pas repris, un élément par ligne. Les
 * pans, volées et paliers sont importés comme objets ; ce qui manque est leur réunion, donc l'élément à l'export.
 */
import type { LectureIfcStructure } from "./ifc-structure.js";
import type { PerteEscalierIfc } from "./ifc-escalier-importe.js";
import { DEFINITION_DUPLIQUEE, type PerteToitureIfc } from "./ifc-toiture-importee.js";

export type MotifNonRepris = "lien" | "repetee" | "incomplet" | "etage" | "piece" | "corps" | "type";
export interface ElementNonRepris {
  /** `null` : le fichier ne le nomme pas. */
  readonly nom: string | null;
  readonly motifs: readonly MotifNonRepris[];
}
export interface BilanReprise {
  readonly nonRepris: readonly ElementNonRepris[];
  /** Réunis, mais une donnée du fichier ne sera pas réécrite. */
  readonly enPartie: readonly ElementNonRepris[];
}
export interface RepriseIfc {
  readonly toitures: BilanReprise;
  readonly escaliers: BilanReprise;
}

const MOTIFS: Readonly<Record<string, MotifNonRepris>> = {
  "agregation-non-attestee": "lien",
  "lecture-non-concordante": "lien",
  [DEFINITION_DUPLIQUEE]: "repetee",
  "agregation-incomplete": "incomplet",
  "piece-non-importee": "incomplet",
  "pan-non-importe": "piece",
  "pan-non-atteste": "piece",
  "niveau-non-importe": "etage",
  "escalier-avec-corps": "corps",
};
/** Rien n'est perdu : le pan est importé et réécrit comme le fichier le donnait. */
const SANS_PERTE = new Set(["agregation-absente", "type-roof-absent"]);

interface Perte {
  readonly element: string | null;
  readonly piece: string | null;
  readonly nom: string | null;
  readonly motif: string;
}

function bilan(pertes: readonly Perte[], typeRefuse: string): BilanReprise {
  const perdus = new Set(pertes.filter((p) => p.motif !== typeRefuse && !SANS_PERTE.has(p.motif)).map((p) => p.element ?? p.piece));
  const parElement = new Map<string, { nom: string | null; motifs: Set<MotifNonRepris>; perdu: boolean }>();
  pertes.forEach((p, i) => {
    if (SANS_PERTE.has(p.motif)) return;
    const id = p.element ?? p.piece, perdu = perdus.has(id);
    if (p.motif === typeRefuse && perdu) return;
    const e = parElement.get(id ?? `#${i}`) ?? { nom: p.nom, motifs: new Set<MotifNonRepris>(), perdu };
    e.motifs.add(p.motif === typeRefuse ? "type" : MOTIFS[p.motif] ?? "lien");
    e.nom ??= p.nom;
    parElement.set(id ?? `#${i}`, e);
  });
  const rendre = (perdu: boolean) => [...parElement.values()].filter((e) => e.perdu === perdu).map(({ nom, motifs }) => {
    // Une définition répétée est la cause du lien non attesté : elle seule est dite.
    if (motifs.has("repetee")) motifs.delete("lien");
    return { nom, motifs: [...motifs] };
  });
  return { nonRepris: rendre(true), enPartie: rendre(false) };
}

/** Avant l'import, les pertes de la lecture ; après, celles du résultat, qui les contiennent. */
export function repriseIfc(lecture: LectureIfcStructure, resultat?: {
  readonly pertesToitures?: readonly PerteToitureIfc[];
  readonly pertesEscaliers?: readonly PerteEscalierIfc[];
}): RepriseIfc {
  const noms = new Map<string, string>(lecture.objets.map((o) => [o.globalId, o.nom]));
  const typesDeclares = new Set<string>();
  for (const { lien } of lecture.pansToiture ?? []) {
    if (lien?.nom) noms.set(lien.toit, lien.nom);
    if (lien?.type) typesDeclares.add(lien.toit);
  }
  for (const [id, nom] of lecture.nomsToitures ?? []) noms.set(id, nom);
  const nommer = (id: string | null) => (id === null ? null : noms.get(id)?.trim() || null);
  const source = resultat ?? lecture;
  const lues = source.pertesToitures ?? [];
  const toitRepete = lues.some((p) => p.toit !== null && p.motif === DEFINITION_DUPLIQUEE);
  const toitures = lues
    // Les pans d'une toiture répétée perdent leur lien avec elle : la toiture est dite, pas chacun de ses pans.
    .filter((p) => !(toitRepete && p.toit === null && p.motif === DEFINITION_DUPLIQUEE))
    // Un type absent du fichier n'est pas une perte.
    .filter((p) => p.motif !== "type-toit-non-represente" || (p.toit !== null && typesDeclares.has(p.toit)))
    .map((p) => ({ element: p.toit, piece: p.pan, nom: nommer(p.toit ?? p.pan), motif: p.motif }));
  const escaliers = (source.pertesEscaliers ?? []).map((p) => ({ element: p.escalier, piece: p.piece,
    nom: (p.escalier === null ? p.nomPiece : p.nomEscalier)?.trim() || null, motif: p.motif }));
  return { toitures: bilan(toitures, "type-toit-non-represente"), escaliers: bilan(escaliers, "type-non-represente") };
}
