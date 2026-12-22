/**
 * Toute table de la base dit ce qu'elle devient quand un compte est supprimé.
 * Si ce test échoue après l'ajout d'une table, son message dit quoi faire (`regle`).
 */
import { describe, expect, it } from "vitest";
import { schemaDesMigrations } from "../../test-helpers/schema-migrations.js";
import { conditionEffacement, EFFACEMENT_COMPTE, ORDRE_EFFACEMENT } from "./effacement-registre.js";
import { REGISTRE_COMPTE } from "./registre.js";

/** Ce que doit faire l'auteur d'une table non déclarée. */
export const regle = (tables: readonly string[]): string => [
  `Table(s) sans sort déclaré à la suppression d'un compte : ${tables.join(", ")}.`,
  "À faire dans la même PR, dans apps/api/src/lib/donnees-compte/effacement-registre.ts, une ligne par table :",
  "1. La table porte le travail propre du compte : efface(thème, condition), et l'ajouter à ORDRE_EFFACEMENT, avant les tables",
  "   qu'elle cite. Si un déclencheur refuse sa suppression, l'admettre pour compte_a_effacer(...) dans la migration.",
  "2. Ses lignes partent avec une table parente (ON DELETE CASCADE) : avec(parent, lien).",
  "3. Ses lignes restent, dans le projet d'une autre personne ou dans un journal : garde(thème, colonnes qui portent le compte).",
  "4. Elle n'a aucune colonne de compte : sans(raison).",
  "En cas de doute entre 1 et 3 : demander. Ne jamais retirer cet essai ni déclarer une table sans l'avoir lue.",
].join("\n");

const triees = (t: Iterable<string>) => [...t].sort();
const declarations = Object.entries(EFFACEMENT_COMPTE);

describe("suppression d'un compte : sort de chaque table", () => {
  it("chaque table du schéma et du registre d'export a un sort d'effacement, et aucune déclaration ne vise une table absente", () => {
    const tables = schemaDesMigrations();
    const manquantes = triees(new Set([...tables.keys(), ...Object.keys(REGISTRE_COMPTE)])).filter((t) => !(t in EFFACEMENT_COMPTE));
    expect(manquantes, regle(manquantes)).toEqual([]);
    const enTrop = Object.keys(EFFACEMENT_COMPTE).filter((t) => !tables.has(t));
    expect(enTrop, `Déclarée(s) dans effacement-registre.ts sans exister dans le schéma : ${enTrop.join(", ")}.`).toEqual([]);
  });

  it("l'ordre d'effacement cite chaque table effacée, une seule fois", () => {
    expect(triees(ORDRE_EFFACEMENT)).toEqual(triees(declarations.filter(([, s]) => s.sort === "efface").map(([t]) => t)));
  });

  it("chaque table qui part avec une autre remonte à une table effacée", () => {
    for (const [table, s] of declarations) {
      if (s.sort !== "avec") continue;
      expect(["efface", "avec"], `${table} : ${s.parent}`).toContain(EFFACEMENT_COMPTE[s.parent]?.sort);
      expect(conditionEffacement(table, "t", "$1"), table).toContain("$1");
    }
  });

  it("chaque effacement vise le seul compte demandé", () => {
    for (const table of ORDRE_EFFACEMENT) expect(conditionEffacement(table, "t", "$1"), table).toMatch(/ = \$1|IN \(SELECT e\.id FROM geodata_espaces e WHERE e\.proprietaire_id = \$1/);
  });

  it("les colonnes d'une table gardée existent, et une table sans compte n'en a pas", () => {
    const tables = schemaDesMigrations();
    for (const [table, s] of declarations) {
      if ("garde" in s) for (const c of s.garde?.colonnes ?? []) expect([...tables.get(table)!], table).toContain(c);
      // atelier_references.proprietaire_id nomme un objet du modèle, pas un compte.
      if (s.sort === "sans" && table !== "public.atelier_references") expect([...tables.get(table)!].filter((c) => /^(auteur|author|user|utilisateur|proprietaire|owner|actor|acteur|demandeur|compte)_id$/.test(c)), table).toEqual([]);
      if ("raison" in s) expect(s.raison.length, table).toBeGreaterThan(8);
    }
  });

  it("l'échec nomme la table et dit la règle à suivre", () => {
    const m = regle(["public.nouvelle"]);
    for (const attendu of ["public.nouvelle", "effacement-registre.ts", "efface(", "avec(", "garde(", "sans(", "ORDRE_EFFACEMENT", "compte_a_effacer"]) expect(m).toContain(attendu);
  });
});
