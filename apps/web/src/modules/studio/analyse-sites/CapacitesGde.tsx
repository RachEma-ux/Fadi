import { useState } from "react";
import registre from "./registre-gde.json";

import { ContourEtude } from "./ContourEtude";

export function CapacitesGde({ vue }: { vue: string }) {
  const [ouvert, ouvrir] = useState(false);
  const [indice, choisir] = useState(0);
  const fiche = registre[indice]!;
  return <details onToggle={e => ouvrir(e.currentTarget.open)}>
    <summary>Capacités GDE · {registre.length} familles</summary>
    <label>Famille GDE<select value={indice} onChange={e => choisir(Number(e.target.value))}>
      {registre.map((f, i) => <option key={f.famille} value={i}>{f.famille}</option>)}
    </select></label>
    {ouvert && fiche.famille === "Territoire — situation" && <ContourEtude vue={vue} />}
    <dl>{Object.entries({
      "Qualification documentaire": fiche.qualification, "Producteur ou limite": fiche.producteur,
      "Prérequis": fiche.prerequis, "Rendu 2D": fiche.vue2D, "Rendu 3D": fiche.vue3D,
      Export: "Vérification des droits de la source requise.",
    }).map(([titre, valeur]) => <div key={titre}><dt>{titre}</dt><dd>{valeur}</dd></div>)}</dl>
    <a href={fiche.preuve}>Qualification du gabarit</a>
  </details>;
}
