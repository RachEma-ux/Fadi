// Compute Engine, lot B8.4a (CE-08, visites) : banc du graphe de visite de la Planche. `construireGrapheVisite` est
// recalculé sur le fil principal (useMemo de `apps/web/src/modules/sandbox/planche/visite-immersive.tsx`) à chaque
// changement du modèle ou de l'état des travaux ; `niveauxTries` aussi. Constat seulement : la règle B8.4 (visa du
// coordinateur, 21.12.2026) ne déplace le calcul dans un Worker que si son p95 atteint 50 ms sur le plus grand modèle
// plausible.
//
// Depuis la racine : npx tsx scripts/bench/planche-visite-bench.mts [--out f.json] [--tailles "n,r,c;…"]
// Modèles synthétiques propres au banc, aucune donnée de projet : n niveaux de 3 m ; sur chaque niveau, r rangées de
// c locaux de 4 × 4 m, séparés par des murs de 0,2 m percés d'une porte ; entre deux niveaux, un escalier attesté
// relie un local de départ et un local d'arrivée posés à l'écart. Le dépôt ne contient aucune Planche de P.118.
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { execSync } from "node:child_process";
import {
  ajouterNiveau, ajouterRectangle, construireGrapheVisite, creerLocal, modeleVide, modifierSolFini, niveauxTries, poserBaie,
  poserEscalier, poserMurs, rattacherAuNiveau, v3, type Modele,
} from "../../packages/sandbox-planche-model/src/index.ts";

const REPETITIONS = 21;
const SEUIL_P95_MS = 50;
const arg = (nom: string) => { const i = process.argv.indexOf(nom); return i > 0 ? process.argv[i + 1] : undefined; };

function ok<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw new Error(JSON.stringify(r).slice(0, 300));
  return r as Extract<T, { ok: true }>;
}

function local(m: Modele, numero: string, x: number, y: number, z: number): Modele {
  const sol = ajouterRectangle(m, v3(x, y, z), v3(4, 0, 0), v3(0, 4, 0)).modele;
  const face = Object.keys(sol.racine.faces).find((id) => !m.racine.faces[id]);
  if (!face) throw new Error("face de sol absente");
  return ok(creerLocal(sol, face, { numero, nom: numero, hauteur: 3 })).modele;
}

/** n niveaux, r rangées × c locaux par niveau, une porte entre deux locaux voisins d'une rangée, un escalier par étage. */
export function construire(n: number, r: number, c: number): Modele {
  let m = modeleVide();
  const niveaux: string[] = [];
  for (let k = 0; k < n; k++) {
    const nv = ok(ajouterNiveau(m, { nom: `N${k}`, altitude: 3 * k, hauteur: 3 }));
    m = ok(modifierSolFini(nv.modele, nv.id, 0)).modele;
    niveaux.push(nv.id);
  }
  for (let k = 0; k < n; k++) {
    const z = 3 * k;
    for (let i = 0; i < r; i++) {
      const y = 6 * i;
      for (let j = 0; j < c; j++) m = local(m, `${k}.${i}.${j}`, 4.2 * j, y, z);
      for (let j = 1; j < c; j++) {
        const x = 4.2 * j - 0.1;
        const avant = new Set(Object.keys(m.racine.occurrences));
        const mur = ok(poserMurs(m, [[v3(x, y, z), v3(x, y + 4, z)]], { epaisseur: 0.2, hauteur: 3, reference: "axe" }));
        // Le mur est rattaché à son niveau : sans niveau, une porte d'un bâtiment à étages superposés ne se raccorde pas
        // (deux locaux candidats, un par niveau).
        const nouvelles = Object.keys(mur.modele.racine.occurrences).filter((o) => !avant.has(o));
        const r = rattacherAuNiveau(mur.modele, nouvelles, niveaux[k]!);
        if (!("modele" in r)) throw new Error(`rattachement : ${r.erreur}`);
        m = ok(poserBaie(r.modele, mur.ids[0]!, { genre: "porte", distance: 1, largeur: 1, hauteur: 2.1, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" })).modele;
      }
    }
  }
  // Escaliers attestés, à l'écart des rangées (y négatifs) : départ au niveau k, arrivée au niveau k + 1.
  for (let k = 0; k + 1 < n; k++) {
    const y = -10 * (k + 1);
    m = local(m, `E${k}a`, -4, y - 2, 3 * k);
    m = local(m, `E${k}b`, 4, y - 2, 3 * k + 3);
    m = ok(poserEscalier(m, v3(0, y, 3 * k), v3(4, y, 3 * k), { depart: niveaux[k]!, arrivee: niveaux[k + 1]!, largeur: 1, contremarches: 15, paillasse: 0.2 })).modele;
  }
  return m;
}

const quantile = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.ceil(q * xs.length) - 1)]!;
function chrono(f: () => unknown) {
  f();
  const t = Array.from({ length: REPETITIONS }, () => { const t0 = performance.now(); f(); return performance.now() - t0; });
  return { medianeMs: +quantile(t, 0.5).toFixed(2), p95Ms: +quantile(t, 0.95).toFixed(2), maxMs: +Math.max(...t).toFixed(2) };
}

const tailles = (arg("--tailles") ?? "1,1,4;2,3,6;3,6,8;4,8,10").split(";").map((s) => s.split(",").map(Number) as [number, number, number]);
const mesures = tailles.map(([n, r, c]) => {
  const t0 = performance.now();
  const m = construire(n, r, c);
  const construction = performance.now() - t0;
  const g = construireGrapheVisite(m);
  const empreinte = createHash("sha256").update(JSON.stringify(g, (_k, v) => (typeof v === "function" ? undefined : v))).digest("hex");
  const mesure = {
    modele: { niveaux: n, rangees: r, colonnes: c, faces: Object.keys(m.racine.faces).length },
    graphe: { locaux: g.locaux.length, liaisons: g.liaisons.length, indisponibilites: g.indisponibilites.length, empreinte },
    constructionDuModeleMs: Math.round(construction),
    construireGrapheVisite: chrono(() => construireGrapheVisite(m)),
    construireGrapheVisiteEnTravaux: chrono(() => construireGrapheVisite(m, { etat: "existant" })),
    niveauxTries: chrono(() => niveauxTries(m)),
  };
  console.error(`${n}×${r}×${c} : ${g.locaux.length} locaux, p95 ${mesure.construireGrapheVisite.p95Ms} ms`);
  return { ...mesure, seuilFranchi: mesure.construireGrapheVisite.p95Ms >= SEUIL_P95_MS };
});
const commit = (() => { try { return execSync("git rev-parse --short=8 HEAD", { encoding: "utf8" }).trim(); } catch { return null; } })();
const rapport = {
  banc: "planche-visite", commit, node: process.version, processeurs: cpus().length, processeur: cpus()[0]?.model ?? null,
  repetitions: REPETITIONS, seuilP95Ms: SEUIL_P95_MS, modeleP118: "absent du dépôt (aucune Planche de P.118) : non mesuré", mesures,
};
console.log(JSON.stringify(rapport, null, 2));
const out = arg("--out");
if (out) writeFileSync(out, JSON.stringify(rapport, null, 2) + "\n");
