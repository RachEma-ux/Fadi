/** Crédits du relief qu'un fichier STL ne peut pas porter : montrés tels quels, à reproduire avec le modèle. */
import { t } from "../messages";

export function CreditsHorsFichier({ credits }: { credits: readonly string[] }) {
  return (
    <div className="planche-echange-avertissement" role="note" data-planche-credits-hors-fichier>
      <p>{t("planche.credits.hors-fichier")}</p>
      <ul>{credits.map((c) => <li key={c} translate="no">{c}</li>)}</ul>
    </div>
  );
}
