import type { LimitePrecedente, LimiteProjet, LimiteRetenue } from "./limite-projet";
import { translateNomSaisi } from "../../../../lib/i18n/nom-saisi";
import type { LectureProjet } from "./lectures-projet";
import { DEUX_POINTS, MESSAGES_SCENARIOS as M } from "./messages";

/** D'où vient la limite retenue : document et page, puis l'étude et la publication qui la portent. */
export function SourceDeLimite({ limite }: { limite: LimiteRetenue }) {
  return (
    <small>
      <span>{M.source}</span>{DEUX_POINTS}<span translate={translateNomSaisi(limite.document)}>{limite.document}</span><span translate="no">, {limite.reference}</span><br />
      <span>{M.etude}</span>{DEUX_POINTS}<span translate="no">{limite.etude}</span>{" / "}
      <span>{M.publication}</span>{" "}<span translate="no">{limite.publication}</span>
    </small>
  );
}

/** Limite que la dernière avait remplacée : nommée pour qu'on puisse la faire approuver de nouveau. */
export function PrecedenteDeLimite({ limite }: { limite: LimitePrecedente }) {
  return (
    <small data-studio-limite-precedente>
      <span>{M.limitePrecedente}</span>{DEUX_POINTS}<span translate="no">{limite.etude}</span>{" / "}
      <span>{M.publication}</span>{" "}<span translate="no">{limite.publication}</span>
      {limite.reprenable && <><br /><span>{M.limiteReprenable}</span></>}
    </small>
  );
}

/** Pourquoi aucune limite n'est retenue : la même phrase dans « Site du projet » et dans la comparaison. */
export function MotifDeLimite({ lecture }: { lecture: LectureProjet<LimiteProjet> }) {
  if (lecture.type !== "lu") return <span>{lecture.type === "chargement" ? M.limiteChargement : M.limiteMotifs.indisponible}</span>;
  return lecture.valeur.etat === "attestee" ? null : <span>{M.limiteMotifs[lecture.valeur.etat]}</span>;
}
