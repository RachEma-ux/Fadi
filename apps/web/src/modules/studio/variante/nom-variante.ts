/**
 * Nom d'une variante à l'écran. « Variante initiale » est le nom que l'application donne à la première variante d'une
 * étude : il se lit en anglais sur un écran anglais. Tout autre nom, et ce même nom porté par une autre variante, a été
 * saisi par une personne : il reste tel quel. Le nom enregistré ne change jamais.
 */
import { useQuery } from "@tanstack/react-query";
import { api } from "../../../lib/api";
import { LANGUE, traduireAffichage, type Langue } from "../../../lib/i18n";
import { refused } from "./etat-variante";

export const NOM_VARIANTE_INITIALE = "Variante initiale";

export function nomVariante(v: { id: string; name: string }, initialVariantId: string | null | undefined, langue: Langue = LANGUE): string {
  return v.id === initialVariantId && v.name === NOM_VARIANTE_INITIALE ? traduireAffichage(v.name, langue) : v.name;
}

/** Nomme les variantes d'une étude ; l'étude est celle que l'espace a déjà lue (même clé de cache). */
export function useNomVariante(projectId: string, studyId: string): (id: string, nom: string) => string {
  const etude = useQuery({ queryKey: ["studio-study", projectId, studyId, { archives: true }], queryFn: () => api.studioStudy(projectId, studyId, true), staleTime: 30_000, retry: (n, e) => !refused(e) && n < 1, enabled: !!projectId && !!studyId && LANGUE === "en" });
  const initiale = etude.data?.study.initialVariantId;
  return (id, name) => nomVariante({ id, name }, initiale);
}
