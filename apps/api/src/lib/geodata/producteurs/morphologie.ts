/**
 * Fiches « plein/vide » et « morphologie » : bâtiments d'une couche publiée, mesurés sur le contour exact de la zone. Les
 * surfaces suivent la mesure de couverture polygonale déjà en service (`ratio-spatial.ts`). Un endroit sans bâtiment n'est
 * dit vide que dans l'emprise que la source déclare couvrir.
 */
import { definitionMorphologie, definitionPleinVide, mesurerMorphologie, mesurerPleinVide, PARAMETRES_BATI, rubrique, type DessinPleinVide,
  type NomAnalyse, type ResultatAnalyse, type RubriqueAnalyse, type SourceAnalyse } from "@parcours/geodata-model";
import { sourcesProvisoiresAdmises } from "../provisoires.js";
import { ferme, surLaZone, type Lecture, type Producteur } from "./contrat.js";

export const MOTIFS_BATI = {
  source: "Aucune couche de bâtiments publiée, qualifiée et autorisée ne renseigne cette zone.",
  volume: "Trop de bâtiments dans la zone pour une mesure à la demande.",
  voisins: "Trop de bâtiments superposés ou voisins pour une mesure à la demande.",
  geometrie: "Des bâtiments de la source ont un contour invalide : rien n’est mesuré.",
  couverture: "La source ne déclare pas la partie qu’elle couvre : l’absence de bâtiment ne prouve pas un vide.",
  horsCouverture: "La zone est hors de la partie couverte par la source.",
  aucun: "Aucun bâtiment de la source dans cette zone.",
  incoherence: "Les surfaces mesurées se contredisent.",
} as const;
const COUVERTURE_NON_DECLAREE = "Couverture de la source non déclarée : il peut manquer des bâtiments.";
const PLAN_TROP_DETAILLE = "Plan trop détaillé pour être dessiné.";
const COUVERTURE_PARTIELLE = "Couverture partielle : il peut manquer des bâtiments hors de la partie couverte.";

interface Couche { id: string; source: SourceAnalyse; declaree: boolean }

/**
 * Couche de bâtiments qui renseigne le mieux la zone : dernière version consultable, qualifiée, réelle, avec le droit de
 * calcul, qui se déclare bâtie (balise `building` exposée) et couvre une part de la zone ou, sans couverture déclarée, y a un
 * objet. À part égale, la plus récente.
 */
