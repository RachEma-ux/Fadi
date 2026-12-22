import { lireDroits, verifierUsage } from "@parcours/geodata-model";
import { ErreurGeoData, type DemandeExportTerrain, type ExportTerrainRecu, type FormatExportTerrain, type JeuTerrainRecu, type ZoneRecue } from "../../client";
import { empriseGeometrie, intersectionEmprises, nombreFr, texteReference } from "../../terrain-ops";

/** B6 : exporter le relief d'une zone. Règles pures : ce qui est dit avant le clic, ce qui empêche, ce que l'état veut dire. */
export const NON_EVALUE = "Non évalué";
export const LIBELLES_FORMAT: Readonly<Record<FormatExportTerrain, string>> = {
  geotiff: "Altitude (GeoTIFF)",
  "courbes-geojson": "Courbes de niveau (GeoJSON)",
  "courbes-dxf": "Courbes de niveau (DXF)",
};
type JeuExporte = Pick<JeuTerrainRecu, "versionId" | "titre" | "produit" | "pas" | "licence" | "attribution" | "referenceVerticale" | "couverture" | "droits" | "acces">;
type ZoneExportee = Pick<ZoneRecue, "id" | "nom" | "geometrie">;
export type Emprise = readonly [number, number, number, number];
export const metres = (v: number) => `${nombreFr(v, Number.isInteger(v) ? 0 : v < 1 ? 2 : 1)} m`;

/** Ce que l'écran dit avant le clic. `libre` : valeur venue des données, jamais traduite. */
export interface LigneExport { readonly libelle: string; readonly valeur: string; readonly libre: boolean }
export function lignesExport(jeu: JeuExporte, zone: ZoneExportee | undefined): LigneExport[] {
  const ligne = (libelle: string, valeur: string | null | undefined): LigneExport =>
    valeur?.trim() ? { libelle, valeur: valeur.trim(), libre: true } : { libelle, valeur: NON_EVALUE, libre: false };
  const reference = jeu.referenceVerticale;
  const couverture = zone && couvertureZone(jeu, zone);
  return [
    zone ? ligne("Zone", zone.nom) : { libelle: "Zone", valeur: "À choisir", libre: false },
    ligne("Source", jeu.titre),
    { libelle: "Produit", valeur: jeu.produit === "MNT" ? "MNT (terrain nu)" : "MNS (surface, bâtiments et végétation compris)", libre: false },
    ligne("Résolution", Number.isFinite(jeu.pas.metres) && jeu.pas.metres > 0 ? metres(jeu.pas.metres) : null),
    ligne("Système de hauteur", reference.statut === "declaree" ? texteReference(reference) : null),
    ligne("Licence", jeu.licence.nom),
    ligne("Attribution", jeu.attribution),
    { libelle: "Couverture de la zone", libre: false,
      valeur: couverture === "hors" ? "Aucune" : couverture === "partielle" ? "En partie seulement" : NON_EVALUE },
  ];
}

/** Comparaison des emprises seulement : elle prouve une absence, jamais une couverture complète. */
export function couvertureZone(jeu: Pick<JeuExporte, "couverture">, zone: ZoneExportee): "hors" | "partielle" | "non-evaluee" {
  const e = empriseZone(zone), c = empriseGeometrie(jeu.couverture);
  if (!e || !c) return "non-evaluee";
  if (!intersectionEmprises(e, c)) return "hors";
  return e[0] < c[0] || e[1] < c[1] || e[2] > c[2] || e[3] > c[3] ? "partielle" : "non-evaluee";
}
export const empriseZone = (zone: ZoneExportee): Emprise | null => empriseGeometrie(zone.geometrie);

