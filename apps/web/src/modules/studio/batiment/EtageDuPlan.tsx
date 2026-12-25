/**
 * Étage montré par le plan, choisi sous le plan lui-même, dans toutes les cartes qui en ont un : une liste à toucher,
 * sans outil à chercher. Le choix ne touche que l'affichage du plan ; la vue 3D garde tous les étages. Rien n'est
 * montré quand l'étude n'a pas au moins deux niveaux.
 */
import type { StudioDocument } from "@parcours/atelier-model";
import { Icon } from "../../../components/Icon";
import type { ChoixVueNiveau } from "./batiment-ui";
import "./etage-du-plan.css";

export interface PropsEtageDuPlan {
  niveaux: NonNullable<StudioDocument["niveaux"]>;
  choix: ChoixVueNiveau;
  /** Le plan superpose les locaux de plusieurs étages : il n'écrit pas leurs noms, et le dit. */
  nomsCaches: boolean;
  surChoix: (v: ChoixVueNiveau) => void;
}

export function EtageDuPlan({ niveaux, choix, nomsCaches, surChoix }: PropsEtageDuPlan) {
  if (niveaux.length < 2) return null;
  // Du plus haut au plus bas, comme un immeuble.
  const etages = [...niveaux].sort((a, b) => b.cote - a.cote);
  return <><label className="studio-etage-plan"><Icon name="studio-level" size={18} /><span>Étage du plan</span>
    <select value={choix ?? ""} onChange={(e) => surChoix(e.target.value || null)} data-studio-etage-plan>
      <option value="">Tous les étages</option>
      {etages.map((n) => <option key={n.id} value={n.id} translate="no">{n.nom}</option>)}
    </select>
  </label>
    {nomsCaches && <p className="studio-info" role="status" data-studio-noms-caches>Choisissez un étage pour lire les noms des locaux.</p>}
  </>;
}
