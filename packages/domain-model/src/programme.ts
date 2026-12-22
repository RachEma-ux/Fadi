/**
 * Répartition programmatique (étapes 06 et 07) et sommes d'un cas de
 * programme — portées depuis `programmeStore()` / `programmeRatio()` /
 * `programmeTotal()` / `programmeContent()` (app hôte) et `sums()` de la
 * bibliothèque des bâtiments (`building-library-app`) du prototype.
 * Fonctions pures ; les fourchettes par type viennent de
 * `apps/api/src/data/programme-repartition.json`.
 */

/** Texte d'une valeur absente, à l'écran, dans les documents et les exports : jamais un zéro. */
export const NON_EVALUE = "Non évalué";

export type ProgrammeMode = "min" | "cible" | "max";
export const PROGRAMME_MODES: readonly ProgrammeMode[] = ["min", "cible", "max"];

export interface ProgrammeFamily {
  key: string;
  label: string;
}

/** Plus grande surface de référence acceptée (m²) : même limite dite à l'écran et contrôlée par le serveur. */
export const SURFACE_REFERENCE_MAX = 1_000_000;

/** Forme de `programme-repartition.json`. */
export interface ProgrammeRepartitionData {
  /** `baseArea` : aucune surface de référence n'est fournie par défaut (null = non évaluée). */
  defaults: { type: string; baseArea: number | null; mode: ProgrammeMode };
  modes: { key: ProgrammeMode; label: string }[];
  families: ProgrammeFamily[];
  /** Par type : libellé et fourchette [basse, cible, haute] en % par famille. */
  types: Record<string, { label: string; ratios: Record<string, [number, number, number]> }>;
  adjacency: [string, string][];
  statusNote: string;
  subtitle: string;
  transfer: { title: string; rules: string; control: string };
}

/**
 * Réglage d'un projet : type, surface de référence, position dans la fourchette et ratios forcés à la main.
 * `null` est une valeur non évaluée (champ vidé), jamais zéro ; un zéro saisi reste zéro. Dans `custom`, une famille
 * absente suit la fourchette du type, une famille à `null` est non évaluée.
 */
export interface ProgrammeRepartition {
  type: string;
  baseArea: number | null;
  mode: ProgrammeMode;
  custom: Record<string, number | null>;
}

export function defaultProgrammeRepartition(data: ProgrammeRepartitionData): ProgrammeRepartition {
  return { type: data.defaults.type, baseArea: data.defaults.baseArea ?? null, mode: data.defaults.mode, custom: {} };
}

const MODE_INDEX: Record<ProgrammeMode, 0 | 1 | 2> = { min: 0, cible: 1, max: 2 };

/** Part (%) d'une surface, non évaluée si l'une des deux valeurs l'est. */
const part = (surface: number | null, ratio: number | null): number | null => (surface === null || ratio === null ? null : (surface * ratio) / 100);

/** Ratio (%) retenu pour une famille : valeur forcée si elle existe, sinon la fourchette du type à la position choisie ; `null` s'il a été vidé. */
export function programmeRatio(data: ProgrammeRepartitionData, rep: ProgrammeRepartition, family: string): number | null {
  const custom = rep.custom[family];
  if (custom === null) return null;
  if (custom !== undefined && Number.isFinite(custom)) return custom;
  const range = data.types[rep.type]?.ratios[family] ?? [0, 0, 0];
  return range[MODE_INDEX[rep.mode]];
}

export interface ProgrammeRow {
  key: string;
  label: string;
  range: [number, number];
  ratio: number | null;
  area: number | null;
}

export function programmeRows(data: ProgrammeRepartitionData, rep: ProgrammeRepartition): ProgrammeRow[] {
  return data.families.map((f) => {
    const range = data.types[rep.type]?.ratios[f.key] ?? [0, 0, 0];
    const ratio = programmeRatio(data, rep, f.key);
    return { key: f.key, label: f.label, range: [range[0], range[2]], ratio, area: part(rep.baseArea, ratio) };
  });
}

export interface ProgrammeTotals {
  baseArea: number | null;
  /** Somme des ratios des fonctions support (%), non évaluée dès qu'un ratio l'est. */
  supportPercent: number | null;
  supportArea: number | null;
  /** Solde programmable (%), jamais négatif. */
  netPercent: number | null;
  netArea: number | null;
  /** Ce qui est connu quand des ratios manquent : à dire comme partiel, jamais à reprendre comme total. */
  partiel: { nonEvalues: number; supportPercent: number } | null;
}

