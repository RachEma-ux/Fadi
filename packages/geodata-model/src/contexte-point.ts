/**
 * Contexte d'un point (B3) : occupation du sol et population estimée lues dans les grilles publiées, sans afficher de
 * couche ; bruit, risques, rose des vents et température sans source qualifiée. Chaque lecture est soit une valeur avec sa
 * source, soit « non évaluée » avec ce qui manque : jamais zéro à la place d'une absence.
 */
export interface SourceContextePoint {
  readonly periode: string; readonly attribution: string; readonly licence: string; readonly precision: string | null;
  /** Côtés d'une cellule de la grille au point lu, en mètres : ouest-est, puis sud-nord. */
  readonly celluleM: readonly [number, number];
}
export type LectureContexte<T> =
  | { readonly etat: "evaluee"; readonly valeur: T; readonly source: SourceContextePoint }
  | { readonly etat: "non-evaluee"; readonly motif: string | null; readonly pieces: readonly string[] };

export interface ContextePoint {
  /** Classe dominante de la cellule, telle que la source la nomme. */
  readonly occupationSol: LectureContexte<{ readonly code: number; readonly libelle: string }>;
  /** Estimation modélisée, en habitants par cellule ; ce n'est pas un recensement. */
  readonly population: LectureContexte<{ readonly habitants: number }>;
  readonly bruit: LectureContexte<never>;
  readonly risques: LectureContexte<never>;
  readonly roseDesVents: LectureContexte<never>;
  readonly temperature: LectureContexte<never>;
}
