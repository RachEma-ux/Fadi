/**
 * Toute table de la base dit ce qu'elle devient dans l'export personnel, et toute colonne d'une table exportée a été relue.
 * Si ce test échoue après l'ajout d'une table ou d'une colonne, son message dit quoi faire (`regle`, `regleColonnes`).
 */
import { describe, expect, it } from "vitest";
import { colonnesDuSchema, schemaDesMigrations as schema } from "../../test-helpers/schema-migrations.js";
import { COLONNES_RELUES } from "./colonnes.js";
import { EXTRAITS_COMPTE, REGISTRE_COMPTE } from "./registre.js";

/** Ce que doit faire l'auteur d'une table non déclarée. */
export const regle = (tables: readonly string[]): string => [
  `Table(s) sans sort déclaré pour l'export personnel : ${tables.join(", ")}.`,
  "À faire dans la même PR, dans apps/api/src/lib/donnees-compte/registre.ts, une ligne par table :",
  "1. La table porte des lignes à un compte, écrites par lui ou à son propos : exporte(chemin, titre, SQL). Le SQL filtre",
  "   sur $1 (le compte), retire jetons, empreintes de jetons, secrets et identité des autres, et suit l'en-tête de registre.ts.",
  "2. Elle est le contenu d'un projet : projet(raison), et vérifier que la sauvegarde du projet la contient.",
  "3. Elle est un référentiel ou un suivi commun : commun(raison). Une clé ou un secret du service : secret(raison).",
  "Dans le cas 1, ajouter aussi ses colonnes à colonnes.ts.",
  "En cas de doute entre 1 et un autre sort : exporter. Ne jamais retirer cet essai ni déclarer une table sans l'avoir lue.",
].join("\n");

/** Ce que doit faire l'auteur d'une colonne non relue. */
export const regleColonnes = (colonnes: readonly string[]): string => [
  `Colonne(s) d'une table exportée non relue(s) : ${colonnes.join(", ")}.`,
  "À faire dans la même PR :",
  "1. Décider si elle peut sortir dans l'export personnel. Un jeton, une empreinte de jeton, un secret, l'identité d'une autre",
  "   personne, ou un nom que le compte n'a peut-être plus le droit de lire : la retirer de l'extrait, dans registre.ts,",
  "   par to_jsonb(t) - 'colonne'.",
  "2. Dans les deux cas, l'ajouter à sa table dans apps/api/src/lib/donnees-compte/colonnes.ts.",
].join("\n");

/** Tables exportées qui citent un projet sans en porter le contenu : textes de l'auteur, droits, journaux, travail personnel. */
const CITE_SEULEMENT = new Set([
  "public.studio05_etudes", "public.studio05_publications", "public.studio05_decisions_k5", "public.projets_contenus",
  "auth.invitations", "public.studio_access_events", "public.project_participations", "public.project_support_grants", "public.organization_mandates",
  "public.project_comments", "public.collab_demandes", "public.review_assignments", "public.studio_agent_tokens", "public.studio_agent_events",
  "public.studio_approval_delegations", "public.studio06_etudes", "public.studio06_decisions_k5", "public.sandbox_emissions", "public.sandbox_assistant_consentements",
]);

