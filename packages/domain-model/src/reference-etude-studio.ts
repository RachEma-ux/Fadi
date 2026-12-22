import { champsContrat, objetContrat, texteContrat } from "./reference-modele.js";

/** Étude ou variante Studio immuable, telle que relue dans une décision distincte. */
export interface ReferenceEtudeStudio {
  readonly projet: string;
  readonly etude: string;
  readonly variante: string;
  readonly revision: string;
}

export function referenceEtudeStudioValide(v: unknown): v is ReferenceEtudeStudio {
  return objetContrat(v) && champsContrat(v, ["projet", "etude", "variante", "revision"])
    && texteContrat(v["projet"]) && texteContrat(v["etude"])
    && texteContrat(v["variante"]) && texteContrat(v["revision"]);
}

export const cleEtudeStudio = (v: ReferenceEtudeStudio): string => JSON.stringify([v.projet, v.etude, v.variante, v.revision]);
