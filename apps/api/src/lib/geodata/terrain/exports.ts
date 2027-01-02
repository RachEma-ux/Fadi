/**
 * Exports du terrain (plan v1.0, lot TER-04, Issue #381) : demandés par un compte (droits « export » et
 * « téléchargement » de la version, budget de pixels), **préparés en tâche de fond** par le travailleur terrain, puis
 * téléchargeables par le seul demandeur jusqu'à expiration (durée réglable).
 *
 *  - `geotiff` : fenêtre de l'**original numérique** (jamais d'un aperçu ni d'une tuile colorée), valeurs, repère et NoData
 *    conservés ; référence verticale ajoutée au repère (repère composé) quand elle est déclarée par un code, et écrite
 *    en métadonnées avec la source, la version, la qualité, la licence et l'attribution ;
 *  - `courbes-geojson` (WGS 84) et `courbes-dxf` (repère natif, R12, TER-D18) : courbes à l'équidistance demandée, jamais
 *    plus fine que la précision ne le permet (TER-D17), métadonnées complètes.
 *
 * Fond mondial (GWS-448) : mêmes droits, mêmes formats ; les cellules natives viennent du service terrain-distant (jamais
 * une copie entière), 4 millions au plus. Sans ce service, l'export échoue avec sa raison.
 * Ce module n'ouvre aucun pool.
 */
import { execFile } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { writeArrayBuffer } from "geotiff";
import type { Pool, PoolClient } from "pg";
import { type EmpriseExport, dxfCourbes, exportTropGrand, geojsonCourbes, LIMITE_POINTS_EXPORT_DISTANT, mesurerExport, MOTIFS_ECHEC_EXPORT, motifEchecExport, verifierEquidistance, type MetadonneesCourbes } from "@parcours/geodata-model";
import { connexionPerdue } from "../../../db/pool-options.js";
import { newId } from "../../ids.js";
import { avecControleAvantLecture, sitePriveActifCourant, sitePriveActifDuCompte } from "../confidentialite.js";
import { sqlIntersection } from "../intersection-sql.js";
import { empreinteFichier, type StockageTerrain } from "./stockage.js";
import { courbesExportDistantes, equidistanceDistante, ErreurDistante, grilleExportDistante, verifierDallesExport, type GrilleExport } from "./fond-mondial.js";
import { equidistanceExigeeVersion } from "./traitement.js";
import { exigerUsage, LIMITES_SERVICES, ServiceRefuse, sourcePubliee, transformer, type Executeur, type SourceTerrain } from "./services.js";

const executer = promisify(execFile);
export type FormatExport = "geotiff" | "courbes-geojson" | "courbes-dxf";
export const FORMATS_EXPORT: readonly FormatExport[] = ["geotiff", "courbes-geojson", "courbes-dxf"];

/** Plus grande équidistance calculée qui divise l'équidistance demandée (les courbes en sont un sous-ensemble exact). */
export async function baseCourbes(ex: Executeur, versionId: string, demandee: number): Promise<number | null> {
  const r = await ex.query<{ e: number }>("SELECT DISTINCT equidistance AS e FROM geodata_terrain_courbes WHERE terrain_version_id = $1 ORDER BY equidistance DESC", [versionId]);
  for (const { e } of r.rows) { const q = demandee / e; if (e <= demandee + 1e-9 && Math.abs(q - Math.round(q)) < 1e-6) return e; }
  return null;
}

/** Équidistance demandée contrôlée contre celle qu'exige la précision (TER-D17) ; 422 motivé sinon. */
export async function equidistanceAdmise(c: Executeur, versionId: string, demandee: number | null): Promise<number> {
  const exigee = await equidistanceExigeeVersion(c as PoolClient, versionId);
  const e = demandee ?? exigee;
  const v = verifierEquidistance(e, exigee);
  if (!v.ok) throw new ServiceRefuse(422, "equidistance_refusee", v.message);
  if (!(await baseCourbes(c, versionId, e))) throw new ServiceRefuse(422, "equidistance_indisponible", `Aucune courbe calculée ne permet ${e} m (équidistances calculées multiples requises).`);
  return e;
}

const empriseValide = (e: unknown): e is [number, number, number, number] =>
  Array.isArray(e) && e.length === 4 && e.every((x) => typeof x === "number" && Number.isFinite(x)) && e[0] >= -180 && e[2] <= 180 && e[1] >= -90 && e[3] <= 90 && e[2] > e[0] && e[3] > e[1];

