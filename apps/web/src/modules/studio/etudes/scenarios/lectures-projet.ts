import { useEffect, useRef, useState } from "react";
import { apiRequest, type ProgrammeView, type SiteProjetResume } from "../../../../lib/api";
import { lireLimiteProjet, type LimiteProjet } from "./limite-projet";
import { provenanceProgramme, type ProvenanceProgramme } from "./comparaison-scenarios";

export type LectureProjet<T> =
  | { readonly type: "chargement" | "indisponible" }
  | { readonly type: "lu"; readonly valeur: T };

export type ResumeSite = Pick<SiteProjetResume, "nom" | "revision">;

const enLecture: { programme: LectureProjet<ProvenanceProgramme>; site: LectureProjet<ResumeSite | null>; limite: LectureProjet<LimiteProjet> } = {
  programme: { type: "chargement" },
  site: { type: "chargement" },
  limite: { type: "chargement" },
};

/** Le parent remonte cette lecture à chaque changement du couple compte/projet. */
export function useLecturesAnalyseProjet(projectId: string, retirerComparaison: () => void) {
  const [lectures, definirLectures] = useState(enLecture);
  const recharger = useRef<(() => void) | null>(null);

  useEffect(() => {
    let enCours: AbortController | undefined;
    const chemin = "/projects/" + encodeURIComponent(projectId);

    function rendreIndisponible() {
      enCours?.abort();
      retirerComparaison();
      definirLectures({ programme: { type: "indisponible" }, site: { type: "indisponible" }, limite: { type: "indisponible" } });
    }

    function charger() {
      if (!navigator.onLine) {
        rendreIndisponible();
        return;
      }
      enCours?.abort();
      const tentative = new AbortController();
      enCours = tentative;
      retirerComparaison();
      definirLectures(enLecture);
      const options: RequestInit = { cache: "no-store", signal: tentative.signal };

      function recevoir<K extends keyof typeof enLecture>(cle: K, lecture: (typeof enLecture)[K]) {
        if (tentative.signal.aborted) return;
        if (lecture.type === "indisponible") retirerComparaison();
        definirLectures(actuelles => ({ ...actuelles, [cle]: lecture }));
      }

      void apiRequest<ProgrammeView>(chemin + "/programme", options)
        .then(provenanceProgramme)
        .then(valeur => recevoir("programme", { type: "lu", valeur }))
        .catch(() => recevoir("programme", { type: "indisponible" }));

      void apiRequest<{ site: SiteProjetResume | null }>(chemin + "/steps/1/site/site-projet", options)
        .then(({ site }) => recevoir("site", {
          type: "lu", valeur: site && { nom: site.nom, revision: site.revision },
        }))
        .catch(() => recevoir("site", { type: "indisponible" }));

      void apiRequest<unknown>(chemin + "/limite-emprise", options)
        .then(lireLimiteProjet)
        .then(valeur => recevoir("limite", { type: "lu", valeur }))
        .catch(() => recevoir("limite", { type: "indisponible" }));
    }

    function quandVisible() {
      if (document.visibilityState === "visible") charger();
    }

    recharger.current = charger;
    charger();
    document.addEventListener("visibilitychange", quandVisible);
    window.addEventListener("online", charger);
    window.addEventListener("offline", rendreIndisponible);

    return () => {
      enCours?.abort();
      recharger.current = null;
      document.removeEventListener("visibilitychange", quandVisible);
      window.removeEventListener("online", charger);
      window.removeEventListener("offline", rendreIndisponible);
    };
  }, [projectId, retirerComparaison]);

  return { ...lectures, relire: () => recharger.current?.() };
}
