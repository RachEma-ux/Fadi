import { polygonArea } from "@parcours/core-geometry";
import type { SiteParcel } from "@parcours/domain-model";
import { validerGeometrieSite, type ReferenceVerticale } from "@parcours/geodata-model";

import type { Reference } from "./configuration";

export type RolePerimetre = "parcelle-juridique" | "zone-etude" | "contexte" | "comparaison";
export function retenirPerimetre(avant: Reference[], role: RolePerimetre, objet: { id: string; nom: string; revision: number }): Reference[] {
  const cle = "studio05-perimetre/" + role;
  return [...avant.filter(item => item.id !== cle), { id: cle, titre: objet.nom, empreinte: JSON.stringify([objet.id, objet.revision]) }];
}
export function referencePerimetre(references: Reference[], role: RolePerimetre): { id: string; revision: number } | null {
  const item = references.find(r => r.id === "studio05-perimetre/" + role);
  if (!item) return null;
  try {
    const paire: unknown = JSON.parse(item.empreinte);
    if (Array.isArray(paire) && paire.length === 2 && typeof paire[0] === "string" && Number.isSafeInteger(paire[1]) && paire[1] > 0)
      return { id: paire[0], revision: paire[1] };
  } catch { /* Les anciens brouillons peuvent contenir des références libres. */ }
  return null;
}

export interface ZoneEtude {
  id: string;
  nom: string;
  revision: number;
  nature: string;
  crs: string;
  provenance: string;
  geometrie: { type: string; coordinates: unknown };
  aireM2: number | null;
}

export function lirePerimetre(zone: ZoneEtude, role: "zone-etude" | "contexte" | "comparaison") {
  if (zone.nature !== "zone" || zone.crs !== "EPSG:4326") return null;
  const validation = validerGeometrieSite({ ...zone.geometrie, repere: "geographic" }, "selection");
  if (!validation.ok || validation.geometrie.type === "Point") return null;
  return {
    id: zone.id, revision: String(zone.revision), role,
    geometrie: validation.geometrie, qualification: "indicative", provenance: zone.provenance,
    source: { id: zone.id, revision: String(zone.revision) },
    surfaceMesureeM2: zone.aireM2, methode: "PostGIS ST_Area(geography), WGS 84",
  };
}

export function surfacesParcelle(parcelle: SiteParcel) {
  const crs = parcelle.crs.trim().toUpperCase();
  const metrique = parcelle.units === "m" && crs.length > 0 && !["EPSG:4326", "OGC:CRS84", "CRS84"].includes(crs);
  const origine = parcelle.vertices[0];
  const local = origine ? parcelle.vertices.map(([x, y]): [number, number] => [x - origine[0], y - origine[1]]) : [];
  return { referenceM2: parcelle.officialArea, mesureeM2: metrique && parcelle.vertices.length >= 3
      ? polygonArea(local) : null, crs: parcelle.crs, source: parcelle.sourceFile };
}

export interface ProfilTerrain {
  points: { chainage: number; altitude: number | null; source: string | null; interpolee: boolean }[];
  sources: { versionId: string; titre: string; referenceVerticale: ReferenceVerticale; attribution: string; pas: { metres: number } }[];
  referencesEcartees: string[];
  chainage: string;
}

export function profilQualifie(profil: ProfilTerrain) {
  const versions = new Map(profil.sources.map(source => [source.versionId, source]));
  return profil.points.map((p, index) => {
    const source = p.source ? versions.get(p.source) : undefined;
    const datum = source?.referenceVerticale;
    const precedent = profil.points[index - 1];
    const precedentDatum = precedent?.source ? versions.get(precedent.source)?.referenceVerticale : undefined;
    const reference = datum?.statut === "declaree" ? datum.code || datum.libelle : null;
    const memeDatum = reference !== null && precedentDatum?.statut === "declaree"
      && (precedentDatum.code || precedentDatum.libelle) === reference;
    const pente = memeDatum && precedent && p.altitude !== null && precedent.altitude !== null && p.chainage > precedent.chainage
      ? 100 * (p.altitude - precedent.altitude) / (p.chainage - precedent.chainage) : null;
    return { ...p, altitude: source ? p.altitude : null, reference, pente };
  });
}

export async function demanderProfil(ligne: readonly [number, number][], pas: number, signal: AbortSignal): Promise<ProfilTerrain> {
  const response = await fetch("/geodata/api/terrain/profil", {
    method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ligne, pas, produit: "MNT" }), signal,
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}
