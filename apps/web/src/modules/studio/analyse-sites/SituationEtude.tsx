import { useEffect, useState } from "react";
import type { SelectionContexteStudio05 } from "@parcours/domain-model";
import { libelleDistance } from "@parcours/geodata-model";
import { apiRequest } from "../../../lib/api";
import type { ZoneGeoData } from "./contexte-terrain";
import { MESSAGES_GDE as G, MESSAGES_PERSISTANCE as P } from "./messages";
import { MESSAGES_TERRAIN as T } from "./messages-terrain";
import { versionDe } from "./NomsContexte";
import { ReferencesTechniques } from "./ReferencesTechniques";
import { MOTIFS_VUE } from "./messages-ombres";
import { AXONOMETRIE_CONTOUR, motifVueContour, type VueEtude } from "./vues-resultat";
import { disponibiliteGde, estSituationGde, registreGde, type MotifIndisponibiliteGde } from "./registre-gde";
import { lireSituation } from "./situation-etude";

interface SituationEtudeProps {
  selection: SelectionContexteStudio05 | null;
  contexteIndisponible: boolean;
  vue: string;
}

const situationGde = registreGde.find(estSituationGde)!;
const messagesMotifs: Record<MotifIndisponibiliteGde, string> = {
  "gabarit-non-atteste": G.gabaritNonAtteste,
  "vue-non-prise-en-charge": G.vueIndisponible,
  "zone-non-retenue": G.zoneAucune,
  "plan-indisponible": G.planIndisponible,
  "revision-zone-differente": P.referenceIndisponible,
};

type LectureSituation = {
  id: string;
  revision: string;
  essai: number;
  resultat: ReturnType<typeof lireSituation>;
  /** GeoData n'a rendu que les zones les plus récentes (G7-023). */
  limitee: boolean;
};

export function SituationEtude({ selection, contexteIndisponible, vue }: SituationEtudeProps) {
  const reference = contexteIndisponible ? undefined : selection?.zones.find(lien => lien.role === "zone-etude")?.zone;
  const id = reference?.id;
  const revision = reference?.revision;
  const [lecture, definirLecture] = useState<LectureSituation | null>(null);
  const [essai, definirEssai] = useState(0);

  useEffect(() => {
    definirLecture(null);
    if (id === undefined || revision === undefined) return;
    const controleur = new AbortController();
    void apiRequest<{ zones: ZoneGeoData[]; tronque?: boolean }>("/geodata/api/zones", { cache: "no-store", signal: controleur.signal })
      .then(reponse => {
        const zones = Array.isArray(reponse.zones) ? reponse.zones : [];
        return { resultat: lireSituation(zones, { id, revision }),
          limitee: reponse.tronque === true && !zones.some(zone => zone?.id === id) };
      })
      .catch(() => ({ resultat: { etat: "reference-indisponible" as const }, limitee: false }))
      .then(lu => {
        if (!controleur.signal.aborted) definirLecture({ id, revision, essai, ...lu });
      });
    return () => controleur.abort();
  }, [id, revision, essai]);

  const resultat = lecture && lecture.id === id && lecture.revision === revision && lecture.essai === essai
    ? lecture.resultat : null;
  const capacite = disponibiliteGde(situationGde, {
    vue,
    zone: reference ?? null,
    plan: resultat?.etat === "prete" ? resultat.plan : null,
  });

  const motifVue = motifVueContour(vue as VueEtude);
  let motif = motifVue ? MOTIFS_VUE[motifVue] : capacite.etat === "indisponible" ? messagesMotifs[capacite.motif] : null;
  if (!motifVue && (contexteIndisponible || resultat?.etat === "reference-indisponible")) {
    motif = P.referenceIndisponible;
  } else if (!motifVue && reference && !resultat) {
    motif = T.chargement;
  }

  return (
    <section aria-label={G.situation}>
      <h2>{G.situation}</h2>
      {motif && <p role="status">{motif}</p>}
      {resultat?.etat === "reference-indisponible" && !motifVue && (
        <button type="button" onClick={() => definirEssai(v => v + 1)}>{P.reessayer}</button>
      )}
      {resultat?.etat === "prete" && capacite.etat === "disponible" && (
        <figure className="as-situation-plan">
          <svg role="img" aria-label={resultat.nom} viewBox="0 0 220 246" width="220">
            <g data-zone={capacite.plan.definition.zoneId} data-revision={capacite.plan.definition.revision}
              fillRule="evenodd" fill="currentColor" fillOpacity=".18" stroke="currentColor"
              {...(vue === G.plan2d ? {} : { transform: AXONOMETRIE_CONTOUR })}>
              {capacite.plan.chemins.map((d, i) => <path key={i} d={d} />)}
            </g>
            {/* Vue de biais, la longueur d'un mètre dépend de sa direction : pas de barre d'échelle. */}
            {vue === G.plan2d && <>
              <path d="M10 225v5h50v-5" fill="none" stroke="currentColor" />
              <text x="68" y="232" fontSize="12" fill="currentColor">{libelleDistance(capacite.plan.barreMetres)}</text>
            </>}
          </svg>
          <figcaption>
            <span>{G.contour}</span>
            {vue === G.plan2d && <p>{G.echelleIndicative}</p>}
            <p><span translate="no">{resultat.nom}</span>, <span>{versionDe(capacite.plan.definition.revision)}</span></p>
            <ReferencesTechniques titre={T.referencesTechniques} libelle={T.referencesTechniques}
              lignes={[{ cle: "zone", texte: `${capacite.plan.definition.zoneId} / ${capacite.plan.definition.revision}` }]} />
            <p>{resultat.avertissement}</p>
            <p>{G.legendeNonQualifiee}</p>
            <button type="button" onClick={() => definirEssai(v => v + 1)}>{T.actualiser}</button>
          </figcaption>
        </figure>
      )}
      <details>
        <summary>{G.capacites}</summary>
        <p>{G.statutDocumentaire}</p>
        <p>{G.exportIndisponible}</p>
        <ul className="as-capacites-gde">
          {registreGde.map(fiche => (
            <li key={fiche.repereAudit}>
              <strong><span>{fiche.domaine}</span>{" / "}<span>{fiche.famille}</span></strong>
              {" ("}<abbr title={G.qualification}>{fiche.qualification.split(" — ")[0]}</abbr>{")"}
              <p>{estSituationGde(fiche) ? motif ?? G.plan2dDisponible : G.gabaritNonAtteste}</p>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
