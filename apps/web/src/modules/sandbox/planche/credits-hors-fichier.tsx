/** Crédits du relief qu'un fichier STL ne peut pas porter : montrés tels quels, à reproduire avec le modèle. */
import { CREDIT_A_DEMANDER, remplacerPhraseNeutre, type Modele } from "@parcours/sandbox-planche-model";
import { t } from "../messages";

/** Un crédit s'écrit tel quel ; seule la phrase neutre d'un invité suit la langue de l'interface. */
export const creditAffiche = (c: string): string => (c === CREDIT_A_DEMANDER ? t("planche.credits.a-demander") : c);

/** Dessin à écrire dans un fichier : la phrase neutre d'un invité y suit la langue de l'interface, les crédits restent tels quels. */
export const pourFichier = (m: Modele): Modele => remplacerPhraseNeutre(m, [t("planche.credits.a-demander")]);

/** Crédits du relief qu'un import n'a pas repris ; `null` : aucun. */
export const noteCreditsNonRepris = (n: number | undefined): string | null =>
  n ? t(n === 1 ? "planche.credits.non-repris.un" : "planche.credits.non-repris", { n: String(n) }) : null;

export function CreditsHorsFichier({ credits }: { credits: readonly string[] }) {
  return (
    <div className="planche-echange-avertissement" role="note" data-planche-credits-hors-fichier>
      <p>{t("planche.credits.hors-fichier")}</p>
      <ul>{credits.map((c) => <li key={c} translate="no">{creditAffiche(c)}</li>)}</ul>
    </div>
  );
}
