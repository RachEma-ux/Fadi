/** Lecture document d’étude et projection de ses faces réellement construites. Pas de coupe ni d’IFC. */
import {
  appliquer, contexte, estParametresObjetEscalierV2, lireEscalierNatifParOccurrence, matriceMonde,
  positionsFace, transformerNormale, type Id, type ImplantationEscalierV2, type Modele,
  type ParametresTypologieEscalierV2,
} from "@parcours/sandbox-planche-model";

const FORMAT = "fadi-escalier-etude/1";
const MAX_OCTETS = 16 * 1024;
const TOL = 1e-6;
export interface DocumentEscalierEtude {
  readonly format: typeof FORMAT;
  readonly id: Id;
  readonly implantation: ImplantationEscalierV2;
  readonly parametres: ParametresTypologieEscalierV2;
}
type Objet = Record<string, unknown>;
const donnees = (x: unknown): x is Objet => !!x && typeof x === "object" && !Array.isArray(x);
const champs = (x: Objet, k: readonly string[]) => Object.keys(x).length === k.length && k.every(n => Object.hasOwn(x, n));
const id = (x: unknown): x is Id => typeof x === "string" && x.trim() === x && x.length > 0 && x.length <= 128 && !/[\u0000-\u001f\u007f]/.test(x);
const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= 1e6;

export function lireDocumentEscalierEtude(texte: string): DocumentEscalierEtude | null {
  if (new TextEncoder().encode(texte).length > MAX_OCTETS) return null;
  let v: unknown;
  try { v = JSON.parse(texte); } catch { return null; }
  if (!donnees(v) || !champs(v, ["format", "id", "implantation", "parametres"]) || v.format !== FORMAT || !id(v.id)
    || !estParametresObjetEscalierV2(v.parametres)) return null;
  const i = v.implantation;
  if (!donnees(i) || !champs(i, ["xM", "yM", "angleRad", "depart", "arrivee"])
    || !fini(i.xM) || !fini(i.yM) || !fini(i.angleRad)
    || !id(i.depart) || !id(i.arrivee) || i.depart === i.arrivee) return null;
  return { format: FORMAT, id: v.id, implantation: { xM: i.xM, yM: i.yM, angleRad: i.angleRad, depart: i.depart, arrivee: i.arrivee }, parametres: v.parametres };
}

export function exporterDocumentEscalierEtude(m: Modele, occurrence: Id) {
  const e = lireEscalierNatifParOccurrence(m, occurrence);
  if (e?.genre !== "v2-etude" || e.geometrie !== "intacte" || m.racine.occurrences[occurrence]?.masquee) return { ok: false } as const;
  const d: DocumentEscalierEtude = { format: FORMAT, id: e.objet.id, implantation: e.objet.pose, parametres: e.objet.parametres };
  const contenu = JSON.stringify(d, null, 2) + "\n";
  return lireDocumentEscalierEtude(contenu) ? { ok: true, nom: "escalier-etude-v1.json", contenu } as const : { ok: false } as const;
}

type Point = readonly [number, number];
export interface ProjectionEtudeEscalier {
  readonly genre: "projection-etude";
  readonly unite: "m";
  /** Contours de faces supérieures en XY monde ; pas une union, un contour de trémie ou une coupe. */
  readonly traits: readonly (readonly Point[])[];
}

/** Un enfant solide par marche/palier C. Les axes n'ont pas de faces ; on ne lit jamais les noms des groupes. */
export function projeterEscalierEtudeNatif(m: Modele, occurrence: Id): ProjectionEtudeEscalier | null {
  const e = lireEscalierNatifParOccurrence(m, occurrence);
  if (e?.genre !== "v2-etude" || e.geometrie !== "intacte" || m.racine.occurrences[occurrence]?.masquee) return null;
  const traits: Point[][] = [];
  let total = 0;
  for (const enfant of Object.values(contexte(m, occurrence).occurrences)) {
    if (enfant.masquee) continue;
    const c = contexte(m, enfant.id), t = matriceMonde(m, enfant.id);
    if (!t) return null;
    for (const f of Object.values(c.faces)) {
      if (f.masquee || transformerNormale(t, f.normale).z < 1 - TOL) continue;
      const { exterieur, trous } = positionsFace(c, f);
      for (const boucle of [exterieur, ...trous]) {
        const p = boucle.map(v => appliquer(t, v));
        const premier = p[0];
        if (!premier || p.length < 3 || p.some(q => ![q.x, q.y, q.z].every(Number.isFinite) || Math.abs(q.z - premier.z) > TOL)) return null;
        total += p.length;
        if (total > 32_000) return null;
        traits.push([...p, premier].map(q => [q.x, q.y]));
      }
    }
  }
  return traits.length ? { genre: "projection-etude", unite: "m", traits } : null;
}
