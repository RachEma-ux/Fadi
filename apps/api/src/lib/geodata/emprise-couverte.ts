import { motifEcrit, validerGeoJSON } from "@parcours/geodata-model";
import { z } from "zod";
import type { Executeur } from "./acces.js";

/**
 * Emprise couverte d'une version (ASP, Comparer, étape 1) : la zone où la source renseigne vraiment, et ce qui le
 * fonde. L'administrateur GeoData la déclare à la publication. Sans déclaration, la couverture reste non évaluée :
 * l'étendue des objets ne la remplace pas, car un vide peut être une absence réelle ou une donnée manquante.
 */
const demandePublication = z.strictObject({
  /** Empreinte de la version montrée à l'écran : la publication est refusée si elle a changé depuis. */
  empreinte: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  empriseCouverte: z.strictObject({
    geometrie: z.unknown(),
    /** Phrase définitive, lisible par tous ceux qui voient la couche : un texte invisible ne la vaut pas. */
    base: z.string().trim().refine((b) => motifEcrit(b, 3) !== null),
  }).optional(),
});

/** Mille kilo-octets : 10 000 sommets y tiennent avec toutes leurs décimales et une altitude (X-164). */
const LIMITES = { octets: 1_000_000, objets: 1, sommets: 10_000, proprietes: 0, longueurTexte: 0 };

export interface EmpriseCouverte { geojson: string; base: string }
export type LectureEmprise =
  | { ok: true; emprise: EmpriseCouverte | null; empreinte?: string; avertissements?: string[] }
  | { ok: false; champs: string[]; message: string };

const refus = (message: string, champ = "empriseCouverte.geometrie"): LectureEmprise => ({ ok: false, champs: [champ], message });

/** Lit le corps d'une publication, ou d'une déclaration après publication. Un champ inconnu est refusé : une déclaration mal nommée ne se perd pas. */
export function lireDemandePublication(corps: unknown): LectureEmprise {
  const lue = demandePublication.safeParse(corps ?? {});
  if (!lue.success) {
    const champs = [...new Set(lue.error.issues.map(i => i.path.join(".") || (i.code === "unrecognized_keys" ? i.keys.join(", ") : "corps")))];
    return { ok: false, champs, message: "Emprise couverte : géométrie et base de la déclaration (3 à 500 caractères) obligatoires, sans autre champ." };
  }
  const declaree = lue.data.empriseCouverte;
  const attendue = lue.data.empreinte === undefined ? {} : { empreinte: lue.data.empreinte };
  if (!declaree) return { ok: true, emprise: null, ...attendue };
  if (Buffer.byteLength(JSON.stringify(declaree.geometrie ?? null)) > LIMITES.octets) return refus("Emprise couverte trop lourde : 1 Mo au plus.");
  const v = validerGeoJSON({ type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: declaree.geometrie }] }, LIMITES);
  if (!v.ok) return refus(v.rapport.diagnostics.find(d => d.niveau === "erreur")?.message ?? "Emprise couverte illisible.");
  const { geometrie } = v.objets[0]!;
  if (geometrie.type !== "Polygon" && geometrie.type !== "MultiPolygon") return refus("L’emprise couverte est un polygone.");
  // Ce que la lecture a retiré (les altitudes) est dit : la géométrie figée n'est pas exactement celle reçue.
  const avertissements = v.rapport.diagnostics.filter(d => d.niveau === "avertissement").map(d => d.message);
  return { ok: true, emprise: { geojson: JSON.stringify(geometrie), base: declaree.base }, ...attendue, ...(avertissements.length ? { avertissements } : {}) };
}

/** Motif de refus topologique, ou null. Rien n'est réparé : l'administrateur corrige ce qu'il déclare. */
export async function motifEmpriseInvalide({ geojson }: EmpriseCouverte, ex: Executeur): Promise<string | null> {
  const { rows: [r] } = await ex.query<{ valide: boolean; motif: string }>(
    "SELECT ST_IsValid(g) AND NOT ST_IsEmpty(g) AS valide, ST_IsValidReason(g) AS motif FROM (SELECT ST_GeomFromGeoJSON($1::text) AS g) e", [geojson]);
  return r?.valide ? null : `Emprise couverte invalide : ${r?.motif ?? "géométrie vide"}.`;
}