async function empriseNative(ex: Executeur, s: SourceTerrain, e: readonly [number, number, number, number]): Promise<[number, number, number, number]> {
  const coins = await transformer(ex, [[e[0], e[1]], [e[2], e[1]], [e[2], e[3]], [e[0], e[3]]], 4326, s.srid);
  return [Math.min(...coins.map((p) => p[0])), Math.min(...coins.map((p) => p[1])), Math.max(...coins.map((p) => p[0])), Math.max(...coins.map((p) => p[1]))];
}

/** Fenêtre native de l'export, tenue dans la grille du relief : le rectangle en degrés, reprojeté, la déborde toujours un peu. */
export function fenetreExport(natif: readonly [number, number, number, number], bornes: readonly [number, number, number, number]): [number, number, number, number] | null {
  const f: [number, number, number, number] = [Math.max(natif[0], bornes[0]), Math.max(natif[1], bornes[1]), Math.min(natif[2], bornes[2]), Math.min(natif[3], bornes[3])];
  return f[2] > f[0] && f[3] > f[1] ? f : null;
}

/** Découpe l'original ; `nodata` est écrit au fichier, même quand la fiche seule le déclare (une absence n'est jamais 0). */
export async function decouperGeotiff(o: { source: string; cible: string; fenetre: readonly [number, number, number, number]; nodata: number | null; srs: string | null; metadonnees: Readonly<Record<string, string>> }): Promise<void> {
  const [x0, y0, x1, y1] = o.fenetre;
  await executer("gdal_translate", [
    "-q", "-of", "GTiff", "-co", "COMPRESS=DEFLATE", "-projwin", String(x0), String(y1), String(x1), String(y0),
    ...(o.nodata === null ? [] : ["-a_nodata", String(o.nodata)]),
    ...(o.srs ? ["-a_srs", o.srs] : []),
    ...Object.entries(o.metadonnees).flatMap(([k, v]) => ["-mo", `${k}=${v}`]),
    o.source, o.cible,
  ], { maxBuffer: 16 * 1024 * 1024 });
}

const sitePriveRefuse = () => new ServiceRefuse(409, "site_prive_actif", MOTIFS_ECHEC_EXPORT["site-prive"]);