/** Motif qui empêche la demande, dit avant le clic ; null : la demande peut partir. */
export function motifExport(jeu: JeuExporte, zone: ZoneExportee | undefined, format: FormatExportTerrain, equidistance: number | null): string | null {
  if (jeu.acces === "a-la-demande") return "Le fond mondial se lit à la demande et ne s'exporte pas. Choisissez un jeu importé.";
  const droits = lireDroits(jeu.droits);
  for (const usage of ["export", "telechargement"] as const) {
    const verdict = verifierUsage(droits, usage);
    if (!verdict.ok) return verdict.motif;
  }
  if (format !== "geotiff" && equidistance === null) return "Aucune courbe de niveau n'est calculée pour ce jeu.";
  if (!zone) return "Choisissez une zone.";
  if (!empriseZone(zone)) return "Le contour de cette zone n'est pas lisible.";
  if (couvertureZone(jeu, zone) === "hors") return "Ce jeu ne couvre pas la zone choisie.";
  return null;
}

export function demandeExport(jeu: JeuExporte, zone: ZoneExportee, format: FormatExportTerrain, equidistance: number | null): DemandeExportTerrain | null {
  const emprise = empriseZone(zone);
  return emprise && { versionId: jeu.versionId, format, emprise, ...(format === "geotiff" || equidistance === null ? {} : { equidistance }) };
}

/** Attentes entre deux lectures, en millisecondes : environ deux minutes, puis plus rien sans un geste. */
export const ATTENTES: readonly number[] = [2_000, 4_000, 8_000, 15_000, 30_000, 30_000, 30_000];

export type Suivi = "attente" | "preparation" | "pret" | "echec" | "expire";
export function lireSuivi(e: Pick<ExportTerrainRecu, "etat" | "enPreparation">): Suivi {
  if (e.etat === "en_attente") return e.enPreparation ? "preparation" : "attente";
  return e.etat;
}
export const TITRES_SUIVI: Readonly<Record<Suivi, string>> = {
  attente: "En attente du service d'export",
  preparation: "Fichier en préparation",
  pret: "Fichier prêt",
  echec: "Préparation échouée",
  expire: "Fichier expiré",
};

export function motifErreurExport(e: unknown, moment: "demande" | "suivi" | "fichier"): string {
  const statut = e instanceof ErreurGeoData ? e.statut : -1;
  if (statut === 0) return "Réseau indisponible. Réessayez dans un instant.";
  if (statut === 403) return "Les droits de cette source ne permettent pas ou plus cet export.";
  if (statut === 404) return moment === "demande" ? "Ce jeu n'est plus publié." : "Cette demande n'existe plus.";
  if (statut === 409 && moment === "demande") return "Le fond mondial se lit à la demande et ne s'exporte pas. Choisissez un jeu importé.";
  if (statut === 410) return "Le fichier a expiré : faites une autre demande.";
  if (statut === 413) return "Zone trop grande pour cette résolution : choisissez une zone plus petite.";
  if (statut === 422) return "Cette équidistance n'est pas disponible pour ce jeu.";
  return moment === "demande" ? "La demande n'a pas abouti." : moment === "suivi" ? "L'état de la demande n'a pas pu être lu." : "Le téléchargement n'a pas abouti.";
}

/** Nom du fichier remis : jamais le nom du jeu ni celui de la zone, qui peuvent situer la parcelle. */
export function nomFichierRelief(format: FormatExportTerrain, serveur: string | null): string {
  if (serveur && /^relief-(mnt|mns)-(altitude\.tif|courbes-[\d.]+m\.(geojson|dxf))$/.test(serveur)) return serveur;
  return format === "geotiff" ? "relief-altitude.tif" : format === "courbes-geojson" ? "relief-courbes.geojson" : "relief-courbes.dxf";
}
export function tailleFichier(octets: number | null): string | null {
  if (octets === null || !Number.isFinite(octets) || octets < 0) return null;
  return octets < 1_000_000 ? `Taille du fichier : ${nombreFr(Math.max(1, octets / 1000), 0)} Ko` : `Taille du fichier : ${nombreFr(octets / 1_000_000, 1)} Mo`;
}
