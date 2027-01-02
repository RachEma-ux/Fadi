/**
 * BD-2.7 (chantier base-donnees, constats S3 / M7) : écart entre `schema.ts` (Drizzle) et la base réellement migrée.
 *
 * Suite sur base (garde DB-3) : après `db:migrate`, chaque table et colonne déclarée dans Drizzle existe avec la même
 * nullité ; les tables présentes seulement en SQL (GeoData en SQL brut, tables techniques) sont figées ici, pour qu'un
 * ajout de ce côté soit délibéré. `schema.ts` ne décrit pas les CHECK ni toutes les clés étrangères et index : il ne
 * doit donc **jamais** servir à `drizzle-kit push` ou `generate` (destructeur), seulement à typer les requêtes.
 */
import { is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { pool } from "./client.js";
import * as schema from "./schema.js";

/** Tables présentes seulement dans le SQL (relevé du 2026-11-02). */
const TABLES_SQL_SEULEMENT = [
  "public.sandbox_assistant_reglages", "public.sandbox_assistant_projets", "public.sandbox_assistant_consentements",
  "public.archive_signing_keys", "public.geodata_analyses", "public.geodata_cartes", "public.geodata_categories",
  "public.geodata_categories_sources", "public.geodata_collection_cartes", "public.geodata_collections",
  "public.geodata_concepts", "public.geodata_correspondances", "public.geodata_couches", "public.geodata_decoupage_imports", "public.geodata_decoupages", "public.geodata_diagrammes", "public.geodata_exports_diagramme", "public.geodata_douars",
  "public.geodata_entites_administratives", "public.geodata_espaces", "public.geodata_exports", "public.geodata_fichiers",
  "public.geodata_imports", "public.geodata_indicateurs", "public.geodata_journal", "public.geodata_membres",
  "public.geodata_niveaux_administratifs", "public.geodata_objets", "public.geodata_osm_mailles", "public.geodata_osm_requetes", "public.geodata_gabarits_contexte", "public.geodata_jeux_contexte", "public.geodata_jeux_contexte_couches", "public.geodata_pays",
  "public.geodata_prix_agregats_publies", "public.geodata_prix_biens", "public.geodata_prix_biens_observations",
  "public.geodata_prix_cellules", "public.geodata_prix_decisions_doublons", "public.geodata_prix_decisions_rattachement",
  "public.geodata_prix_editions", "public.geodata_prix_instantanes", "public.geodata_prix_lots",
  "public.geodata_prix_observations", "public.geodata_prix_publications", "public.geodata_prix_quarantaine",
  "public.geodata_prix_rattachements", "public.geodata_prix_sources", "public.geodata_prix_valeurs_officielles",
  "public.geodata_prix_zones", "public.geodata_rasters", "public.geodata_reglages", "public.geodata_roles",
  "public.geodata_sources", "public.geodata_syntheses", "public.geodata_tableaux_bord", "public.geodata_territoires", "public.geodata_valeurs",
  "public.geodata_versions", "public.geodata_zones", "public.geodata_zones_formes", "public.schema_migrations",
  // #379 (BD-5) : journal des applications de la base de départ, écrit par la migration seulement.
  "admin.schema_applications",
  // C2 D6 (migration 0032) : index PDF émis immuable et visas, en SQL brut.
  "public.sandbox_emissions", "public.sandbox_emissions_decisions",
  "public.sandbox_feuille_editions", "public.sandbox_feuille_visas",
  // D-GD-60 (SRC-3b) : identités et révisions Bloc, en SQL brut comme le reste de GeoData.
  "public.geodata_blocs", "public.geodata_blocs_revisions",
  // Tables SQL introduites sur main avant l’intégration des migrations versionnées.
  "admin.atelier_mesures_verrou",
  "public.geodata_emplacements",
  // GWS-521 (migration 0181) : récits enregistrés par compte, en SQL brut comme le reste de GeoData.
  "public.geodata_recits_compte", "public.geodata_recits_compte_revisions",
  // SU-3 (migration 0025) : sites privés de GeoData, en SQL brut comme le reste de GeoData.
  "public.geodata_sites",
  "public.geodata_terrain_courbes",
  "public.geodata_terrain_couvertures",
  "public.geodata_terrain_exports",
  "public.geodata_terrain_rapports_qualite",
  "public.geodata_terrain_sources_distantes",
  "public.sandbox_agents_journal",
  "public.sandbox_agents_propositions_acceptees",
  "public.sandbox_bibliotheque_elements",
  "public.sandbox_bibliotheque_fichiers",
  "public.sandbox_catalogue_bois",
  "public.sandbox_variantes_bois",
  // F12, lot 2 (migration 0019) : bibliothèque de matières importée par l'administrateur.
  "public.sandbox_bibliotheque_matieres",
  // F12, lot 5a (migration 0029) : textures des matières (images archivées dans sandbox_bibliotheque_fichiers).
  "public.sandbox_bibliotheque_matieres_textures",
  // FAB-176 (migration 0169) : rugosité et relief des matières, avec leurs images archivées.
  "public.sandbox_bibliotheque_matieres_surfaces", "public.sandbox_bibliotheque_matieres_surfaces_images",
  // F16, lot 4 (migration 0017) : tables de classification importées par l'administrateur.
  "public.sandbox_classification_codes",
  // T11-1 (migration 0121) : fournisseurs de fonds de carte et leurs secrets scellés, en SQL brut.
  "public.fournisseurs_carte", "public.fournisseurs_carte_secrets",
  "public.sandbox_classification_tables",
  // F16, lot 5 (migration 0018) : ensembles d'exigences BIM importés par l'administrateur.
  "public.sandbox_exigences_ensembles",
  // F12, lot 3 (migration 0022) : nuanciers importés par l'administrateur.
  "public.sandbox_nuanciers_teintes",
  // F12, lot 5c (migration 0031) : originaux des textures et leurs dérivés (base ou stockage objet).
  "public.sandbox_textures",
  "public.sandbox_textures_derives",
  "public.sandbox_consultations",
  "public.sandbox_chiffrage_bordereaux", "public.sandbox_chiffrage_prix",
  "public.sandbox_chiffrage_estimatifs", "public.sandbox_chiffrage_affectations",
  "public.sandbox_fichiers_extensions",
  "public.sandbox_fonds_originaux",
  "public.sandbox_planches",
  "public.sandbox_planches_jalons",
  "public.sandbox_planches_versions",
  "public.sandbox_presentations",
  "public.sandbox_profils_impression",
  "public.sandbox_references_fichiers",
  "public.sandbox_sessions_dessin",
  "public.sandbox_sessions_dessin_operations",
  "public.sandbox_sessions_dessin_participants",
  "public.sandbox_sessions_dessin_reservations",
  "public.sandbox_telemetres_profils",
  "public.sandbox_telemetres_services",
  "public.sites_altimetrie",
  "public.sites_fichiers",
  "public.sites_liens",
  // Contenus du projet (migration 0128) : liens d’un compte vers sa Planche, sa carte ou sa présentation, en SQL brut.
  "public.projets_contenus",
  // Trace des projets d'une Planche (migration 0145), écrite par déclencheur et lue en SQL brut.
  "public.planches_projets_traces",
  // Partage d’un contenu avec des membres choisis (migration 0185), en SQL brut.
  "public.projets_contenus_acces",
  "public.sites_observations",
  "public.sites_parcelles",
  "public.sites_projet",
  // GeoData : styles de couche gardés par compte (migration 0192).
  "public.geodata_styles",
  // GeoData Colorgram, CG-C (migration 0028) : brouillons, palettes privées, favoris, catalogue chargé par l'import.
  "public.geodata_colorgram_ambiances", "public.geodata_colorgram_brouillons", "public.geodata_colorgram_favoris",
  "public.geodata_colorgram_palettes", "public.geodata_colorgram_palettes_demo",
  // GeoData « Source universelle », SU-1 (migration 0023) : registre universel des sources et taxonomie.
  "public.geodata_registre_chargements", "public.geodata_registre_domaines", "public.geodata_registre_familles",
  "public.geodata_registre_liens", "public.geodata_registre_niveaux_preuve", "public.geodata_registre_sources",
  "public.geodata_registre_sous_familles",
  "public.geodata_fournisseurs_catalogue", "public.geodata_fournisseurs_preferences",
  // SRC-0d (migration 0043) : générations documentaires de regroupement de l’onglet Source.
  "public.geodata_registre_regroupements_chargements", "public.geodata_registre_natures",
  "public.geodata_registre_sources_natures", "public.geodata_registre_domaines_metier",
  "public.geodata_registre_projection_metier", "public.geodata_registre_referentiels",
  "public.geodata_registre_referentiels_sous_familles", "public.geodata_registre_referentiels_pistes",
  // GeoData « Source universelle », SU-5 (migration 0027) : activations, plans d'acquisition, exécutions, provenance.
  "public.geodata_acquisitions_activations", "public.geodata_acquisitions_executions", "public.geodata_acquisitions_plans",
  "public.geodata_acquisitions_provenance",
  // GeoData « Source universelle », SU-4 (migration 0026) : correspondances de la matrice de disponibilité.
  "public.geodata_disponibilite_chargements", "public.geodata_disponibilite_fiches", "public.geodata_disponibilite_territoires",
  // GeoData Source universelle, SU-6b (migration 0033) : champs environnementaux et récits chargés par l'import.
  "public.geodata_champs", "public.geodata_recits",
  // GeoData Source, SRC-4a (migration 0054) : sélection de références de l'espace personnel.
  "public.geodata_source_retenues",
  // GeoData terrain (TER-02, #383).
  "public.geodata_terrain_evenements", "public.geodata_terrain_fichiers", "public.geodata_terrain_traitements", "public.geodata_terrain_versions",
  // SRC-173 (migration 0184) : lien attesté entre une version de couche et une version de relief.
  "public.geodata_versions_reliefs",
  // ASP-L02 : études autonomes, historique et liens au registre GeoData.
  "public.studio05_etudes", "public.studio05_etudes_sources", "public.studio05_etudes_versions",
  // ASP-L15a (migration 0119) : résultats figés et leurs représentations.
  "public.studio05_representations", "public.studio05_resultats",
  // ASP, Comparer, lot A (migration 0133) : contours copiés avec une comparaison enregistrée.
  "public.studio05_contours",
  // ASP-L16-1 (migration 0139) : révisions figées du catalogue de sources du globe.
  "public.studio05_catalogues",
  // ASP-L14b (migration 0117) : publications figées ; ASP-L14c (0118) : décisions K5.
  "public.studio05_publications", "public.studio05_decisions_k5",
  // QA-29 (migration 0142) : reçus des envois vers Studio 06.
  "public.studio05_envois",
  // Migrations 0159 et 0180 : remises pour consultation vers Sandbox, un dessin ou un dossier.
  "public.studio05_remises",
  // E90 (migration 0199) : forme de la zone d’étude montrée avec une publication, au choix de son auteur.
  "public.studio05_publications_formes",
  // ASP-L11 (migration 0125) : reçus figés des scénarios Sandbox et Dessin rattachés à une révision d’étude.
  "public.studio05_scenarios",
  // ECO-L01 (migration 0103) : études économiques autonomes Studio 06 et leurs révisions immuables ; ECO-L08b (0113) : publications figées ; ECO-L08b-2 (0114) : décisions K5.
  "public.studio06_etudes", "public.studio06_etudes_sources", "public.studio06_etudes_versions", "public.studio06_publications", "public.studio06_decisions_k5",
  // P01 : versions privées du Portfolio d’un dossier Parcours.
  "public.portfolio_projet_versions",
];

/**
 * Colonnes ajoutées par migration à une table propre au SQL, relevées une à une (nullité attendue : `true` = facultative).
 * T12-7 (0132) : nom d'une couche à l'enregistrement d'un jeu de contexte. R1-063 (0183) : dernière révision de forme d'une zone.
 */
const COLONNES_SQL_AJOUTEES: Readonly<Record<string, boolean>> = {
  "public.geodata_jeux_contexte_couches.titre_enregistre": true,
  "public.geodata_zones.revision_geometrie": true,
  "public.geodata_zones.forme": true,
};

/** Tables de l'ancien moteur de l'Atelier, recréées un instant par le test de la bascule (atelier-commands.test.ts). */
const TRANSITOIRES = ["public.atelier_store", "public.architectural_objects", "public.levels"];

/** Vues déclarées comme tables dans Drizzle (lecture seule) : la nullité d'une colonne de vue n'est pas tenue. */
const VUES = new Set(["public.project_members"]);

describe("BD-2.7 — schema.ts face à la base migrée", () => {
  const tables = Object.values(schema).filter((t) => is(t, PgTable)).map((t) => getTableConfig(t as PgTable));
  const cle = (s: string | undefined, n: string) => `${s ?? "public"}.${n}`;

  it("chaque table et colonne de Drizzle existe en base, avec la même nullité (hors vues)", async () => {
    const { rows } = await pool.query<{ t: string; c: string; nullable: string }>(
      "SELECT table_schema || '.' || table_name AS t, column_name AS c, is_nullable AS nullable FROM information_schema.columns WHERE table_schema IN ('public', 'auth', 'admin')",
    );
    const colonnes = new Map(rows.map((r) => [`${r.t}.${r.c}`, r.nullable === "NO"]));
    const ecarts: string[] = [];
    for (const t of tables) {
      const nomTable = cle(t.schema, t.name);
      for (const col of t.columns) {
        const k = `${nomTable}.${col.name}`;
        if (!colonnes.has(k)) ecarts.push(`${k} : absente en base`);
        else if (!VUES.has(nomTable) && colonnes.get(k) !== col.notNull) ecarts.push(`${k} : Drizzle ${col.notNull ? "NOT NULL" : "nullable"}, base ${colonnes.get(k) ? "NOT NULL" : "nullable"}`);
      }
    }
    expect(ecarts).toEqual([]);
  });

  it("aucune table propre au SQL hors du relevé", async () => {
    const { rows } = await pool.query<{ t: string }>(
      "SELECT schemaname || '.' || tablename AS t FROM pg_tables WHERE schemaname IN ('public', 'auth', 'admin') AND tablename <> 'spatial_ref_sys'",
    );
    const drizzle = new Set(tables.map((t) => cle(t.schema, t.name)));
    const connues = new Set([...TABLES_SQL_SEULEMENT, ...TRANSITOIRES]);
    expect(rows.map((r) => r.t).filter((t) => !drizzle.has(t) && !connues.has(t)).sort()).toEqual([]);
  });

  it("les vues déclarées comme tables sont bien des vues", async () => {
    for (const v of VUES) {
      const { rows } = await pool.query<{ k: string }>("SELECT relkind AS k FROM pg_class WHERE oid = to_regclass($1)", [v]);
      expect(rows[0]?.k).toBe("v");
    }
  });

  it("colonnes ajoutées aux tables propres au SQL : présentes, avec la nullité relevée", async () => {
    const { rows } = await pool.query<{ k: string; nullable: string }>(
      "SELECT table_schema || '.' || table_name || '.' || column_name AS k, is_nullable AS nullable FROM information_schema.columns WHERE table_schema IN ('public', 'auth', 'admin')",
    );
    const enBase = new Map(rows.map((r) => [r.k, r.nullable === "YES"]));
    for (const [k, facultative] of Object.entries(COLONNES_SQL_AJOUTEES)) expect(enBase.get(k), k).toBe(facultative);
  });
});
