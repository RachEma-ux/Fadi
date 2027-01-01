/** Ce qu'« Ouvrir un site… » changerait à l'étape 01, calculé par la règle que le serveur applique (`etape01DepuisContenu`). */
import { DEFAULT_SITE_OBSERVATIONS, etape01DepuisContenu, type ContenuSite, type SiteObservations } from "@parcours/domain-model";
import type { SiteView } from "../../lib/api";
import type { SiteOuvert } from "../../lib/sites/client";

export const LIBELLES_DONNEES: Record<Exclude<keyof SiteObservations, "observedAt">, string> = {
  frontageEdge: "Côté d’approche étudié", approachStatus: "Nature de l’approche", priority: "Priorité du scénario", frontContext: "Contexte côté approche",
  backContext: "Contexte à l’arrière", source: "Source / date / portée", note: "Observation ou hypothèse de contexte",
  geographic: "Repère géographique du centre", elevation: "Altimétrie",
};

export interface BilanOuverture {
  readonly parcelle: "remplacee" | "identique" | "absente";
  /** Données saisies dans le projet que le site laisserait vides, nommées une par une. */
  readonly videes: readonly string[];
  /** Faux quand le projet porte déjà tout ce que le site apporte. */
  readonly change: boolean;
}

/** L'étape 01 ne reçoit que le contour local et le centre converti : même forme et même centre, même parcelle. */
export function memeParcelle(site: Pick<SiteOuvert, "parcelle" | "position">, projet: Pick<SiteView, "parcel" | "geo">): boolean {
  const [p, q, centre] = [site.parcelle, projet.parcel, projet.geo.center];
  if (!p || !centre || !site.position || p.crs !== q.crs || p.vertices.length !== q.local.length) return false;
  const [a, b] = [p.vertices[0]!, q.local[0]!];
  return p.vertices.every((v, i) => Math.hypot(v[0] - a[0] - (q.local[i]![0] - b[0]), v[1] - a[1] - (q.local[i]![1] - b[1])) < 0.001)
    && Math.abs(site.position.longitude - centre.lon) < 1e-8 && Math.abs(site.position.latitude - centre.lat) < 1e-8;
}

/** Comparaison sans l'ordre des clés : le serveur range ces objets en `jsonb`. */
const forme = (v: unknown): string => JSON.stringify(v, (_c, x: unknown) => x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x) ?? "";

export function bilanOuverture(site: SiteOuvert, projet: Pick<SiteView, "parcel" | "geo" | "observations">): BilanOuverture {
  const parcelle = site.parcelle === null ? "absente" : memeParcelle(site, projet) ? "identique" : "remplacee";
  const avant = { ...DEFAULT_SITE_OBSERVATIONS, ...projet.observations } as SiteObservations;
  const apres = etape01DepuisContenu(site as Pick<ContenuSite, "parcelle" | "observations" | "altimetrie">, parcelle === "remplacee" ? null : avant);
  const cles = Object.keys(LIBELLES_DONNEES) as (keyof typeof LIBELLES_DONNEES)[];
  const differe = cles.filter((k) => forme(avant[k]) !== forme(apres[k]));
  return {
    parcelle,
    videes: differe.filter((k) => forme(apres[k]) === forme(DEFAULT_SITE_OBSERVATIONS[k])).map((k) => LIBELLES_DONNEES[k]),
    change: parcelle === "remplacee" || differe.length > 0,
  };
}
