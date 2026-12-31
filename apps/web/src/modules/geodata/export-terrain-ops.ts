/** Export du relief (GWS-409) : choix, limites et textes de la section « Exporter ce terrain ». Logique pure. */
import { exportTropGrand, LIMITE_POINTS_EXPORT_DISTANT, mesurerExport, type EmpriseExport } from "@parcours/geodata-model";
import type { ExportTerrainRecu, FormatExportTerrain, JeuTerrainRecu } from "./client";
import { empriseGeometrie, longueurApprochee, nombreFr } from "./terrain-ops";

export const FORMATS_EXPORT_TERRAIN: Readonly<Record<FormatExportTerrain, string>> = Object.freeze({
  geotiff: "Altitudes, GeoTIFF", "courbes-geojson": "Courbes de niveau, GeoJSON", "courbes-dxf": "Courbes de niveau, DXF",
});

/** Pourquoi ce relief ne s'exporte pas, ou `null`. */
export function refusExport(j: JeuTerrainRecu | null): string | null {
  if (!j) return "Aucun relief affiché : rien à exporter.";
  if (j.droits.export !== "autorise" || j.droits.telechargement !== "autorise") return "Les droits de ce relief n'autorisent pas son export.";
  return null;
}

const km2 = (v: number): string => `${nombreFr(v, v < 10 ? 2 : 0)}\u00a0km²`;
/** Emprise prête à exporter, ou la raison qui rend le bouton inactif. */
export function empriseAExporter(demandee: EmpriseExport | null, j: JeuTerrainRecu, format: FormatExportTerrain): { readonly emprise: EmpriseExport } | { readonly motif: string } {
  // Lu à la demande, le relief entier ne se copie jamais : ses courbes aussi se calculent sur les cellules de l'emprise.
  const aLaDemande = j.acces === "a-la-demande";
  const relief = empriseGeometrie(j.couverture);
  if (!demandee || !relief) return { motif: "Emprise inconnue : rien à exporter." };
  const m = mesurerExport(demandee, relief, j.pas.metres, aLaDemande ? LIMITE_POINTS_EXPORT_DISTANT : undefined);
  if (!m) return { motif: "Cette emprise ne touche pas le relief : déplacez la carte ou choisissez une autre zone." };
  if ((format === "geotiff" || aLaDemande) && exportTropGrand(m)) return { motif: `Emprise trop grande : ${km2((m.largeurM * m.hauteurM) / 1e6)}. Limite pour ce relief : ${km2(m.limiteKm2)}. Zoomez ou choisissez une zone plus petite.` };
  return { emprise: m.emprise };
}

/** « Rectangle de 860 m sur 740 m » : distingue deux exports du même relief. */
export function tailleEmprise(e: EmpriseExport): string {
  const milieu = (e[1] + e[3]) / 2;
  const m = (v: number) => `${nombreFr(v, 0)}\u00a0m`;
  return `Rectangle de ${m(longueurApprochee([[e[0], milieu], [e[2], milieu]]))} sur ${m(longueurApprochee([[e[0], e[1]], [e[0], e[3]]]))}`;
}

/** Système et unité du fichier : le GeoJSON est toujours en longitude et latitude, les autres gardent le repère du relief. */
export function repereFichier(format: FormatExportTerrain, j: Pick<JeuTerrainRecu, "repere">): string | null {
  if (format === "courbes-geojson") return "Système EPSG:4326, coordonnées en degrés, altitudes en mètres.";
  if (!j.repere) return null;
  if (j.repere.unite === "metre") return `Système ${j.repere.crs}, coordonnées et altitudes en mètres.`;
  const phrase = `Système ${j.repere.crs}, coordonnées en degrés, altitudes en mètres.`;
  return format === "courbes-dxf" ? `${phrase} Un logiciel de dessin n'y mesure pas des mètres en plan.` : phrase;
}

export function tailleFichier(octets: number): string {
  return octets >= 100_000 ? `Taille : ${nombreFr(octets / 1e6, 1)}\u00a0Mo` : `Taille : ${nombreFr(Math.max(1, octets / 1000), 0)}\u00a0ko`;
}

export const texteEquidistance = (e: number): string => `${nombreFr(e, Number.isInteger(e) ? 0 : 2)}\u00a0m`;

/** Ligne de résumé de la section pliée. */
export function resumeExports(l: readonly ExportTerrainRecu[] | null): string {
  const n = (etat: ExportTerrainRecu["etat"]) => (l ?? []).filter((e) => e.etat === etat).length;
  const pretes = n("pret"), attente = n("en_attente");
  if (!pretes && !attente) return "GeoTIFF ou courbes de niveau";
  if (!attente) return pretes === 1 ? "1 export prêt" : `${pretes} exports prêts`;
  if (!pretes) return `${attente} en préparation`;
  return pretes === 1 ? `1 export prêt, ${attente} en préparation` : `${pretes} exports prêts, ${attente} en préparation`;
}
