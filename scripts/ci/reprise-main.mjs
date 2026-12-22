/**
 * Reprise, sur main, du résultat de la CI d'une PR (analyses/ci/raccourcir-ci-pr.md, annexe ; accord du coordinateur
 * du 22.12.2026). La CI d'une PR teste le commit de fusion `refs/pull/N/merge`. Quand la fusion poussée sur main a
 * exactement le même arbre que ce commit testé, main rejouerait la même chose : les jobs lourds sont alors sautés et
 * les agrégateurs `validate` et `e2e` citent le passage repris.
 *
 * Fermé par défaut : la moindre condition non prouvée, une API en panne ou une variable absente donnent « non », et
 * tout est joué. La preuve vient de l'API GitHub, jamais d'un fichier publié par la PR :
 *   - commit poussé sur main = fusion à deux parents ; la PR fusionnée est le second parent ;
 *   - passage du workflow « CI » (.github/workflows/ci.yml), événement pull_request, du dépôt lui-même (jamais un
 *     fork), sur cette tête, terminé, entièrement réussi, de moins de 24 h ;
 *   - chaque job réussi, ou sauté et dans la liste connue ; validate, e2e, Studio V1, image et toutes les tranches
 *     présents et réussis ;
 *   - commit testé lu dans le journal des tranches API (`DB3_COMMIT_SHA`, le même dans chacune), relu par l'API :
 *     premier parent = premier parent du commit de main (même base), second parent = tête de la PR, même arbre ;
 *   - étapes de contrôle réellement jouées (ETAPES_REQUISES : recette Studio V1, tests API réunis) ;
 *   - DB-3 réellement jouée : journal de `validate` « ✓ DB-3 actif ».
 *
 *   node scripts/ci/reprise-main.mjs        (dans le job `reprise` ; écrit GITHUB_OUTPUT et le résumé)
 */
import fs from "node:fs";
import { pathToFileURL } from "node:url";

export const DEPOT = "RachEma-ux/Fadi";
export const FICHIER_CI = ".github/workflows/ci.yml";
export const AGE_MAX_MS = 24 * 3600 * 1000;
/** Jobs qui peuvent être sautés dans un passage de PR (hors du push et de la PR ordinaires). */
export const SAUTES_ADMIS = Object.freeze([
  "DB1/2 — tests simulés sans base (DB3 non validée)",
  "Corpus Studio lourd (10 000 / 100 000 primitives)",
  "Mission 004 — documentation sans base (intégration non exécutée)",
  "reprise du résultat de la PR (main seulement)",
]);
/** Jobs qui doivent être présents et réussis ; les tranches (préfixes) au moins une fois chacune. */
export const REQUIS = Object.freeze(["validate", "e2e", "image", "validate-noyau", "Studio V1 — API, navigateur et réouverture sur PostGIS neuf"]);
export const PREFIXES_REQUIS = Object.freeze(["validate-api (", "e2e ("]);
/**
 * Étapes qui doivent avoir réellement tourné (conclusion success, jamais skipped) : un job vert dont le contrôle a été
 * sauté ne prouve rien. Studio V1 saute sa recette pour une PR hors de son périmètre (relecture E-27 du 22.12, P1).
 */
export const ETAPES_REQUISES = Object.freeze({
  "Studio V1 — API, navigateur et réouverture sur PostGIS neuf": ["Profil neuf, recette réelle et redémarrage borné"],
  validate: ["Tests API réunis"],
});

const SHA = /^[0-9a-f]{40}$/;

/** Commit testé, lu dans un journal de tranche API ; null s'il est absent ou mal formé. */
export function shaTesteDuJournal(journal) {
  const trouves = new Set([...String(journal).matchAll(/DB3_COMMIT_SHA="([0-9a-f]{40})"/g)].map((m) => m[1]));
  return trouves.size === 1 ? [...trouves][0] : null;
}

export const db3Actif = (journalValidate) => String(journalValidate).includes("✓ DB-3 actif");