describe("données d'un compte : registre", () => {
  it("chaque table du schéma a un sort déclaré, et aucune déclaration ne vise une table absente", () => {
    const tables = [...schema().keys()].sort();
    expect(tables.length).toBeGreaterThan(250);
    const manquantes = tables.filter((t) => !(t in REGISTRE_COMPTE));
    expect(manquantes, regle(manquantes)).toEqual([]);
    const enTrop = Object.keys(REGISTRE_COMPTE).filter((t) => !tables.includes(t));
    expect(enTrop, `Déclarée(s) dans registre.ts sans exister dans le schéma : ${enTrop.join(", ")}. Retirer ou renommer la ligne.`).toEqual([]);
  });

  it("chaque colonne d'une table exportée a été relue", () => {
    const tables = schema();
    const exportees = Object.keys(REGISTRE_COMPTE).filter((t) => REGISTRE_COMPTE[t]!.sort === "exporte");
    expect(Object.keys(COLONNES_RELUES).sort()).toEqual(exportees.sort());
    const relues = (t: string) => COLONNES_RELUES[t]!.split(" ");
    const nouvelles = exportees.flatMap((t) => [...tables.get(t) ?? []].filter((c) => !relues(t).includes(c)).map((c) => `${t}.${c}`));
    expect(nouvelles, regleColonnes(nouvelles)).toEqual([]);
    const enTrop = exportees.flatMap((t) => relues(t).filter((c) => !tables.get(t)?.has(c)).map((c) => `${t}.${c}`));
    expect(enTrop, `Citée(s) dans colonnes.ts sans exister dans le schéma : ${enTrop.join(", ")}.`).toEqual([]);
  });

  it("le contenu d'un projet passe par le droit d'export", () => {
    const sans = EXTRAITS_COMPTE.filter((e) => /\bproje(c)?t_id\b/.test(COLONNES_RELUES[e.table]!) && !e.sql.includes(" AS projet ")).map((e) => e.table);
    expect(new Set(sans), "Table exportée qui cite un projet : rendre la colonne « projet », ou l'ajouter à CITE_SEULEMENT si elle n'en porte pas le contenu.").toEqual(CITE_SEULEMENT);
  });

  it("le relevé voit une table ajoutée, supprimée, renommée ou déplacée, et ses colonnes", () => {
    const lu = (...sources: string[]) => Object.fromEntries([...colonnesDuSchema(sources)].map(([t, c]) => [t, [...c].join(" ")]));
    expect(lu("CREATE TABLE a (x int); CREATE TABLE IF NOT EXISTS auth.b (x int); -- CREATE TABLE c (x int);")).toEqual({ "public.a": "x", "auth.b": "x" });
    expect(lu("CREATE TABLE a (x int);", "ALTER TABLE a SET SCHEMA admin;", "CREATE TABLE d (x int); DROP TABLE d;", "CREATE TABLE e (x int); ALTER TABLE e RENAME TO f;")).toEqual({ "admin.a": "x", "public.f": "x" });
    expect(lu("CREATE TABLE a (x numeric(4, 2) CHECK (x IN (1, 2)), \"y\" text DEFAULT 'a, b', PRIMARY KEY (x), CONSTRAINT k CHECK (y <> ''));",
      "ALTER TABLE a ADD COLUMN IF NOT EXISTS z int, ADD CONSTRAINT c CHECK (z > 0), DROP COLUMN y; ALTER TABLE a RENAME COLUMN x TO w; ALTER TABLE a RENAME CONSTRAINT k TO l;")).toEqual({ "public.a": "z w" });
  });

  it("l'échec nomme la table et dit la règle à suivre", () => {
    const m = regle(["public.nouvelle", "auth.autre"]);
    for (const attendu of ["public.nouvelle, auth.autre", "registre.ts", "exporte(", "projet(", "commun(", "secret(", "$1"]) expect(m).toContain(attendu);
    const c = regleColonnes(["public.table.colonne"]);
    for (const attendu of ["public.table.colonne", "registre.ts", "colonnes.ts", "to_jsonb(t) - "]) expect(c).toContain(attendu);
  });

  it("chaque sort qui n'exporte pas dit pourquoi", () => {
    for (const [t, s] of Object.entries(REGISTRE_COMPTE)) if (s.sort !== "exporte") expect(s.raison.length, t).toBeGreaterThan(10);
  });

  it("chaque extrait lit sa table, pour le seul compte demandé, à un chemin qui lui est propre", () => {
    expect(new Set(EXTRAITS_COMPTE.map((e) => e.chemin)).size).toBe(EXTRAITS_COMPTE.length);
    for (const e of EXTRAITS_COMPTE) {
      expect(e.chemin, e.table).toMatch(/^[a-z]+\/[a-z0-9-]+$/);
      expect(e.sql, e.table).toMatch(/^SELECT /);
      expect(e.sql, e.table).toMatch(new RegExp(`FROM ${e.table.replace("public.", "").replace(".", "\\.")} t\\b`));
      expect(e.sql, e.table).toContain("= $1");
      expect(e.sql, e.table).not.toMatch(/\$[2-9]|;/);
      // Un contenu binaire ne passe pas par le JSON, et se lit une ligne à la fois.
      if (e.sql.includes(" AS fichier_contenu")) {
        expect(e.sql, e.table).not.toContain("to_jsonb(t)");
        expect(e.lot, e.table).toBe(1);
      }
    }
  });
});
