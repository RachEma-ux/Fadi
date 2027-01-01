import { LIBELLES_ETATS_DISPONIBILITE, type EtatDisponibilite } from "@parcours/geodata-model";
import { IconeTabler } from "../IconeTabler";
import "./qualification.css";

interface Props {
  etat: EtatDisponibilite | "hors-territoire";
  libelle?: string;
}

/** Motif et couleur d'un état ; « inconnu » porte un point d'interrogation, jamais une case vide. */
export function Pastille({ etat }: { etat: Props["etat"] }) {
  return <span aria-hidden="true" className="gd-dispo-pastille" data-etat={etat}>{etat === "aucun" && <IconeTabler nom="question-mark" />}</span>;
}

export function PastilleEtat({ etat, libelle }: Props) {
  return <span className="gd-qualification-etat">
    <Pastille etat={etat} />
    <span>{libelle ?? LIBELLES_ETATS_DISPONIBILITE[etat]}</span>
  </span>;
}
