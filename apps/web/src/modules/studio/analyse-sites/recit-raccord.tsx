// Raccord du Récit à l'étude Studio 05 (ASP-L13c, ASP-L15d) : vue courante citable, relecture des situations de zone
// et des mesures enregistrées. Le diagramme publié est relu par l'entrée publique GeoData (D6) dans RecitEtude.
import {
  mesureDuResultat, METHODE_RATIO_SPATIAL, PROJECTION_RATIO_SPATIAL, ResultatEtudeSchema, type CarteRecit, type ReferenceDiagrammeEtude,
  type ResultatEtude, type RevisionEtude, type SelectionContexteStudio05,
} from "@parcours/domain-model";
import { libelleDistance } from "@parcours/geodata-model";
import { apiRequest } from "../../../lib/api";
import type { ZoneGeoData } from "./contexte-terrain";
import { MESSAGES_RATIOS as MR } from "./messages-ratios";
import { remplir, MESSAGES_RECIT as R, type MotifRecit } from "./messages-recit";
import type { RecitEtudeProps, RelectureRecit, VueCouranteRecit } from "./RecitEtude";
import { lireSituation } from "./situation-etude";
import { diagrammeDeLaZone, VUE_DIAGRAMME, zoneRetenue } from "./diagramme-etude-client";

/** Dernière mesure enregistrée dans Analyser (ASP-L15d) : elle devient la vue courante citable. */
export interface MesureRecit {
  resultat: RevisionEtude;
  representation: RevisionEtude;
}

/**
 * La vue courante cite le diagramme publié choisi dans Vues quand la vue est Plan 2D et que la zone retenue est la
 * sienne (GDE-L12b, r2), sinon la dernière mesure enregistrée, sinon la zone d'étude retenue et relisible ; sans aucune, il n'y a rien à ajouter.
 */
export function vueCouranteRecit(selection: SelectionContexteStudio05 | null, indisponible: boolean,
  mode: string, vue: string, mesure: MesureRecit | null = null,
  diagramme: ReferenceDiagrammeEtude | null | undefined = null): VueCouranteRecit {
  const affichage = { mode: mode as CarteRecit["mode"], vue: vue as CarteRecit["vue"] };
  const zone = zoneRetenue(selection, indisponible);
  // Un diagramme hors de la zone retenue n'est pas cité (GDE-L12b-r2).
  if (diagramme && vue === VUE_DIAGRAMME && diagrammeDeLaZone(diagramme, zone)) {
    return {
      etat: "disponible", ...affichage,
      reference: { genre: "diagramme", diagramme },
      libelle: remplir(R.genres.diagramme, diagramme.revision, diagramme.zone.revision),
    };
  }
  if (mesure) {
    return {
      etat: "disponible", ...affichage,
      reference: { genre: "resultat", resultat: mesure.resultat, representation: mesure.representation },
      libelle: remplir(R.genres.resultat, mesure.resultat.revision),
    };
  }
  if (!zone) return { etat: "sans_reference" };
  return {
    etat: "disponible", reference: { genre: "situation", zone }, ...affichage,
    libelle: remplir(R.genres.situation, zone.revision),
  };
}

type Lire = (chemin: string) => Promise<{ zones?: unknown; tronque?: unknown }>;
type Poster = (chemin: string, corps: unknown) => Promise<{ lectures?: unknown }>;
const lireApi: Lire = chemin => apiRequest<{ zones?: unknown; tronque?: unknown }>(chemin, { cache: "no-store" });
const posterApi: Poster = (chemin, corps) => apiRequest<{ lectures?: unknown }>(chemin, {
  method: "POST", body: JSON.stringify(corps), cache: "no-store",
});

/** Lecture rendue par POST /studio05/api/studies/:id/resultats/relecture (ASP-L15c). */
export interface LectureResultatRecue {
  etat?: unknown;
  motif?: unknown;
  resultat?: unknown;
  enregistreLe?: unknown;
  provenance?: { zone?: { id?: unknown; revision?: unknown }; couche?: { id?: unknown; version?: unknown }; sourceId?: unknown };
}

const MOTIFS_MESURE: Record<string, MotifRecit> = {
  absent: "mesure_absente",
  zone_divergente: "zone_divergente",
  empreinte_divergente: "mesure_divergente",
  preuve_alteree: "mesure_divergente",
  indisponible: "indisponible",
};

