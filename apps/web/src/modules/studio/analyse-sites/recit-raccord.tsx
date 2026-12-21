// Raccord du Récit à l'étude Studio 05 (ASP-L13c) : vue courante citable, relecture des situations de zone.
// Le diagramme publié est relu par l'entrée publique GeoData (D6) dans RecitEtude ; aucun résultat versionné
// n'existe encore dans Studio 05, une carte « résultat » est donc présentée comme indisponible.
import type { CarteRecit, SelectionContexteStudio05 } from "@parcours/domain-model";
import { libelleDistance } from "@parcours/geodata-model";
import { apiRequest } from "../../../lib/api";
import type { ZoneGeoData } from "./contexte-terrain";
import { remplir, MESSAGES_RECIT as R } from "./messages-recit";
import type { RecitEtudeProps, RelectureRecit, VueCouranteRecit } from "./RecitEtude";
import { lireSituation } from "./situation-etude";

const numero = (v: string) => /^[1-9][0-9]{0,8}$/.test(v) ? Number(v) : null;

/** La vue courante est citable quand une zone d'étude est retenue et relisible ; sinon rien à ajouter. */
export function vueCouranteRecit(selection: SelectionContexteStudio05 | null, indisponible: boolean,
  mode: string, vue: string): VueCouranteRecit {
  const zone = indisponible ? undefined : selection?.zones.find(lien => lien.role === "zone-etude")?.zone;
  const revision = zone && numero(zone.revision);
  if (!zone || !revision) return { etat: "sans_reference" };
  return {
    etat: "disponible", reference: { genre: "situation", zone: { id: zone.id, revision } },
    mode: mode as CarteRecit["mode"], vue: vue as CarteRecit["vue"],
    titre: R.titreSituation, libelle: remplir(R.genres.situation, revision),
  };
}

type Lire = (chemin: string) => Promise<{ zones?: unknown }>;
const lireApi: Lire = chemin => apiRequest<{ zones?: unknown }>(chemin, { cache: "no-store" });

/** Relit une référence d'étude à l'affichage de sa carte, par la même lecture que la Situation (L04a). */
export const relireRecit = (lire: Lire = lireApi): RecitEtudeProps["relire"] => async reference => {
  if (reference.genre !== "situation") return { etat: "indisponible", motif: "indisponible" };
  const { zones } = await lire("/geodata/api/zones");
  const liste = Array.isArray(zones) ? zones as ZoneGeoData[] : [];
  const lu = lireSituation(liste, { id: reference.zone.id, revision: String(reference.zone.revision) });
  if (lu.etat === "prete") return { etat: "disponible", apercu: <PlanSituation plan={lu.plan} nom={lu.nom} /> } satisfies RelectureRecit;
  const autreRevision = liste.some(z => z?.id === reference.zone.id && String(z.revision) !== String(reference.zone.revision));
  return { etat: "indisponible", motif: autreRevision ? "zone_divergente" : "indisponible" };
};

function PlanSituation({ plan, nom }: { plan: Extract<ReturnType<typeof lireSituation>, { etat: "prete" }>["plan"]; nom: string }) {
  return <svg role="img" aria-label={nom} viewBox="0 0 220 246" width="220" data-recit-situation={plan.definition.zoneId}>
    <g fillRule="evenodd" fill="currentColor" fillOpacity=".18" stroke="currentColor">
      {plan.chemins.map((d, i) => <path key={i} d={d} />)}
    </g>
    <path d="M10 225v5h50v-5" fill="none" stroke="currentColor" />
    <text x="68" y="232" fontSize="12" fill="currentColor">{libelleDistance(plan.barreMetres)}</text>
  </svg>;
}
