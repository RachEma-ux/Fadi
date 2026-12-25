/**
 * Découpage territorial (lot H, D-GD-28) : lecture seule de `geodata_pays` et `geodata_territoires`, chargés en base par
 * la chaîne d'import depuis des fiches qualifiées. Indépendant des couches et des cartes : la barre territoriale de
 * l'interface s'en sert en permanence. Aucun pays n'est connu du code : seul ce qui est en base est servi.
 *   GET /territoires                         pays chargés et leurs niveaux (nom, nombre d'unités)
 *   GET /territoires/recherche?q=…           unités de tout niveau et lieux nommés des couches publiées, par leur nom
 *   GET /territoires/:pays/unites?parent=…   unités du premier niveau, ou enfants d'une unité (triées par nom)
 *   GET /territoires/:pays/unites/:code      une unité : ancêtres, emprise, contour simplifié pour l'affichage, attribution
 *   GET /territoires/version/:versionId/unites/:code   la même, retrouvée par la version de sa couche (pays déduit)
 *   GET /territoires/:pays/point?lon=&lat=   unités du pays qui contiennent un point, de la plus élémentaire à la plus
 *                                            globale (sélection par nombre de clics sur une carte vierge, D-GD-34)
 *   GET /territoires/:pays/decoupage         découpage administratif en base (D-GD-42) : niveaux (rang, noms, couche) et
 *                                            liens parent → enfant de toutes les entités, pour l'interface
 * Seules les unités d'une version de référence **publiée** et consultable sont servies : une version retirée disparaît
 * de la navigation sans attendre un nouveau chargement.
 */
import { Router } from "express";
import type { LieuTrouve, RechercheTerritoriale, UniteTrouvee } from "@parcours/geodata-model";
import { erreur, requete, transaction, VERSION_CONSULTABLE, VERSION_SOURCE_PRIX_AUTORISEE, type Executeur } from "../../lib/geodata/acces.js";
import { lectureAPosition, nombreDemande, parametresLecture } from "../../lib/geodata/nombre-demande.js";
import { DERNIERE_VERSION } from "./consultation.js";

export const territoiresRouter = Router();

const PAYS = /^[A-Z]{2}$/;
const CODE = /^[A-Za-z0-9:._-]{1,64}$/;
const VERSION = /^[A-Za-z0-9_-]{1,80}$/;
/** Unités servies : version de référence publiée, consultation autorisée (comme `VERSION_CONSULTABLE` sans espace). */
const T = `(SELECT t.* FROM geodata_territoires t JOIN geodata_versions v ON v.id = t.version_id
  WHERE v.etat = 'publiee' AND v.espace_id IS NULL AND v.droits->>'consultation' = 'autorise' AND ${VERSION_SOURCE_PRIX_AUTORISEE("v")})`;

territoiresRouter.get("/territoires", async (_req, res) => {
  const pays = await requete<{ code: string; nom: string; niveaux: Record<string, { singulier: string; pluriel: string }> }>("SELECT code, nom, niveaux FROM geodata_pays ORDER BY nom");
  const comptes = await requete<{ pays: string; rang: number; n: number; versions: string[] }>(`SELECT pays, rang, count(*)::int AS n, array_agg(DISTINCT version_id) AS versions FROM ${T} x GROUP BY pays, rang`);
  res.json({
    pays: pays.map((p) => ({
      code: p.code, nom: p.nom,
      niveaux: Object.entries(p.niveaux).map(([r, n]) => ({ rang: Number(r), singulier: n.singulier, pluriel: n.pluriel, unites: comptes.find((c) => c.pays === p.code && c.rang === Number(r))?.n ?? 0 }))
        .filter((n) => n.unites > 0).sort((a, b) => a.rang - b.rang),
      versions: [...new Set(comptes.filter((c) => c.pays === p.code).flatMap((c) => c.versions))].sort(),
    })).filter((p) => p.niveaux.length > 0),
  });
});