export function programmeTotals(data: ProgrammeRepartitionData, rep: ProgrammeRepartition): ProgrammeTotals {
  const ratios = data.families.map((f) => programmeRatio(data, rep, f.key));
  const connu = ratios.reduce<number>((a, r) => a + (r ?? 0), 0);
  const nonEvalues = ratios.filter((r) => r === null).length;
  const supportPercent = nonEvalues ? null : connu;
  const netPercent = supportPercent === null ? null : Math.max(0, 100 - supportPercent);
  return {
    baseArea: rep.baseArea,
    supportPercent,
    supportArea: part(rep.baseArea, supportPercent),
    netPercent,
    netArea: part(rep.baseArea, netPercent),
    partiel: nonEvalues ? { nonEvalues, supportPercent: connu } : null,
  };
}

// ---------------------------------------------------------------------------
// Cas de programme (bibliothèque des bâtiments) — sommes par famille
// ---------------------------------------------------------------------------

export const PROGRAMME_BUCKETS = ["principal", "circulation", "technique", "sanitaires", "convivialite", "supportAutres", "parois"] as const;
export type ProgrammeBucket = (typeof PROGRAMME_BUCKETS)[number];

/** Libellés des familles d'un cas de programme (`labels` de building-library-app). */
export const PROGRAMME_BUCKET_LABELS: Record<ProgrammeBucket, string> = {
  principal: "Espaces principaux",
  circulation: "Circulations / noyaux alloués",
  technique: "Technique",
  sanitaires: "Sanitaires",
  convivialite: "Accueil / convivialité",
  supportAutres: "Autres supports",
  parois: "Provision parois / gaines",
};

export interface ProgrammeSpace {
  name: string;
  /** `null` : non évaluée (champ vidé), jamais zéro. */
  quantity: number | null;
  unitArea: number | null;
  bucket?: string | undefined;
}

/** Surfaces d'un programme ; `null` : la somme dépend d'une ligne non évaluée, elle l'est donc aussi. */
export interface ProgrammeSums extends Record<ProgrammeBucket, number | null> {
  support: number | null;
  programme: number | null;
  total: number | null;
}

/** Surface totale d'une ligne, `null` tant que sa quantité ou sa surface unitaire n'est pas évaluée. */
export function surfaceLigne(s: Pick<ProgrammeSpace, "quantity" | "unitArea">): number | null {
  return s.quantity === null || s.unitArea === null ? null : s.quantity * s.unitArea;
}

const bucketDe = (s: ProgrammeSpace): ProgrammeBucket => ((PROGRAMME_BUCKETS as readonly string[]).includes(s.bucket ?? "") ? (s.bucket as ProgrammeBucket) : "supportAutres");

/** Somme des lignes évaluées, seulement quand d'autres ne le sont pas : à dire comme partielle, jamais à reprendre comme total. */
export function programmePartiel(spaces: readonly ProgrammeSpace[]): { nonEvalues: number; sommes: Record<keyof ProgrammeSums, number> } | null {
  const evalues = spaces.filter((s) => surfaceLigne(s) !== null);
  if (evalues.length === spaces.length) return null;
  return { nonEvalues: spaces.length - evalues.length, sommes: programmeCaseSums(evalues) as Record<keyof ProgrammeSums, number> };
}

/** Somme non évaluée dès qu'un terme l'est. */
const plus = (...termes: (number | null)[]): number | null => termes.reduce<number | null>((n, x) => (n === null || x === null ? null : n + x), 0);

/** `sums()` du prototype : surfaces par famille (quantité × surface unitaire), support, programme, total. Rejette une ligne invalide plutôt que de la compter zéro ; une ligne non évaluée rend non évalués sa famille et les totaux qui en dépendent. */
export function programmeCaseSums(spaces: readonly ProgrammeSpace[]): ProgrammeSums {
  const out = Object.fromEntries(PROGRAMME_BUCKETS.map((k) => [k, 0])) as Record<ProgrammeBucket, number | null>;
  for (const s of spaces) {
    const bucket = bucketDe(s);
    const q = s.quantity === null ? 0 : Number(s.quantity);
    const a = s.unitArea === null ? 0 : Number(s.unitArea);
    if (!Number.isFinite(q) || !Number.isFinite(a) || q < 0 || a < 0) throw new Error("Surface ou quantité invalide : " + s.name);
    out[bucket] = plus(out[bucket], surfaceLigne({ quantity: s.quantity === null ? null : q, unitArea: s.unitArea === null ? null : a }));
  }
  const support = plus(out.circulation, out.technique, out.sanitaires, out.convivialite, out.supportAutres);
  const programme = plus(out.principal, support);
  return { ...out, support, programme, total: plus(programme, out.parois) };
}
