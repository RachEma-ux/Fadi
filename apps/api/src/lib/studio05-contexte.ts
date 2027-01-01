import { polygonArea, type Point2 } from "@parcours/core-geometry";
import {
  aDonneeReelle,
  lireContourForme,
  sansEstimationRemplacee,
  selectionDuContexteStudio05,
  SiteContextSchema,
  type ContexteSiteStudio05,
  type ContourForme,
  type EstimationEtude,
  type SelectionContexteStudio05,
} from "@parcours/domain-model";
import { requete, type Executeur } from "./geodata/acces.js";
import { lireSite, type SiteLu } from "./sites/depot.js";
import { memeContour } from "./geodata/zone-contour.js";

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
  // Export (publication) : seule une zone d'étude se publie, par son nom et sa surface (22.12.2026) ; une zone de
  // contexte ou de comparaison reste refusée.
  if (usage === "export" && selection.zones.some(({ role }) => role !== "zone-etude")) return null;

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
    const zones = await requete<{ id: string; revision: number; revision_geometrie: number | null; aire_m2: number | null }>(`
      SELECT z.id, z.revision, z.revision_geometrie, ST_Area(z.geom::geography) AS aire_m2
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
      // La révision citée vaut tant que le contour n'a pas changé (migration 0183, un renommage ne compte pas), aussi pour
      // enregistrer : la version enregistrée porte alors la révision courante de la zone.
      if (!zone || !memeContour(zone, Number(reference.revision))) return null;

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
  return contexte.success ? sansEstimationRemplacee(contexte.data) : null;
}

export type MotifContexteStudio05 = "site_modifie" | "zone_modifiee" | "zone_indisponible";

/**
 * Pourquoi un contexte enregistré ne se relit plus, pour son seul propriétaire. `null` : cause non établie, l'écran garde
 * alors son message général.
 */
export async function motifContexteStudio05(
  ex: Executeur, utilisateur: string, selection: SelectionContexteStudio05,
): Promise<MotifContexteStudio05 | null> {
  const [site] = await requete<{ revision: number }>(
    "SELECT revision FROM sites_projet WHERE id = $1 AND proprietaire_id = $2", [selection.site.id, utilisateur], ex);
  if (!site) return null;
  if (String(site.revision) !== selection.site.revision) return "site_modifie";
  const reference = selection.zones.find(({ role }) => role === "zone-etude")?.zone;
  if (!reference) return null;
  const [zone] = await requete<{ revision: number; revision_geometrie: number | null }>(`
    SELECT z.revision, z.revision_geometrie FROM geodata_zones z JOIN geodata_espaces e ON e.id = z.espace_id
     WHERE e.proprietaire_id = $1 AND e.type = 'personnel' AND e.etat = 'actif'
       AND z.id = $2 AND z.nature = 'zone' AND z.etat = 'active'`, [utilisateur, reference.id], ex);
  if (!zone) return "zone_indisponible";
  return memeContour(zone, Number(reference.revision)) ? null : "zone_modifiee";
}

/** Périmètre réel d'un contexte enregistré, comme `aDonneeReelle` : sert à chercher dans l'historique d'une étude. */
const REELLE = `jsonb_path_exists(configuration->'contexteSite', '$.perimetres[*] ? ((@.role == "zone-etude" && !exists(@.estimee))
  || (@.role == "parcelle-juridique" && (@.surfaceDeclaree != null || @.surfaceMesuree != null)))')`;
const ESTIMEE = `configuration->'contexteSite'->'perimetres' @> '[{"estimee": true}]'`;

/**
 * STU-671 : l'étude a retiré l'estimation de ce site pour la donnée réelle, et ne l'a pas reprise depuis. Elle ne revient
 * alors que sur demande, même si la donnée réelle est effacée ensuite.
 */
export async function estimationRetiree05(ex: Executeur, etude: string, revision: number, site: string): Promise<boolean> {
  const [l] = await requete<{ retiree: boolean }>(`
    SELECT COALESCE(bool_or(${REELLE}), false) AND NOT COALESCE(bool_or(revision = $2 AND ${ESTIMEE} AND NOT ${REELLE}), false) AS retiree
      FROM studio05_etudes_versions
     WHERE etude_id = $1 AND revision <= $2 AND configuration->'contexteSite'->'site'->>'id' = $3`, [etude, revision, site], ex);
  return l?.retiree === true;
}

/** Contexte sans son contour estimé, que la personne n'a pas demandé à reprendre. */
export const sansEstimation = (contexte: ContexteSiteStudio05): ContexteSiteStudio05 =>
  ({ ...contexte, perimetres: contexte.perimetres.filter(p => !p.estimee) });

/** Situation de la zone d'étude estimée d'une révision. L'appelant a vérifié que l'étude est bien à ce compte. */
export async function estimationRevision05(ex: Executeur, utilisateur: string, etude: string, revision: number): Promise<EstimationEtude | null> {
  const [ligne] = await requete<{ contexte: unknown; enregistre_le: Date }>(
    "SELECT configuration->'contexteSite' AS contexte, enregistre_le FROM studio05_etudes_versions WHERE etude_id = $1 AND revision = $2", [etude, revision], ex);
  const lu = SiteContextSchema.safeParse(ligne?.contexte);
  if (!ligne || !lu.success) return null;
  const contexte = sansEstimationRemplacee(lu.data);
  const selection = selectionDuContexteStudio05(contexte);
  const estimee = contexte.perimetres.find(p => p.estimee);
  if (estimee) {
    if (await motifContexteStudio05(ex, utilisateur, selection) !== "site_modifie") return null;
    const noms = await nomsContexteStudio05(ex, utilisateur, contexte);
    return { etat: "conservee", m2: estimee.surfaceMesuree?.m2 ?? null, enregistreeLe: ligne.enregistre_le.toISOString(), nomSite: noms[contexte.site.id] ?? null };
  }
  if (aDonneeReelle(contexte)) {
    const [avant] = await requete<{ revision: number; enregistre_le: Date }>(`
      SELECT revision, enregistre_le FROM studio05_etudes_versions
       WHERE etude_id = $1 AND revision < $2 AND configuration->'contexteSite'->'site'->>'id' = $3 AND ${ESTIMEE} AND NOT ${REELLE}
       ORDER BY revision DESC LIMIT 1`, [etude, revision, contexte.site.id], ex);
    if (avant) return { etat: "retiree", revision: avant.revision, enregistreeLe: avant.enregistre_le.toISOString() };
    return contexte === lu.data ? null : { etat: "retiree", revision: null, enregistreeLe: null };
  }
  // Rien n'est « à reprendre » sans donnée réelle enregistrée avant : l'estimation viendra seule au prochain enregistrement.
  if (!await estimationRetiree05(ex, etude, revision, contexte.site.id)) return null;
  const possible = await resoudreContexteStudio05(ex, utilisateur, selection, "consultation");
  return possible?.perimetres.some(p => p.estimee) ? { etat: "a_reprendre" } : null;
}

/**
 * Zone d'étude GeoData d'une sélection, telle que la publication la fige : nom courant et surface mesurée (WGS 84,
 * ellipsoïdale) arrondie au m². Même portée que `resoudreContexteStudio05` (espace personnel actif de l'auteur, zone
 * active au même contour). `undefined` sans zone d'étude GeoData ; `null` si elle ne se relit plus.
 */
export async function zoneEtudePubliee(ex: Executeur | undefined, utilisateur: string, selection: SelectionContexteStudio05 | null,
  verrou: boolean): Promise<{ nom: string; surfaceM2: number | null } | null | undefined> {
  const reference = selection?.zones.find(({ role }) => role === "zone-etude")?.zone;
  if (!reference) return undefined;
  const [z] = await requete<{ nom: string; revision: number; revision_geometrie: number | null; aire_m2: number | null }>(`
    SELECT z.nom, z.revision, z.revision_geometrie, ST_Area(z.geom::geography) AS aire_m2
      FROM geodata_zones z JOIN geodata_espaces e ON e.id = z.espace_id
     WHERE e.proprietaire_id = $1 AND e.type = 'personnel' AND e.etat = 'actif'
       AND z.id = $2 AND z.nature = 'zone' AND z.etat = 'active'${verrou ? " FOR SHARE OF e, z" : ""}`, [utilisateur, reference.id], ex);
  if (!z || !memeContour(z, Number(reference.revision))) return null;
  const aire = z.aire_m2 === null ? null : Number(z.aire_m2);
  return { nom: z.nom, surfaceM2: aire !== null && Number.isFinite(aire) && aire >= 0 ? Math.round(aire) : null };
}

/**
 * Noms du site et des zones GeoData d'un contexte, lus pour leur seul propriétaire à la consultation : l'aperçu du
 * brouillon les montre à la place des identifiants techniques (visa du coordinateur, 22.12.2026). Jamais stockés,
 * jamais publiés ni exportés ; un nom absent n'est pas remplacé.
 */
export async function nomsContexteStudio05(ex: Executeur | undefined, utilisateur: string, contexte: ContexteSiteStudio05): Promise<Record<string, string>> {
  const noms: Record<string, string> = {};
  const [site] = await requete<{ nom: string }>(`SELECT nom FROM sites_projet WHERE id = $1 AND proprietaire_id = $2`,
    [contexte.site.id, utilisateur], ex);
  if (site?.nom?.trim()) noms[contexte.site.id] = site.nom;
  const ids = contexte.perimetres.filter(p => p.role !== "parcelle-juridique" && !p.estimee).map(p => p.geometrie.id);
  if (ids.length > 0) {
    const zones = await requete<{ id: string; nom: string }>(`
      SELECT z.id, z.nom FROM geodata_zones z
      JOIN geodata_espaces e ON e.id = z.espace_id
      WHERE e.proprietaire_id = $1 AND e.type = 'personnel' AND z.id = ANY($2::text[])`, [utilisateur, ids], ex);
    for (const z of zones) if (z.nom?.trim()) noms[z.id] = z.nom;
  }
  return noms;
}

/**
 * E90 : contour de la zone d'étude d'une sélection, en mètres depuis son propre centre (x vers l'est, y vers le nord),
 * pour le dessin d'une publication. Même portée que `zoneEtudePubliee`. Les détails plus fins que le dessin (un deux
 * millième de l'étendue) sont omis. `null` si la zone ne se relit plus, ou si son contour n'est pas une surface.
 */
export async function contourZoneEtude(ex: Executeur | undefined, utilisateur: string, selection: SelectionContexteStudio05 | null): Promise<ContourForme | null> {
  const reference = selection?.zones.find(({ role }) => role === "zone-etude")?.zone;
  if (!reference) return null;
  const [z] = await requete<{ revision: number; revision_geometrie: number | null; forme: { type?: unknown; coordinates?: unknown } | null }>(`
    WITH zone AS (
      SELECT z.revision, z.revision_geometrie, z.geom, ST_Centroid(z.geom) AS centre
        FROM geodata_zones z JOIN geodata_espaces e ON e.id = z.espace_id
       WHERE e.proprietaire_id = $1 AND e.type = 'personnel' AND e.etat = 'actif'
         AND z.id = $2 AND z.nature = 'zone' AND z.etat = 'active'
    ), plane AS (
      SELECT zone.*, ST_Transform(geom, '+proj=aeqd +datum=WGS84 +units=m +no_defs +lat_0=' || ST_Y(centre) || ' +lon_0=' || ST_X(centre)) AS plan FROM zone
    ), centree AS (
      SELECT plane.*, ST_Translate(plan, -(ST_XMin(plan) + ST_XMax(plan)) / 2, -(ST_YMin(plan) + ST_YMax(plan)) / 2) AS locale,
             GREATEST(ST_XMax(plan) - ST_XMin(plan), ST_YMax(plan) - ST_YMin(plan)) / 2000 AS pas FROM plane
    )
    SELECT revision, revision_geometrie, ST_AsGeoJSON(ST_Force2D(ST_SimplifyPreserveTopology(locale, pas)), 2)::jsonb AS forme FROM centree`,
  [utilisateur, reference.id], ex);
  if (!z || !memeContour(z, Number(reference.revision))) return null;
  return lireContourForme(z.forme?.type === "Polygon" ? [z.forme.coordinates] : z.forme?.type === "MultiPolygon" ? z.forme.coordinates : null);
}
