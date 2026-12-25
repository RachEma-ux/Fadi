#!/usr/bin/env node
/**
 * CI allégée pour une PR de documentation seule (F7R-003, liste des chemins validée par le coordinateur le 25.12.2026).
 *
 * Une PR est « documentation seule » si et seulement si TOUS les chemins de son diff sont des fichiers `.md` de la liste
 * ci-dessous, qu'aucun code, essai, script ni workflow ne lit. Tout le reste joue la CI complète, en particulier :
 * docs/workstreams, docs/continuity, docs/studio, docs/geodata, docs/atelier, docs/planche, docs/migration,
 * docs/ai-team, les autres fichiers de la racine de docs/, AGENTS.md, CLAUDE.md, README, tout fichier qui n'est pas un
 * `.md`, et donc toute PR qui change cette règle ou un workflow.
 *
 * Règles de lecture (fermées par défaut : un doute = CI complète) :
 * - diff `git diff --no-renames` entre la base de la PR et sa tête : un fichier renommé, déplacé ou supprimé compte par
 *   ses deux chemins, l'ancien et le nouveau ;
 * - liste illisible (git en échec, base absente), vide, ou chemin suspect (`..`, barre inverse, chemin absolu) : CI
 *   complète ;
 * - un push sur main n'est jamais « documentation seule » : main joue toujours tout.
 *
 * Usage dans ci.yml :
 *   node scripts/ci/documentation-seule.mjs --base <sha>             écrit documentation_seule=oui|non dans GITHUB_OUTPUT
 *   node scripts/ci/documentation-seule.mjs --base <sha> --verifier  sortie 0 seulement si la PR est documentation seule
 *     (refait la lecture de lui-même : les agrégateurs ne se fient jamais à la sortie d'un autre job).
 */
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

/** Dossiers dont tout `.md` est admis (aucun code ne les lit). */
export const DOSSIERS = Object.freeze(["analyses/", "docs/audits/", "docs/projets/"]);
/** Fichiers admis un par un à la racine de docs/ (aucun code ne les cite). */
export const FICHIERS = Object.freeze([
  "docs/architecture-guards.md",
  "docs/atelier-cahier-des-charges.md",
  "docs/exploitation-fadi-cloud.md",
  "docs/pilotage-cockpit-r3.md",
  "docs/pilotage-cockpit-r4.md",
]);

/** Un chemin est admis s'il est un `.md` de la liste ; tout chemin suspect est refusé. */
export function cheminAdmis(chemin) {
  if (typeof chemin !== "string" || !chemin || chemin.startsWith("/") || chemin.includes("\\") || chemin.split("/").some((p) => p === ".." || p === "." || p === "")) return false;
  if (!chemin.endsWith(".md")) return false;
  return FICHIERS.includes(chemin) || DOSSIERS.some((d) => chemin.startsWith(d));
}

/** Verdict sur une liste de chemins : documentation seule seulement si la liste est non vide et toute admise. */
export function verdict(chemins) {
  if (!Array.isArray(chemins) || chemins.length === 0) return { seule: false, motif: "liste des fichiers vide ou illisible", hors: [] };
  const hors = chemins.filter((c) => !cheminAdmis(c));
  return hors.length ? { seule: false, motif: `${hors.length} chemin(s) hors de la liste`, hors } : { seule: true, motif: `${chemins.length} chemin(s), tous dans la liste`, hors: [] };
}

/** Chemins du diff entre la base et HEAD, renommages comptés par leurs deux chemins ; null si illisible. */
export function cheminsDuDiff(base, executer = execFileSync) {
  if (!/^[0-9a-f]{40}$/.test(base ?? "")) return null;
  try {
    const sortie = executer("git", ["diff", "--no-renames", "--name-only", "-z", base, "HEAD"], { encoding: "buffer", maxBuffer: 64 * 1024 * 1024 });
    return Buffer.from(sortie).toString("utf8").split("\0").filter(Boolean);
  } catch {
    return null;
  }
}

function principal() {
  const args = process.argv.slice(2);
  const i = args.indexOf("--base");
  const base = i >= 0 ? args[i + 1] : "";
  const verifier = args.includes("--verifier");
  const evenement = process.env.GITHUB_EVENT_NAME ?? "";
  const baseRef = process.env.GITHUB_BASE_REF ?? "";
  // Une PR empilée sur une autre branche est jugée par rapport à cette branche, avec sa règle : seule une PR vers main
  // peut être de documentation seule (une base changée ensuite ne relance pas la CI).
  const v =
    evenement !== "pull_request"
      ? { seule: false, motif: `événement ${evenement || "inconnu"}`, hors: [] }
      : baseRef !== "main"
        ? { seule: false, motif: `PR vers ${baseRef || "une base inconnue"}, pas vers main`, hors: [] }
        : verdict(cheminsDuDiff(base));
  const ligne = v.seule ? `Documentation seule (F7R-003) : ${v.motif}. Tests API, tranches e2e et image non joués sur cette PR ; main les joue après fusion.` : `CI complète : ${v.motif}.`;
  console.log(ligne);
  for (const h of v.hors.slice(0, 20)) console.log(`- ${h}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${ligne}\n`);
  if (verifier) process.exit(v.seule ? 0 : 1);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `documentation_seule=${v.seule ? "oui" : "non"}\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) principal();