/** Demande d'export : droits, emprise, budget ; renvoie l'identifiant de la tâche (préparée par le travailleur). */
export async function demanderExport(c: PoolClient, versionId: string, demandeur: string, format: unknown, emprise: unknown, equidistance: unknown): Promise<{ id: string; equidistance: number | null }> {
  if (!FORMATS_EXPORT.includes(format as FormatExport)) throw new ServiceRefuse(400, "invalid_input", `Format attendu : ${FORMATS_EXPORT.join(", ")}.`);
  if (!empriseValide(emprise)) throw new ServiceRefuse(400, "invalid_input", "Emprise [ouest, sud, est, nord] en degrés WGS 84 attendue.");
  const s = await sourcePubliee(c, versionId);
  exigerUsage(s, "export");
  exigerUsage(s, "telechargement");
  if (s.distant && sitePriveActifCourant()) throw sitePriveRefuse();
  // L'export se limite au relief : une vue plus large que lui n'ajoute rien autour.
  const mesure = mesurerExport(emprise, s.emprise, s.pas, s.distant ? LIMITE_POINTS_EXPORT_DISTANT : undefined);
  if (!mesure) throw new ServiceRefuse(422, "hors_relief", "Cette emprise ne touche pas le relief : rien à exporter.");
  let eq: number | null = null;
  if (s.distant) {
    if (exportTropGrand(mesure)) throw new ServiceRefuse(413, "trop_grand", "Emprise trop grande pour un export du fond mondial (4 millions de points au plus) : zoomez ou choisissez une zone plus petite.");
    verifierDallesExport(s, mesure.emprise);
    if (format !== "geotiff") eq = await equidistanceDistante(c, s, equidistance === undefined || equidistance === null ? null : Number(equidistance));
  } else if (format === "geotiff") {
    const fenetre = fenetreExport(await empriseNative(c, s, mesure.emprise), s.bornes);
    if (!fenetre) throw new ServiceRefuse(422, "hors_relief", "Cette emprise ne touche pas le relief : rien à exporter.");
    const [x0, y0, x1, y1] = fenetre;
    const [{ entete }] = (await c.query<{ entete: { pas: [number, number] } }>("SELECT entete FROM geodata_terrain_versions WHERE id = $1", [versionId])).rows as [{ entete: { pas: [number, number] } }];
    const pixels = Math.ceil((x1 - x0) / entete.pas[0]) * Math.ceil((y1 - y0) / entete.pas[1]);
    if (pixels > LIMITES_SERVICES.pixelsExport) throw new ServiceRefuse(413, "trop_grand", "Emprise trop grande pour un seul export (25 millions de points au plus) : zoomez ou choisissez une zone plus petite.");
  } else {
    eq = await equidistanceAdmise(c, versionId, equidistance === undefined || equidistance === null ? null : Number(equidistance));
  }
  // Demande répétée (réponse perdue, double envoi) : la tâche encore en attente de la même personne est rendue, au lieu
  // d'en préparer une seconde identique. Le verrou, par personne, tient la lecture et l'écriture ensemble.
  await c.query("BEGIN");
  try {
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`terrain.export:${demandeur}`]);
    const deja = (await c.query<{ id: string }>(
      `SELECT id FROM geodata_terrain_exports WHERE demandeur_id = $1 AND terrain_version_id = $2 AND format = $3 AND emprise = $4::jsonb
          AND equidistance IS NOT DISTINCT FROM $5::float8 AND etat = 'en_attente' AND expire_le > now() ORDER BY cree_le, id LIMIT 1`,
      [demandeur, versionId, format, JSON.stringify(mesure.emprise), eq])).rows[0];
    const id = deja?.id ?? newId("gdte");
    if (!deja) {
      await c.query("INSERT INTO geodata_terrain_exports (id, demandeur_id, terrain_version_id, format, emprise, equidistance) VALUES ($1, $2, $3, $4, $5, $6)",
        [id, demandeur, versionId, format, JSON.stringify(mesure.emprise), eq]);
      await c.query("INSERT INTO geodata_journal (acteur_id, action, ressource, resultat, details) VALUES ($1, 'terrain.export.demande', $2, 'succes', $3)", [demandeur, id, JSON.stringify({ versionId, format })]);
    }
    await c.query("COMMIT");
    return { id, equidistance: eq };
  } catch (e) {
    await c.query("ROLLBACK").catch(() => undefined);
    throw e;
  }
}

function metaCourbes(s: SourceTerrain, eq: number, crs: string, unitePlan: MetadonneesCourbes["unitePlan"]): MetadonneesCourbes {
  const r = s.referenceVerticale;
  return {
    source: s.titre, version: s.id, produit: s.produit, equidistance: eq, crs, unitePlan,
    referenceVerticale: r.statut === "declaree" ? `${r.libelle}${r.code ? ` (${r.code})` : ""} — ${r.origine}` : "non précisée",
    licence: s.licence.nom, attribution: s.attribution, etiquette: s.etiquette,
    qualite: s.qualite.n ? `${s.qualite.etat}, RMSEz ${s.qualite.rmsez} m, P95 ${s.qualite.p95} m (n ${s.qualite.n})` : "non évaluée",
  };
}

async function courbesExport(ex: Executeur, s: SourceTerrain, e: readonly [number, number, number, number], eq: number, srid: number) {
  const base = (await baseCourbes(ex, s.id, eq))!;
  const r = await ex.query<{ altitude: number; geom: string }>(
    `SELECT altitude, ST_AsGeoJSON(ST_Transform(g, $5::int), 9) AS geom FROM (
       SELECT altitude, ST_CollectionExtract(${sqlIntersection("geom", "ST_MakeEnvelope($2, $3, $4, $6, 4326)")}, 2) AS g FROM geodata_terrain_courbes
        WHERE terrain_version_id = $1 AND equidistance = $7 AND abs(altitude / $8 - round(altitude / $8)) < 1e-6
          AND geom && ST_MakeEnvelope($2, $3, $4, $6, 4326)) x WHERE NOT ST_IsEmpty(g) ORDER BY altitude`,
    [s.id, e[0], e[1], e[2], srid, e[3], base, eq]);
  return r.rows.map((l) => {
    const g = JSON.parse(l.geom) as { type: string; coordinates: unknown };
    const lignes = (g.type === "LineString" ? [g.coordinates] : g.coordinates) as [number, number][][];
    return { altitude: l.altitude, maitresse: Math.abs(l.altitude / (5 * eq) - Math.round(l.altitude / (5 * eq))) < 1e-6, lignes };
  });
}

