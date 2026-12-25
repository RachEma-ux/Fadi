/**
 * Altitude du ±0,00 : une valeur ne dit rien sans son **système vertical** (EGM2008, NGM, NGF…, texte libre : Fadi n'en
 * fournit aucune liste) ni son **statut**, choisi par la personne. Un statut absent est « non précisé », jamais
 * « déclaré ». Même statut pour le nord. Pur.
 */
export type StatutValeur = "declaree" | "estimee";
export const STATUTS_VALEUR = ["declaree", "estimee"] as const satisfies readonly StatutValeur[];
export const estStatutValeur = (v: unknown): v is StatutValeur => v === "declaree" || v === "estimee";

/** Longueur maximale du nom d'un système vertical (celle d'un système du point de base). */
export const SYSTEME_VERTICAL_MAX = 40;

export interface QualiteAltitude {
  /** Système vertical déclaré ; vide = non déclaré. */
  readonly systemeVertical: string;
  /** `null` = non précisé. */
  readonly statut: StatutValeur | null;
}

/** Qualité relue (navigateur, serveur) ; `null` si la forme est fautive ou si rien n'est renseigné. */
export function lireQualiteAltitude(v: unknown): QualiteAltitude | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const { systemeVertical: s, statut } = v as Record<string, unknown>;
  if (typeof s !== "string" || s.length > SYSTEME_VERTICAL_MAX || !(statut === null || estStatutValeur(statut))) return null;
  const systemeVertical = s.trim();
  return systemeVertical === "" && statut === null ? null : { systemeVertical, statut };
}

/**
 * ±0,00 du projet tel que déclaré dans la Planche. Il est rangé hors du modèle (index des Planches) : l'appelant le donne
 * aux cotes et aux feuilles, qui le lisent à chaque dessin ; il n'est jamais recopié dans une cote.
 */
export interface ZeroProjet extends QualiteAltitude {
  /** `null` = non déclarée. */
  readonly altitude: number | null;
}

/** Altitude lue par une cote ou une feuille : le ±0,00 déclaré, sinon celle de l'Emplacement (projet ancien), dont la qualité est inconnue. */
export function altitudeLue(zero: ZeroProjet | undefined, emplacement: number | undefined): (QualiteAltitude & { readonly altitude: number }) | null {
  if (zero && zero.altitude !== null && Number.isFinite(zero.altitude)) return { altitude: zero.altitude, systemeVertical: zero.systemeVertical, statut: zero.statut };
  return emplacement !== undefined && Number.isFinite(emplacement) ? { altitude: emplacement, systemeVertical: "", statut: null } : null;
}

export interface AltitudeZero extends QualiteAltitude {
  /** Altitude (m) ; `null` = non évaluée. */
  readonly h: number | null;
  readonly source: "planche" | "site" | null;
}

/** Altitude du ±0,00 et sa qualité, toutes deux de la même origine : la Planche, sinon le site ; jamais un mélange. */
export function altitudeZeroIfc(
  planche: { readonly altitude: number | null; readonly qualite?: QualiteAltitude | null },
  site: { readonly valeur: number; readonly systemeVertical?: string; readonly statut?: StatutValeur } | null | undefined,
): AltitudeZero {
  if (planche.altitude !== null && Number.isFinite(planche.altitude)) return { h: planche.altitude, source: "planche", systemeVertical: planche.qualite?.systemeVertical ?? "", statut: planche.qualite?.statut ?? null };
  if (site && Number.isFinite(site.valeur)) return { h: site.valeur, source: "site", systemeVertical: site.systemeVertical?.trim() ?? "", statut: site.statut ?? null };
  return { h: null, source: null, systemeVertical: "", statut: null };
}

/** Altitude telle que saisie, au centimètre au moins : jamais arrondie, aucune décimale de plus ne suggère une précision absente. */
export function texteAltitudeZero(v: number, separateur: "," | "."): string {
  const decimales = String(v).split(".")[1]?.length ?? 0;
  return `${(decimales < 2 ? v.toFixed(2) : String(v)).replace(".", separateur)} m`;
}

type PorteSystemeVertical = { readonly systemeVertical?: string } | null | undefined;

/** Projet ancien : le ±0,00 et le point de base portent deux systèmes verticaux différents ; `null` = aucun désaccord. */
export function desaccordVertical(qualite: PorteSystemeVertical, point: PorteSystemeVertical): { readonly zero: string; readonly point: string } | null {
  const zero = qualite?.systemeVertical?.trim() ?? "";
  const duPoint = point?.systemeVertical?.trim() ?? "";
  return zero !== "" && duPoint !== "" && zero !== duPoint ? { zero, point: duPoint } : null;
}

/** Système vertical de la Planche : une seule valeur, celle du ±0,00, sinon celle d'un point de base plus ancien ; en désaccord, aucune n'est choisie (« »). */
export function systemeVerticalPlanche(qualite: PorteSystemeVertical, point: PorteSystemeVertical): string {
  return desaccordVertical(qualite, point) ? "" : qualite?.systemeVertical?.trim() || point?.systemeVertical?.trim() || "";
}

/**
 * Qualité du ±0,00 choisie dans son panneau. En désaccord, le champ du système est vide : choisir un statut ne tranche
 * pas, les deux systèmes restent tels quels. Sinon le point de base s'aligne sur le système du ±0,00.
 */
export function qualiteChoisie(q: QualiteAltitude, desaccord: { readonly zero: string } | null): { readonly qualite: QualiteAltitude; readonly aligner: boolean } {
  return desaccord && q.systemeVertical === "" ? { qualite: { ...q, systemeVertical: desaccord.zero }, aligner: false } : { qualite: q, aligner: true };
}
