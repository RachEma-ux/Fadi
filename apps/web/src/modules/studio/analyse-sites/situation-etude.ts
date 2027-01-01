import type { RevisionEtude } from "@parcours/domain-model";
import { diagrammeZone } from "@parcours/geodata-model";
import { lireZone, type ZoneGeoData } from "./contexte-terrain";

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
