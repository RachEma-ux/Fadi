import { referencesReluesAvecDroits, type DroitsReferencesContrat } from "./droits-contrat.js";
import {
  champsContrat, cleReferenceModele, entierContrat, listeContrat, mesureContrat, objetContrat, referenceModeleValide, texteContrat,
  type ReferenceModele,
} from "./reference-modele.js";

export const FORMAT_K2 = "atelier-planche-vers-studio/1" as const;
export const UNITES_F11_K2 = Object.freeze({ aretes: "m", faces: "m2", volume: "m3", encombrement: "m" } as const);

/** L’identifiant de variante est un alias de transport. L’autorité relit sa référence de modèle. */
type VarianteK2 = { readonly id: string; readonly modele: ReferenceModele };
type PointMetreK2 = { readonly x: number; readonly y: number; readonly z: number };

/** Motifs du métré de la Planche pour un volume non évalué. */
const MOTIFS_VOLUME_K2 = ["non-solide", "orientation-incoherente", "relation-coques-non-qualifiee"] as const;
export type MotifVolumeK2 = typeof MOTIFS_VOLUME_K2[number];

type LigneMetreK2 = {
  readonly cle: string;
  readonly genre: "groupe" | "composant" | "geometrie";
  readonly nom: string;
  readonly occurrences: readonly string[];
  readonly nombre: number;
  readonly aretes: number;
  readonly faces: number;
  readonly nombreFaces: number;
  readonly volume: number | null;
  readonly motifVolume: MotifVolumeK2 | null;
};

/** Projection à la frontière du métré F11 natif de la Planche. */
export interface MesureF11K2 {
  readonly lignes: readonly LigneMetreK2[];
  readonly total: {
    readonly nombre: number;
    readonly aretes: number;
    readonly faces: number;
    readonly nombreFaces: number;
    readonly volume: number | null;
    readonly volumesEvalues: number;
    readonly nonEvalues: readonly string[];
  };
  readonly encombrement: { readonly min: PointMetreK2; readonly max: PointMetreK2 } | null;
}

export type MetreK2 = {
  readonly origine: "planche.f11";
  readonly modele: ReferenceModele;
  readonly unites: typeof UNITES_F11_K2;
  readonly mesure: MesureF11K2;
};

export interface ContratK2 {
  readonly format: typeof FORMAT_K2;
  readonly modele: ReferenceModele;
  readonly variantes: readonly VarianteK2[];
  /** L'absence de capture est explicite. Une capture garde ses valeurs et motifs natifs, y compris son volume null. */
  readonly metres: readonly MetreK2[];
}

type ErreurK2 =
  | "format-inconnu"
  | "modele-invalide"
  | "variante-invalide"
  | "metre-invalide"
  | "revision-metree-etrangere"
  | "droits-insuffisants";
export type LectureK2 = { readonly ok: true; readonly contrat: ContratK2 } | { readonly ok: false; readonly erreur: ErreurK2 };
const refus = (erreur: ErreurK2): LectureK2 => ({ ok: false, erreur });
const MAX_LIGNES = 100_000;

const varianteValide = (v: unknown): v is VarianteK2 =>
  objetContrat(v) && champsContrat(v, ["id", "modele"]) && texteContrat(v["id"]) && referenceModeleValide(v["modele"]);

const listeTextes = (v: unknown, max = MAX_LIGNES): v is string[] =>
  listeContrat(v, max, texteContrat);

function pointValide(v: unknown): v is PointMetreK2 {
  return objetContrat(v) && champsContrat(v, ["x", "y", "z"]) &&
    [v["x"], v["y"], v["z"]].every((n) => typeof n === "number" && Number.isFinite(n));
}

function encombrementValide(v: unknown): boolean {
  if (v === null) return true;
  if (!objetContrat(v) || !champsContrat(v, ["min", "max"])) return false;
  const min = v["min"], max = v["max"];
  return pointValide(min) && pointValide(max) && min.x <= max.x && min.y <= max.y && min.z <= max.z;
}

