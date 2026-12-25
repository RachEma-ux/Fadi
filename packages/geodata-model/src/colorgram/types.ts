/**
 * Présentation native GeoData. Les couches, données et droits restent hors de ce modèle.
 * `water` (Eau, X-224) est le dernier rôle venu : une palette, une session ou un style écrits sans lui restent valides.
 */
export const COLORGRAM_ROLES = ["ground", "vegetation", "roads", "buildings", "studyBoundary", "water"] as const;
export type Role = typeof COLORGRAM_ROLES[number];
export type Hex = `#${string}`;
export type ColorId = string;

export const COLORGRAM_MOODS = [
  "Auto", "Concrete", "Brick", "Wood", "Metal", "Mono", "Soft", "Light", "Dark", "Warm", "Cold", "Pastel",
  "Vintage", "Spring", "Summer", "Autumn", "Winter", "Earth", "Nature", "Sky", "Sea", "Sunset", "Night",
] as const;
export type Mood = typeof COLORGRAM_MOODS[number];

export interface ColorEntry {
  readonly id: ColorId;
  readonly hex: Hex;
  readonly locked: boolean;
}

export interface PaletteV1 {
  readonly schemaVersion: 1;
  readonly colors: readonly ColorEntry[];
  readonly mood: Mood;
  readonly bindings: Readonly<Record<Role, ColorId | null>>;
}

export interface NativeColorProfile {
  readonly id: string;
  readonly version: string;
  readonly roles: Readonly<Record<Role, Hex>>;
}

export interface StyleApplique {
  readonly schemaVersion: 1;
  readonly styleRevision: string;
  readonly roles: Readonly<Record<Role, Hex>>;
  readonly defaultProfileId: string;
  readonly defaultProfileVersion: string;
}

export interface ColorgramHistoryEntry {
  readonly id: string;
  readonly at: string;
  readonly action: string;
  readonly snapshot: PaletteV1;
}

export interface SessionColorgram {
  readonly schemaVersion: 1;
  readonly mapId: string;
  readonly baseMapRevision: string;
  readonly draft: PaletteV1;
  readonly applied: PaletteV1;
  readonly appliedStyle: StyleApplique;
  readonly history: readonly ColorgramHistoryEntry[];
  readonly cursor: number;
}

export type ValidationColorgram<T> = { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly path: string };

export type ColorgramEdit =
  | { readonly type: "modifier"; readonly id: ColorId; readonly hex: string }
  | { readonly type: "verrouiller"; readonly id: ColorId; readonly locked: boolean }
  | { readonly type: "choisirAmbiance"; readonly mood: Mood }
  | { readonly type: "affecter"; readonly role: Role; readonly id: ColorId | null }
  | { readonly type: "generer"; readonly parameters: MoodParameters; readonly random: () => number }
  | { readonly type: "melanger"; readonly id: ColorId; readonly parameters: MoodParameters; readonly random: () => number }
  | { readonly type: "ajouter"; readonly id: ColorId; readonly parameters: MoodParameters; readonly random: () => number }
  | { readonly type: "supprimer"; readonly id: ColorId }
  | { readonly type: "charger"; readonly palette: PaletteV1; readonly newId: () => ColorId }
  | { readonly type: "origine"; readonly couleursOrigine?: Partial<NativeColorProfile["roles"]> };

/** Paramètres fournis par le catalogue qualifié, indépendamment de la palette enregistrée. */
export interface MoodParameters {
  readonly hue: number;
  readonly saturation: number;
  readonly lightness: number;
}
