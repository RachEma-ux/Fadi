import { bigint, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { ReferencePortfolio } from "@parcours/domain-model";

/** Schéma miroir. Migration additive 0042, distincte du registre d'approbation. */
export const portfolioVersions = pgTable("portfolio_projet_versions", {
  ordre: bigint("ordre", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
  dossier: text("dossier_id").notNull(),
  version: integer("version").notNull(),
  parent: integer("parent"),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
  demande: text("demande").notNull(),
  sha256: text("sha256").notNull(),
  sources: jsonb("sources").$type<ReferencePortfolio[]>().notNull(),
});
