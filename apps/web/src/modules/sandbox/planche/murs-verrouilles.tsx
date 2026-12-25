import { type Modele, verrouMur } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { IconeSandbox } from "../pictogrammes/Pictogramme";

/** Au-delà, l'avis compte les autres murs au lieu de les énumérer. */
const MURS_NOMMES = 3;

const nomDuMur = (m: Modele, id: string): string => {
  const w = m.annotations?.murs?.[id];
  return (w && m.racine.occurrences[w.occurrence]?.nom?.trim()) || `${t("planche.elevations.mur")} ${id}`;
};

/** X-211 : quel mur verrouillé est resté tel quel, et pourquoi (lui-même ou sa balise) ; `null` s'il n'est pas verrouillé. */
export function motifMurVerrouille(m: Modele, id: string | undefined): string | null {
  const w = id === undefined ? undefined : m.annotations?.murs?.[id];
  const v = w ? verrouMur(m, w) : null;
  if (!w || !v) return null;
  const mur = nomDuMur(m, w.id);
  if (v.objet && v.balise !== null) return t("planche.mur.verrouille.deux", { mur, balise: v.balise });
  return v.balise === null ? t("planche.mur.verrouille.objet", { mur }) : t("planche.mur.verrouille.balise", { mur, balise: v.balise });
}

/** Une phrase par mur laissé tel quel, puis le nombre des autres. */
export function motifsMursVerrouilles(m: Modele, ids: readonly string[]): string[] {
  const phrases = ids.flatMap((id) => motifMurVerrouille(m, id) ?? []);
  const reste = phrases.length - MURS_NOMMES;
  if (reste <= 0) return phrases;
  return [...phrases.slice(0, MURS_NOMMES), reste === 1 ? t("planche.mur.verrouille.autre") : t("planche.mur.verrouille.autres", { nombre: String(reste) })];
}

export function AvisMursVerrouilles({ phrases, onFermer }: { readonly phrases: readonly string[]; readonly onFermer: () => void }) {
  if (!phrases.length) return null;
  return (
    <div className="planche-fil planche-assemblage-avis" role="status" data-planche-murs-verrouilles>
      <span>{phrases.join(" ")}</span>
      <button type="button" className="planche-fil-commande" title={t("planche.assemblageBois.avis.fermer")} aria-label={t("planche.assemblageBois.avis.fermer")} onClick={onFermer}><IconeSandbox nom="fermer" /></button>
    </div>
  );
}