async function choisirCouche({ ex, zone }: Lecture): Promise<Couche | null> {
  // Même prédicat que VERSION_CONSULTABLE, écrit une fois pour les deux usages dans la requête.
  const { rows: [c] } = await ex.query(`
    WITH z AS (SELECT ST_SetSRID(ST_GeomFromGeoJSON($1), 4326) AS g),
    e AS (SELECT espace_id AS id FROM geodata_zones WHERE id=$2),
    versions_consultables AS NOT MATERIALIZED (
      SELECT v.* FROM geodata_versions v CROSS JOIN e
      WHERE v.etat = 'publiee'
        AND ((v.espace_id IS NULL AND v.droits->>'consultation' = 'autorise' AND ($3::boolean OR v.qualification = 'qualifiee'))
          OR v.espace_id = e.id)
        AND NOT EXISTS (SELECT 1 FROM geodata_sources gsp JOIN geodata_prix_sources psp ON psp.fiche_geodata = gsp.cle
          WHERE gsp.id = v.source_id AND gsp.espace_id IS NULL
            AND NOT ((psp.statut IN ('active', 'autorisee') AND psp.licence IS NOT NULL AND psp.empreinte_registre IS NOT NULL
              AND (statement_timestamp() AT TIME ZONE 'Europe/Zurich')::date >= psp.revue_le
              AND (statement_timestamp() AT TIME ZONE 'Europe/Zurich')::date < psp.revue_avant) IS TRUE)))
    SELECT c.id, s.titre AS nom, v.id AS version, v.libelle, v.empreinte, v.publiee_le, v.periode, v.licence, v.attribution,
      v.emprise_couverte IS NOT NULL AS declaree
    FROM geodata_couches c JOIN versions_consultables v ON v.id=c.version_id JOIN geodata_sources s ON s.id=v.source_id CROSS JOIN z
    WHERE v.qualification='qualifiee' AND NOT v.synthetique AND c.type_geometrie='polygone'
      AND c.proprietes_exposees @> '["building"]'::jsonb AND v.droits->>'consultation'='autorise' AND v.droits->>'calcul'='autorise'
      AND NOT EXISTS (SELECT 1 FROM versions_consultables r WHERE r.source_id=v.source_id AND r.publiee_le>v.publiee_le)
      -- Une surface commune est exigée : une couverture qui ne touche la zone que par un bord ne la renseigne pas.
      AND CASE WHEN v.emprise_couverte IS NOT NULL THEN ST_Relate(v.emprise_couverte, z.g, '2********')
        ELSE EXISTS (SELECT 1 FROM geodata_objets o WHERE o.couche_id=c.id AND o.geom && z.g AND ST_Intersects(o.geom, z.g)) END
    ORDER BY coalesce(ST_Area(ST_Transform(ST_Intersection(v.emprise_couverte, z.g), 6933)), 0) DESC, v.publiee_le DESC, c.id LIMIT 1`, [zone.geo, zone.id, sourcesProvisoiresAdmises()]);
  return c ? { id: c.id as string, declaree: c.declaree === true, source: { nom: c.nom as string, edition: (c.libelle as string | null) ?? null,
    publieeLe: new Date(c.publiee_le as string).toISOString(), version: c.version as string, empreinte: c.empreinte as string,
    periode: (c.periode as string | null) ?? null, licence: c.licence as string, attribution: c.attribution as string } } : null;
}

/** Objets de l'enveloppe de la zone, comptés avant toute mesure : trop nombreux ou invalides, ils ferment la fiche. */
async function motifObjets({ ex, zone }: Lecture, couche: Couche): Promise<string | null> {
  // Validation WGS 84 de polygoneMetrique sur la colonne géométrique fixe des objets.
  const { rows: [n] } = await ex.query(`WITH z AS (SELECT ST_SetSRID(ST_GeomFromGeoJSON($1), 4326) AS g)
    SELECT count(*)::int AS n, count(*) FILTER (WHERE (CASE WHEN ST_SRID(o.geom) = 4326 AND NOT ST_IsEmpty(o.geom)
      AND ST_GeometryType(o.geom) IN ('ST_Polygon', 'ST_MultiPolygon') AND ST_IsValid(o.geom)
      AND ST_XMin(o.geom) >= -180 AND ST_XMax(o.geom) <= 180
      AND ST_YMin(o.geom) >= -86 AND ST_YMax(o.geom) <= 86 AND ST_XMax(o.geom) - ST_XMin(o.geom) < 180
      THEN ST_Transform(o.geom, 6933) END) IS NULL)::int AS invalides
    FROM (SELECT k.geom FROM geodata_objets k, z WHERE k.couche_id=$2 AND k.geom && z.g LIMIT $3) o`, [zone.geo, couche.id, PARAMETRES_BATI.objetsMax + 1]);
  return n.n > PARAMETRES_BATI.objetsMax ? MOTIFS_BATI.volume : n.invalides > 0 ? MOTIFS_BATI.geometrie : null;
}

type Declaration = Omit<Producteur, "lire">;
const producteur = (p: Declaration, mesurer: (l: Lecture, c: Couche) => Promise<ResultatAnalyse>): Producteur => ({ ...p, lire: async (l) => {
  const couche = await choisirCouche(l);
  const motif = couche ? await motifObjets(l, couche) : MOTIFS_BATI.source;
  return motif === null ? mesurer(l, couche!) : ferme(p.analyse, motif);
} });

const nombre = (v: unknown) => (v === null || v === undefined ? null : Number(v));

