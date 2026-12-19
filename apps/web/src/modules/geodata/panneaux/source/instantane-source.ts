import type {
  MetierRegroupe, NatureRegroupee, ReferentielLogiqueRegroupe, ReponseRegroupements, RevisionRegroupements, SelectionSourceRecue,
} from "../../client";

export type LectureAxesSource = {
  natures: ReponseRegroupements<{ natures: NatureRegroupee[] }>;
  metier: ReponseRegroupements<MetierRegroupe>;
  referentiels: ReponseRegroupements<{ referentiels: ReferentielLogiqueRegroupe[] }>;
};

export type InstantaneSource =
  | { etat: "non-charge" }
  | { etat: "revisions-divergentes" }
  | { etat: "pret"; generation: RevisionRegroupements; axes: LectureAxesSource; selection: SelectionSourceRecue };

export function memeGenerationSource(a: RevisionRegroupements, b: RevisionRegroupements): boolean {
  return a.revision === b.revision && a.registreRevision === b.registreRevision;
}

/** Les quatre lectures sont atomiques côté affichage. Une matrice retirée reste un état métier, pas une absence du registre. */
export function assemblerInstantaneSource(axes: LectureAxesSource, reponse: ReponseRegroupements<SelectionSourceRecue>): InstantaneSource {
  if (!reponse.regroupements) return { etat: "non-charge" };
  const generation = reponse.regroupements;
  const facettes = [axes.natures, axes.metier, axes.referentiels];
  if (facettes.some(({ regroupements }) => !regroupements)) return { etat: "non-charge" };
  if (facettes.some(({ regroupements }) => regroupements && !memeGenerationSource(generation, regroupements))) {
    return { etat: "revisions-divergentes" };
  }
  if (axes.metier.regroupements && axes.metier.statut !== reponse.metier.statut) return { etat: "revisions-divergentes" };
  return { etat: "pret", generation, axes, selection: reponse };
}