/** Prises d'un export au-delà desquelles il est abandonné (comme les courriels, C22) : un export qui fait tomber le
 *  travailleur n'est plus repris sans fin (constat B0e X2). */
export const TENTATIVES_EXPORT_MAX = 3;
/** Bail d'une prise (comme les acquisitions, C43) ; renouvelé au tiers tant que l'instance travaille. */
export const BAIL_EXPORT_MS = 30 * 60 * 1000;

const DUREE_EXPORT_DEFAUT_HEURES = 24;

/** Durée de disponibilité à compter de la publication du fichier. */
export function lireDureeExportsTerrainHeures(valeur: string | undefined): number {
  if (valeur === undefined) return DUREE_EXPORT_DEFAUT_HEURES;
  const heures = Number(valeur);
  if (!/^\d+$/.test(valeur) || heures < 1 || heures > 2_147_483_647) {
    throw new Error("GEODATA_TERRAIN_EXPORT_DUREE_HEURES invalide : entier décimal de 1 à 2147483647 attendu.");
  }
  return heures;
}

export interface OptionsExport {
  readonly bailMs?: number;
  readonly dureeHeures?: number;
  /** Connexion distincte qui renouvelle le bail pendant le travail ; absente : bail non renouvelé (tests). */
  readonly renouvellement?: Pick<Pool, "query">;
}

type ExportPris = { id: string; demandeur_id: string; terrain_version_id: string; format: FormatExport; emprise: [number, number, number, number]; equidistance: number | null; tentatives: number };

export const SQL_PRENDRE_EXPORT = `SELECT id, demandeur_id, terrain_version_id, format, emprise, equidistance, tentatives FROM geodata_terrain_exports
  WHERE etat = 'en_attente' AND (bail_expire_le IS NULL OR bail_expire_le < now()) ORDER BY cree_le, id LIMIT 1 FOR UPDATE SKIP LOCKED`;

async function enTransaction<T>(c: PoolClient, f: () => Promise<T>): Promise<T> {
  await c.query("BEGIN");
  try {
    const r = await f();
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => undefined);
    throw e;
  }
}

/** Motif écrit en base : une phrase pour la personne quand la cause est connue, sinon le message technique, jamais servi. */
function motifGarde(e: unknown): string {
  if (e instanceof ServiceRefuse) {
    if (e.code === "aucune_courbe") return MOTIFS_ECHEC_EXPORT["aucune-courbe"];
    if (e.code === "not_found") return MOTIFS_ECHEC_EXPORT["relief-retire"];
    if (e.code === "pas_differents") return MOTIFS_ECHEC_EXPORT["pas-differents"];
    if (e.code === "sans_valeur") return MOTIFS_ECHEC_EXPORT["sans-valeur"];
    if (e.code === "site_prive_actif") return MOTIFS_ECHEC_EXPORT["site-prive"];
    if (e.code === "usage_refuse") return MOTIFS_ECHEC_EXPORT["droit-retire"];
  }
  if (e instanceof ErreurDistante) return MOTIFS_ECHEC_EXPORT["source-indisponible"];
  return (e as Error).message || String(e);
}

/**
 * Nom du fichier remis : son contenu seulement. Le nom ou la clé du jeu peut situer un terrain ; il reste dans les
 * métadonnées du fichier, avec la source, la version et l'attribution, jamais dans son nom.
 */
export function nomFichierExport(format: FormatExport, produit: string, equidistance: number | null): string {
  if (format === "geotiff") return `relief-${produit.toLowerCase()}-altitude.tif`;
  return `relief-${produit.toLowerCase()}-courbes-${equidistance}m.${format === "courbes-geojson" ? "geojson" : "dxf"}`;
}

/** Écrit une grille lue à la demande dans un GeoTIFF WGS 84 provisoire, que GDAL complète ensuite comme un original. */
export async function ecrireGrille(chemin: string, g: GrilleExport): Promise<void> {
  const meta = {
    width: g.largeur, height: g.hauteur, ModelPixelScale: [g.pasX, g.pasY, 0], ModelTiepoint: [0, 0, 0, g.ouest, g.nord, 0],
    GTModelTypeGeoKey: 2, GTRasterTypeGeoKey: 1, GeographicTypeGeoKey: 4326, GeogAngularUnitsGeoKey: 9102,
  };
  await writeFile(chemin, Buffer.from(writeArrayBuffer(g.valeurs, meta as Parameters<typeof writeArrayBuffer>[1])));
}