const PLEIN_VIDE = { analyse: "plein/vide" as NomAnalyse, methode: { id: definitionPleinVide.id, version: definitionPleinVide.version }, droits: ["calcul"] } as const satisfies Declaration;
export const pleinVide = producteur(PLEIN_VIDE, async (l, couche) => {
  const { rows: [r] } = await l.ex.query(`
    WITH zone_wgs AS (SELECT ST_SetSRID(ST_GeomFromGeoJSON($1), 4326) AS g),
    z AS MATERIALIZED (SELECT ST_Transform(g, 6933) AS g FROM zone_wgs),
    bati AS MATERIALIZED (SELECT coalesce(ST_Union(ST_Transform(o.geom, 6933)), ST_GeomFromText('POLYGON EMPTY', 6933)) AS g
      FROM geodata_objets o CROSS JOIN zone_wgs WHERE o.couche_id=$2 AND o.geom && zone_wgs.g AND ST_Intersects(o.geom, zone_wgs.g)),
    couverte AS MATERIALIZED (SELECT ST_Intersection(ST_Transform(v.emprise_couverte, 6933), z.g) AS g
      FROM geodata_couches c JOIN geodata_versions v ON v.id=c.version_id CROSS JOIN z WHERE c.id=$2),
    -- Trous de l'union : une cour ne compte que si elle est entière dans la zone et dans la partie couverte.
    trous AS (SELECT ST_BuildArea(ST_ExteriorRing(t.geom)) AS g FROM bati b, LATERAL ST_Dump(b.g) d, LATERAL ST_DumpRings(d.geom) t WHERE t.path[1] > 0),
    -- Plan de la fiche : zone, plein et part inconnue, en mètres depuis le coin nord-ouest, simplifiés au deux-millième.
    plan AS (SELECT ST_Transform(z.g, p.proj) AS zone, ST_Transform(ST_CollectionExtract(ST_Intersection(bati.g, z.g), 3), p.proj) AS plein,
        ST_Transform(CASE WHEN couverte.g IS NULL THEN z.g ELSE ST_CollectionExtract(ST_Difference(z.g, couverte.g), 3) END, p.proj) AS inconnu
      FROM z CROSS JOIN bati CROSS JOIN couverte
      CROSS JOIN (SELECT format('+proj=laea +lat_0=%s +lon_0=%s +datum=WGS84 +units=m +no_defs',
        ST_Y(ST_Centroid(g)), ST_X(ST_Centroid(g))) AS proj FROM zone_wgs) p),
    cadre AS (SELECT ST_XMin(zone) AS x, ST_YMax(zone) AS y, ST_XMax(zone) - ST_XMin(zone) AS largeur, ST_YMax(zone) - ST_YMin(zone) AS hauteur FROM plan)
    SELECT ST_Area(z.g) AS zone, ST_Area(ST_Intersection(bati.g, z.g)) AS plein, ST_Area(couverte.g) AS couverte,
      CASE WHEN couverte.g IS NOT NULL THEN ST_Area(ST_Intersection(bati.g, couverte.g)) END AS plein_couvert,
      (SELECT coalesce(json_agg(ST_Area(ST_Difference(t.g, bati.g))), '[]') FROM trous t
        WHERE ST_CoveredBy(t.g, z.g) AND (couverte.g IS NULL OR ST_CoveredBy(t.g, couverte.g))) AS cours,
      cadre.largeur, cadre.hauteur,
      ST_AsSVG(ST_Translate(ST_SimplifyPreserveTopology(plan.zone, greatest(cadre.largeur, cadre.hauteur) / 2000), -cadre.x, -cadre.y), 0, 1) AS chemin_zone,
      ST_AsSVG(ST_Translate(ST_SimplifyPreserveTopology(plan.plein, greatest(cadre.largeur, cadre.hauteur) / 2000), -cadre.x, -cadre.y), 0, 1) AS chemin_plein,
      ST_AsSVG(ST_Translate(ST_SimplifyPreserveTopology(plan.inconnu, greatest(cadre.largeur, cadre.hauteur) / 2000), -cadre.x, -cadre.y), 0, 1) AS chemin_inconnu
    FROM z CROSS JOIN bati CROSS JOIN couverte CROSS JOIN plan CROSS JOIN cadre`, [l.zone.geo, couche.id]);
  const m = mesurerPleinVide({ zone: Number(r.zone), plein: Number(r.plein), couverte: nombre(r.couverte), pleinCouvert: nombre(r.plein_couvert), cours: (r.cours as unknown[]).map(Number) });
  if (!m) return ferme(PLEIN_VIDE.analyse, MOTIFS_BATI.incoherence);
  if (m.partCouverte === 0) return ferme(PLEIN_VIDE.analyse, MOTIFS_BATI.horsCouverture);
  const sources = [couche.source], sans = MOTIFS_BATI.couverture;
  const entiere = m.partCouverte === 100;
  const dessin: DessinPleinVide = { forme: "plan-plein-vide/1", largeurM: Number(r.largeur), hauteurM: Number(r.hauteur), zone: r.chemin_zone as string,
    plein: r.chemin_plein as string, inconnu: entiere ? "" : (r.chemin_inconnu as string),
    couverture: entiere ? "entière" : m.partCouverte === null ? "non déclarée" : "partielle" };
  // Un plan trop lourd n'est ni envoyé ni dégradé : les valeurs restent, et la fiche le dit.
  const lisible = dessin.zone.length + dessin.plein.length + dessin.inconnu.length <= PARAMETRES_BATI.planMax;
  return { ...(lisible && { dessin }), ...surLaZone(PLEIN_VIDE, l.zone, [
    rubrique("emprise-batie", m.pleinM2, "m²", sources, sans, [...manquesCouverture(m.partCouverte), ...(lisible ? [] : [PLAN_TROP_DETAILLE])]),
    rubrique("part-couverte", m.partCouverte, "%", sources, sans),
    rubrique("part-batie", m.partPleine, "%", sources, sans),
    rubrique("surface-vide", m.videM2, "m²", sources, sans),
    rubrique("part-vide", m.partVide, "%", sources, sans),
    rubrique("cours", m.cours, null, sources, sans),
    rubrique("surface-cours", m.coursM2, "m²", sources, sans),
  ]) };
});

