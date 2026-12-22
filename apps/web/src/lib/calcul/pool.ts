/**
 * Cœur neutre d'un groupe de Workers (ADR-COMPUTE-01, lot B2, issu de `modules/studio/taches/pool-studio.ts`) :
 * traduction des erreurs de l'hôte en issues de l'ordonnanceur et exécuteur sur un groupe d'hôtes. Le câblage propre à
 * un module (ressources, mesures, table des traitements, validateurs, journal) reste chez lui et est injecté.
 *
 * - Les erreurs de l'hôte deviennent des `ErreurTache` : interrompu / illisible / invalide → `plantage` (reprise unique
 *   par l'ordonnanceur), délai → `delai`, annulée ou remplacée → `annulee`, indisponible → `indisponible`, calcul →
 *   `calcul`.
 * - L'emplacement désigne toujours le même hôte, donc le même Worker.
 * - Une reprise après plantage ne compte pas un second échec : une soumission coûte au plus un échec à l'hôte.
 *
 * Ni React ni DOM : les hôtes sont fournis par l'appelant.
 */
import { ErreurHote, type HoteWorker } from "./hote-worker";
import { ErreurTache, type CodeEchec, type Executeur } from "./ordonnanceur";

export function versErreurTache(e: unknown): ErreurTache {
  if (e instanceof ErreurTache) return e;
  if (e instanceof ErreurHote) {
    const code: CodeEchec = e.code === "interrompu" || e.code === "illisible" || e.code === "invalide" ? "plantage"
      : e.code === "annulee" || e.code === "remplacee" ? "annulee"
        : e.code;
    return new ErreurTache(code, e.message);
  }
  return new ErreurTache("calcul", e instanceof Error ? e.message : String(e));
}

/**
 * Accompagnement d'une exécution, injecté par le module : appelé avant la demande, il rend la fonction appelée à la fin
 * avec l'issue (`aboutie` ou le code d'échec), une seule fois, réussite ou échec.
 */
export type AccompagnementExecution = (nature: string) => (issue: "aboutie" | CodeEchec) => void;

/** Exécuteur sur un groupe d'hôtes. `chargeImmuable` : le module garantit que ses charges ne changent plus une fois soumises. */
export function executeurGroupe(hotes: readonly HoteWorker[], accompagner?: AccompagnementExecution, o: { readonly chargeImmuable?: boolean } = {}): Executeur {
  return ({ nature, charge, emplacement, signal, delaiMs, reprise, surProgression }) => {
    const h = hotes[emplacement % hotes.length]!;
    const fin = accompagner?.(nature);
    let issue: "aboutie" | CodeEchec = "aboutie";
    return h.demander(nature, charge, { signal, delaiMs, surProgression, compterEchec: !reprise, chargeImmuable: o.chargeImmuable ?? false })
      .catch((e: unknown) => { const err = versErreurTache(e); issue = err.code; throw err; })
      .finally(() => fin?.(issue));
  };
}
