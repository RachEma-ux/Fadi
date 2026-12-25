/**
 * Matrice de disponibilité GeoData (programme « Source universelle », SU-4) : chargement des correspondances et lecture.
 *
 * Chargement (chaîne d'import, après le registre universel de SU-1) : `registre/disponibilite-correspondances.json` du
 * dossier des sources livrées est archivé tel quel (`geodata_fichiers`, rôle `registre`) puis rangé dans
 * `geodata_disponibilite_*` (rattachements fiche → sous-famille, lecture des territoires déclarés). Idempotent par
 * empreinte SHA-256 ; une ligne absente d'un nouveau fichier est marquée retirée, jamais effacée. Contrôle complet par
 * `lireCorrespondancesDisponibilite` (geodata-model) contre les sous-familles du registre en base, avant toute écriture.
 *
 * Lecture (API) : le territoire, la taxonomie, les sources, les liens, les correspondances et les versions publiées sont
 * lus en base par des requêtes paramétrées écrites en entier (aucune interpolation, garde BD-2.5) ; la matrice est
 * calculée par `calculerMatriceDisponibilite` (geodata-model). Aucun appel à un fournisseur.
 * Ce module n'ouvre aucun pool : il emprunte une connexion à celui qu'on lui donne (BD-8.2).
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  calculerMatriceDisponibilite, lireCorrespondancesDisponibilite, lireDroits, type InterpretationTerritoire, type MatriceDisponibilite,
  type PorteeTerritoireDeclare, type PublicationPourMatrice, accord } from "@parcours/geodata-model";
import type { Executeur, SourceConnexions } from "./archive-fichiers.js";
import { attributionAvecMentions } from "./mentions-licence.js";
import { SOURCE_PRIX_SERVIE } from "./prix-servie.js";

export const CHEMIN_CORRESPONDANCES_DISPONIBILITE = "registre/disponibilite-correspondances.json";
export const VERROU_DISPONIBILITE = "geodata_disponibilite";

export interface BilanDisponibilite {
  readonly etat: "absent" | "inchange" | "charge";
  readonly liens: number;
  readonly territoires: number;
  readonly empreinte: string | null;
}

export const ligneBilanDisponibilite = (b: BilanDisponibilite): string =>
  b.etat === "absent" ? "Correspondances de disponibilité : absentes du dossier livré."
    : b.etat === "inchange" ? `Correspondances de disponibilité : inchangées (${accord(b.liens, "rattachement")}, ${accord(b.territoires, "territoire déclaré", "territoires déclarés")}).`
      : `Correspondances de disponibilité : chargées (${accord(b.liens, "rattachement")}, ${accord(b.territoires, "territoire déclaré", "territoires déclarés")}).`;

/** Charge les correspondances dans une transaction propre, sous verrou consultatif. */
export async function chargerCorrespondancesDisponibilite(source: SourceConnexions, dossier: string): Promise<BilanDisponibilite> {
  const plein = join(dossier, CHEMIN_CORRESPONDANCES_DISPONIBILITE);
  if (!existsSync(plein)) return { etat: "absent", liens: 0, territoires: 0, empreinte: null };
  const octets = readFileSync(plein);
  const client = await source.connect();
  try {
    await client.query("BEGIN");
    const bilan = await chargerCorrespondancesDans(client, octets);
    await client.query("COMMIT");
    return bilan;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}

/** Écritures du chargement (transaction de l'appelant) ; exporté pour les tests. */
export async function chargerCorrespondancesDans(ex: Executeur, octets: Buffer): Promise<BilanDisponibilite> {
  const empreinte = createHash("sha256").update(octets).digest("hex");
  const brut = JSON.parse(octets.toString("utf8")) as unknown;
  // Les rattachements visent des sous-familles du registre chargé : sans registre en base, rien n'est écrit.
  const codes = (await ex.query<{ code: string }>("SELECT code FROM geodata_registre_sous_familles WHERE retire_le IS NULL")).rows.map((r) => r.code);
  if (!codes.length) throw new Error("registre universel absent de la base : charger d'abord le registre (geodata-reference --registre-sources).");
  const c = lireCorrespondancesDisponibilite(brut, new Set(codes));
  await ex.query("SELECT pg_advisory_xact_lock(hashtext($1))", [VERROU_DISPONIBILITE]);
  await ex.query(
    `INSERT INTO geodata_fichiers (chemin, role, source_cle, type_media, taille, empreinte, contenu, archive_le, retire_le)
     VALUES ($1, 'registre', NULL, 'application/json', $2, $3, $4, now(), NULL)
     ON CONFLICT (chemin) DO UPDATE SET role = 'registre', taille = EXCLUDED.taille, empreinte = EXCLUDED.empreinte, contenu = EXCLUDED.contenu, archive_le = now(), retire_le = NULL
      WHERE geodata_fichiers.empreinte <> EXCLUDED.empreinte OR geodata_fichiers.retire_le IS NOT NULL OR geodata_fichiers.role <> 'registre'`,
    [CHEMIN_CORRESPONDANCES_DISPONIBILITE, octets.length, empreinte, octets],
  );
  const [dernier] = (await ex.query<{ empreinte: string }>("SELECT empreinte FROM geodata_disponibilite_chargements ORDER BY charge_le DESC, empreinte LIMIT 1")).rows;
  if (dernier?.empreinte === empreinte) return { etat: "inchange", liens: c.liens.length, territoires: c.territoires.length, empreinte };

  await ex.query(
    `INSERT INTO geodata_disponibilite_territoires (valeur, portee, pays, justification, empreinte_fichier, retire_le)
     SELECT x.valeur, x.portee, ARRAY(SELECT jsonb_array_elements_text(x.pays)), x.justification, $2, NULL
       FROM jsonb_to_recordset($1::jsonb) AS x(valeur text, portee text, pays jsonb, justification text)
     ON CONFLICT (valeur) DO UPDATE SET portee = EXCLUDED.portee, pays = EXCLUDED.pays, justification = EXCLUDED.justification,
       empreinte_fichier = EXCLUDED.empreinte_fichier, retire_le = NULL`,
    [JSON.stringify(c.territoires), empreinte],
  );
  await ex.query(
    `INSERT INTO geodata_disponibilite_fiches (fiche_cle, sous_famille, justification, empreinte_fichier, retire_le)
     SELECT x.fiche, x."sousFamille", x.justification, $2, NULL FROM jsonb_to_recordset($1::jsonb) AS x(fiche text, "sousFamille" text, justification text)
     ON CONFLICT (fiche_cle, sous_famille) DO UPDATE SET justification = EXCLUDED.justification, empreinte_fichier = EXCLUDED.empreinte_fichier, retire_le = NULL`,
    [JSON.stringify(c.liens), empreinte],
  );
  // Tout ce que ce fichier ne porte plus : retiré, jamais effacé (requêtes écrites en entier, garde BD-2.5).
  await ex.query("UPDATE geodata_disponibilite_fiches SET retire_le = now() WHERE retire_le IS NULL AND empreinte_fichier <> $1", [empreinte]);
  await ex.query("UPDATE geodata_disponibilite_territoires SET retire_le = now() WHERE retire_le IS NULL AND empreinte_fichier <> $1", [empreinte]);
  await ex.query(
    `INSERT INTO geodata_disponibilite_chargements (empreinte, fichier_chemin, schema, date_fichier, registre_chemin, non_rattachees, comptages, charge_le)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now())
     ON CONFLICT (empreinte) DO UPDATE SET charge_le = now()`,
    [empreinte, CHEMIN_CORRESPONDANCES_DISPONIBILITE, c.schema, c.date, c.registre, JSON.stringify(c.nonRattachees), JSON.stringify(c.comptages)],
  );
  await ex.query(
    "INSERT INTO geodata_journal (acteur_id, action, ressource, resultat, details) VALUES (NULL, 'disponibilite.correspondances.charge', $1, 'succes', $2)",
    [CHEMIN_CORRESPONDANCES_DISPONIBILITE, JSON.stringify({ par: "livraison", empreinte, liens: c.liens.length, territoires: c.territoires.length })],
  );
  return { etat: "charge", liens: c.liens.length, territoires: c.territoires.length, empreinte };
}

// ——— Lecture ———

/** Unité choisie (version de référence publiée et consultable, comme la barre territoriale). */
export const SQL_UNITE = `SELECT t.nom, t.rang FROM geodata_territoires t JOIN geodata_versions tv ON tv.id = t.version_id
  WHERE tv.etat = 'publiee' AND tv.espace_id IS NULL AND tv.droits->>'consultation' = 'autorise'
    AND t.pays = $1 AND t.code = $2 AND ($3::int IS NULL OR t.rang = $3) ORDER BY t.rang LIMIT 1`;
/** Pays choisi : nom en base et au moins une unité consultable. */
export const SQL_PAYS = `SELECT p.nom FROM geodata_pays p WHERE p.code = $1 AND EXISTS (
  SELECT 1 FROM geodata_territoires t JOIN geodata_versions tv ON tv.id = t.version_id
   WHERE t.pays = p.code AND tv.etat = 'publiee' AND tv.espace_id IS NULL AND tv.droits->>'consultation' = 'autorise')`;
export const SQL_REGISTRE_CHARGE = "SELECT empreinte FROM geodata_registre_chargements ORDER BY charge_le DESC, empreinte LIMIT 1";
export const SQL_CORRESPONDANCES_CHARGEES = `SELECT empreinte, date_fichier, non_rattachees, comptages, charge_le FROM geodata_disponibilite_chargements
  ORDER BY charge_le DESC, empreinte LIMIT 1`;
export const SQL_TAXO_DOMAINES = "SELECT code, nom FROM geodata_registre_domaines WHERE retire_le IS NULL ORDER BY ordre, code";
export const SQL_TAXO_FAMILLES = "SELECT code, domaine, nom FROM geodata_registre_familles WHERE retire_le IS NULL ORDER BY ordre, code";
export const SQL_TAXO_SOUS_FAMILLES = "SELECT code, famille, nom FROM geodata_registre_sous_familles WHERE retire_le IS NULL ORDER BY ordre, code";
export const SQL_LIENS = `SELECT l.sous_famille, l.source_id, l.ordre FROM geodata_registre_liens l
  JOIN geodata_registre_sources s ON s.id = l.source_id AND s.retire_le IS NULL WHERE l.retire_le IS NULL`;
export const SQL_SOURCES = `SELECT id, producteur, jeu_ou_service, territoire_declare, licence_indicative, niveau_preuve, couverture_effective, url_documentaire, droits
  FROM geodata_registre_sources WHERE retire_le IS NULL ORDER BY ordre, id`;
export const SQL_TERRITOIRES_DECLARES = "SELECT valeur, portee, pays, justification FROM geodata_disponibilite_territoires WHERE retire_le IS NULL";
export const SQL_LIENS_FICHES = "SELECT fiche_cle, sous_famille, justification FROM geodata_disponibilite_fiches WHERE retire_le IS NULL";
/**
 * Dernière version publiée et consultable (commune, consultation autorisée, qualifiée ou provisoire admise par $4,
 * source de prix non suspendue) de chaque fiche rattachée, avec sa présence dans le territoire :
 *   - `objets_dans_territoire` : au moins un objet de la couche dans une unité du territoire (null pour un raster) ;
 *   - `emprise_intersecte` : l'emprise de la couche recoupe le territoire (null sans emprise).
 * Territoire : l'unité ($2, rang $3 facultatif) du pays $1, ou toutes les unités de premier rang du pays si $2 est nul —
 * premier rang calculé sur les seules versions publiées et consultables (une version retirée ne fixe pas le rang).
 */
export const SQL_PUBLICATIONS = `WITH terr AS (
    SELECT t.geom FROM geodata_territoires t JOIN geodata_versions tv ON tv.id = t.version_id
     WHERE tv.etat = 'publiee' AND tv.espace_id IS NULL AND tv.droits->>'consultation' = 'autorise' AND t.pays = $1
       AND (($2::text IS NOT NULL AND t.code = $2 AND ($3::int IS NULL OR t.rang = $3))
         OR ($2::text IS NULL AND t.rang = (SELECT min(t2.rang) FROM geodata_territoires t2 JOIN geodata_versions tv2 ON tv2.id = t2.version_id
                WHERE t2.pays = $1 AND tv2.etat = 'publiee' AND tv2.espace_id IS NULL AND tv2.droits->>'consultation' = 'autorise')))
  ), pub AS (
    SELECT DISTINCT ON (s.cle) s.cle AS fiche, v.id AS version_id, c.id AS couche_id, c.titre, s.producteur, v.libelle, v.periode, v.licence,
           v.attribution, v.droits, v.qualification, v.precision_donnees, c.type_geometrie, c.emprise
      FROM geodata_sources s JOIN geodata_versions v ON v.source_id = s.id JOIN geodata_couches c ON c.version_id = v.id
     WHERE s.cle IN (SELECT f.fiche_cle FROM geodata_disponibilite_fiches f WHERE f.retire_le IS NULL)
       AND s.espace_id IS NULL AND v.espace_id IS NULL AND v.etat = 'publiee' AND v.droits->>'consultation' = 'autorise'
       AND ($4::boolean OR v.qualification = 'qualifiee')
       AND NOT EXISTS (SELECT 1 FROM geodata_prix_sources psp WHERE psp.fiche_geodata = s.cle AND NOT ${SOURCE_PRIX_SERVIE("psp")})
     ORDER BY s.cle, v.publiee_le DESC NULLS LAST, c.id
  )
  SELECT pub.fiche, pub.version_id, pub.couche_id, pub.titre, pub.producteur, pub.libelle, pub.periode, pub.licence, pub.attribution, pub.droits,
         pub.qualification, pub.precision_donnees, pub.type_geometrie = 'raster' AS raster,
         ST_AsGeoJSON(pub.emprise, 6) AS emprise,
         CASE WHEN pub.type_geometrie = 'raster' THEN NULL
              ELSE EXISTS (SELECT 1 FROM terr JOIN geodata_objets o ON o.couche_id = pub.couche_id AND ST_Intersects(o.geom, terr.geom)) END AS objets_dans_territoire,
         CASE WHEN pub.emprise IS NULL THEN NULL ELSE EXISTS (SELECT 1 FROM terr WHERE ST_Intersects(terr.geom, pub.emprise)) END AS emprise_intersecte
    FROM pub ORDER BY pub.fiche`;

export interface TerritoireDemande { readonly pays: string; readonly code: string | null; readonly rang: number | null }
export type LectureDisponibilite =
  | { readonly etat: "territoire-absent" }
  | { readonly etat: "registre-absent" }
  | {
    readonly etat: "pret"; readonly matrice: MatriceDisponibilite;
    readonly correspondances: { readonly empreinte: string; readonly date: string | null; readonly nonRattachees: unknown; readonly chargeLe: unknown } | null;
    /** Emprise (GeoJSON) de chaque version publiée rattachée, pour la carte. */
    readonly emprises: Readonly<Record<string, unknown>>;
  };

interface LignePublication {
  fiche: string; version_id: string; couche_id: string; titre: string; producteur: string; libelle: string; periode: string | null; licence: string;
  attribution: string; droits: unknown; qualification: string; precision_donnees: string | null; raster: boolean; emprise: string | null;
  objets_dans_territoire: boolean | null; emprise_intersecte: boolean | null;
}

/** Lit tout en base et calcule la matrice pour le territoire demandé. `provisoires` : sources provisoires admises (D-GD-54). */
export async function lireDisponibilite(ex: Executeur, demande: TerritoireDemande, provisoires: boolean): Promise<LectureDisponibilite> {
  const lignes = async <T extends Record<string, unknown>>(sql: string, valeurs: unknown[] = []) => (await ex.query<T>(sql, valeurs)).rows;
  let nom: string;
  let rang: number | null = demande.rang;
  if (demande.code) {
    const [u] = await lignes<{ nom: string; rang: number }>(SQL_UNITE, [demande.pays, demande.code, demande.rang]);
    if (!u) return { etat: "territoire-absent" };
    nom = u.nom; rang = Number(u.rang);
  } else {
    const [p] = await lignes<{ nom: string }>(SQL_PAYS, [demande.pays]);
    if (!p) return { etat: "territoire-absent" };
    nom = p.nom;
  }
  const [registre] = await lignes<{ empreinte: string }>(SQL_REGISTRE_CHARGE);
  if (!registre) return { etat: "registre-absent" };
  const [corresp] = await lignes<{ empreinte: string; date_fichier: string | null; non_rattachees: unknown; charge_le: unknown }>(SQL_CORRESPONDANCES_CHARGEES);
  const [domaines, familles, sousFamilles, liens, sources, territoires, liensFiches] = [
    await lignes<{ code: string; nom: string }>(SQL_TAXO_DOMAINES),
    await lignes<{ code: string; domaine: string; nom: string }>(SQL_TAXO_FAMILLES),
    await lignes<{ code: string; famille: string; nom: string }>(SQL_TAXO_SOUS_FAMILLES),
    await lignes<{ sous_famille: string; source_id: string; ordre: number }>(SQL_LIENS),
    await lignes<{ id: string; producteur: string; jeu_ou_service: string; territoire_declare: string; licence_indicative: string; niveau_preuve: string; couverture_effective: string; url_documentaire: string | null; droits: unknown }>(SQL_SOURCES),
    corresp ? await lignes<{ valeur: string; portee: PorteeTerritoireDeclare; pays: string[]; justification: string }>(SQL_TERRITOIRES_DECLARES) : [],
    corresp ? await lignes<{ fiche_cle: string; sous_famille: string; justification: string }>(SQL_LIENS_FICHES) : [],
  ];
  const pubs = corresp ? await lignes<LignePublication & Record<string, unknown>>(SQL_PUBLICATIONS, [demande.pays, demande.code, demande.code ? rang : null, provisoires]) : [];
  const publications: PublicationPourMatrice[] = pubs.map((p) => ({
    fiche: p.fiche, versionId: p.version_id, coucheId: p.couche_id, titre: p.titre, producteur: p.producteur, libelleVersion: p.libelle,
    millesime: p.periode, licence: p.licence, attribution: attributionAvecMentions(p.attribution), droits: lireDroits(p.droits), qualification: p.qualification,
    precision: p.precision_donnees,
    raster: p.raster === true, objetsDansTerritoire: p.objets_dans_territoire, empriseIntersecte: p.emprise_intersecte,
  }));
  const matrice = calculerMatriceDisponibilite({
    territoire: { pays: demande.pays, code: demande.code, rang: demande.code ? rang : null, nom },
    domaines, familles, sousFamilles,
    liens: liens.map((l) => ({ sousFamille: l.sous_famille, source: l.source_id, ordre: Number(l.ordre) })),
    sources: sources.map((s) => ({
      id: s.id, producteur: s.producteur, jeuOuService: s.jeu_ou_service, territoireDeclare: s.territoire_declare, licenceIndicative: s.licence_indicative,
      niveauPreuve: s.niveau_preuve, couvertureEffective: s.couverture_effective, urlDocumentaire: s.url_documentaire, droits: lireDroits(s.droits),
    })),
    publications,
    liensFiches: liensFiches.map((l) => ({ fiche: l.fiche_cle, sousFamille: l.sous_famille, justification: l.justification })),
    territoiresDeclares: territoires.map((t): InterpretationTerritoire => ({ valeur: t.valeur, portee: t.portee, pays: t.pays, justification: t.justification })),
  });
  const emprises: Record<string, unknown> = {};
  for (const p of pubs) if (p.emprise) emprises[p.version_id] = JSON.parse(p.emprise) as unknown;
  return {
    etat: "pret", matrice, emprises,
    correspondances: corresp ? { empreinte: corresp.empreinte, date: corresp.date_fichier, nonRattachees: corresp.non_rattachees, chargeLe: corresp.charge_le } : null,
  };
}
