import type { ReactNode } from "react";
import type { AxeSource } from "./filtres-source";

export type ChoixAxe = { code: string; libelle: string; pastille?: string; detail?: ReactNode; profondeur?: number; externe?: boolean };
type Props = {
  axe: AxeSource;
  choix: readonly ChoixAxe[];
  valeurs: readonly string[];
  indisponible: boolean;
  basculer: (code: string) => void;
};

export function OptionAxe({ option, valeurs, indisponible, basculer }: Omit<Props, "axe" | "choix"> & { option: ChoixAxe }) {
  return <button type="button" aria-pressed={valeurs.includes(option.code)} data-gd-source-option={option.code}
    disabled={indisponible} onClick={() => basculer(option.code)}>
    <span translate={option.externe ? "no" : undefined}>{option.libelle}</span>{option.detail && <small>{option.detail}</small>}
  </button>;
}

type NoeudChoix = { valeur: ChoixAxe; enfants: NoeudChoix[] };

/** La liste garde l'ordre natif. Après recherche, un descendant seul reste sélectionnable. */
function choixHierarchiques(choix: Props["choix"]): NoeudChoix[] {
  const racines: NoeudChoix[] = [];
  const ouverts: { profondeur: number; noeud: NoeudChoix }[] = [];
  for (const valeur of choix) {
    const profondeur = valeur.profondeur ?? 0;
    while (ouverts.length && (ouverts.at(-1)?.profondeur ?? 0) >= profondeur) ouverts.pop();
    const noeud: NoeudChoix = { valeur, enfants: [] };
    (ouverts.at(-1)?.noeud.enfants ?? racines).push(noeud);
    ouverts.push({ profondeur, noeud });
  }
  return racines;
}

function BrancheFamilles({ noeuds, props }: { noeuds: readonly NoeudChoix[]; props: Props }) {
  return <ul className="gd-source-familles">
    {noeuds.map(({ valeur, enfants }) => <li key={valeur.code} data-profondeur={valeur.profondeur}>
      <OptionAxe option={valeur} {...props} />
      {enfants.length > 0 && <BrancheFamilles noeuds={enfants} props={props} />}
    </li>)}
  </ul>;
}

export function ListeAxes(props: Props) {
  if (props.axe === "familles") return <BrancheFamilles noeuds={choixHierarchiques(props.choix)} props={props} />;
  return <ul>
    {props.choix.map((option) => <li key={option.code}><OptionAxe option={option} {...props} /></li>)}
  </ul>;
}