const texte = (v: unknown) => typeof v === "string" && v ? v : null;
const date = (iso: unknown) => {
  const d = typeof iso === "string" ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("fr-CH", { timeZone: "Europe/Zurich" }) : null;
};

/** Met une lecture de mesure sous la forme du récit ; toute forme inattendue est indisponible. */
export function lectureMesure(lu: LectureResultatRecue | undefined, attendu: RevisionEtude): RelectureRecit {
  if (lu?.etat !== "disponible") {
    return { etat: "indisponible", motif: (typeof lu?.motif === "string" && MOTIFS_MESURE[lu.motif]) || "indisponible" };
  }
  const resultat = ResultatEtudeSchema.safeParse(lu.resultat);
  const mesure = resultat.success ? mesureDuResultat(resultat.data) : null;
  const zone = lu.provenance?.zone, couche = lu.provenance?.couche;
  const zoneId = texte(zone?.id), coucheId = texte(couche?.id), version = texte(couche?.version);
  const zoneRevision = typeof zone?.revision === "number" && Number.isSafeInteger(zone.revision) ? zone.revision : null;
  if (!resultat.success || !mesure || resultat.data.resultat.id !== attendu.id || resultat.data.resultat.revision !== attendu.revision ||
      zoneRevision === null || !zoneId || !coucheId || !version) {
    return { etat: "indisponible", motif: "indisponible" };
  }
  const provenance = { zone: zoneId, zoneRevision, couche: coucheId, version, source: texte(lu.provenance?.sourceId) };
  const le = date(lu.enregistreLe);
  const faits = remplir(R.faitsResultat, attendu.revision, zoneRevision);
  return {
    etat: "disponible",
    apercu: <ValeurMesure mesure={mesure} />,
    apercuLecteur: <ValeursMesure mesure={mesure} resultat={resultat.data} provenance={provenance} />,
    faits: { editeur: faits, lecteur: le ? remplir(R.faitsResultatDate, attendu.revision, zoneRevision, le) : faits },
  };
}

interface ReponseEnregistrement {
  resultat?: { resultat?: Partial<RevisionEtude> };
  representation?: { representation?: Partial<RevisionEtude> };
}
const revisionLue = (r: Partial<RevisionEtude> | undefined): RevisionEtude | null =>
  typeof r?.id === "string" && r.id && typeof r.revision === "string" && r.revision ? { id: r.id, revision: r.revision } : null;

/**
 * Conserve la mesure affichée dans Analyser comme résultat de l'étude enregistrée (ASP-L15b) : le serveur la recalcule.
 * Chaque appel porte un identifiant de requête neuf ; le serveur rend le même résultat pour les mêmes entrées.
 */
export const enregistrerMesureEtude = (mode: string, vue: string, poster: typeof apiRequest = apiRequest) =>
  async (etude: { id: string; revision: number }, entrees: {
    zone: { id: string; revision: number }; couche: { id: string; version: string; empreinte: string };
  }, signal: AbortSignal): Promise<MesureRecit> => {
    const rep = await poster<ReponseEnregistrement>(
      "/studio05/api/studies/" + encodeURIComponent(etude.id) + "/versions/" + etude.revision + "/resultats", {
        method: "POST", cache: "no-store", signal,
        body: JSON.stringify({ requeteId: globalThis.crypto.randomUUID(), ...entrees, vue, ...(mode ? { mode } : {}) }),
      });
    const resultat = revisionLue(rep?.resultat?.resultat), representation = revisionLue(rep?.representation?.representation);
    if (!resultat || !representation) throw new Error(MR.calculImpossible);
    return { resultat, representation };
  };

