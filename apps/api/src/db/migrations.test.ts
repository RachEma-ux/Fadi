import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { controlerMigration } from "./migrations-lint.js";
import { blocDroits, empreinte, indexCree, instructions, lireMigrations, MARQUE_DROITS, migrer, soclePourRejeu } from "./schema-migrations.js";

const dossierMigrations = new URL("./migrations/", import.meta.url);
const initSql = readFileSync(new URL("./init.sql", import.meta.url), "utf8");

/**
 * BD-2 : `init.sql` est la base de départ gelée. Toute évolution du schéma passe par un fichier numéroté de
 * `db/migrations/`. Si ce test échoue, ne pas changer l'empreinte : déplacer la modification dans une migration.
 * (Cette valeur suit un changement du bloc des droits D-7, le seul rejoué sur une base migrée ; l'essai suivant fige le reste.)
 */
const EMPREINTE_BASE = readFileSync(new URL("./migrations/init.sql.sha256", import.meta.url), "utf8").trim();

describe("BD-2 — migrations versionnées", () => {
  it("init.sql est gelé : son empreinte est celle de migrations/init.sql.sha256", () => {
    expect(empreinte(initSql)).toBe(EMPREINTE_BASE);
  });

  it("hors du bloc des droits, init.sql ne change jamais : une base déjà migrée ne recevrait pas ce changement", () => {
    // Écrite ici, et non lue dans init.sql.sha256 : changer les deux fichiers ensemble ne suffit pas à faire passer l'essai.
    const structure = empreinte(initSql.replace(blocDroits(initSql), () => ""));
    expect(structure, "Écrire une migration dans db/migrations/ : sur une base migrée, seul le bloc des droits D-7 d'init.sql est rejoué, elle ne recevra pas ce changement.")
      .toBe("ffb7d44bc3a02ab973af4ff82fdb8ac40565a6683e829ff00ded440f0154dcb2");
  });

  it("init.sql crée la table de suivi et la laisse en lecture seule à l'application", () => {
    expect(initSql).toMatch(/CREATE TABLE IF NOT EXISTS schema_migrations \(/);
    expect(initSql).toContain("REVOKE INSERT, UPDATE, DELETE ON public.schema_migrations FROM fadi_app;");
  });

  it("les fichiers du dépôt respectent la convention et le contrôle de sécurité", () => {
    const fichiers = lireMigrations(dossierMigrations);
    const problemes = fichiers.flatMap((f) => controlerMigration(f.fichier, f.sql));
    expect(problemes).toEqual([]);
    // Seuls des .sql numérotés, le guide et l'empreinte de la base dans le dossier.
    for (const n of readdirSync(dossierMigrations)) expect(n).toMatch(/^(\d{4}_[a-z0-9_]+(\.concurrent)?\.sql|README\.md|init\.sql\.sha256)$/);
  });

  it("lecture d'un dossier : tri par version, mode sans transaction, noms et doublons refusés", () => {
    const d = mkdtempSync(join(tmpdir(), "bd2-"));
    try {
      const url = pathToFileURL(d + "/");
      writeFileSync(join(d, "0002_index.concurrent.sql"), "CREATE INDEX CONCURRENTLY IF NOT EXISTS a_idx ON a (x);\n");
      writeFileSync(join(d, "0001_table.sql"), "CREATE TABLE a (x int);\n");
      const f = lireMigrations(url);
      expect(f.map((x) => [x.version, x.nom, x.sansTransaction])).toEqual([["0001", "table", false], ["0002", "index", true]]);
      writeFileSync(join(d, "0001_autre.sql"), "SELECT 1;\n");
      expect(() => lireMigrations(url)).toThrow(/en double/);
      rmSync(join(d, "0001_autre.sql"));
      writeFileSync(join(d, "0000_base.sql"), "SELECT 1;\n");
      expect(() => lireMigrations(url)).toThrow(/réservée/);
      rmSync(join(d, "0000_base.sql"));
      writeFileSync(join(d, "3_mauvais.sql"), "SELECT 1;\n");
      expect(() => lireMigrations(url)).toThrow(/non conforme/);
    } finally {
      rmSync(d, { recursive: true, force: true });
    }
    expect(lireMigrations(new URL("file:///chemin/inexistant/"))).toEqual([]);
  });

  it("découpage des instructions sans transaction et repérage de l'index créé", () => {
    const sql = "-- commentaire ; ignoré\nCREATE INDEX CONCURRENTLY IF NOT EXISTS a_idx ON a (x);\nCREATE UNIQUE INDEX CONCURRENTLY b_uq ON b (lower(e));\nANALYZE a;";
    expect(instructions(sql)).toEqual(["CREATE INDEX CONCURRENTLY IF NOT EXISTS a_idx ON a (x)", "CREATE UNIQUE INDEX CONCURRENTLY b_uq ON b (lower(e))", "ANALYZE a"]);
    expect(indexCree("CREATE INDEX CONCURRENTLY IF NOT EXISTS a_idx ON a (x)")).toEqual({ nom: "a_idx", table: "a" });
    expect(indexCree("CREATE UNIQUE INDEX CONCURRENTLY b_uq ON b (e)")).toEqual({ nom: "b_uq", table: "b" });
    expect(indexCree('CREATE UNIQUE INDEX CONCURRENTLY "Invitation UQ" ON "Auth"."invitations" (id)')).toEqual({
      nom: '"Invitation UQ"', table: '"Auth"."invitations"',
    });
    expect(indexCree("ANALYZE a")).toBeNull();
  });
});

describe("BD-2 — reprise de la création concurrente d'un index", () => {
  const couche = {
    migration: "geodata_couches_version_bloc", schema: "public", table: "geodata_couches",
    index: "geodata_couches_id_version_uq", colonnes: "id, version_id",
  };

  function banc(scenario: "reprise" | "creation-invalide" | "suppression-refusee", cible = couche) {
    const { migration, schema, table, index, colonnes } = cible;
    const creation = `CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS ${index} ON ${table} (${colonnes})`;
    const suppression = `DROP INDEX CONCURRENTLY IF EXISTS ${schema}.${index}`;
    const sql = `${creation};\n`;
    let etat: "absent" | "invalide" | "valide" = "absent";
    let creations = 0;
    const trace: string[] = [];
    const inscriptions: unknown[][] = [];
    const client = {
      async query(instruction: string, valeurs: unknown[] = []) {
        if (instruction.startsWith("SELECT to_regclass('public.schema_migrations')")) {
          return { rows: [{ t: "schema_migrations" }] };
        }
        if (instruction.startsWith("SELECT version, checksum FROM schema_migrations")) {
          return { rows: [{ version: "0000", checksum: empreinte(initSql) }] };
        }
        if (instruction.includes("pg_has_role")) return { rows: [{ ok: true }] };
        if (/FROM\s+(?:pg_catalog\.)?pg_index\b/i.test(instruction)) {
          expect(instruction).toMatch(/\.indrelid\s*=\s*pg_catalog\.to_regclass\(\$1\)/);
          expect(valeurs).toEqual([table, index]);
          trace.push(`inspection ${etat}`);
          return { rows: etat === "absent" ? [] : [{ invalide: etat === "invalide", suppression }] };
        }
        if (instruction === creation) {
          trace.push(`création ${etat}`);
          creations++;
          // IF NOT EXISTS ne rend pas valide un index déjà présent.
          if (etat !== "absent") return { rows: [] };
          if (creations === 1) {
            etat = "invalide";
            if (scenario !== "creation-invalide") {
              throw Object.assign(new Error("expiration du verrou après création"), { code: "55P03" });
            }
          } else {
            etat = "valide";
          }
          return { rows: [] };
        }
        if (instruction === suppression) {
          trace.push(`suppression ${schema}.${index}`);
          if (scenario === "suppression-refusee") {
            throw Object.assign(new Error("suppression refusée"), { code: "42501" });
          }
          etat = "absent";
          return { rows: [] };
        }
        if (instruction.startsWith("INSERT INTO schema_migrations")) {
          trace.push(`inscription ${etat}`);
          inscriptions.push(valeurs);
          return { rows: [] };
        }
        if (/^(?:SET |RESET |SELECT pg_advisory_)/.test(instruction)) return { rows: [] };
        // Lecture des tables des extensions rendue au rôle de sauvegarde après une migration.
        if (/^DO [^]*GRANT SELECT ON %s TO fadi_backup/.test(instruction)) return { rows: [] };
        throw new Error(`Requête inattendue : ${instruction}`);
      },
      release() {},
    };
    const pool = { connect: async () => client } as unknown as Pool;
    const lancer = async () => {
      const dossier = mkdtempSync(join(tmpdir(), "bd2-index-"));
      try {
        writeFileSync(join(dossier, `0052_${migration}.concurrent.sql`), sql);
        return await migrer(pool, {
          baseSql: initSql, dossier: pathToFileURL(dossier + "/"), essais: 2,
          log: () => undefined, sleep: async () => undefined,
        });
      } finally {
        rmSync(dossier, { recursive: true, force: true });
      }
    };
    return { lancer, trace, inscriptions, sql };
  }

  it("réinspecte et retire l'index laissé invalide par 55P03 avant de reprendre 0052", async () => {
    const { lancer, trace, inscriptions, sql } = banc("reprise");

    await expect(lancer()).resolves.toMatchObject({ baseAppliquee: false, appliquees: [`0052_${couche.migration}.concurrent.sql`] });
    expect(trace).toEqual([
      "inspection absent", "création absent", "inspection invalide", `suppression public.${couche.index}`,
      "création absent", "inspection valide", "inscription valide",
    ]);
    expect(inscriptions).toEqual([["0052", couche.migration, empreinte(sql), expect.any(Number)]]);
  });

  it("retrouve et supprime l'index dans le schéma de la table, même hors du search_path", async () => {
    const cible = {
      migration: "invitations_temoin", schema: "auth", table: "auth.invitations",
      index: "invitations_temoin_idx", colonnes: "id",
    };
    const { lancer, trace, inscriptions } = banc("reprise", cible);

    await expect(lancer()).resolves.toMatchObject({ appliquees: [`0052_${cible.migration}.concurrent.sql`] });
    expect(trace).toContain(`suppression auth.${cible.index}`);
    expect(trace.slice(-2)).toEqual(["inspection valide", "inscription valide"]);
    expect(inscriptions).toHaveLength(1);
  });

  it("refuse d'inscrire 0052 si le CREATE a renvoyé sans erreur mais l'index est invalide", async () => {
    const { lancer, trace, inscriptions } = banc("creation-invalide");

    await expect(lancer()).rejects.toThrow(couche.index);
    expect(trace).toEqual(["inspection absent", "création absent", "inspection invalide"]);
    expect(inscriptions).toEqual([]);
  });

  it("propage l'échec de suppression de l'index invalide et laisse 0052 à reprendre", async () => {
    const { lancer, trace, inscriptions } = banc("suppression-refusee");

    await expect(lancer()).rejects.toMatchObject({ code: "42501" });
    expect(trace).toEqual([
      "inspection absent", "création absent", "inspection invalide", `suppression public.${couche.index}`,
    ]);
    expect(inscriptions).toEqual([]);
  });
});

describe("BD-2.5 — contrôle des migrations (règles de sécurité)", () => {
  const regles = (f: string, sql: string) => controlerMigration(f, sql).map((p) => p.regle);

  it("accepte les formes sûres", () => {
    expect(regles("0001_ok.sql", "SET search_path = public;\nCREATE TABLE t (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY);\nCREATE INDEX t_idx ON t (id);\nALTER TABLE projects ADD COLUMN note text;\nALTER TABLE projects ADD CONSTRAINT p_ck CHECK (note <> '') NOT VALID;\nALTER TABLE projects VALIDATE CONSTRAINT p_ck;")).toEqual([]);
    expect(regles("0002_idx.concurrent.sql", "CREATE INDEX CONCURRENTLY IF NOT EXISTS p_idx ON projects (code);\nDROP INDEX CONCURRENTLY IF EXISTS old_idx;\nANALYZE projects;")).toEqual([]);
  });

  it("refuse ce qui bloque ou détruit sur une table existante", () => {
    expect(regles("0001_x.sql", "CREATE INDEX p_idx ON projects (code);")).toEqual(["index-bloquant"]);
    expect(regles("0001_x.sql", "ALTER TABLE projects ADD CONSTRAINT p_fk FOREIGN KEY (owner_id) REFERENCES users (id);")).toEqual(["contrainte-validee"]);
    expect(regles("0001_x.sql", "ALTER TABLE projects ALTER COLUMN code TYPE varchar(10);")).toEqual(["type-colonne"]);
    expect(regles("0001_x.sql", "ALTER TABLE projects ALTER COLUMN code SET NOT NULL;")).toEqual(["not-null"]);
    expect(regles("0001_x.sql", "ALTER TABLE projects ADD COLUMN vu_le timestamptz DEFAULT now();")).toEqual(["defaut-volatil"]);
    expect(regles("0001_x.sql", "ALTER TABLE projects DROP COLUMN code;")).toEqual(["contraction"]);
    expect(regles("0001_x.sql", "DROP TABLE vieille;")).toEqual(["contraction"]);
    expect(regles("0001_x.sql", "TRUNCATE projects;")).toEqual(["destruction"]);
    expect(regles("0001_x.sql", "UPDATE projects SET code = 'x';")).toEqual(["reprise"]);
    expect(regles("0001_x.sql", "BEGIN;\nSELECT 1;\nCOMMIT;")).toEqual(["transaction"]);
    expect(regles("0001_x.sql", "DO $$\nBEGIN\n  PERFORM 1;\nEND $$;")).toEqual([]);
    expect(regles("0001_x.sql", "CREATE INDEX CONCURRENTLY p_idx ON projects (code);")).toContain("concurrent");
    expect(regles("0002_x.concurrent.sql", "ALTER TABLE projects ADD COLUMN a text;")).toEqual(["concurrent"]);
  });

  it("un marqueur « -- bd: » documenté lève la règle concernée, et elle seule", () => {
    expect(regles("0001_x.sql", "-- bd: contraction (colonne plus lue depuis la Release 2026.11)\nALTER TABLE projects DROP COLUMN code;")).toEqual([]);
    expect(regles("0001_x.sql", "-- bd: not-null-valide (projects_code_nn validée en 0003)\nALTER TABLE projects ALTER COLUMN code SET NOT NULL;")).toEqual([]);
    expect(regles("0001_x.sql", "-- bd: reprise (lot de 5000 lignes)\nUPDATE projects SET code = 'x' WHERE id IN (SELECT id FROM projects WHERE code IS NULL LIMIT 5000);")).toEqual([]);
  });
});

it("SRC-6c rejoue le socle sans rétrécir le CHECK après 0058 et sans réappliquer la migration", async () => {
  const fichiers = lireMigrations(dossierMigrations);
  const journal = fichiers.map(f => ({ version: f.version, checksum: f.empreinte }));
  const client = {
    async query(sql: string) {
      if (sql.includes("to_regclass('public.schema_migrations')")) return { rows: [{ t: "schema_migrations" }] };
      if (sql.startsWith("SELECT version, checksum")) return { rows: [{ version: "0000", checksum: "ancien" }, ...journal] };
      if (/^(SELECT pg_advisory_|INSERT INTO schema_migrations)/.test(sql)) return { rows: [] };
      if (/^DO [^]*GRANT SELECT ON %s TO fadi_backup/.test(sql)) { lectures++; return { rows: [] }; }
      throw new Error(sql);
    },
    release() {},
  };
  let lectures = 0;
  let rejoue = "";
  const resultat = await migrer({ connect: async () => client } as unknown as Pool, {
    baseSql: initSql, dossier: dossierMigrations, log: () => undefined,
    appliquerBase: async (_, sql) => { rejoue = sql; },
  });
  expect(resultat).toMatchObject({ baseAppliquee: true, appliquees: [] });
  // Le rôle de sauvegarde retrouve la lecture des tables des extensions, que le socle ne lui donne pas.
  expect(lectures).toBe(1);
  // GEO-599, suite de la relecture : sur une base migrée, seul le bloc des droits D-7 est rejoué. Le CHECK de 0058 n'est
  // donc ni retiré ni réinstallé, et aucune structure (table, index, fonction, contrainte) ne revient à sa forme du socle.
  expect(rejoue).toEqual(blocDroits(initSql));
  expect(rejoue).not.toContain("geodata_valeurs_motif_absence_check");
  expect(rejoue).not.toMatch(/\b(CREATE (TABLE|INDEX|UNIQUE INDEX|OR REPLACE FUNCTION|TRIGGER)|ADD CONSTRAINT|DROP CONSTRAINT|DROP INDEX)\b/);
});

it("GEO-599 : le bloc des droits D-7 est le dernier bloc d'init.sql, entier, et lui seul", () => {
  const bloc = blocDroits(initSql);
  expect(bloc.startsWith("DO $$\nDECLARE")).toBe(true);
  expect(bloc.trimEnd().endsWith("END $$;")).toBe(true);
  expect(initSql.trimEnd().endsWith(bloc.trimEnd())).toBe(true);
  for (const attendu of [MARQUE_DROITS, "OWNER TO fadi_owner", "TO fadi_app", "TO fadi_backup", "ALTER DEFAULT PRIVILEGES"]) expect(bloc).toContain(attendu);
  expect(() => blocDroits("CREATE TABLE t (x int);")).toThrow(/introuvable/);
  expect(() => blocDroits(`${bloc}\n${bloc}`)).toThrow(/en double/);
});

it("GEO-599 : rejoué sur une base migrée, le socle laisse en place toute contrainte qu'une migration appliquée a redéfinie", () => {
  const fichiers = lireMigrations(dossierMigrations);
  const toutes = new Set(fichiers.map((f) => f.version));
  const rejoue = soclePourRejeu(initSql, toutes, fichiers);
  // Rôles des fichiers GeoData élargis par 0028, 0033 et 0126 : la forme historique n'est plus réinstallée.
  expect(initSql).toMatch(/^ALTER TABLE geodata_fichiers ADD CONSTRAINT geodata_fichiers_role_check /m);
  expect(rejoue).not.toMatch(/^ALTER TABLE geodata_fichiers (ADD|DROP) CONSTRAINT[^\n]*geodata_fichiers_role_check/m);
  // Base neuve (aucune version) : socle intact.
  expect(soclePourRejeu(initSql, new Set(), fichiers)).toBe(initSql);
  // Cas construits : une paire retirée seulement si la migration est appliquée et si les deux lignes existent.
  const base = "CREATE TABLE t (r text);\nALTER TABLE t DROP CONSTRAINT IF EXISTS t_r_check;\nALTER TABLE t ADD CONSTRAINT t_r_check CHECK (r IN ('a'));\nSELECT 1;\n";
  const m = [{ version: "0900", sql: "ALTER TABLE t DROP CONSTRAINT IF EXISTS t_r_check;\nALTER TABLE t ADD CONSTRAINT t_r_check CHECK (r IN ('a', 'b'));\n" }];
  expect(soclePourRejeu(base, new Set(["0900"]), m)).toBe("CREATE TABLE t (r text);\nSELECT 1;\n");
  expect(soclePourRejeu(base, new Set(["0901"]), m)).toBe(base);
  const sansAjout = "ALTER TABLE t DROP CONSTRAINT IF EXISTS t_r_check;\nSELECT 1;\n";
  expect(soclePourRejeu(sansAjout, new Set(["0900"]), m)).toBe(sansAjout);
});
