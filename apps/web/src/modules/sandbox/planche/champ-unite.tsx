/**
 * Champ de saisie dont l'unité est écrite dans le champ, à droite. Elle s'efface quand la personne tape la sienne
 * (« 3500 mm ») : deux unités ne se lisent jamais côte à côte. `planche-champs`, sur un parent, donne aux listes et aux
 * champs la même présentation.
 */
import type { InputHTMLAttributes } from "react";

export function ChampUnite({ unite, value, ...reste }: Omit<InputHTMLAttributes<HTMLInputElement>, "value"> & { readonly unite: string; readonly value: string }) {
  return (
    <span className="planche-champ-unite">
      <input {...reste} value={value} />
      {!/\p{L}/u.test(value) && <span aria-hidden="true" translate="no">{unite}</span>}
    </span>
  );
}
