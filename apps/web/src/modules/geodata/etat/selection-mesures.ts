import { LIMITES_SITE, aireM2, cercleWgs84, pointGeographique, type PointGeographique } from "@parcours/geodata-model";

export type RepereSaisie = "geographic" | "cadastral" | "local";
export type PointSaisiParRepere = PointGeographique | { readonly repere: Exclude<RepereSaisie, "geographic">; readonly reference: string; readonly x: number; readonly y: number };
export interface ConversionDeCarte {
  /** Résolution amont : système et contrôle distincts, jamais déduits du texte saisi. */
  readonly repere: Exclude<RepereSaisie, "geographic">;
  readonly reference: string;
  readonly qualifiee: true;
  projeter(x: number, y: number): PointGeographique | null;
}
export function versPointCarte(p: PointSaisiParRepere, conversion?: ConversionDeCarte): PointGeographique | null {
  if (p.repere === "geographic") return pointGeographique(p.lon, p.lat);
  if (!conversion || conversion.qualifiee !== true || !p.reference.trim()
    || p.repere !== conversion.repere || p.reference !== conversion.reference || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  const v = conversion.projeter(p.x, p.y);
  return v?.repere === "geographic" ? pointGeographique(v.lon, v.lat) : null;
}

/** Nombre saisi au clavier, virgule ou point ; `NaN` pour tout autre texte, champ vide compris. */
export const nombreSaisi = (v: string): number => /^[-+]?\d+(?:[.,]\d+)?$/.test(v.trim()) ? Number(v.trim().replace(",", ".")) : NaN;

export interface TamponCarte {
  readonly centre: PointGeographique;
  readonly rayonM: number;
  readonly anneau: readonly (readonly [number, number])[];
  readonly surfaceM2: number;
}

export function tamponAuPoint(centreSaisi: PointGeographique, rayonM: number): TamponCarte | null {
  const centre = versPointCarte(centreSaisi);
  if (!centre || !Number.isFinite(rayonM) || rayonM < LIMITES_SITE.rayonMinM || rayonM > LIMITES_SITE.rayonMaxM) return null;
  const anneau = cercleWgs84(centre, rayonM);
  // Pas de segment traversant tout le monde : le découpage antéméridien n'est pas un résultat implicite.
  if (anneau.some((p, i) => i > 0 && Math.abs(p[0] - anneau[i - 1]![0]) > 180)) return null;
  const surfaceM2 = aireM2([anneau]);
  return Number.isFinite(surfaceM2) ? { centre, rayonM, anneau, surfaceM2 } : null;
}
