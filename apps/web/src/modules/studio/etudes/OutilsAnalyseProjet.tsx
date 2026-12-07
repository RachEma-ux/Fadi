import { useRef } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { api, type SiteProjetResume } from "../../../lib/api";
import { relancerSaufRefus } from "../contexte/facade-contexte";
import { AnalyseEconomique } from "./AnalyseEconomique";
import { AnalyseSiteProjet, type EtatEtudes, type EtatSiteAnalyse } from "./AnalyseSiteProjet";
import { ComparaisonScenarios } from "./ComparaisonScenarios";
import { ProgrammeAnalyse, type EtatProgrammeAnalyse } from "./ProgrammeAnalyse";
import { provenanceProgramme, type CritereSite } from "./comparaison-scenarios";

/** Ne jamais transposer une superficie native, une cible du programme ou un exemple en limite d'emprise. */
const CRITERE_SITE: CritereSite | null = null;

const lectureConfirmee = {
  staleTime: 0, gcTime: 0, refetchOnMount: "always", refetchOnWindowFocus: "always",
  refetchOnReconnect: "always", retry: relancerSaufRefus,
} as const;

/** Le refus et la relecture priment toujours sur une réponse précédemment observée. */
function etatLecture<T>(lecture: UseQueryResult<T, unknown>): { type: "indisponible" } | { type: "chargement" } | { type: "lu"; valeur: T } {
  if (lecture.isError || lecture.isPaused) return { type: "indisponible" };
  if (lecture.isFetching || lecture.data === undefined) return { type: "chargement" };
  return { type: "lu", valeur: lecture.data };
}

function lireResumeSite(projectId: string): Promise<Pick<SiteProjetResume, "nom" | "revision"> | null> {
  // Résumé natif rattaché au couple compte/projet. Il ne porte aucun critère d'emprise qualifié.
  return api.getSiteProjet(projectId).then(({ site }) => site ? { nom: site.nom, revision: site.revision } : null);
}

/** Réservé à la route projet, après autorisation par la façade Studio ; aucune lecture sur la Console globale. */
export function OutilsAnalyseProjet({ projectId, compteId, etudes }: { projectId: string; compteId: string; etudes: EtatEtudes }) {
  const lectureProgramme = etatLecture(useQuery({
    ...lectureConfirmee, queryKey: ["studio-analyse-programme", compteId, projectId],
    queryFn: () => api.getProgramme(projectId).then(provenanceProgramme),
  }));
  const lectureSite = etatLecture(useQuery({
    ...lectureConfirmee, queryKey: ["studio-analyse-site", compteId, projectId],
    queryFn: () => lireResumeSite(projectId),
  }));
  const programme: EtatProgrammeAnalyse = lectureProgramme.type === "lu" ? { type: "lu", provenance: lectureProgramme.valeur } : lectureProgramme;
  const etatSite: EtatSiteAnalyse = lectureSite.type === "lu" ? { type: "lu", resume: lectureSite.valeur } : lectureSite;
  const site = useRef<HTMLDetailsElement>(null);
  const economique = useRef<HTMLDetailsElement>(null);
  const atteindre = (details: HTMLDetailsElement | null, cible: string) => {
    if (!details) return;
    details.open = true;
    details.querySelector<HTMLElement>(cible)?.focus();
  };
  return <section aria-label="Outils d’analyse" data-studio-outils-analyse>
    <h2>Outils d’analyse</h2>
    <AnalyseSiteProjet etat={etudes} site={etatSite} detailsRef={site}>
      <ProgrammeAnalyse etat={programme} vers={() => atteindre(economique.current, "[data-studio-analyse-economique-titre]")}
        libelle="Voir dans Analyse économique" />
    </AnalyseSiteProjet>
    <AnalyseEconomique etat={etudes} detailsRef={economique}>
      <ProgrammeAnalyse etat={programme} vers={() => atteindre(site.current, "[data-studio-contraintes-site-titre]")}
        libelle="Voir les contraintes du site" />
      <ComparaisonScenarios critere={CRITERE_SITE} />
    </AnalyseEconomique>
  </section>;
}
