/**
 * Tests API du job validate découpés en tranches parallèles (ci.yml : validate-api, puis l'agrégateur validate).
 *
 * Chaque tranche a sa propre base PostGIS jetable (service du job) : les fichiers restent exécutés l'un après l'autre
 * dans une tranche (fileParallelism: false), jamais deux fichiers sur la même base en même temps.
 *
 *   node scripts/ci/tranches-api.mjs fichiers <tranche> <liste.json>
 *       fichiers de la tranche (chemins relatifs à apps/api), d'après la liste réelle de `vitest list --filesOnly --json`
 *       et scripts/ci/tranches-api.json ; la tranche « reste » prend tout fichier qu'aucune autre ne liste.
 *   node scripts/ci/tranches-api.mjs controler <tranche> <liste.json> <rapport.json> [--db3-actif]
 *       verdict de la tranche seule : fichiers exécutés = fichiers de la tranche, mêmes règles que
 *       check-api-tests-db3.mjs, restreintes aux suites DB-3 de la tranche.
 *   node scripts/ci/tranches-api.mjs fusionner <dossier> <sortie.json>
 *       agrégateur : <dossier>/api-tranche-<nom>/{rapport.json,liste.json,mode} pour chaque tranche configurée ;
 *       refuse une tranche absente ou sans rapport, des listes différentes, un mode DB-3 différent, un fichier exécuté
 *       deux fois, absent ou hors liste ; écrit le rapport réuni (lu ensuite par check-api-tests-db3.mjs) et le mode.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DB3_PENDING_SUITES, checkReport, checkReportDb3Active } from '../check-api-tests-db3.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
export const CONFIG = path.join(ICI, 'tranches-api.json');

export function relatif(nom) {
  const n = String(nom).replaceAll('\\', '/');
  const i = n.lastIndexOf('/apps/api/');
  return i === -1 ? n : n.slice(i + '/apps/api/'.length);
}

/** Liste de `vitest list --filesOnly --json` → chemins relatifs, triés. */
export function lireListe(json) {
  if (!Array.isArray(json) || json.length === 0) throw new Error('liste vitest vide ou illisible');
  return json.map((e) => relatif(e.file)).sort();
}

/** Répartition : Map nom → fichiers. Erreur si la configuration ne couvre pas la liste exactement une fois. */
export function repartir(config, liste) {
  const tranches = config?.tranches;
  if (!Array.isArray(tranches) || tranches.length === 0) throw new Error('configuration des tranches vide');
  const restes = tranches.filter((t) => t.reste);
  if (restes.length !== 1) throw new Error(`une seule tranche « reste » attendue (${restes.length})`);
  const noms = new Set();
  const pris = new Map();
  const repartition = new Map();
  const connus = new Set(liste);
  for (const t of tranches) {
    if (!/^[a-z0-9-]+$/.test(t.nom ?? '') || noms.has(t.nom)) throw new Error(`nom de tranche invalide ou répété : ${t.nom}`);
    noms.add(t.nom);
    if (t.reste) continue;
    for (const f of t.fichiers ?? []) {
      if (!connus.has(f)) throw new Error(`${f} (tranche ${t.nom}) : absent de la liste vitest — renommé ou supprimé ?`);
      if (pris.has(f)) throw new Error(`${f} : dans les tranches ${pris.get(f)} et ${t.nom}`);
      pris.set(f, t.nom);
    }
    repartition.set(t.nom, [...(t.fichiers ?? [])].sort());
  }
  repartition.set(restes[0].nom, liste.filter((f) => !pris.has(f)));
  return repartition;
}

function compte(rapport) {
  const suites = rapport.testResults ?? [];
  const tests = suites.reduce((n, s) => n + (s.assertionResults ?? []).length, 0);
  const reussis = suites.reduce((n, s) => n + (s.assertionResults ?? []).filter((a) => a.status === 'passed').length, 0);
  return { fichiers: suites.length, tests, reussis };
}

function couverture(executes, attendus) {
  const erreurs = [];
  const vus = new Set();
  for (const f of executes) {
    if (vus.has(f)) erreurs.push(`${f} : exécuté deux fois`);
    vus.add(f);
  }
  const attendu = new Set(attendus);
  for (const f of attendus) if (!vus.has(f)) erreurs.push(`${f} : attendu, non exécuté`);
  for (const f of vus) if (!attendu.has(f)) erreurs.push(`${f} : exécuté hors de la liste attendue`);
  return erreurs;
}

/** Verdict d'une tranche seule. */
export function controlerTranche(rapport, fichiers, db3Actif) {
  if (!rapport || !Array.isArray(rapport.testResults)) return ['rapport Vitest de la tranche illisible'];
  const erreurs = couverture(rapport.testResults.map((s) => relatif(s.name)), fichiers);
  const dedans = new Set(fichiers);
  const pending = DB3_PENDING_SUITES.filter((s) => dedans.has(s));
  const r = rapport.testResults.length ? rapport : { testResults: [] };
  if (r.testResults.length === 0) return [...erreurs, 'aucun fichier exécuté'];
  const v = db3Actif ? checkReportDb3Active(r, pending) : checkReport(r, pending);
  return [...erreurs, ...v.errors];
}