/** Jobs d'un passage : liste des refus (vide = conforme). */
export function controlerJobs(jobs) {
  const refus = [];
  for (const j of jobs) {
    if (j.conclusion === "success") continue;
    if (j.conclusion === "skipped" && SAUTES_ADMIS.includes(j.name)) continue;
    refus.push(`job « ${j.name} » : ${j.conclusion ?? j.status}`);
  }
  for (const n of REQUIS) if (!jobs.some((j) => j.name === n && j.conclusion === "success")) refus.push(`job requis absent ou non réussi : ${n}`);
  for (const [job, etapes] of Object.entries(ETAPES_REQUISES)) {
    const j = jobs.find((x) => x.name === job);
    for (const e of etapes) {
      const etape = j?.steps?.find((x) => x.name.startsWith(e));
      if (etape?.conclusion !== "success") refus.push(`étape « ${e} » de « ${job} » non jouée (${etape?.conclusion ?? "absente"})`);
    }
  }
  for (const p of PREFIXES_REQUIS) if (!jobs.some((j) => j.name.startsWith(p) && j.conclusion === "success")) refus.push(`aucune tranche « ${p}… » réussie`);
  return refus;
}

/** Passage candidat : refus de forme (événement, dépôt, fichier, état, âge, tête). */
export function controlerPassage(run, teteDePr, maintenant) {
  const refus = [];
  if (run.event !== "pull_request") refus.push(`événement ${run.event}`);
  if (run.path !== FICHIER_CI) refus.push(`workflow ${run.path}`);
  if (run.repository?.full_name !== DEPOT) refus.push(`dépôt ${run.repository?.full_name}`);
  if (run.head_repository?.full_name !== DEPOT) refus.push(`PR d'un fork (${run.head_repository?.full_name})`);
  if (run.status !== "completed" || run.conclusion !== "success") refus.push(`passage ${run.status} / ${run.conclusion}`);
  if (run.head_sha !== teteDePr) refus.push(`tête ${run.head_sha} ≠ ${teteDePr}`);
  const age = maintenant - Date.parse(run.updated_at ?? run.created_at);
  if (!(age >= 0 && age <= AGE_MAX_MS)) refus.push(`passage de plus de 24 h`);
  return refus;
}

/**
 * Décision pure. `e` : { activee, evenement, ref, commitMain: { sha, arbre, parents }, passages, jobsDe(id),
 * journauxApiDe(id) → [textes], journalValidateDe(id) → texte, commitTeste(sha) → { arbre, parents }, maintenant }.
 * Les lectures peuvent lever : la décision est alors « non ».
 */
export async function decider(e) {
  const non = (motif) => ({ reprendre: false, motif });
  if (!e.activee) return non("reprise éteinte (variable CI_REPRISE_MAIN différente de « oui »)");
  if (e.evenement !== "push" || e.ref !== "refs/heads/main") return non("pas un push sur main");
  const { sha, arbre, parents } = e.commitMain;
  if (!SHA.test(sha) || !SHA.test(arbre) || parents.length !== 2) return non("le commit de main n'est pas une fusion à deux parents");
  const tete = parents[1];
  const motifs = [];
  const candidats = [...e.passages].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  for (const run of candidats) {
    const refus = controlerPassage(run, tete, e.maintenant);
    if (refus.length) { motifs.push(`${run.id} : ${refus.join(", ")}`); continue; }
    const rj = controlerJobs(await e.jobsDe(run.id));
    if (rj.length) { motifs.push(`${run.id} : ${rj.join(", ")}`); continue; }
    const journaux = await e.journauxApiDe(run.id);
    const shas = new Set(journaux.map(shaTesteDuJournal));
    if (journaux.length === 0 || shas.size !== 1 || shas.has(null)) { motifs.push(`${run.id} : commit testé introuvable ou différent selon les tranches API`); continue; }
    const teste = [...shas][0];
    if (!db3Actif(await e.journalValidateDe(run.id))) { motifs.push(`${run.id} : DB-3 non jouée`); continue; }
    const c = await e.commitTeste(teste);
    if (c.parents.length !== 2 || c.parents[0] !== parents[0]) { motifs.push(`${run.id} : le commit testé ${teste} part d'une autre base que main (${c.parents[0]} ≠ ${parents[0]})`); continue; }
    if (c.parents[1] !== tete) { motifs.push(`${run.id} : le commit testé ${teste} ne fusionne pas la tête ${tete}`); continue; }
    if (c.arbre !== arbre) { motifs.push(`${run.id} : arbre testé ${c.arbre} ≠ arbre de main ${arbre}`); continue; }
    return { reprendre: true, passage: run, teste, motif: `arbre ${arbre} identique au commit testé ${teste} par le passage ${run.id}` };
  }
  return non(motifs.length ? `aucun passage conforme : ${motifs.join(" ; ")}` : `aucun passage de PR sur la tête ${tete}`);
}

