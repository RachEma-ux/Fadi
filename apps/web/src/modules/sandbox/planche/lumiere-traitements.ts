/**
 * Calcul de la lumière des pièces (X-357), côté Worker. Un fil garde sa préparation d'une demande à l'autre : le bâtiment
 * n'est rangé qu'une fois. `preparer` vient donc toujours en premier ; sans elle, les autres demandes sont refusées.
 */
import { type CalculLumiere, type CarteLumiere, type ReglagesLumiere, type SurfaceLumiere, preparerLumiere } from "@parcours/sandbox-planche-model";
import type { Traitements } from "../../../lib/calcul/protocole-worker";

export interface DemandePasse {
  readonly numero: number;
  readonly avant: Float32Array;
  readonly soleil: Float32Array;
  readonly tranches: readonly (readonly [number, number])[];
}

export function traitementsLumiere(): Traitements {
  let calcul: CalculLumiere | null = null;
  const pret = (): CalculLumiere => {
    if (!calcul) throw new Error("preparation-absente");
    return calcul;
  };
  return {
    preparer: {
      executer: ({ surfaces, reglages }: { surfaces: readonly SurfaceLumiere[]; reglages: ReglagesLumiere }) => {
        calcul = preparerLumiere(surfaces, reglages);
        return { cases: calcul.cases, passes: calcul.passes };
      },
    },
    direct: { executer: ({ tranches }: Pick<DemandePasse, "tranches">) => tranches.map(([de, a]) => pret().direct(de, a)) },
    passe: { executer: ({ numero, avant, soleil, tranches }: DemandePasse) => tranches.map(([de, a]) => pret().passe(numero, avant, soleil, de, a)) },
    reunir: {
      executer: ({ valeurs }: { valeurs: Float32Array }) => {
        pret().reunir(valeurs);
        return valeurs;
      },
    },
    terminer: { executer: ({ valeurs, soleil }: { valeurs: Float32Array; soleil: Float32Array }): CarteLumiere => pret().terminer(valeurs, soleil) },
  };
}
