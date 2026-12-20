import { svgPlanZone } from "@parcours/geodata-model";
import type { CarteRecue, CoucheRecue, VerdictContour, ZoneRecue } from "../client";

export const INCOMPLET = "La réponse du serveur est incomplète. Réessayez.";
export const EXPIRATION = "L’autorisation a expiré. Relancez la demande.";

export function verifierContour(r: VerdictContour, carte: CarteRecue, zone: ZoneRecue, couche: CoucheRecue): string | null {
  if (r?.etat === "refuse") {
    const motif = Array.isArray(r.refus) && r.refus.find(f => typeof f?.motif === "string" && f.motif.trim())?.motif;
    return motif || INCOMPLET;
  }
  const fichier = r?.planSvg;
  if (r?.etat !== "autorise" || !fichier || typeof r.id !== "string" || !r.id.trim() ||
      r.carteId !== carte.id || r.carteRevision !== carte.revision ||
      !Array.isArray(r.refus) || r.refus.length || !Array.isArray(r.sources) || r.sources.length !== 1 ||
      !Array.isArray(r.attributions) || !r.attributions.includes(couche.version.attribution) ||
      r.fiche !== `/geodata/api/exports/${r.id}/fiche` ||
      fichier.mediaType !== "image/svg+xml" || fichier.nomFichier !== `plan-contour-${r.id}.svg` ||
      typeof fichier.contenu !== "string" || !fichier.contenu ||
      typeof r.expireLe !== "string" || !Number.isFinite(Date.parse(r.expireLe)) ||
      new Date(r.expireLe).toISOString() !== r.expireLe) return INCOMPLET;
  const source = r.sources[0];
  const v = couche.version;
  if (!source || !source.titre?.trim() || !source.version?.trim() || source.titre !== couche.titre || source.version !== v.libelle ||
      source.licence !== v.licence || source.attribution !== v.attribution || source.periode !== v.periode) return INCOMPLET;

  // Même sérialiseur et même précision géométrique que le serveur. Comparaison seulement :
  // ne jamais substituer un dessin local au fichier autorisé ni insérer son XML dans le DOM.
  const attendu = svgPlanZone(zone, zone.nom, "rectangle", {
    zoneId: zone.id, revision: zone.revision, coucheId: couche.id, versionId: v.id,
    licence: v.licence, attribution: v.attribution, decisionExportId: r.id, exportAutorise: true,
  });
  if (attendu !== fichier.contenu) return INCOMPLET;
  return Date.parse(r.expireLe) <= Date.now() ? EXPIRATION : null;
}