territoiresRouter.get("/territoires/contours-pays", async (_req, res) => {
  const pays = await requete<{ code: string; geometrie: string; attributions: string[]; centre: [number, number] }>(
    `WITH niveaux AS (
       SELECT t.*, min(t.rang) OVER (PARTITION BY t.pays) AS premier_rang FROM ${T} t
     ), contours AS (
       SELECT t.pays AS code, ST_SimplifyPreserveTopology(ST_Union(t.geom), 0.02) AS geom,
              array_agg(DISTINCT v.attribution) AS attributions
         FROM niveaux t JOIN geodata_versions v ON v.id = t.version_id
        WHERE t.rang = t.premier_rang GROUP BY t.pays
     )
     SELECT code, ST_AsGeoJSON(geom, 5) AS geometrie, attributions,
            json_build_array(ST_X(centre), ST_Y(centre)) AS centre
       FROM contours CROSS JOIN LATERAL (SELECT ST_PointOnSurface(geom) AS centre) p ORDER BY code`);
  res.json({ pays: pays.map((p) => ({ ...p, geometrie: JSON.parse(p.geometrie) as unknown })) });
});

lectureAPosition(territoiresRouter, "/territoires/point", async (req, res) => {
  const p = parametresLecture(req), lon = nombreDemande(p["lon"]), lat = nombreDemande(p["lat"]);
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90) {
    return erreur(res, 400, "invalid_input", "Coordonnées lon / lat attendues (WGS 84).");
  }
  const pays = await requete<{ code: string }>(
    `SELECT DISTINCT p.code FROM ${T} t JOIN geodata_pays p ON p.code = t.pays
     WHERE ST_Intersects(t.geom, ST_SetSRID(ST_MakePoint($1, $2), 4326)) ORDER BY p.code LIMIT 2`, [lon, lat]);
  res.json({ pays: pays.length === 1 ? pays[0]?.code : null });
});

const emprise = "json_build_array(ST_XMin(e), ST_YMin(e), ST_XMax(e), ST_YMax(e))";

/** Nom comparé sans accent, casse, tiret ni apostrophe : « Sidi-Kacem », « sidi kacem ». */
export const COMPARE = (x: string) => `btrim(regexp_replace(regexp_replace(lower(normalize(${x}, NFD)), '[\\u0300-\\u036f]', '', 'g'), '[[:punct:][:space:]’]+', ' ', 'g'))`;
/** Champs où chercher le nom d'un lieu, dans l'ordre où ils sont préférés à l'affichage. */
const NOMS_LIEU = ["nom", ...["name:fr", "name", "name:en", "name:ar", "nom_osm"].map((k) => `(proprietes ->> '${k}')`)];
/**
 * Expression de la colonne calculée `geodata_objets.noms_compares` (migration 0198) : les noms d'un lieu dans l'ordre de
 * `NOMS_LIEU`, comparés, chacun sur sa ligne et précédé d'une espace. Un essai vérifie que la migration écrit la même.
 */
export const NOMS_COMPARES = NOMS_LIEU.map((n) => `E'\\n ' || coalesce(${COMPARE(n)}, '')`).join(" || ");
/** Premier nom qui convient, lu dans `noms_compares` sans le découper : 0 il est la saisie, 1 il commence par elle, 2 un de ses mots. */
const ACCORD = `CASE WHEN substr(o.noms_compares, strpos(o.noms_compares, ' ' || $1) - 1, 1) <> E'\\n' THEN 2
  WHEN substr(o.noms_compares || E'\\n', strpos(o.noms_compares, ' ' || $1) + 1 + length($1), 1) = E'\\n' THEN 0 ELSE 1 END`;
const TROUVES = 12;
type LigneUnite = { pays: string; nomPays: string; code: string; nom: string; rang: number; niveau: string | null; emprise: [number, number, number, number] };
const cleUnite = (u: { pays: string; code: string }) => `${u.pays} ${u.code}`;

/** Ancêtres de plusieurs unités en une lecture, du plus global au plus proche ; remontée comme dans `unite`. */
async function ancetresDe(unites: readonly LigneUnite[], db: Executeur): Promise<Map<string, string[]>> {
  const noms = new Map<string, string[]>();
  if (!unites.length) return noms;
  const seules = [...new Map(unites.map((u) => [cleUnite(u), u])).values()];
  const lignes = await requete<{ pays: string; depart: string; nom: string }>(
    `WITH RECURSIVE t AS (SELECT pays, code, nom, rang, parent_code FROM ${T} x), a AS (
       SELECT d.pays, d.code AS depart, d.rang, d.parent_code, NULL::text AS nom FROM unnest($1::text[], $2::text[], $3::int[]) q (pays, code, rang)
         JOIN t d ON d.pays = q.pays AND d.code = q.code AND d.rang = q.rang
       UNION ALL
       SELECT a.pays, a.depart, t.rang, t.parent_code, t.nom FROM t JOIN a ON t.pays = a.pays AND t.code = a.parent_code AND t.rang < a.rang
     ) SELECT pays, depart, nom FROM a WHERE nom IS NOT NULL ORDER BY rang`,
    [seules.map((u) => u.pays), seules.map((u) => u.code), seules.map((u) => u.rang)], db);
  for (const l of lignes) {
    const cle = cleUnite({ pays: l.pays, code: l.depart });
    noms.set(cle, [...(noms.get(cle) ?? []), l.nom]);
  }
  return noms;
}

