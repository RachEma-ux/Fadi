/**
 * Socle à rejouer sur une base déjà migrée (GEO-599, 25.12.2026) : écrit sur la sortie standard `init.sql` tel que le
 * rejoue `migrer` (`soclePourRejeu`), pour les versions passées en argument (journal `schema_migrations` de la base).
 * Sert à `scripts/verify-restore.sh`, qui rejoue le socle après une restauration pour rétablir propriétaires et droits
 * (D-7) : `init.sql` brut y rétrécissait les contraintes élargies par les migrations, ou échouait sur les lignes qu'elles
 * admettent.
 *
 *   npx tsx apps/api/src/db/socle-rejeu.ts 0000,0001,…,0176 > socle.sql
 */
import { readFileSync } from "node:fs";
import { lireMigrations, soclePourRejeu } from "./schema-migrations.js";

const versions = new Set((process.argv[2] ?? "").split(",").map((v) => v.trim()).filter(Boolean));
const base = readFileSync(new URL("./init.sql", import.meta.url), "utf8");
process.stdout.write(soclePourRejeu(base, versions, lireMigrations(new URL("./migrations/", import.meta.url))));
