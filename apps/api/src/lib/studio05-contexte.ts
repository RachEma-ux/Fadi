import { polygonArea, type Point2 } from "@parcours/core-geometry";
import {
  SiteContextSchema,
  type ContexteSiteStudio05,
  type SelectionContexteStudio05,
} from "@parcours/domain-model";
import { requete, type Executeur } from "./geodata/acces.js";
import { lireSite, type SiteLu } from "./sites/depot.js";

type Perimetre = ContexteSiteStudio05["perimetres"][number];

function airePlane(site: SiteLu): number | null {
  const parcelle = site.parcelle;
  const origine = parcelle?.vertices[0];
  if (!parcelle || !origine || parcelle.vertices.length < 3 ||
      parcelle.units !== "m" || site.position?.hypothese !== false) return null;

  const contour = parcelle.vertices.map(([x, y]): Point2 => [x - origine[0], y - origine[1]]);
  const aire = polygonArea(contour);
  return Number.isFinite(aire) && aire > 0 ? aire : null;
}

/**
 * Revue G2 (2e passe) : à l'export, l'origine d'un périmètre ne garde que sa nature (KML, tracé, sélection). Une version
 * enregistrée porte l'identifiant et la révision du site privé d'origine (usage « stockage ») : ils sont retirés ici,
 * quel que soit le contexte relu.
 */
export function contexteSansOriginePrivee<T extends { readonly perimetres: readonly { readonly origine?: { readonly genre: string } | undefined }[] }>(contexte: T): T {
  return {
    ...contexte,
    perimetres: contexte.perimetres.map(perimetre => (perimetre.origine ? { ...perimetre, origine: { genre: perimetre.origine.genre } } : perimetre)),
  };
}

export async function resoudreContexteStudio05(
  ex: Executeur,
  utilisateur: string,
  selection: SelectionContexteStudio05,
  usage: "consultation" | "stockage" | "export",
): Promise<ContexteSiteStudio05 | null> {
  if (usage === "export" && selection.zones.length > 0) return null;

  // Les écritures Sites verrouillent le parent avant de modifier ses détails.
  // Surface ellipsoïdale (WGS 84, PostGIS `geography`) du contour indicatif du site, lue sous le même verrou.
  const [parent] = await requete<{ revision: number; zone_aire_m2: number | null }>(`
    SELECT revision, ST_Area(zone::geography) AS zone_aire_m2 FROM sites_projet
    WHERE id = $1 AND proprietaire_id = $2
    FOR SHARE`, [selection.site.id, utilisateur], ex);
  if (!parent || String(parent.revision) !== selection.site.revision) return null;

  const site = await lireSite(utilisateur, selection.site.id, ex);
  if (!site || site.id !== selection.site.id || String(site.revision) !== selection.site.revision) return null;

  const perimetres: Perimetre[] = [];
  if (site.parcelle && !site.qualificationParcelle) {
    const [parcelleCourante] = await requete<{ revision: number }>(`
      SELECT revision FROM sites_parcelles
      WHERE site_id = $1
      ORDER BY revision DESC LIMIT 1`, [site.id], ex);
    if (!parcelleCourante || parcelleCourante.revision > site.revision) return null;

    const geometrie = { id: site.id, revision: String(parcelleCourante.revision) };
    const mesuree = airePlane(site);
    perimetres.push({
      role: "parcelle-juridique",
      geometrie,
      repere: { type: "cadastral", crs: site.parcelle.crs, unite: site.parcelle.units },
      surfaceDeclaree: site.parcelle.officialArea === null ? null : { m2: site.parcelle.officialArea, source: geometrie },
      surfaceMesuree: mesuree === null ? null : { m2: mesuree, source: geometrie },
    });
  }

  if (selection.zones.length > 0) {
    const zones = await requete<{ id: string; revision: number; aire_m2: number | null }>(`
      SELECT z.id, z.revision, ST_Area(z.geom::geography) AS aire_m2
      FROM geodata_zones z
      JOIN geodata_espaces e ON e.id = z.espace_id
      WHERE e.proprietaire_id = $1 AND e.type = 'personnel' AND e.etat = 'actif'
        AND z.id = ANY($2::text[]) AND z.nature = 'zone' AND z.etat = 'active'
        AND z.crs = 'EPSG:4326' AND GeometryType(z.geom) IN ('POLYGON', 'MULTIPOLYGON')
        AND NOT ST_IsEmpty(z.geom)
      ORDER BY z.id
      FOR SHARE OF e, z`, [utilisateur, selection.zones.map(({ zone }) => zone.id)], ex);
    const parId = new Map(zones.map(zone => [zone.id, zone]));

    for (const { role, zone: reference } of selection.zones) {
      const zone = parId.get(reference.id);
      if (!zone || String(zone.revision) !== reference.revision) return null;

      const geometrie = { id: zone.id, revision: String(zone.revision) };
      const aire = zone.aire_m2;
      perimetres.push({
        role,
        geometrie,
        repere: { type: "geographic", crs: "OGC:CRS84" },
        surfaceDeclaree: null,
        surfaceMesuree: aire !== null && Number.isFinite(aire) && aire >= 0 ? { m2: aire, source: geometrie } : null,
      });
    }
  }

  // Contour indicatif du site (KML / KMZ importé ou tracé, P.118 bis) : zone d'étude **estimée** quand aucune zone
  // d'étude n'a été choisie dans GeoData ; jamais une parcelle juridique, rien n'y est qualifié.
  // Revue G2 : les trous du contour sont dans la géométrie (ST_Area les retire) ; des trous que la zone n'a pas pu porter
  // laissent la surface non évaluée. La source (site privé d'origine) est gardée, sans son identifiant à l'export.
  if (site.zone && !perimetres.some(perimetre => perimetre.role === "zone-etude")) {
    const geometrie = { id: site.id, revision: String(site.revision) };
    const aire = parent.zone_aire_m2 === null || site.zone.trousNonPortes ? null : Number(parent.zone_aire_m2);
    const source = site.zone.source;
    perimetres.push({
      role: "zone-etude",
      geometrie,
      repere: { type: "geographic", crs: "OGC:CRS84" },
      surfaceDeclaree: null,
      surfaceMesuree: aire !== null && Number.isFinite(aire) && aire > 0 ? { m2: aire, source: geometrie } : null,
      estimee: true,
      ...(source ? {
        origine: {
          genre: source.genre,
          ...(usage !== "export" && source.id !== undefined && source.revision !== undefined ? { geometrie: { id: source.id, revision: String(source.revision) } } : {}),
        },
      } : {}),
    });
  }

  const contexte = SiteContextSchema.safeParse({
    format: "fadi.site-context/1",
    site: { id: site.id, revision: String(site.revision) },
    ...(site.qualificationParcelle ? { qualificationParcelle: site.qualificationParcelle } : {}),
    perimetres,
    transformations: [],
  });
  return contexte.success ? contexte.data : null;
}
