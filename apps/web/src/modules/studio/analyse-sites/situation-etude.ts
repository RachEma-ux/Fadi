import type { RevisionEtude } from "@parcours/domain-model";
import { diagrammeZone } from "@parcours/geodata-model";
import { lireZone, type ZoneGeoData } from "./contexte-terrain";
import { MESSAGES_PERSISTANCE as P } from "./messages";

/** La zone porte-t-elle encore le contour de la révision citée ? Un simple renommage ne le change pas. */
const memeContour = (zone: ZoneGeoData, citee: string) => {
  const n = Number(citee);
  return Number.isSafeInteger(n) && (zone.revisionContour ?? zone.revision) <= n && n <= zone.revision;
};

export function lireSituation(zones: readonly ZoneGeoData[], reference: RevisionEtude) {
  const native = zones.find(zone => zone?.id === reference.id && memeContour(zone, reference.revision)
    && zone.nature === "zone" && zone.etat === "active");
  if (!native) return { etat: "reference-indisponible" as const };

  const zone = lireZone(native, "zone-etude");
  const plan = zone && diagrammeZone(zone);
  if (!plan) return { etat: "plan-indisponible" as const };
  return { etat: "prete" as const, plan, nom: native.nom, avertissement: native.avertissement };
}

/** Réponse de GeoData lue pour la zone citée. `limitee` : seules les zones les plus récentes ont été rendues, sans elle (G7-023). */
export function situationLue(reponse: { readonly zones?: readonly ZoneGeoData[]; readonly tronque?: boolean }, reference: RevisionEtude) {
  const zones = Array.isArray(reponse.zones) ? reponse.zones : [];
  return { resultat: lireSituation(zones, reference), limitee: reponse.tronque === true && !zones.some(zone => zone?.id === reference.id) };
}

/** Une zone absente d'une liste limitée n'est pas dite indisponible : la liste ne permet pas de le savoir. */
export const motifSansReference = (lue: { readonly limitee: boolean } | null) => (lue?.limitee ? P.zoneHorsListe : P.referenceIndisponible);
