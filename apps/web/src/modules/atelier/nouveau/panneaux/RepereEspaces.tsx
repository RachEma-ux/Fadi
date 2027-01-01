import { accord, declarerEnPlaceSurLePlan, repereRelieAuPlan, type Commande, type OccurrenceQuelconque } from "@parcours/atelier-model";

/**
 * Espaces dont la source ne relie pas le repère au plan : leur place n'est pas évaluée, et la Planche les liste à l'import
 * de l'IFC sans les poser. Une personne peut les déclarer en place ; la déclaration n'est jamais déduite d'un déplacement.
 */
export function RepereEspaces({ sel, readOnly, onCommandes }: { sel: readonly OccurrenceQuelconque[]; readOnly: boolean; onCommandes: (commandes: Commande[], libelle: string) => void }) {
  const nonRelies = sel.filter((o) => repereRelieAuPlan(o) === false).length;
  const declares = sel.filter((o) => repereRelieAuPlan(o) === true).length;
  if (!nonRelies && !declares) return null;
  return (
    <div className="inspecteur-repere" data-repere-espaces={`${nonRelies}/${declares}`}>
      {nonRelies > 0 && (
        <div className="inspecteur-alerte" role="note">
          <p>{nonRelies === 1
            ? "La place de cet espace n'est pas évaluée : la source ne relie pas son repère au plan. La Planche ne le pose pas."
            : `La place de ces ${nonRelies} espaces n'est pas évaluée : la source ne relie pas leur repère au plan. La Planche ne les pose pas.`}</p>
          <button type="button" disabled={readOnly} data-repere-declarer onClick={() => onCommandes(declarerEnPlaceSurLePlan(sel, true), "Déclarer en place sur le plan")}>
            {/* Sélection mêlée : le geste ne touche que les espaces non évalués, et le bouton dit combien. */}
            {nonRelies === sel.length ? "Déclarer en place sur le plan" : `Déclarer ${accord(nonRelies, "espace", "espaces")} en place sur le plan`}
          </button>
        </div>
      )}
      {declares > 0 && (
        <p className="inspecteur-aide">
          {accord(declares, "espace déclaré en place sur le plan, non vérifié.", "espaces déclarés en place sur le plan, non vérifiés.")}{" "}
          <button type="button" className="lien" disabled={readOnly} data-repere-retirer onClick={() => onCommandes(declarerEnPlaceSurLePlan(sel, false), "Retirer la déclaration de place")}>Retirer la déclaration</button>
        </p>
      )}
    </div>
  );
}