/** Relit une référence d'étude à l'affichage de sa carte. Une mesure n'est relue que dans son étude enregistrée. */
export const relireRecit = (lire: Lire = lireApi, options: { etude?: string; poster?: Poster } = {}): RecitEtudeProps["relire"] =>
  async reference => {
    if (reference.genre === "resultat") {
      if (!options.etude) return { etat: "indisponible", motif: "mesure_absente" };
      const { lectures } = await (options.poster ?? posterApi)(
        "/studio05/api/studies/" + encodeURIComponent(options.etude) + "/resultats/relecture",
        { cartes: [{ resultat: reference.resultat, representation: reference.representation }] },
      );
      return lectureMesure(Array.isArray(lectures) ? lectures[0] as LectureResultatRecue : undefined, reference.resultat);
    }
    const { zones, tronque } = await lire("/geodata/api/zones");
    const liste = Array.isArray(zones) ? zones as ZoneGeoData[] : [];
    const lu = lireSituation(liste, { id: reference.zone.id, revision: String(reference.zone.revision) });
    if (lu.etat === "prete") return { etat: "disponible", apercu: <PlanSituation plan={lu.plan} nom={lu.nom} /> } satisfies RelectureRecit;
    const autreRevision = liste.some(z => z?.id === reference.zone.id && String(z.revision) !== String(reference.zone.revision));
    if (autreRevision) return { etat: "indisponible", motif: "zone_divergente" };
    return { etat: "indisponible", motif: tronque === true && !liste.some(z => z?.id === reference.zone.id) ? "zone_hors_liste" : "indisponible" };
  };

const nombre = (n: number) => new Intl.NumberFormat(
  typeof document === "undefined" ? "fr" : document.documentElement.lang || "fr", { maximumFractionDigits: 2 }).format(n);
type Mesure = NonNullable<ReturnType<typeof mesureDuResultat>>;

/** Vignette de l'éditeur : valeur principale et jauge de la part du périmètre. */
function ValeurMesure({ mesure }: { mesure: Mesure }) {
  return <div className="as-recit-mesure" data-recit-mesure="">
    <strong translate="no">{nombre(mesure.pourcentage)} %</strong>
    <span>{MR.partPerimetre}</span>
    <span className="as-recit-jauge" aria-hidden="true"><span style={{ width: mesure.pourcentage + "%" }} /></span>
  </div>;
}

/** Valeurs du lecteur : les quatre grandeurs du résultat enregistré, puis son origine. Aucun recalcul. */
function ValeursMesure({ mesure, resultat, provenance }: {
  mesure: Mesure; resultat: ResultatEtude;
  provenance: { zone: string; zoneRevision: number; couche: string; version: string; source: string | null };
}) {
  const m2 = (n: number) => <>{nombre(n)} m<sup>2</sup></>;
  // La projection de calcul est celle de la méthode L05 ; la zone citée garde son repère de stockage.
  const ratio = resultat.methode.id === METHODE_RATIO_SPATIAL.id && resultat.methode.revision === METHODE_RATIO_SPATIAL.revision;
  return <div className="as-recit-valeurs" data-recit-mesure="">
    <dl>
      <dt>{MR.partPerimetre}</dt><dd translate="no">{nombre(mesure.pourcentage)} %</dd>
      <dt>{MR.empriseUnion}</dt><dd translate="no">{m2(mesure.numerateurM2)}</dd>
      <dt>{MR.surfacePerimetre}</dt><dd translate="no">{m2(mesure.denominateurM2)}</dd>
      <dt>{MR.surfaceNonClassee}</dt><dd translate="no">{m2(mesure.nonClasseM2)}</dd>
    </dl>
    <details>
      <summary>{MR.origine}</summary>
      <dl>
        <dt>{MR.definitionRepere}</dt>
        <dd translate="no">{resultat.methode.id} / {resultat.methode.revision}{ratio ? " / " + PROJECTION_RATIO_SPATIAL : ""}</dd>
        <dt>{MR.perimetreRevision}</dt><dd translate="no">{provenance.zone} / {provenance.zoneRevision}</dd>
        <dt>{MR.sourceCoucheVersion}</dt>
        <dd translate="no">{[provenance.source, provenance.couche, provenance.version].filter(Boolean).join(" / ")}</dd>
      </dl>
    </details>
  </div>;
}

function PlanSituation({ plan, nom }: { plan: Extract<ReturnType<typeof lireSituation>, { etat: "prete" }>["plan"]; nom: string }) {
  return <svg role="img" aria-label={nom} viewBox="0 0 220 246" width="220" data-recit-situation={plan.definition.zoneId}>
    <g fillRule="evenodd" fill="currentColor" fillOpacity=".18" stroke="currentColor">
      {plan.chemins.map((d, i) => <path key={i} d={d} />)}
    </g>
    <path d="M10 225v5h50v-5" fill="none" stroke="currentColor" />
    <text x="68" y="232" fontSize="12" fill="currentColor">{libelleDistance(plan.barreMetres)}</text>
  </svg>;
}