/** Fabrique le fichier d'un export pris, hors transaction, dans `dossier` ; renvoie son nom. */
async function fabriquer(c: PoolClient, stockage: StockageTerrain, t: ExportPris, dossier: string): Promise<string> {
  const s = await sourcePubliee(c, t.terrain_version_id);
  // Droits relus à la préparation, comme à la demande et au téléchargement.
  exigerUsage(s, "export");
  exigerUsage(s, "telechargement");
  // Le travailleur n'a pas le contexte de la requête : l'état du demandeur est relu avant chaque dalle lue à l'origine.
  const lire = <T>(f: () => Promise<T>) => avecControleAvantLecture(async () => { if (await sitePriveActifDuCompte(c, t.demandeur_id)) throw sitePriveRefuse(); }, f);
  const nom = nomFichierExport(t.format, s.produit, t.equidistance);
  if (t.format === "geotiff") {
    const provisoire = `${dossier}/grille.tif`;
    const grille = s.distant ? await lire(() => grilleExportDistante(c, s, t.emprise)) : null;
    if (s.distant && !grille) throw new ServiceRefuse(422, "sans_valeur", MOTIFS_ECHEC_EXPORT["sans-valeur"]);
    if (grille) await ecrireGrille(stockage.chemin(provisoire), grille);
    const fenetre = grille ? [grille.ouest, grille.nord - grille.hauteur * grille.pasY, grille.ouest + grille.largeur * grille.pasX, grille.nord] as const : fenetreExport(await empriseNative(c, s, t.emprise), s.bornes);
    if (!fenetre) throw new Error("fenêtre d'export hors de la grille du relief");
    const original = grille ? provisoire
      : (await c.query<{ cle_stockage: string }>("SELECT cle_stockage FROM geodata_terrain_fichiers WHERE terrain_version_id = $1 AND role = 'original'", [s.id])).rows[0]!.cle_stockage;
    const r = s.referenceVerticale;
    const vertical = r.statut === "declaree" && r.code ? Number(r.code.replace(/^EPSG:/, "")) : null;
    const mo = {
      FADI_SOURCE: s.titre, FADI_VERSION: s.id, FADI_PRODUIT: s.produit, FADI_REFERENCE_VERTICALE: r.statut === "declaree" ? `${r.libelle}${r.code ? ` (${r.code})` : ""} ; origine ${r.origine} ; source ${r.source}` : "non précisée",
      FADI_UNITE_VERTICALE: "m", FADI_PAS: `${s.pasDeclare.valeur} ${s.pasDeclare.unite}`, FADI_QUALITE: s.qualite.n ? `${s.qualite.etat} ; RMSEz ${s.qualite.rmsez} m ; P95 ${s.qualite.p95} m ; n ${s.qualite.n}` : "non évaluée",
      FADI_LICENCE: s.licence.nom, FADI_ATTRIBUTION: s.attribution, FADI_ETIQUETTE: s.etiquette ?? "",
    };
    await decouperGeotiff({ source: stockage.chemin(original), cible: stockage.chemin(`${dossier}/${nom}`), fenetre, nodata: grille ? grille.nodata : s.nodata, srs: vertical ? `EPSG:${s.srid}+${vertical}` : null, metadonnees: mo });
    if (grille) await rm(stockage.chemin(provisoire), { force: true });
    return nom;
  }
  const eq = t.equidistance!;
  const srid = t.format === "courbes-geojson" ? 4326 : s.srid;
  const courbes = s.distant ? await lire(() => courbesExportDistantes(c, s, t.emprise, eq, srid)) : await courbesExport(c, s, t.emprise, eq, srid);
  if (!courbes.length) throw new ServiceRefuse(422, "aucune_courbe", MOTIFS_ECHEC_EXPORT["aucune-courbe"]);
  if (t.format === "courbes-geojson") {
    await writeFile(stockage.chemin(`${dossier}/${nom}`), geojsonCourbes(courbes, metaCourbes(s, eq, "EPSG:4326 (WGS 84, longitude puis latitude)", "degre")));
    return nom;
  }
  await writeFile(stockage.chemin(`${dossier}/${nom}`), dxfCourbes(courbes, metaCourbes(s, eq, `EPSG:${s.srid}`, s.geographique ? "degre" : "metre")));
  return nom;
}

