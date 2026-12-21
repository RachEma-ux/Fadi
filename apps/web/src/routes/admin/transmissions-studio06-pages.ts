/**
 * Administration, transmissions Studio 06 (L08c) : pagination de la liste par le curseur `suite` du serveur
 * (pages de 200, de la plus récente à la plus ancienne). Pur : ni React ni DOM.
 */
export const API_DECISIONS_STUDIO06 = "/studio06/api/decisions";

/** Chemin d'une page : filtre d'état en cours, puis curseur `avant` pour les pages suivantes. */
export function cheminDecisions(filtre: string, avant: string | null): string {
  const p = new URLSearchParams();
  if (filtre !== "toutes") p.set("etat", filtre);
  if (avant !== null) p.set("avant", avant);
  const q = p.toString();
  return q ? `${API_DECISIONS_STUDIO06}?${q}` : API_DECISIONS_STUDIO06;
}

/** Lecture d'une page : lignes telles que renvoyées, curseur de la suivante (null en dernière page ou s'il est illisible). */
export function lirePageDecisions<T>(brut: unknown): { decisions: T[]; suite: string | null } {
  const o = typeof brut === "object" && brut !== null && !Array.isArray(brut) ? (brut as Record<string, unknown>) : {};
  const decisions = Array.isArray(o["decisions"]) ? (o["decisions"] as T[]) : [];
  const suite = typeof o["suite"] === "string" && /^[1-9][0-9]*$/.test(o["suite"]) ? o["suite"] : null;
  return { decisions, suite };
}

/** Ajoute une page à la fin de la liste, sans doubler une demande déjà affichée. */
export function ajouterPage<T extends { id: string }>(courantes: readonly T[], page: readonly T[]): T[] {
  const vues = new Set(courantes.map((l) => l.id));
  return [...courantes, ...page.filter((l) => !vues.has(l.id))];
}