/**
 * Recherche par le nom dans ce qui est en base : unités de tous les niveaux, puis lieux nommés des couches communes
 * publiées ; la saisie commence un mot du nom. Aucune couche privée, aucun service extérieur. Un lieu qui porte le code d'une unité servie et
 * qui la touche est cette unité : il n'est pas répété. Deux unités d'un même code dans un pays : la plus globale, celle que `/unites/:code` rend.
 */
async function chercherParNom(cherche: string, db: Executeur): Promise<RechercheTerritoriale> {
  const ordre = "(n = $1) DESC, (left(n, length($1)) = $1) DESC";
  /** Premier des noms dont un mot commence par la saisie : `n` comparé, `brut` tel qu'écrit en base, `place` 1 = nom affiché. */
  const nomTrouve = (noms: string) => `LATERAL (SELECT brut, place, n FROM (SELECT brut, place, ${COMPARE("brut")} AS n FROM unnest(ARRAY[${noms}]) WITH ORDINALITY x (brut, place) WHERE brut IS NOT NULL) x
    WHERE strpos(' ' || n, ' ' || $1) > 0 ORDER BY place LIMIT 1) m`;
  const autreNom = `CASE WHEN m.place > 1 THEN m.brut END AS "autreNom"`;
  const NIVEAU = "p.niveaux -> t.rang::text ->> 'singulier'";
  const unites = await requete<LigneUnite & { autreNom: string | null }>(
    `SELECT x.pays, x."nomPays", x.code, x.nom, x.rang, x.niveau, x."autreNom", ${emprise} AS emprise
       FROM (SELECT t.pays, p.nom AS "nomPays", t.code, t.nom, t.rang, ${NIVEAU} AS niveau, m.n, ${autreNom}, ST_Envelope(t.geom) AS e
               FROM (SELECT u.*, row_number() OVER (PARTITION BY u.pays, u.code ORDER BY u.rang) AS place FROM ${T} u) t
               JOIN geodata_pays p ON p.code = t.pays
               LEFT JOIN geodata_entites_administratives a ON a.pays = t.pays AND a.code = t.code
               LEFT JOIN LATERAL (SELECT o.proprietes ->> 'nom_contour' AS nom FROM geodata_couches c JOIN geodata_objets o ON o.couche_id = c.id AND o.code = t.code WHERE c.version_id = t.version_id LIMIT 1) c ON true
               JOIN ${nomTrouve("t.nom, c.nom, a.nom_ar")} ON true
              WHERE t.place = 1) x
      ORDER BY ${ordre}, rang, nom, pays, code LIMIT ${TROUVES + 1}`, [cherche], db);
  // Le lien vers l'unité est celui que la donnée déclare (`code_hcp`), sinon l'unité la plus fine qui contient le lieu.
  const lieux = await requete<{ nom: string; autreNom: string | null; source: string; couche: string; attribution: string; lon: number; lat: number; u: LigneUnite | null }>(
    `SELECT l.nom, l."autreNom", l.source, l.couche, l.attribution, ST_X(l.p) AS lon, ST_Y(l.p) AS lat, u.u
       FROM (SELECT o.nom, r.accord, CASE WHEN x.place > 1 THEN (ARRAY[${NOMS_LIEU.map((n) => n.replace("proprietes", "o.proprietes").replace(/^nom$/, "o.nom")).join(", ")}])[x.place] END AS "autreNom",
                    r.source, r.couche, r.attribution, o.proprietes ->> 'code_hcp' AS declare, ST_PointOnSurface(o.geom) AS p
               FROM (WITH servies AS MATERIALIZED (
                       SELECT c.id, c.titre AS couche, s.cle AS source, v.attribution
                         FROM geodata_couches c JOIN geodata_versions v ON v.id = c.version_id JOIN geodata_sources s ON s.id = v.source_id
                        WHERE v.espace_id IS NULL AND ${VERSION_CONSULTABLE("v", "NULL")} AND ${DERNIERE_VERSION("v", "NULL")}
                          AND NOT EXISTS (SELECT 1 FROM geodata_territoires t WHERE t.version_id = v.id))
                     SELECT x.id, x.accord, x.couche, x.source, x.attribution
                       FROM (SELECT o.id, o.nom, ${ACCORD} AS accord, c.couche, c.source, c.attribution
                               FROM geodata_objets o JOIN servies c ON c.id = o.couche_id
                              WHERE o.noms_compares LIKE '% ' || $1 || '%' AND btrim(o.nom) <> '' AND o.geom IS NOT NULL
                                AND NOT (o.code IN (SELECT t.code FROM ${T} t) AND EXISTS (SELECT 1 FROM ${T} t WHERE t.code = o.code AND ST_Intersects(t.geom, o.geom)))
                             OFFSET 0) x -- filtrés d'abord, puis les premiers gardés : sans cette barrière, tous sont triés
                      ORDER BY x.accord, length(x.nom), x.nom, x.couche, x.id LIMIT ${TROUVES * 5}) r
               JOIN geodata_objets o ON o.id = r.id
               CROSS JOIN LATERAL (SELECT cardinality(string_to_array(left(o.noms_compares, strpos(o.noms_compares, ' ' || $1)), E'\\n')) - 1 AS place) x) l
       LEFT JOIN LATERAL (
         SELECT json_build_object('pays', t.pays, 'nomPays', p.nom, 'code', t.code, 'nom', t.nom, 'rang', t.rang, 'niveau', ${NIVEAU},
                  'emprise', json_build_array(ST_XMin(t.geom), ST_YMin(t.geom), ST_XMax(t.geom), ST_YMax(t.geom))) AS u
           FROM ${T} t JOIN geodata_pays p ON p.code = t.pays WHERE ST_Intersects(t.geom, l.p)
          ORDER BY (t.code IS NOT DISTINCT FROM l.declare) DESC, t.rang DESC, t.pays, t.code LIMIT 1) u ON true
      ORDER BY l.accord, length(l.nom), l.nom, l.couche, lon, lat`, [cherche], db);
  // Un canal ou une route tient en plusieurs objets du même nom : une ligne par nom, couche et unité.
  const vus = new Set<string>();
  const distincts = lieux.filter((l) => {
    const cle = JSON.stringify([l.nom, l.couche, l.u && cleUnite(l.u)]);
    return !vus.has(cle) && !!vus.add(cle);
  });
  const ancetres = await ancetresDe([...unites, ...distincts.slice(0, TROUVES).flatMap((l) => l.u ?? [])], db);
  const trouvee = (u: LigneUnite): UniteTrouvee => ({ ...u, ancetres: ancetres.get(cleUnite(u)) ?? [] });
  return {
    unites: unites.slice(0, TROUVES).map((u) => ({ ...trouvee(u), autreNom: u.autreNom })),
    lieux: distincts.slice(0, TROUVES).map((l): LieuTrouve => ({ nom: l.nom, autreNom: l.autreNom, source: l.source, couche: l.couche, attribution: l.attribution, point: [l.lon, l.lat], unite: l.u && trouvee(l.u) })),
    suite: unites.length > TROUVES || distincts.length > TROUVES || lieux.length === TROUVES * 5,
  };
}