/**
 * Prépare un export en attente (travailleur) ; renvoie false s'il n'y en a plus. Échec consigné, jamais silencieux.
 * Lot B5 (convergence des files serveur, constats B0e X2 et X3) : la prise est une **transaction courte** qui pose un bail
 * et un jeton ; le fichier est fabriqué **hors transaction** (aucun verrou de ligne pendant `gdal_translate`) dans un
 * répertoire propre à la prise (`exports/<id>/<tentative>`) ; seule l'instance qui détient le jeton écrit l'issue. Un
 * export pris {@link TENTATIVES_EXPORT_MAX} fois sans issue (travailleur tombé) est abandonné, motif consigné.
 */
export async function traiterUnExport(c: PoolClient, stockage: StockageTerrain, o: OptionsExport = {}): Promise<boolean> {
  const bailMs = o.bailMs ?? BAIL_EXPORT_MS;
  const dureeHeures = o.dureeHeures ?? DUREE_EXPORT_DEFAUT_HEURES;
  const jeton = randomUUID();
  const prise = await enTransaction(c, async () => {
    const [t] = (await c.query<ExportPris>(SQL_PRENDRE_EXPORT)).rows;
    if (!t) return null;
    if (t.tentatives >= TENTATIVES_EXPORT_MAX) {
      await c.query("UPDATE geodata_terrain_exports SET etat = 'echec', bail_expire_le = NULL, bail_jeton = NULL, motif_echec = $2 WHERE id = $1",
        [t.id, `Abandonné après ${t.tentatives} prises interrompues sans issue (travailleur arrêté pendant la préparation).`]);
      return { t, abandon: true };
    }
    await c.query("UPDATE geodata_terrain_exports SET tentatives = tentatives + 1, bail_expire_le = now() + make_interval(secs => $2::float8 / 1000), bail_jeton = $3 WHERE id = $1",
      [t.id, bailMs, jeton]);
    return { t: { ...t, tentatives: t.tentatives + 1 }, abandon: false };
  });
  if (!prise) return false;
  const { t } = prise;
  if (prise.abandon) {
    await rm(stockage.chemin(`exports/${t.id}`), { recursive: true, force: true }).catch(() => undefined);
    return true;
  }
  const dossier = `exports/${t.id}/${t.tentatives}`;
  // Bail renouvelé tant que cette instance travaille, sur une connexion distincte (comme les acquisitions).
  const renouveler = o.renouvellement;
  const minuterie = renouveler ? setInterval(() => {
    void renouveler.query("UPDATE geodata_terrain_exports SET bail_expire_le = now() + make_interval(secs => $3::float8 / 1000) WHERE id = $1 AND etat = 'en_attente' AND bail_jeton = $2",
      [t.id, jeton, bailMs]).catch(() => undefined);
  }, Math.max(1000, Math.floor(bailMs / 3))) : null;
  try {
    // Répertoire de la prise repris à neuf : une prise précédente au même rang (bail perdu) n'y laisse rien.
    await rm(stockage.chemin(dossier), { recursive: true, force: true });
    await mkdir(stockage.chemin(dossier), { recursive: true });
    const nom = await fabriquer(c, stockage, t, dossier);
    const f = await empreinteFichier(stockage.chemin(`${dossier}/${nom}`));
    const maj = await c.query("UPDATE geodata_terrain_exports SET etat = 'pret', cle_stockage = $3, nom_fichier = $4, taille = $5, empreinte = $6, pret_le = now(), expire_le = now() + make_interval(hours => $7::integer), bail_expire_le = NULL, bail_jeton = NULL WHERE id = $1 AND etat = 'en_attente' AND bail_jeton = $2",
      [t.id, jeton, `${dossier}/${nom}`, nom, f.taille, f.empreinte, dureeHeures]);
    // Bail repris par une autre instance (celle-ci jugée arrêtée) : elle seule écrit l'issue ; ces octets-là partent.
    if (!maj.rowCount) await rm(stockage.chemin(dossier), { recursive: true, force: true }).catch(() => undefined);
  } catch (e) {
    // Connexion perdue (pendant le travail ou sur l'accusé de l'écriture finale) : l'issue est inconnue. Les octets sont
    // gardés et le tour remonte ; `reconcilierExports`, sur une connexion neuve, relit l'état avant d'effacer quoi que ce
    // soit (sinon une écriture réussie dont l'accusé se perd laisserait un export « prêt » sans fichier, constat X1).
    if (connexionPerdue(e)) throw e;
    // Course entre deux travailleurs (revue de Dot sur #753) : sans objet ici. Un autre travailleur ne prend cet export
    // qu'après expiration du bail et travaille dans son propre répertoire (`exports/<id>/<tentative suivante>`) ; seuls
    // les octets de cette prise partent, et l'échec n'est écrit que si le jeton est encore le nôtre. L'écriture finale
    // est une seule instruction hors transaction : une erreur qui n'est pas une perte de connexion ne l'a pas appliquée.
    await rm(stockage.chemin(dossier), { recursive: true, force: true }).catch(() => undefined);
    await c.query("UPDATE geodata_terrain_exports SET etat = 'echec', bail_expire_le = NULL, bail_jeton = NULL, motif_echec = $3 WHERE id = $1 AND etat = 'en_attente' AND bail_jeton = $2",
      [t.id, jeton, motifGarde(e).slice(0, 2000)]);
  } finally {
    if (minuterie) clearInterval(minuterie);
  }
  return true;
}

