import { champsContrat, objetContrat, texteContrat } from "./reference-modele.js";

/** Étude ou variante Studio immuable, telle que relue dans une décision distincte. */
export interface ReferenceEtudeStudio {
  readonly projet: string;
  readonly etude: string;
  readonly variante: string;
  readonly revision: string;
}

export const empreinteStudioValide = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);

export function referenceEtudeStudioValide(v: unknown): v is ReferenceEtudeStudio {
  return objetContrat(v) && champsContrat(v, ["projet", "etude", "variante", "revision"])
    && texteContrat(v["projet"]) && texteContrat(v["etude"])
    && texteContrat(v["variante"]) && texteContrat(v["revision"]);
}

export const cleEtudeStudio = (v: ReferenceEtudeStudio): string => JSON.stringify([v.projet, v.etude, v.variante, v.revision]);

/** La clé choisie doit inclure tout le contenu, pas seulement l'identifiant ou le hash annoncé. */
export function memeJeuApprouve<T>(a: readonly T[], b: readonly T[], cle: (v: T) => string): boolean {
  const ka = new Set(a.map(cle)), kb = new Set(b.map(cle));
  return ka.size === a.length && kb.size === b.length && ka.size === kb.size && [...ka].every((k) => kb.has(k));
}
