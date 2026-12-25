/** Crédits du relief qu'un fichier STL ne peut pas porter : montrés tels quels, à reproduire avec le modèle. */
import { CREDIT_A_DEMANDER } from "@parcours/sandbox-planche-model";
import { t } from "../messages";

/** Un crédit s'écrit tel quel ; seule la phrase neutre d'un invité suit la langue de l'interface. */
export const creditAffiche = (c: string): string => (c === CREDIT_A_DEMANDER ? t("planche.credits.a-demander") : c);

export function CreditsHorsFichier({ credits }: { credits: readonly string[] }) {
  return (
    <div className="planche-echange-avertissement" role="note" data-planche-credits-hors-fichier>
      <p>{t("planche.credits.hors-fichier")}</p>
      <ul>{credits.map((c) => <li key={c} translate="no">{creditAffiche(c)}</li>)}</ul>
    </div>
  );
}