/** Bail court que la relecture pose sur un export dont elle efface les octets (voir `reconcilierExports`). */
export const BAIL_RECONCILIATION_MS = 60 * 1000;

/**
 * Répertoires d'exports laissés par un tour interrompu (connexion perdue, travailleur tombé) : l'état est relu sur la
 * connexion courante. Un export « prêt » garde ses octets ; un export « en attente » dont une prise est en cours (bail
 * actif) est laissé à son détenteur ; un répertoire sans export, ou d'un export en échec ou expiré, est effacé.
 *
 * Un export « en attente » sans prise en cours (bail échu ou jamais pris) perd les octets de ses prises révolues et sera
 * refait. Revues de #753 :
 * - Dot (8f8d165c) : un travailleur au bail expiré peut être encore vivant et finaliser avec son jeton après
 *   l'effacement. La relecture **prend donc l'export à son tour**, sous verrou de ligne sans attente : son jeton
 *   remplace celui de l'ancien détenteur (sa finalisation est refusée) et un bail court ({@link BAIL_RECONCILIATION_MS})
 *   est validé (COMMIT) avant l'effacement, puis rendu.
 * - Codex A (ccfddf88) : si ce bail court expire pendant l'effacement, une prise suivante peut déjà écrire. La génération
 *   est donc **figée à la reprise** : seules les prises révolues (`exports/<id>/<k>`, k au plus égal au nombre de prises
 *   lu sous verrou) et les fichiers d'avant B5 (à la racine de `exports/<id>`) partent ; une prise plus récente n'est
 *   jamais touchée. Un effacement qui échoue (droits, volume) est journalisé et isolé à cet export : les autres sont
 *   traités, le bail de reprise est rendu quand même, le travailleur continue.
 * Renvoie le nombre de répertoires d'export nettoyés.
 */