function metreNatifValide(v: unknown): v is MesureF11K2 {
  if (!objetContrat(v) || !champsContrat(v, ["lignes", "total", "encombrement"]) || !encombrementValide(v["encombrement"])) return false;
  const lignes = v["lignes"], total = v["total"];
  if (!Array.isArray(lignes) || lignes.length > MAX_LIGNES || !objetContrat(total)
    || !champsContrat(total, ["nombre", "aretes", "faces", "nombreFaces", "volume", "volumesEvalues", "nonEvalues"])) return false;
  if (!entierContrat(total["nombre"]) || !entierContrat(total["nombreFaces"]) ||
    !entierContrat(total["volumesEvalues"]) || total["volumesEvalues"] > total["nombre"]
    || !mesureContrat(total["aretes"]) || !mesureContrat(total["faces"]) || !listeContrat(total["nonEvalues"], MAX_LIGNES, (x: unknown): x is string => typeof x === "string" && x.length <= 1_024)) return false;
  if (total["volumesEvalues"] === 0 ? total["volume"] !== null : !mesureContrat(total["volume"])) return false;
  const cles = new Set<string>();
  return Array.from(lignes).every((l: unknown) => {
    if (!objetContrat(l) || !champsContrat(l, ["cle", "genre", "nom", "occurrences", "nombre", "aretes", "faces", "nombreFaces", "volume", "motifVolume"])
      || !texteContrat(l["cle"]) || cles.has(l["cle"]) || typeof l["nom"] !== "string" || l["nom"].length > 1_024
      || !listeTextes(l["occurrences"]) || !entierContrat(l["nombre"]) || !entierContrat(l["nombreFaces"])
      || !mesureContrat(l["aretes"]) || !mesureContrat(l["faces"])) return false;
    if (l["genre"] === "geometrie" ? l["occurrences"].length !== 0 || l["nombre"] !== 1
      : (l["genre"] !== "groupe" && l["genre"] !== "composant") || l["occurrences"].length !== l["nombre"]) return false;
    if (l["volume"] === null ? !MOTIFS_VOLUME_K2.some((x) => x === l["motifVolume"])
      : !mesureContrat(l["volume"]) || l["motifVolume"] !== null) return false;
    cles.add(l["cle"]);
    return true;
  });
}

function captureValide(v: unknown): v is MetreK2 {
  if (!objetContrat(v) || !champsContrat(v, ["origine", "modele", "unites", "mesure"]) || v["origine"] !== "planche.f11"
    || !referenceModeleValide(v["modele"])) return false;
  const unites = v["unites"];
  return objetContrat(unites) && champsContrat(unites, Object.keys(UNITES_F11_K2))
    && Object.entries(UNITES_F11_K2).every(([k, u]) => unites[k] === u) && metreNatifValide(v["mesure"]);
}

/**
 * Le lecteur reçoit hors enveloppe les relectures autorisées des références exactes.
 * La validation conserve le métré transmis, sans recalcul ni qualification de sa méthode.
 */
export function lireContratK2(v: unknown, droits: DroitsReferencesContrat<ReferenceModele> | null): LectureK2 {
  if (!objetContrat(v) || v["format"] !== FORMAT_K2 || !champsContrat(v, ["format", "modele", "variantes", "metres"])) return refus("format-inconnu");
  const modele = v["modele"], variantes = v["variantes"], metres = v["metres"];
  if (!referenceModeleValide(modele)) return refus("modele-invalide");
  if (!listeContrat(variantes, 200, varianteValide)
    || new Set(variantes.map((i) => i.id)).size !== variantes.length) return refus("variante-invalide");
  if (!listeContrat(metres, variantes.length + 1, captureValide)) return refus("metre-invalide");
  const references = [modele, ...variantes.map((variante) => variante.modele)];
  const connus = new Set(references.map(cleReferenceModele));
  const captes = new Set(metres.map((x) => cleReferenceModele(x.modele)));
  if (captes.size !== metres.length || [...captes].some((cle) => !connus.has(cle))) return refus("revision-metree-etrangere");
  if (!referencesReluesAvecDroits(references, droits, cleReferenceModele)) return refus("droits-insuffisants");
  return { ok: true, contrat: structuredClone({ format: FORMAT_K2, modele, variantes, metres }) };
}
