import { LIBELLES_ETATS_DISPONIBILITE, type EtatDisponibilite } from "@parcours/geodata-model";
import "./qualification.css";

interface Props {
  etat: EtatDisponibilite | "hors-territoire";
  libelle?: string;
}

export function PastilleEtat({ etat, libelle }: Props) {
  return <span className="gd-qualification-etat">
    <span aria-hidden="true" className="gd-dispo-pastille" data-etat={etat} />
    <span>{libelle ?? LIBELLES_ETATS_DISPONIBILITE[etat]}</span>
  </span>;
}
