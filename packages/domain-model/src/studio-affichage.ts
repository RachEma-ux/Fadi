import { RepresentationEtudeSchema, type RepresentationEtude } from "./studio-etude.js";

/** Réviser l'affichage d'un résultat figé sans accès au service de calcul. */
export function reviserAffichageEtude(
  actuelle: RepresentationEtude,
  nouvelleRevision: string,
  affichage: Pick<RepresentationEtude, "vue" | "mode" | "camera" | "style" | "legendes">,
): RepresentationEtude {
  if (nouvelleRevision === actuelle.representation.revision) {
    throw new Error("La représentation exige une nouvelle révision.");
  }
  return RepresentationEtudeSchema.parse({
    ...actuelle, mode: affichage.mode ?? actuelle.mode, vue: affichage.vue, camera: affichage.camera, style: affichage.style,
    legendes: affichage.legendes,
    representation: { id: actuelle.representation.id, revision: nouvelleRevision },
  });
}
