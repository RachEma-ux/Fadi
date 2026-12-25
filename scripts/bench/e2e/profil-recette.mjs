#!/usr/bin/env node
/**
 * Profil d'une recette e2e (PRJ-273) : lance la recette telle quelle, horodate chaque ligne qu'elle écrit, puis rend où
 * passe le temps. La recette n'est pas modifiée et rien n'en est retiré : on mesure seulement l'écart entre deux lignes
 * (le temps attribué à une ligne est celui écoulé depuis la ligne précédente, donc le travail qui la précède).
 *
 *   node scripts/bench/e2e/profil-recette.mjs apps/web/e2e/geodata.mjs > profil.md
 *   node scripts/bench/e2e/profil-recette.mjs --attentes apps/web/e2e/geodata.mjs > profil.md
 *   (mêmes variables d'environnement que la recette : BASE_URL, DATABASE_URL, CHROMIUM_PATH, API_LOG…)
 *
 * Avec `--attentes`, chaque appel Playwright de plus de 2 s (PROFIL_SEUIL_MS) est aussi relevé avec la ligne de la recette
 * qui l'a fait et son issue (attentes-playwright.mjs) : c'est là que se voient les attentes qui vont au bout de leur délai
 * puis sont avalées par un `.catch`.
 *
 * Les groupes réunissent les lignes par leur début (« chaîne administrative », « carte », etc. : le texte avant « : » ou
 * « — »). La sortie de la recette est recopiée sur la sortie d'erreur, intacte ; le code de sortie est celui de la recette.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { cpus, totalmem } from "node:os";
import { createInterface } from "node:readline";

export function groupe(ligne) {
  const texte = ligne.replace(/^[✓✗]\s*/, "").trim();
  const coupe = texte.split(/\s(?::|—)\s/)[0];
  return coupe.length > 60 ? `${coupe.slice(0, 57)}…` : coupe;
}

export function profil(lignes, total) {
  const pas = lignes.map((l, i) => ({ ...l, ms: l.t - (i ? lignes[i - 1].t : 0) }));
  const groupes = new Map();
  for (const p of pas) {
    const g = groupes.get(p.groupe) ?? { groupe: p.groupe, ms: 0, lignes: 0 };
    g.ms += p.ms;
    g.lignes++;
    groupes.set(p.groupe, g);
  }
  const dernier = lignes.length ? lignes[lignes.length - 1].t : 0;
  return {
    total,
    apresDerniereLigne: Math.max(0, total - dernier),
    plusLongs: [...pas].sort((a, b) => b.ms - a.ms),
    groupes: [...groupes.values()].sort((a, b) => b.ms - a.ms),
  };
}

const s = (ms) => (ms / 1000).toFixed(1);
const cellule = (t) => t.replace(/\|/g, "\\|").slice(0, 110);

export function attentesParLigne(releves) {
  const parLigne = new Map();
  for (const r of releves) {
    const a = parLigne.get(r.ou) ?? { ou: r.ou, appels: new Set(), n: 0, ms: 0, delais: 0 };
    a.appels.add(r.appel);
    a.n++;
    a.ms += r.ms;
    if (r.issue === "délai dépassé") a.delais++;
    parLigne.set(r.ou, a);
  }
  return [...parLigne.values()].sort((a, b) => b.ms - a.ms).map((a) => ({ ...a, appels: [...a.appels].join(", ") }));
}

export function rapport(recette, p, code, n = 25, attentes = null) {
  const out = [];
  out.push(`# Profil de la recette \`${recette}\` (${new Date().toISOString()})`, "");
  out.push(`- Machine : ${cpus().length} cœur(s) ${cpus()[0]?.model ?? "?"}, ${(totalmem() / 2 ** 30).toFixed(1)} Gio.`);
  out.push(`- Durée totale : ${s(p.total)} s ; code de sortie ${code}. Temps après la dernière ligne (fermeture) : ${s(p.apresDerniereLigne)} s.`);
  out.push("- Temps d'une ligne = temps écoulé depuis la ligne précédente (le travail qui la précède).", "");
  out.push(`## Groupes, du plus long au plus court`, "", "| Groupe | s | part | lignes |", "|---|---|---|---|");
  for (const g of p.groupes) out.push(`| ${cellule(g.groupe)} | ${s(g.ms)} | ${((100 * g.ms) / p.total).toFixed(1)} % | ${g.lignes} |`);
  out.push("", `## ${n} lignes les plus longues`, "", "| # | s | à | ligne |", "|---|---|---|---|");
  for (const l of p.plusLongs.slice(0, n)) out.push(`| ${l.i} | ${s(l.ms)} | ${s(l.t)} | ${cellule(l.texte)} |`);
  if (attentes) {
    const avalees = attentes.reduce((t, a) => t + (a.delais ? a.ms : 0), 0);
    out.push("", "## Appels Playwright de plus de 2 s, par ligne de la recette", "");
    out.push(`- ${attentes.length} ligne(s) ; ${s(avalees)} s dans des appels allés au bout de leur délai (attente avalée ou échec).`, "");
    out.push("| ligne | appels | n | s | délais dépassés |", "|---|---|---|---|---|");
    for (const a of attentes.slice(0, n)) out.push(`| ${a.ou} | ${a.appels} | ${a.n} | ${s(a.ms)} | ${a.delais} |`);
  }
  return out.join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const argv = process.argv.slice(2);
  const avecAttentes = argv[0] === "--attentes";
  const [recette, ...args] = avecAttentes ? argv.slice(1) : argv;
  if (!recette) {
    console.error("usage : profil-recette.mjs <recette.mjs> [arguments]");
    process.exit(2);
  }
  const debut = performance.now();
  const lignes = [];
  const journal = `/tmp/profil-attentes-${process.pid}.jsonl`;
  rmSync(journal, { force: true });
  const options = avecAttentes ? ["--import", new URL("./attentes-playwright.mjs", import.meta.url).href] : [];
  const env = avecAttentes ? { ...process.env, PROFIL_ATTENTES: journal, PROFIL_RECETTE: recette.split("/").pop() } : process.env;
  const enfant = spawn(process.execPath, [...options, recette, ...args], { stdio: ["ignore", "pipe", "pipe"], env });
  const lire = (flux) =>
    createInterface({ input: flux }).on("line", (texte) => {
      process.stderr.write(`${texte}\n`);
      if (!texte.trim() || /ExperimentalWarning|--trace-warnings/.test(texte)) return;
      lignes.push({ i: lignes.length + 1, t: performance.now() - debut, texte, groupe: groupe(texte) });
    });
  lire(enfant.stdout);
  lire(enfant.stderr);
  enfant.on("close", (code) => {
    const releves = avecAttentes && existsSync(journal) ? readFileSync(journal, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
    rmSync(journal, { force: true });
    console.log(rapport(recette, profil(lignes, performance.now() - debut), code, 25, avecAttentes ? attentesParLigne(releves) : null));
    process.exit(code ?? 1);
  });
}
