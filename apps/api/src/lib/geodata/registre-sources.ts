/**
 * Registre universel des sources GeoData (programme « Source universelle », SU-1) : chargement en base et lecture.
 *
 * Chargement (chaîne d'import, `geodata-reference --archiver`, donc aussi l'import automatique au démarrage) :
 * `registre/registre-universel-v2.json` du dossier des sources livrées est archivé tel quel (`geodata_fichiers`, rôle
 * `registre`) puis rangé dans les tables `geodata_registre_*` (niveaux de preuve, domaines, familles, sous-familles,
 * sources, liens ordonnés). Idempotent par empreinte SHA-256 : même fichier que le dernier chargement = rien n'est écrit.
 * Une ligne absente d'un nouveau fichier est marquée retirée, jamais effacée. Le registre est contrôlé en entier par
 * `lireRegistreSources` (geodata-model) avant toute écriture : un fichier invalide ne charge rien.
 * Aucune source n'est activée : `autorisation_exploitation` vaut false (contrôle du modèle et CHECK en base).
 *
 * Lecture (API) : requêtes SQL paramétrées, filtres facultatifs ; aucun appel à un fournisseur.
 * Ce module n'ouvre aucun pool : il emprunte une connexion à celui qu'on lui donne (BD-8.2).
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { lireRegistreSources, texteRechercheSource, type FiltresRegistre, accord } from "@parcours/geodata-model";
import type { Executeur, SourceConnexions } from "./archive-fichiers.js";

/** Chemin du registre dans le dossier des sources livrées (et dans `geodata_fichiers`). */
export const CHEMIN_REGISTRE_SOURCES = "registre/registre-universel-v2.json";
export const VERROU_REGISTRE_SOURCES = "geodata_registre_sources";

export interface BilanRegistreSources {
  readonly etat: "absent" | "inchange" | "charge";
  readonly sources: number;
  readonly liens: number;
  readonly retirees: number;
  readonly empreinte: string | null;
}

export const ligneBilanRegistreSources = (b: BilanRegistreSources): string =>
  b.etat === "absent" ? "Registre universel des sources : absent du dossier livré."
    : b.etat === "inchange" ? `Registre universel des sources : inchangé (${accord(b.sources, "source")}, ${accord(b.liens, "lien")}).`
      : `Registre universel des sources : chargé (${accord(b.sources, "source")}, ${accord(b.liens, "lien")}, ${accord(b.retirees, "source retirée", "sources retirées")}).`;

