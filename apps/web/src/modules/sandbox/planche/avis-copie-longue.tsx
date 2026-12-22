import { COPIE_HEURES_MAX } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { dateHeure } from "./date-heure";
import type { LienConsultation } from "./consultations-client";

/** Le lien permet-il une copie hors réseau plus longue que le plafond d'aujourd'hui (lien créé avant lui) ? */
export const copieAuDela = (l: Pick<LienConsultation, "creeLe" | "copieJusqua">): boolean =>
  !!l.copieJusqua && Date.parse(l.copieJusqua) - Date.parse(l.creeLe) > COPIE_HEURES_MAX * 3600000;

/** Dit au propriétaire qu'un ancien lien garde l'échéance de sa copie, et comment l'arrêter. */
export function AvisCopieLongue({ lien }: { lien: LienConsultation }) {
  if (!lien.copieJusqua || !copieAuDela(lien)) return null;
  return <p className="inspecteur-aide" data-planche-copie-longue>
    {t("planche.consultation.copieLongue", { date: dateHeure(lien.copieJusqua), jours: String(COPIE_HEURES_MAX / 24) })}
  </p>;
}