const manquesCouverture = (part: number | null): string[] => (part === null ? [COUVERTURE_NON_DECLAREE] : part < 100 ? [COUVERTURE_PARTIELLE] : []);

/**
 * Règle le plan de cette seule requête. PostgreSQL ne connaît pas la taille des tables intermédiaires : il relirait tous
 * les bâtiments pour chaque paire (boucles écartées), ou toute la table des objets pour chaque bâtiment (lecture entière
 * écartée elle aussi, sinon elle vaut l'index à ses yeux). L'index spatial reste le seul chemin.
 * Réglages locaux à la transaction du calcul borné ; une erreur les retire avec le point de reprise.
 */
async function parIndex<T>(ex: Lecture["ex"], lire: () => Promise<T>): Promise<T> {
  const regler = (etat: "on" | "off") => ex.query("SELECT set_config('enable_nestloop', $1, true), set_config('enable_seqscan', $1, true)", [etat]);
  await regler("off");
  const r = await lire();
  await regler("on");
  return r;
}

const MORPHOLOGIE = { analyse: "morphologie" as NomAnalyse, methode: { id: definitionMorphologie.id, version: definitionMorphologie.version }, droits: ["calcul"] } as const satisfies Declaration;
export const morphologie = producteur(MORPHOLOGIE, async (l, couche) => {
  const { toleranceContactM: t, contactMinimalM: minimum, voisinsMax } = PARAMETRES_BATI;
  const { rows: [r] } = await parIndex(l.ex, () => l.ex.query(`
    WITH z AS MATERIALIZED (SELECT g,
      format('+proj=laea +lat_0=%s +lon_0=%s +datum=WGS84 +units=m +no_defs', ST_Y(ST_Centroid(g)), ST_X(ST_Centroid(g))) AS proj
      FROM (SELECT ST_SetSRID(ST_GeomFromGeoJSON($1), 4326) AS g) x),
    projetes AS MATERIALIZED (SELECT o.id, o.geom, ST_Area(ST_Transform(o.geom, 6933)) AS aire, ST_Transform(o.geom, z.proj) AS g
      FROM geodata_objets o CROSS JOIN z WHERE o.couche_id=$2 AND o.geom && z.g AND ST_Area(ST_Transform(ST_Intersection(o.geom, z.g), 6933)) > 0.000001),
    bati AS MATERIALIZED (SELECT *, ST_Boundary(g) AS bord, ST_Buffer(g, $3::double precision) AS large FROM projetes),
    -- Voisins possibles par l'index spatial des objets (0,00001°, plus large que la tolérance), puis contact mesuré. La
    -- comparaison de couche est écrite pour ne pas offrir l'index par couche, qui relirait toute la couche par bâtiment.
    voisins AS MATERIALIZED (SELECT a.id AS x, k.id AS y FROM bati a
      JOIN geodata_objets k ON k.geom && ST_Expand(a.geom, 0.00001) AND k.couche_id || ''=$2 AND a.id < k.id LIMIT $4),
    trop AS (SELECT count(*) > $5 AS oui FROM voisins),
    contacts AS (SELECT x, y FROM voisins JOIN bati a ON a.id=x JOIN bati b ON b.id=y WHERE NOT (SELECT oui FROM trop) AND ST_DWithin(a.g, b.g, $3::double precision)
      AND (ST_Length(ST_Intersection(a.bord, b.large)) >= $6::double precision OR ST_Area(ST_Intersection(a.g, b.g)) > $7::double precision)),
    couverte AS (SELECT ST_Area(ST_Transform(ST_Intersection(v.emprise_couverte, z.g), 6933)) / ST_Area(ST_Transform(z.g, 6933)) AS part
      FROM geodata_couches c JOIN geodata_versions v ON v.id=c.version_id CROSS JOIN z WHERE c.id=$2)
    SELECT (SELECT coalesce(json_agg(json_build_array(id, aire)), '[]') FROM bati) AS batiments, (SELECT coalesce(json_agg(json_build_array(x, y)), '[]') FROM contacts) AS contacts,
      (SELECT part FROM couverte) AS part, (SELECT oui FROM trop) AS trop`, [l.zone.geo, couche.id, t, voisinsMax + 1, voisinsMax, minimum, t * t]));
  if (r.trop) return ferme(MORPHOLOGIE.analyse, MOTIFS_BATI.voisins);
  const batiments = r.batiments as [string, number][], rang = new Map(batiments.map(([id], i) => [id, i]));
  // Un voisin entièrement hors de la zone n'a pas de rang : son contact n'est pas compté.
  const contacts = (r.contacts as [string, string][]).flatMap(([x, y]) => {
    const a = rang.get(x), b = rang.get(y);
    return a === undefined || b === undefined ? [] : [[a, b] as const];
  });
  const m = mesurerMorphologie(batiments.map(([, aire]) => aire), contacts);
  if (!m) return ferme(MORPHOLOGIE.analyse, MOTIFS_BATI.aucun);
  const brute = nombre(r.part), part = brute === null ? null : brute >= 1 - 1e-6 ? 100 : 100 * brute;
  const sources = [couche.source], rubriques: RubriqueAnalyse[] = [
    rubrique("batiments", m.batiments, null, sources, MOTIFS_BATI.aucun, manquesCouverture(part)),
    rubrique("ensembles-batis", m.ensembles, null, sources, MOTIFS_BATI.aucun),
    rubrique("batiments-accoles", m.accoles, null, sources, MOTIFS_BATI.aucun),
    rubrique("emprise-mediane", m.empriseMedianeM2, "m²", sources, MOTIFS_BATI.aucun),
    rubrique("plus-grand-ensemble", m.plusGrandEnsembleM2, "m²", sources, MOTIFS_BATI.aucun),
    rubrique("part-couverte", part, "%", sources, MOTIFS_BATI.couverture),
  ];
  return surLaZone(MORPHOLOGIE, l.zone, rubriques);
});