/** Au-delà de 5 s par requête, la recherche s'arrête et le dit. */
territoiresRouter.get("/territoires/recherche", async (req, res) => {
  const q = typeof req.query["q"] === "string" ? req.query["q"].trim().slice(0, 120) : "";
  if (q.length < 2) return erreur(res, 400, "invalid_input", "Saisissez au moins deux caractères.", { champs: ["q"] });
  const [saisie] = await requete<{ q: string }>(`SELECT ${COMPARE("$1::text")} AS q`, [q]);
  const cherche = saisie?.q ?? "";
  if (!cherche) return void res.json({ unites: [], lieux: [], suite: false } satisfies RechercheTerritoriale);
  const resultat = await transaction(async (db) => {
    // Compiler ces requêtes (JIT) coûte plus d'une seconde et n'en fait gagner aucune.
    await db.query("SET LOCAL statement_timeout = '5s'; SET LOCAL jit = off");
    return chercherParNom(cherche, db);
  }, "lecture-coherente").catch((e: unknown) => {
    if (e && typeof e === "object" && "code" in e && e.code === "57014") return null;
    throw e;
  });
  if (!resultat) return erreur(res, 503, "delai", "La recherche a pris trop de temps : précisez le nom, puis réessayez.");
  res.json(resultat);
});