/** Agrégation : entrées = [{ nom, rapport, liste, mode }] (rapport, liste ou mode absents si non produits). */
export function fusionner(config, entrees) {
  const erreurs = [];
  const noms = (config.tranches ?? []).map((t) => t.nom);
  const parNom = new Map(entrees.map((e) => [e.nom, e]));
  for (const nom of noms) {
    const e = parNom.get(nom);
    if (!e) erreurs.push(`tranche ${nom} : aucun artefact (annulée, sautée ou échouée avant son rapport)`);
    else {
      if (!e.rapport || !Array.isArray(e.rapport.testResults)) erreurs.push(`tranche ${nom} : sans rapport Vitest`);
      if (!e.liste) erreurs.push(`tranche ${nom} : sans liste des fichiers`);
      if (e.mode !== 'db3' && e.mode !== 'garde') erreurs.push(`tranche ${nom} : mode DB-3 inconnu (${e.mode ?? 'absent'})`);
    }
  }
  for (const e of entrees) if (!noms.includes(e.nom)) erreurs.push(`artefact ${e.nom} : tranche inconnue de la configuration`);
  if (erreurs.length) return { erreurs };
  const listes = noms.map((n) => JSON.stringify(parNom.get(n).liste));
  if (new Set(listes).size !== 1) erreurs.push('les tranches n\'ont pas vu la même liste de fichiers (commits différents ?)');
  const modes = new Set(noms.map((n) => parNom.get(n).mode));
  if (modes.size !== 1) erreurs.push(`modes DB-3 différents selon les tranches : ${[...modes].join(', ')}`);
  const liste = parNom.get(noms[0]).liste;
  let repartition;
  try { repartition = repartir(config, liste); } catch (err) { erreurs.push(err.message); }
  if (erreurs.length) return { erreurs };
  for (const nom of noms) {
    const executes = parNom.get(nom).rapport.testResults.map((s) => relatif(s.name));
    for (const m of couverture(executes, repartition.get(nom))) erreurs.push(`tranche ${nom} : ${m}`);
  }
  const testResults = noms.flatMap((n) => parNom.get(n).rapport.testResults);
  for (const m of couverture(testResults.map((s) => relatif(s.name)), liste)) erreurs.push(`ensemble : ${m}`);
  const rapport = { testResults };
  return { erreurs, rapport, mode: [...modes][0], stats: { ...compte(rapport), liste: liste.length } };
}

const lireJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const lireSi = (f, lire) => (fs.existsSync(f) ? lire(f) : undefined);

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [cmd, ...args] = process.argv.slice(2);
  const config = lireJson(CONFIG);
  try {
    if (cmd === 'fichiers' && args.length === 2) {
      const r = repartir(config, lireListe(lireJson(args[1])));
      if (!r.has(args[0])) throw new Error(`tranche inconnue : ${args[0]}`);
      if (r.get(args[0]).length === 0) throw new Error(`tranche ${args[0]} : aucun fichier`);
      process.stdout.write(`${r.get(args[0]).join('\n')}\n`);
    } else if (cmd === 'controler' && args.length >= 3) {
      const r = repartir(config, lireListe(lireJson(args[1])));
      const fichiers = r.get(args[0]);
      if (!fichiers) throw new Error(`tranche inconnue : ${args[0]}`);
      const rapport = lireJson(args[2]);
      const erreurs = controlerTranche(rapport, fichiers, args.includes('--db3-actif'));
      const c = compte(rapport);
      console.log(`tranche ${args[0]} : ${c.fichiers}/${fichiers.length} fichier(s), ${c.reussis}/${c.tests} test(s) réussis`);
      if (erreurs.length) { for (const e of erreurs) console.error(`✗ ${e}`); process.exit(1); }
    } else if (cmd === 'fusionner' && args.length === 2) {
      const entrees = fs.readdirSync(args[0], { withFileTypes: true })
        .filter((d) => d.isDirectory() && d.name.startsWith('api-tranche-'))
        .map((d) => {
          const dir = path.join(args[0], d.name);
          return {
            nom: d.name.slice('api-tranche-'.length),
            rapport: lireSi(path.join(dir, 'rapport.json'), lireJson),
            liste: lireSi(path.join(dir, 'liste.json'), (f) => lireListe(lireJson(f))),
            mode: lireSi(path.join(dir, 'mode'), (f) => fs.readFileSync(f, 'utf8').trim()),
          };
        });
      const { erreurs, rapport, mode, stats } = fusionner(config, entrees);
      if (erreurs.length) { for (const e of erreurs) console.error(`✗ ${e}`); process.exit(1); }
      fs.writeFileSync(args[1], JSON.stringify(rapport));
      fs.writeFileSync(`${args[1]}.mode`, `${mode}\n`);
      console.log(`API réunie : ${stats.fichiers}/${stats.liste} fichier(s) de la liste vitest, ${stats.reussis}/${stats.tests} test(s) réussis, mode ${mode}, ${entrees.length} tranche(s).`);
    } else {
      console.error('usage : tranches-api.mjs fichiers <tranche> <liste.json> | controler <tranche> <liste.json> <rapport.json> [--db3-actif] | fusionner <dossier> <sortie.json>');
      process.exit(2);
    }
  } catch (err) {
    console.error(`✗ ${err.message}`);
    process.exit(1);
  }
}
