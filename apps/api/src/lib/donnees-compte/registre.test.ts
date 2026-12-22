/**
 * Toute table de la base dit ce qu'elle devient dans l'export personnel.
 * Si ce test échoue après l'ajout d'une table, son message dit quoi faire (`regle`).
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EXTRAITS_COMPTE, REGISTRE_COMPTE } from "./registre.js";

const dossier = new URL("../../db/migrations/", import.meta.url);

/** Tables créées par la base de départ puis par les migrations, dans l'ordre ; suppressions et changements de schéma suivis. */
export function tablesDuSchema(sources: readonly string[]): string[] {
  const tables = new Set<string>();
  const complet = (n: string) => (n.includes(".") ? n : `public.${n}`).toLowerCase().replaceAll('"', "");
  const motif = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([\w."]+)|DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?([\w."]+)|ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?([\w."]+)\s+(?:SET\s+SCHEMA\s+(\w+)|RENAME\s+TO\s+(\w+))/gi;
  for (const s of sources) {
    const sansCommentaires = s.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of sansCommentaires.matchAll(motif)) {
      if (m[1]) tables.add(complet(m[1]));
      else if (m[2]) tables.delete(complet(m[2]));
      else if (m[3]) {
        const avant = complet(m[3]);
        tables.delete(avant);
        tables.add(m[4] ? `${m[4].toLowerCase()}.${avant.split(".")[1]}` : `${avant.split(".")[0]}.${m[5]!.toLowerCase()}`);
      }
    }
  }
  return [...tables].sort();
}

const schema = () => tablesDuSchema([
  readFileSync(new URL("../../db/init.sql", import.meta.url), "utf8"),
  ...readdirSync(dossier).filter((f) => f.endsWith(".sql")).sort().map((f) => readFileSync(new URL(f, dossier), "utf8")),
]);

/** Ce que doit faire l'auteur d'une table non déclarée. */
export const regle = (tables: readonly string[]): string => [
  `Table(s) sans sort déclaré pour l'export personnel : ${tables.join(", ")}.`,
  "À faire dans la même PR, dans apps/api/src/lib/donnees-compte/registre.ts, une ligne par table :",
  "1. La table porte des lignes à un compte, écrites par lui ou à son propos : exporte(chemin, titre, SQL). Le SQL filtre",
  "   sur $1 (le compte), retire jetons, empreintes de jetons, secrets et identité des autres, et suit l'en-tête de registre.ts.",
  "2. Elle est le contenu d'un projet : projet(raison), et vérifier que la sauvegarde du projet la contient.",
  "3. Elle est un référentiel ou un suivi commun : commun(raison). Une clé ou un secret du service : secret(raison).",
  "En cas de doute entre 1 et un autre sort : exporter. Ne jamais retirer cet essai ni déclarer une table sans l'avoir lue.",
].join("\n");

describe("données d'un compte : registre", () => {
  it("chaque table du schéma a un sort déclaré, et aucune déclaration ne vise une table absente", () => {
    const tables = schema();
    expect(tables.length).toBeGreaterThan(250);
    const manquantes = tables.filter((t) => !(t in REGISTRE_COMPTE));
    expect(manquantes, regle(manquantes)).toEqual([]);
    const enTrop = Object.keys(REGISTRE_COMPTE).filter((t) => !tables.includes(t));
    expect(enTrop, `Déclarée(s) dans registre.ts sans exister dans le schéma : ${enTrop.join(", ")}. Retirer ou renommer la ligne.`).toEqual([]);
  });

  it("le relevé voit une table ajoutée, supprimée, renommée ou déplacée", () => {
    expect(tablesDuSchema(["CREATE TABLE a (x int); CREATE TABLE IF NOT EXISTS auth.b (x int); -- CREATE TABLE c (x int);"])).toEqual(["auth.b", "public.a"]);
    expect(tablesDuSchema(["CREATE TABLE a (x int);", "ALTER TABLE a SET SCHEMA admin;", "CREATE TABLE d (x int); DROP TABLE d;", "CREATE TABLE e (x int); ALTER TABLE e RENAME TO f;"])).toEqual(["admin.a", "public.f"]);
  });

  it("l'échec nomme la table et dit la règle à suivre", () => {
    const m = regle(["public.nouvelle", "auth.autre"]);
    for (const attendu of ["public.nouvelle, auth.autre", "registre.ts", "exporte(", "projet(", "commun(", "secret(", "$1"]) expect(m).toContain(attendu);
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