/**
 * Unités du pays contenant un point (D-GD-34), de la plus élémentaire (rang le plus grand) à la plus globale, avec la
 * couche de leur version (fiche d'objet). Un point hors du découpage du pays rend une liste vide : aucune sélection.
 */
lectureAPosition(territoiresRouter, "/territoires/:pays/point", async (req, res) => {
  const pays = req.params["pays"]!, p = parametresLecture(req);
  const lon = nombreDemande(p["lon"]), lat = nombreDemande(p["lat"]);
  if (!PAYS.test(pays)) return erreur(res, 400, "invalid_input", "Pays invalide.");
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90) return erreur(res, 400, "invalid_input", "Coordonnées lon / lat attendues (WGS 84).");
  const unites = await requete<{ pays: string; code: string; nom: string; rang: number; versionId: string; coucheId: string }>(
    `SELECT t.pays, t.code, t.nom, t.rang, t.version_id AS "versionId", c.id AS "coucheId"
       FROM ${T} t JOIN geodata_couches c ON c.version_id = t.version_id
      WHERE t.pays = $1 AND ST_Intersects(t.geom, ST_SetSRID(ST_MakePoint($2, $3), 4326))
      ORDER BY t.rang DESC, t.code`, [pays, lon, lat]);
  res.json({ unites });
});

territoiresRouter.get("/territoires/:pays/unites", async (req, res) => {
  const pays = req.params.pays;
  const parent = typeof req.query["parent"] === "string" ? req.query["parent"] : null;
  if (!PAYS.test(pays) || (parent !== null && !CODE.test(parent))) return erreur(res, 400, "invalid_input", "Pays ou unité invalide.");
  const lignes = parent === null
    ? await requete<{ code: string; nom: string; rang: number; emprise: number[] }>(
      `SELECT code, nom, rang, ${emprise} AS emprise FROM (SELECT code, nom, rang, ST_Envelope(geom) AS e FROM ${T} t
        WHERE pays = $1 AND rang = (SELECT min(rang) FROM ${T} m WHERE pays = $1)) x ORDER BY nom`, [pays])
    : await requete<{ code: string; nom: string; rang: number; emprise: number[] }>(
      `SELECT code, nom, rang, ${emprise} AS emprise FROM (
         SELECT t.code, t.nom, t.rang, ST_Envelope(t.geom) AS e FROM ${T} t
          JOIN ${T} p ON p.pays = t.pays AND p.code = $2 AND p.rang < t.rang
          WHERE t.pays = $1 AND t.parent_code = $2) x ORDER BY rang, nom`, [pays, parent]);
  res.json({ unites: lignes });
});