async function principal() {
  const repo = process.env.GITHUB_REPOSITORY ?? "";
  const jeton = process.env.GITHUB_TOKEN ?? "";
  const api = async (chemin, brut = false) => {
    const r = await fetch(`https://api.github.com/repos/${repo}/${chemin}`, { headers: { authorization: `Bearer ${jeton}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" } });
    if (!r.ok) throw new Error(`API ${chemin} : ${r.status}`);
    return brut ? r.text() : r.json();
  };
  let d;
  try {
    if (repo !== DEPOT) throw new Error(`dépôt ${repo}`);
    const sha = process.env.GITHUB_SHA ?? "";
    const commit = await api(`git/commits/${sha}`);
    const jobsCache = new Map();
    const jobsDe = async (id) => {
      if (!jobsCache.has(id)) jobsCache.set(id, (await api(`actions/runs/${id}/jobs?filter=latest&per_page=100`)).jobs);
      return jobsCache.get(id);
    };
    const parents = commit.parents.map((p) => p.sha);
    d = await decider({
      activee: process.env.CI_REPRISE_MAIN === "oui",
      evenement: process.env.GITHUB_EVENT_NAME,
      ref: process.env.GITHUB_REF,
      commitMain: { sha, arbre: commit.tree.sha, parents },
      passages: parents.length === 2 ? (await api(`actions/workflows/ci.yml/runs?event=pull_request&head_sha=${parents[1]}&per_page=20`)).workflow_runs : [],
      jobsDe,
      journauxApiDe: async (id) => Promise.all((await jobsDe(id)).filter((j) => j.name.startsWith("validate-api (")).map((j) => api(`actions/jobs/${j.id}/logs`, true))),
      journalValidateDe: async (id) => api(`actions/jobs/${(await jobsDe(id)).find((j) => j.name === "validate").id}/logs`, true),
      commitTeste: async (s) => { const c = await api(`git/commits/${s}`); return { arbre: c.tree.sha, parents: c.parents.map((p) => p.sha) }; },
      maintenant: Date.now(),
    });
  } catch (err) {
    d = { reprendre: false, motif: `preuve illisible, tout est joué : ${err instanceof Error ? err.message : String(err)}` };
  }
  const lien = d.passage ? d.passage.html_url : "";
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `reprendre=${d.reprendre ? "oui" : "non"}\npassage=${lien}\n`);
  const resume = d.reprendre
    ? `### Résultat repris de la CI de la PR\n\nLes jobs lourds (validate-noyau, validate-api, construction, tranches e2e, Studio V1) ne sont pas rejoués : ${d.motif}.\n\nPassage repris : ${lien}\n\nL'image de production est construite ici. La recette de nuit rejoue les tranches e2e, pas validate ni Studio V1.\n`
    : `### Tout est joué\n\n${d.motif}\n`;
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, resume);
  console.log(resume);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await principal();
