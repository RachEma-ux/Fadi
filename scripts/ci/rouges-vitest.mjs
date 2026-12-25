#!/usr/bin/env node
/**
 * Essais rouges d'un rapport JSON de vitest, en lignes lisibles par l'outil de rapport de la répétition DB-3
 * (analyses/suivi/outils/rapport-repetition.mjs, qui lit le journal du job : les artefacts ne sont pas joignables
 * depuis les fils) et en tableau pour le résumé du job.
 *
 *   node scripts/ci/rouges-vitest.mjs <rapport.json> <tranche> [résumé.md]
 *
 * Ligne de journal : `ROUGE-REPETITION␟<tranche>␟<fichier relatif>␟<essai>␟<première ligne du message>`
 * (séparateur U+241F, absent des messages). Ne rougit jamais : le verdict reste celui de tranches-api.mjs.
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { relative } from "node:path";

const SEP = "\u241f";

/** @returns {{fichier: string, essai: string, message: string}[]} */
export function rougesDuRapport(rapport, racine = process.cwd()) {
  const rouges = [];
  for (const fichier of rapport.testResults ?? []) {
    const nom = relative(racine, fichier.name ?? "");
    const echecs = (fichier.assertionResults ?? []).filter((a) => a.status === "failed");
    for (const a of echecs) {
      rouges.push({ fichier: nom, essai: uneLigne(a.fullName ?? a.title ?? "?"), message: premiereLigne(a.failureMessages?.[0]) });
    }
    // Fichier rouge sans essai rouge : erreur de chargement ou de crochet (beforeAll…).
    if (fichier.status === "failed" && echecs.length === 0) {
      rouges.push({ fichier: nom, essai: "(fichier)", message: premiereLigne(fichier.message) });
    }
  }
  return rouges;
}

/** Nom d'essai sur une seule ligne (un retour à la ligne couperait la ligne de journal). */
function uneLigne(texte) {
  return String(texte).replace(/\s*\n\s*/g, " ").replaceAll(SEP, " ");
}

function premiereLigne(texte) {
  const ligne = String(texte ?? "").split("\n").map((l) => l.trim()).find((l) => l.length > 0) ?? "(sans message)";
  return ligne.replaceAll(SEP, " ").slice(0, 300);
}

const cellule = (t) => t.replaceAll("|", "\\|").replaceAll("`", "'");

if (import.meta.url === `file://${process.argv[1]}`) {
  const [chemin, tranche = "?", resume] = process.argv.slice(2);
  if (!chemin || !existsSync(chemin)) {
    console.log(`ROUGE-REPETITION${SEP}${tranche}${SEP}(rapport absent)${SEP}-${SEP}rapport vitest introuvable`);
    process.exit(0);
  }
  let rouges;
  try {
    rouges = rougesDuRapport(JSON.parse(readFileSync(chemin, "utf8")), process.cwd());
  } catch (e) {
    console.log(`ROUGE-REPETITION${SEP}${tranche}${SEP}(rapport illisible)${SEP}-${SEP}${premiereLigne(e.message)}`);
    process.exit(0);
  }
  for (const r of rouges) console.log(["ROUGE-REPETITION", tranche, r.fichier, r.essai, r.message].join(SEP));
  console.log(`tranche ${tranche} : ${rouges.length} essai(s) rouge(s)`);
  if (resume) {
    const lignes = [`### Tranche ${tranche} : ${rouges.length} essai(s) rouge(s)`, ""];
    if (rouges.length) {
      lignes.push("| Fichier | Essai | Trace |", "|---|---|---|");
      for (const r of rouges) lignes.push(`| \`${cellule(r.fichier)}\` | ${cellule(r.essai)} | ${cellule(r.message)} |`);
    }
    try {
      appendFileSync(resume, `${lignes.join("\n")}\n\n`);
    } catch (e) {
      console.log(`résumé non écrit : ${premiereLigne(e.message)}`);
    }
  }
}
