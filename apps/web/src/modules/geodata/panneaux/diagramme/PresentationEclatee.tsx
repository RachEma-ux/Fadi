import { useId, useState } from "react";
import ecarter from "@tabler/icons/outline/arrows-maximize.svg";
import rassembler from "@tabler/icons/outline/arrows-minimize.svg";
import { MESSAGES_ECLATEMENT as texte } from "./messages";

export interface PresentationCalquesEclates {
  readonly espacementM: number;
  readonly actif: boolean;
}

export function PresentationEclatee({ presentation, modifier, horsCapacite }: {
  presentation: PresentationCalquesEclates;
  modifier(presentation: PresentationCalquesEclates): void;
  horsCapacite: boolean;
}) {
  const [saisie, saisir] = useState(String(presentation.espacementM));
  const [invalide, signalerInvalide] = useState(false);
  const situation = useId();
  return <fieldset data-gd-eclatement>
    <legend>{texte.presentation}</legend>
    <label>
      <span>{texte.espacement}</span>
      <input type="number" min="0" step="any" inputMode="decimal" value={saisie}
        aria-invalid={invalide} aria-describedby={situation}
        onChange={e => {
          const champ = e.currentTarget;
          const espacementM = champ.valueAsNumber;
          saisir(champ.value);
          const erreur = !Number.isFinite(espacementM) || espacementM < 0;
          signalerInvalide(erreur);
          if (!erreur) modifier({ espacementM, actif: presentation.actif && espacementM > 0 });
        }} />
    </label>
    <div className="gd-diagramme-actions">
      <button type="button" aria-pressed={presentation.actif}
        disabled={!presentation.actif && (invalide || presentation.espacementM === 0)}
        onClick={() => modifier({ ...presentation, actif: !presentation.actif })}>
        <img src={presentation.actif ? rassembler : ecarter} alt="" width="18" height="18" />
        {presentation.actif ? texte.rassembler : texte.eclater}
      </button>
    </div>
    <p id={situation} role="status">
      {invalide ? texte.saisieInvalide : horsCapacite ? texte.horsCapacite
        : presentation.actif ? texte.ecarte : texte.rassemble}
    </p>
  </fieldset>;
}
