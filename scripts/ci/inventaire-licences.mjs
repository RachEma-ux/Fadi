#!/usr/bin/env node
/**
 * Inventaire des composants tiers et de leurs licences (AIT-048, 25.12.2026), produit en CI depuis package-lock.json
 * par `npm sbom` (CycloneDX, dépendances de production, sans réseau). Les paquets du dépôt (@fadi/*, @parcours/*) sont
 * écartés. Un composant sans licence déclarée est signalé (avertissement), jamais corrigé ni deviné.
 *
 *   node scripts/ci/inventaire-licences.mjs <dossier de sortie> [résumé.md]
 *   → <dossier>/sbom-production.cdx.json, <dossier>/inventaire-licences.md ; code 0 sauf si npm sbom échoue.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const INTERNE = /^@(fadi|parcours)\//;

/** Licences d'un composant CycloneDX, en texte (identifiant, nom ou expression). */
export function licencesDe(composant) {
  return (composant.licenses ?? []).map((l) => l.expression ?? l.license?.id ?? l.license?.name).filter(Boolean);
}

/** Nom avec sa portée : `group` s'il est donné, sinon lu dans le purl (pkg:npm/%40portee/nom@version). */
function nomComplet(c) {
  if (c.group) return `${c.group}/${c.name}`;
  const m = /^pkg:npm\/(.+)@[^@]*$/.exec(c.purl ?? "");
  return m ? decodeURIComponent(m[1]) : c.name;
}

/** Composants tiers triés, avec leurs licences ; nom complet avec la portée (@scope/nom). */
export function inventaire(sbom) {
  return (sbom.components ?? [])
    .map((c) => ({ nom: nomComplet(c), version: c.version ?? "?", licences: licencesDe(c) }))
    .filter((c) => !INTERNE.test(c.nom))
    .sort((a, b) => a.nom.localeCompare(b.nom) || a.version.localeCompare(b.version));
}

export function tableau(composants) {
  const parLicence = new Map();
  for (const c of composants) for (const l of c.licences.length ? c.licences : ["(non déclarée)"]) parLicence.set(l, (parLicence.get(l) ?? 0) + 1);
  const cel = (t) => String(t).replaceAll("|", "\\|");
  return [
    `# Composants tiers de production et leurs licences (${composants.length})`,
    "",
    "Source : package-lock.json, `npm sbom --omit dev` (CycloneDX). Licences telles que déclarées par chaque paquet.",
    "",
    "| Licence | Composants |", "|---|---|",
    ...[...parLicence].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([l, n]) => `| ${cel(l)} | ${n} |`),
    "",
    "| Composant | Version | Licence |", "|---|---|---|",
    ...composants.map((c) => `| ${cel(c.nom)} | ${cel(c.version)} | ${cel(c.licences.join(" ; ") || "(non déclarée)")} |`),
    "",
  ].join("\n");
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [sortie = "inventaire-licences", resume] = process.argv.slice(2);
  mkdirSync(sortie, { recursive: true });
  const brut = execFileSync("npm", ["sbom", "--sbom-format", "cyclonedx", "--omit", "dev", "--package-lock-only"], { encoding: "utf8", maxBuffer: 256 << 20 });
  writeFileSync(join(sortie, "sbom-production.cdx.json"), brut);
  const composants = inventaire(JSON.parse(brut));
  const md = tableau(composants);
  writeFileSync(join(sortie, "inventaire-licences.md"), md);
  const sans = composants.filter((c) => c.licences.length === 0);
  for (const c of sans) console.log(`::warning::Licence non déclarée : ${c.nom}@${c.version}`);
  console.log(`${composants.length} composant(s) tiers de production, ${sans.length} sans licence déclarée ; inventaire dans ${sortie}/`);
  if (resume) {
    try { appendFileSync(resume, md.split("\n\n| Composant")[0] + "\n\n"); } catch { /* résumé facultatif */ }
  }
}