/** Détail d'une unité (pays connu, ou retrouvé par la version de sa couche). */
async function unite(res: import("express").Response, filtre: { pays: string } | { versionId: string }, code: string, rang: number | null) {
  // Contour tel qu'en base (D-GD-33 : aucune simplification propre, pour qu'il se superpose exactement aux tuiles des
  // couches de limites, qui partagent la même topologie) ; la géométrie de référence reste intacte.
  const [u] = await requete<{ pays: string; code: string; nom: string; rang: number; parent_code: string | null; emprise: number[]; contour: string; attribution: string; versionId: string; coucheId: string }>(
    `SELECT t.pays, t.code, t.nom, t.rang, t.parent_code, ${emprise} AS emprise,
            ST_AsGeoJSON(t.geom, 6) AS contour,
            v.attribution, v.id AS "versionId", c.id AS "coucheId"
       FROM (SELECT *, ST_Envelope(geom) AS e FROM ${T} x
              WHERE ${"pays" in filtre ? "pays = $1" : "version_id = $1"} AND code = $2 AND ($3::int IS NULL OR rang = $3) ORDER BY rang LIMIT 1) t
       JOIN geodata_versions v ON v.id = t.version_id JOIN geodata_couches c ON c.version_id = v.id`, ["pays" in filtre ? filtre.pays : filtre.versionId, code, rang]);
  if (!u) return erreur(res, 404, "not_found", "Unité absente du découpage territorial en base.");
  // Ancêtres : remontée par le lien parent → enfant (D-GD-42 : la profondeur varie selon l'endroit), du plus haut au plus
  // proche ; un parent d'un rang qui n'est pas plus global arrête la remontée (jamais de boucle).
  const ancetres = await requete<{ code: string; nom: string; rang: number }>(
    `WITH RECURSIVE a AS (
       SELECT code, nom, rang, parent_code FROM ${T} t0 WHERE pays = $1 AND rang < $2 AND code = $3
       UNION ALL
       SELECT t.code, t.nom, t.rang, t.parent_code FROM ${T} t JOIN a ON t.pays = $1 AND t.rang < a.rang AND t.code = a.parent_code
     ) SELECT code, nom, rang FROM a ORDER BY rang`, [u.pays, u.rang, u.parent_code]);
  const [enfants] = await requete<{ n: number }>(`SELECT count(*)::int AS n FROM ${T} t WHERE pays = $1 AND rang > $2 AND parent_code = $3`, [u.pays, u.rang, u.code]);
  res.json({ pays: u.pays, code: u.code, nom: u.nom, rang: u.rang, emprise: u.emprise, ancetres, enfants: enfants?.n ?? 0, contour: JSON.parse(u.contour), attribution: u.attribution, versionId: u.versionId, coucheId: u.coucheId });
}
const rangDemande = (q: unknown) => (typeof q === "string" && /^[1-9]\d{0,2}$/.test(q) ? Number(q) : null);

territoiresRouter.get("/territoires/version/:versionId/unites/:code", async (req, res) => {
  const { versionId, code } = req.params;
  if (!VERSION.test(versionId) || !CODE.test(code)) return erreur(res, 400, "invalid_input", "Version ou unité invalide.");
  await unite(res, { versionId }, code, rangDemande(req.query["rang"]));
});

territoiresRouter.get("/territoires/:pays/unites/:code", async (req, res) => {
  const { pays, code } = req.params;
  if (!PAYS.test(pays) || !CODE.test(code)) return erreur(res, 400, "invalid_input", "Pays ou unité invalide.");
  await unite(res, { pays }, code, rangDemande(req.query["rang"]));
});

/**
 * Découpage administratif en base (D-GD-42) : niveaux (du plus global au plus fin, avec la couche publiée de leur fiche)
 * et liens parent → enfant des entités non retirées. L'interface en tire rangs, parents et niveaux réels d'un endroit,
 * sans aucune règle écrite dans son code. Un pays sans découpage importé rend des listes vides.
 */
territoiresRouter.get("/territoires/:pays/decoupage", async (req, res) => {
  const pays = req.params.pays;
  if (!PAYS.test(pays)) return erreur(res, 400, "invalid_input", "Pays invalide.");
  const niveaux = await requete<{ code: string; rang: number; singulier: string; pluriel: string; fiche: string | null; coucheId: string | null }>(
    `SELECT n.code, n.rang, n.singulier, n.pluriel, n.fiche_cle AS fiche,
            (SELECT c.id FROM geodata_sources s JOIN geodata_versions v ON v.source_id = s.id JOIN geodata_couches c ON c.version_id = v.id
              WHERE s.cle = n.fiche_cle AND s.espace_id IS NULL AND v.espace_id IS NULL AND v.etat = 'publiee' AND v.droits->>'consultation' = 'autorise' AND ${VERSION_SOURCE_PRIX_AUTORISEE("v")}
              ORDER BY v.publiee_le DESC NULLS LAST LIMIT 1) AS "coucheId"
       FROM geodata_niveaux_administratifs n WHERE n.pays = $1 ORDER BY n.rang`, [pays]);
  const entites = await requete<{ code: string; parent: string | null; niveau: string }>(
    "SELECT code, parent_code AS parent, niveau FROM geodata_entites_administratives WHERE pays = $1 AND retire_le IS NULL ORDER BY code", [pays]);
  res.json({ pays, niveaux, entites });
});
