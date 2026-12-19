import { useEffect, useState } from "react";
import { api, type FiltresSourceEnvoyes, type ReponseRegroupements, type SelectionSourceRecue } from "../../client";
import { assemblerInstantaneSource, type InstantaneSource, type LectureAxesSource } from "./instantane-source";

type Lecture<T> = { cle: string; valeur: T } | { cle: string; erreur: true };
type LectureEnCours = InstantaneSource | { etat: "chargement"; axes?: LectureAxesSource } | { etat: "erreur" };

/** La clé exclut la recherche et les niveaux de preuve, qui ne changent que les lignes affichées. */
export function useInstantaneSource(filtres: FiltresSourceEnvoyes, reessai: number): LectureEnCours {
  const [axes, setAxes] = useState<Lecture<LectureAxesSource> | null>(null);
  const [selection, setSelection] = useState<Lecture<ReponseRegroupements<SelectionSourceRecue>> | null>(null);
  const cleAxes = String(reessai);
  const cleFiltres = JSON.stringify(filtres);
  const cleSelection = cleAxes + ":" + cleFiltres;

  useEffect(() => {
    const requete = new AbortController();
    const signal = requete.signal;
    void Promise.all([api.naturesSource(signal), api.metierSource(signal), api.referentielsSource(signal)])
      .then(([natures, metier, referentiels]) => {
        if (!signal.aborted) setAxes({ cle: cleAxes, valeur: { natures, metier, referentiels } });
      }, () => {
        if (!signal.aborted) setAxes({ cle: cleAxes, erreur: true });
      });
    return () => requete.abort();
  }, [cleAxes]);

  useEffect(() => {
    const requete = new AbortController();
    const signal = requete.signal;
    void api.selectionSource(JSON.parse(cleFiltres) as FiltresSourceEnvoyes, signal).then((valeur) => {
      if (!signal.aborted) setSelection({ cle: cleSelection, valeur });
    }, () => {
      if (!signal.aborted) setSelection({ cle: cleSelection, erreur: true });
    });
    return () => requete.abort();
  }, [cleSelection, cleFiltres]);

  if (axes?.cle !== cleAxes) return { etat: "chargement" };
  if ("erreur" in axes) return { etat: "erreur" };
  if (selection?.cle !== cleSelection) return { etat: "chargement", axes: axes.valeur };
  if ("erreur" in selection) return { etat: "erreur" };
  return assemblerInstantaneSource(axes.valeur, selection.valeur);
}