export async function reconcilierExports(c: PoolClient, stockage: StockageTerrain, journal: (ligne: string) => void = (l) => console.error(l)): Promise<number> {
  const noms = await stockage.repertoiresExports();
  if (!noms.length) return 0;
  const jeton = `reconciliation:${randomUUID()}`;
  const { garder, repris } = await enTransaction(c, async () => {
    const repris = new Map((await c.query<{ id: string; tentatives: number }>(
      `UPDATE geodata_terrain_exports SET bail_jeton = $2, bail_expire_le = now() + make_interval(secs => $3::float8 / 1000)
        WHERE id IN (SELECT id FROM geodata_terrain_exports WHERE id = ANY($1) AND etat = 'en_attente'
                       AND (bail_expire_le IS NULL OR bail_expire_le < now()) FOR UPDATE SKIP LOCKED)
        RETURNING id, tentatives`, [noms, jeton, BAIL_RECONCILIATION_MS])).rows.map((l) => [l.id, l.tentatives] as const));
    const lignes = (await c.query<{ id: string; etat: string }>("SELECT id, etat FROM geodata_terrain_exports WHERE id = ANY($1)", [noms])).rows;
    const garder = new Set(lignes.filter((l) => l.etat === "pret" || (l.etat === "en_attente" && !repris.has(l.id))).map((l) => l.id));
    return { garder, repris };
  });
  let n = 0;
  try {
    for (const nom of noms) {
      if (garder.has(nom)) continue;
      try {
        const generation = repris.get(nom);
        if (generation === undefined) {
          // Plus aucune prise possible (échec, expiré, sans export) : tout le répertoire part.
          await rm(stockage.chemin(`exports/${nom}`), { recursive: true, force: true });
        } else {
          for (const entree of await stockage.entreesExport(nom)) {
            const k = /^\d+$/.test(entree) ? Number(entree) : null;
            if (k !== null && k > generation) continue; // prise plus récente que la reprise : jamais touchée
            await rm(stockage.chemin(`exports/${nom}/${entree}`), { recursive: true, force: true });
          }
          await stockage.retirerRepertoireExportVide(nom);
        }
        n++;
      } catch (e) {
        journal(`Nettoyage de l'export ${nom} impossible (${(e as NodeJS.ErrnoException).code ?? (e as Error).message}) : laissé tel quel, les autres exports continuent.`);
      }
    }
  } finally {
    // Bail de relecture rendu, même après un échec d'effacement : l'export est aussitôt prenable (si la relecture le
    // détient encore). Une perte de connexion ici remonte ; le bail court expire alors seul.
    if (repris.size) {
      await c.query("UPDATE geodata_terrain_exports SET bail_jeton = NULL, bail_expire_le = NULL WHERE id = ANY($1) AND bail_jeton = $2", [[...repris.keys()], jeton]);
    }
  }
  return n;
}

/** Exports expirés : fichiers effacés du volume, état « expiré » (la demande reste tracée). */
export async function expirerExports(c: PoolClient, stockage: StockageTerrain): Promise<number> {
  const r = await c.query<{ id: string }>("UPDATE geodata_terrain_exports SET etat = 'expire' WHERE etat = 'pret' AND expire_le < now() RETURNING id");
  for (const { id } of r.rows) await rm(stockage.chemin(`exports/${id}`), { recursive: true, force: true });
  return r.rowCount ?? 0;
}

/** Export du demandeur seulement (un autre compte reçoit 404), prêt et non expiré. */
export async function exportDuDemandeur(ex: Executeur, id: string, demandeur: string) {
  const [e] = (await ex.query<{ id: string; etat: string; format: string; nom_fichier: string | null; cle_stockage: string | null; taille: number | null; empreinte: string | null; motif_echec: string | null; expire_le: string; terrain_version_id: string }>(
    "SELECT id, etat, format, nom_fichier, cle_stockage, taille::float8 AS taille, empreinte, motif_echec, expire_le, terrain_version_id FROM geodata_terrain_exports WHERE id = $1 AND demandeur_id = $2", [id, demandeur])).rows;
  if (!e) throw new ServiceRefuse(404, "not_found", "Export introuvable.");
  if (e.etat === "pret" && new Date(e.expire_le).getTime() < Date.now()) return { ...e, etat: "expire" };
  return e;
}

/** Exports du demandeur, du plus récent au plus ancien : ceux des deux derniers jours, pour les retrouver après un rechargement. */
export async function exportsDuDemandeur(ex: Executeur, demandeur: string) {
  const r = await ex.query<{ id: string; etat: string; format: FormatExport; titre: string; emprise: EmpriseExport; equidistance: number | null; nom_fichier: string | null; taille: number | null; motif_echec: string | null; cree_le: string; expire_le: string }>(
    `SELECT e.id, CASE WHEN e.etat = 'pret' AND e.expire_le < now() THEN 'expire' ELSE e.etat END AS etat, e.format, v.declaration->>'titre' AS titre, e.emprise,
            e.equidistance, e.nom_fichier, e.taille::float8 AS taille, e.motif_echec, e.cree_le, e.expire_le
       FROM geodata_terrain_exports e JOIN geodata_terrain_versions v ON v.id = e.terrain_version_id
      WHERE e.demandeur_id = $1 AND e.cree_le > now() - interval '48 hours' ORDER BY e.cree_le DESC, e.id LIMIT 20`, [demandeur]);
  return r.rows.map((e) => ({ id: e.id, etat: e.etat, format: e.format, titre: e.titre, emprise: e.emprise, equidistance: e.equidistance, nomFichier: e.nom_fichier, taille: e.taille,
    motif: motifEchecExport(e.motif_echec), creeLe: e.cree_le, expireLe: e.expire_le }));
}