/** Charge le registre dans une transaction propre, sous verrou consultatif (deux démarrages ne se croisent pas). */
export async function chargerRegistreSources(source: SourceConnexions, dossier: string): Promise<BilanRegistreSources> {
  const plein = join(dossier, CHEMIN_REGISTRE_SOURCES);
  if (!existsSync(plein)) return { etat: "absent", sources: 0, liens: 0, retirees: 0, empreinte: null };
  const octets = readFileSync(plein);
  const client = await source.connect();
  try {
    await client.query("BEGIN");
    const bilan = await chargerRegistreDans(client, octets);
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
export async function chargerRegistreDans(ex: Executeur, octets: Buffer): Promise<BilanRegistreSources> {
  const empreinte = createHash("sha256").update(octets).digest("hex");
  // Contrôle complet avant toute écriture : un registre invalide ne laisse aucune trace partielle.
  const r = lireRegistreSources(JSON.parse(octets.toString("utf8")));
  await ex.query("SELECT pg_advisory_xact_lock(hashtext($1))", [VERROU_REGISTRE_SOURCES]);
  // Fichier archivé tel quel (normalement déjà fait par l'archive des fichiers livrés, qui précède).
  await ex.query(
    `INSERT INTO geodata_fichiers (chemin, role, source_cle, type_media, taille, empreinte, contenu, archive_le, retire_le)
     VALUES ($1, 'registre', NULL, 'application/json', $2, $3, $4, now(), NULL)
     ON CONFLICT (chemin) DO UPDATE SET role = 'registre', taille = EXCLUDED.taille, empreinte = EXCLUDED.empreinte, contenu = EXCLUDED.contenu, archive_le = now(), retire_le = NULL
      WHERE geodata_fichiers.empreinte <> EXCLUDED.empreinte OR geodata_fichiers.retire_le IS NOT NULL OR geodata_fichiers.role <> 'registre'`,
    [CHEMIN_REGISTRE_SOURCES, octets.length, empreinte, octets],
  );
  const [dernier] = (await ex.query<{ empreinte: string }>("SELECT empreinte FROM geodata_registre_chargements ORDER BY charge_le DESC, empreinte LIMIT 1")).rows;
  if (dernier?.empreinte === empreinte) return { etat: "inchange", sources: r.sources.length, liens: r.liens.length, retirees: 0, empreinte };

  const lot = (lignes: readonly object[]) => JSON.stringify(lignes);
  await ex.query(
    `INSERT INTO geodata_registre_niveaux_preuve (code, libelle, ordre, empreinte_registre, retire_le)
     SELECT x.code, x.libelle, x.ordre, $2, NULL FROM jsonb_to_recordset($1::jsonb) AS x(code text, libelle text, ordre integer)
     ON CONFLICT (code) DO UPDATE SET libelle = EXCLUDED.libelle, ordre = EXCLUDED.ordre, empreinte_registre = EXCLUDED.empreinte_registre, retire_le = NULL`,
    [lot(r.niveauxPreuve), empreinte],
  );
  await ex.query(
    `INSERT INTO geodata_registre_domaines (code, nom, ordre, empreinte_registre, retire_le)
     SELECT x.code, x.nom, x.ordre, $2, NULL FROM jsonb_to_recordset($1::jsonb) AS x(code text, nom text, ordre integer)
     ON CONFLICT (code) DO UPDATE SET nom = EXCLUDED.nom, ordre = EXCLUDED.ordre, empreinte_registre = EXCLUDED.empreinte_registre, retire_le = NULL`,
    [lot(r.domaines), empreinte],
  );
  await ex.query(
    `INSERT INTO geodata_registre_familles (code, domaine, nom, ordre, empreinte_registre, retire_le)
     SELECT x.code, x.domaine, x.nom, x.ordre, $2, NULL FROM jsonb_to_recordset($1::jsonb) AS x(code text, domaine text, nom text, ordre integer)
     ON CONFLICT (code) DO UPDATE SET domaine = EXCLUDED.domaine, nom = EXCLUDED.nom, ordre = EXCLUDED.ordre, empreinte_registre = EXCLUDED.empreinte_registre, retire_le = NULL`,
    [lot(r.familles), empreinte],
  );
  await ex.query(
    `INSERT INTO geodata_registre_sous_familles (code, famille, nom, ordre, exemples, limite_specifique, qualification, disponibilite, action, empreinte_registre, retire_le)
     SELECT x.code, x.famille, x.nom, x.ordre, x.exemples, x."limiteSpecifique", x.qualification, x.disponibilite, x.action, $2, NULL
       FROM jsonb_to_recordset($1::jsonb) AS x(code text, famille text, nom text, ordre integer, exemples text, "limiteSpecifique" text, qualification text, disponibilite text, action text)
     ON CONFLICT (code) DO UPDATE SET famille = EXCLUDED.famille, nom = EXCLUDED.nom, ordre = EXCLUDED.ordre, exemples = EXCLUDED.exemples,
       limite_specifique = EXCLUDED.limite_specifique, qualification = EXCLUDED.qualification, disponibilite = EXCLUDED.disponibilite, action = EXCLUDED.action,
       empreinte_registre = EXCLUDED.empreinte_registre, retire_le = NULL`,
    [lot(r.sousFamilles.map(({ pistes: _p, ...sf }) => sf)), empreinte],
  );
  await ex.query(
    `INSERT INTO geodata_registre_sources (id, ordre, producteur, jeu_ou_service, territoire_declare, url_documentaire, niveau_preuve, preuve, acces, formats,
       licence_indicative, limites, statut, verification_connecteur, couverture_effective, stockage_effectif, droits, politique_candidate, autorisation_exploitation,
       brut, texte_recherche, empreinte_registre, charge_le, retire_le)
     SELECT x.id, x.ordre, x.producteur, x."jeuOuService", x."territoireDeclare", x."urlDocumentaire", x."niveauPreuve", x.preuve, x.acces, x.formats,
       x."licenceIndicative", x.limites, x.statut, x."verificationConnecteur", x."couvertureEffective", x."stockageEffectif", x.droits,
       ARRAY(SELECT jsonb_array_elements_text(x."politiqueCandidate")), false, x.brut, x."texteRecherche", $2, now(), NULL
       FROM jsonb_to_recordset($1::jsonb) AS x(id text, ordre integer, producteur text, "jeuOuService" text, "territoireDeclare" text, "urlDocumentaire" text,
         "niveauPreuve" text, preuve text, acces text, formats text, "licenceIndicative" text, limites text, statut text, "verificationConnecteur" text,
         "couvertureEffective" text, "stockageEffectif" text, droits jsonb, "politiqueCandidate" jsonb, brut jsonb, "texteRecherche" text)
     ON CONFLICT (id) DO UPDATE SET ordre = EXCLUDED.ordre, producteur = EXCLUDED.producteur, jeu_ou_service = EXCLUDED.jeu_ou_service,
       territoire_declare = EXCLUDED.territoire_declare, url_documentaire = EXCLUDED.url_documentaire, niveau_preuve = EXCLUDED.niveau_preuve, preuve = EXCLUDED.preuve,
       acces = EXCLUDED.acces, formats = EXCLUDED.formats, licence_indicative = EXCLUDED.licence_indicative, limites = EXCLUDED.limites, statut = EXCLUDED.statut,
       verification_connecteur = EXCLUDED.verification_connecteur, couverture_effective = EXCLUDED.couverture_effective, stockage_effectif = EXCLUDED.stockage_effectif,
       droits = EXCLUDED.droits, politique_candidate = EXCLUDED.politique_candidate, autorisation_exploitation = false, brut = EXCLUDED.brut,
       texte_recherche = EXCLUDED.texte_recherche, empreinte_registre = EXCLUDED.empreinte_registre, charge_le = now(), retire_le = NULL`,
    [lot(r.sources.map((s) => ({ ...s, texteRecherche: texteRechercheSource(s) }))), empreinte],
  );
  await ex.query(
    `INSERT INTO geodata_registre_liens (sous_famille, source_id, ordre, empreinte_registre, retire_le)
     SELECT x."sousFamille", x.source, x.ordre, $2, NULL FROM jsonb_to_recordset($1::jsonb) AS x("sousFamille" text, source text, ordre integer)
     ON CONFLICT (sous_famille, source_id) DO UPDATE SET ordre = EXCLUDED.ordre, empreinte_registre = EXCLUDED.empreinte_registre, retire_le = NULL`,
    [lot(r.liens), empreinte],
  );
  // Tout ce que ce fichier ne porte plus : retiré, jamais effacé (enfants d'abord).
  // Requêtes écrites en entier (aucun nom de table interpolé, garde BD-2.5).
  await ex.query("UPDATE geodata_registre_liens SET retire_le = now() WHERE retire_le IS NULL AND empreinte_registre <> $1", [empreinte]);
  const retirees = (await ex.query("UPDATE geodata_registre_sources SET retire_le = now() WHERE retire_le IS NULL AND empreinte_registre <> $1", [empreinte])).rowCount ?? 0;
  await ex.query("UPDATE geodata_registre_sous_familles SET retire_le = now() WHERE retire_le IS NULL AND empreinte_registre <> $1", [empreinte]);
  await ex.query("UPDATE geodata_registre_familles SET retire_le = now() WHERE retire_le IS NULL AND empreinte_registre <> $1", [empreinte]);
  await ex.query("UPDATE geodata_registre_domaines SET retire_le = now() WHERE retire_le IS NULL AND empreinte_registre <> $1", [empreinte]);
  await ex.query("UPDATE geodata_registre_niveaux_preuve SET retire_le = now() WHERE retire_le IS NULL AND empreinte_registre <> $1", [empreinte]);
  await ex.query(
    `INSERT INTO geodata_registre_chargements (empreinte, fichier_chemin, schema, date_registre, statut_registre, taxonomie_reference, comptages, charge_le)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now())
     ON CONFLICT (empreinte) DO UPDATE SET charge_le = now()`,
    [empreinte, CHEMIN_REGISTRE_SOURCES, r.schema, r.date, r.statut, r.taxonomieReference, JSON.stringify(r.comptages)],
  );
  await ex.query(
    "INSERT INTO geodata_journal (acteur_id, action, ressource, resultat, details) VALUES (NULL, 'registre.sources.charge', $1, 'succes', $2)",
    [CHEMIN_REGISTRE_SOURCES, JSON.stringify({ par: "livraison", empreinte, sources: r.sources.length, liens: r.liens.length, retirees })],
  );
  return { etat: "charge", sources: r.sources.length, liens: r.liens.length, retirees, empreinte };
}

// ——— Lecture ———

/** Requête des sources courantes, filtrées côté serveur (paramètres liés, jamais concaténés). */
export function requeteSources(f: FiltresRegistre): { sql: string; valeurs: unknown[] } {
  const valeurs: unknown[] = [];
  const conditions = ["s.retire_le IS NULL"];
  const p = (v: unknown) => { valeurs.push(v); return `$${valeurs.length}`; };
  if (f.niveauPreuve) conditions.push(`s.niveau_preuve = ${p(f.niveauPreuve)}`);
  if (f.texte) conditions.push(`strpos(s.texte_recherche, ${p(f.texte)}) > 0`);
  const tax: string[] = [];
  if (f.sousFamille) tax.push(`sf.code = ${p(f.sousFamille)}`);
  if (f.famille) tax.push(`sf.famille = ${p(f.famille)}`);
  if (f.domaine) tax.push(`left(sf.famille, 1) = ${p(f.domaine)}`);
  if (tax.length) {
    conditions.push(`EXISTS (SELECT 1 FROM geodata_registre_liens l JOIN geodata_registre_sous_familles sf ON sf.code = l.sous_famille
      WHERE l.source_id = s.id AND l.retire_le IS NULL AND sf.retire_le IS NULL AND ${tax.join(" AND ")})`);
  }
  const sql = `SELECT s.id, s.producteur, s.jeu_ou_service, s.territoire_declare, s.url_documentaire, s.niveau_preuve, s.preuve, s.acces, s.formats,
      s.licence_indicative, s.limites, s.statut, s.verification_connecteur, s.couverture_effective, s.stockage_effectif, s.droits, s.politique_candidate,
      s.autorisation_exploitation,
      coalesce((SELECT array_agg(l.sous_famille ORDER BY l.sous_famille) FROM geodata_registre_liens l WHERE l.source_id = s.id AND l.retire_le IS NULL), '{}') AS taxonomie
    FROM geodata_registre_sources s WHERE ${conditions.join(" AND ")} ORDER BY s.ordre, s.id`;
  return { sql, valeurs };
}

export const SQL_DERNIER_CHARGEMENT = `SELECT c.empreinte, c.schema, c.date_registre, c.statut_registre, c.taxonomie_reference, c.comptages, c.charge_le
  FROM geodata_registre_chargements c ORDER BY c.charge_le DESC, c.empreinte LIMIT 1`;
export const SQL_NIVEAUX_PREUVE = "SELECT code, libelle FROM geodata_registre_niveaux_preuve WHERE retire_le IS NULL ORDER BY ordre, code";
export const SQL_DOMAINES = "SELECT code, nom FROM geodata_registre_domaines WHERE retire_le IS NULL ORDER BY ordre, code";
export const SQL_FAMILLES = "SELECT code, domaine, nom FROM geodata_registre_familles WHERE retire_le IS NULL ORDER BY ordre, code";
// Le rang documentaire est propre à chaque sous-famille. La matrice SU-4 classe d'abord par disponibilité.
export const SQL_SOUS_FAMILLES = `SELECT sf.code, sf.famille, sf.nom, sf.exemples, sf.limite_specifique,
    sf.qualification, sf.disponibilite, sf.action,
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object('source_id', l.source_id, 'ordre', l.ordre) ORDER BY l.ordre, l.source_id)
      FROM geodata_registre_liens l
      JOIN geodata_registre_sources s ON s.id = l.source_id AND s.retire_le IS NULL
        AND s.empreinte_registre = l.empreinte_registre
      WHERE l.sous_famille = sf.code AND l.retire_le IS NULL AND l.empreinte_registre = sf.empreinte_registre
    ), '[]') AS pistes
  FROM geodata_registre_sous_familles sf
  WHERE sf.retire_le IS NULL AND sf.empreinte_registre = (
    SELECT empreinte FROM geodata_registre_chargements ORDER BY charge_le DESC, empreinte LIMIT 1
  )
  ORDER BY sf.ordre, sf.code`;
export const SQL_SOURCE = `SELECT id, autorisation_exploitation, verification_connecteur, couverture_effective, stockage_effectif, droits, politique_candidate
  FROM geodata_registre_sources WHERE id = $1 AND retire_le IS NULL`;
