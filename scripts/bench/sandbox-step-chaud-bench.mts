// Compute Engine, lot B8.3c (CE-08, BIM) : banc seulement. Compare la lecture STEP du serveur telle qu'elle est (un
// travailleur neuf par lecture, `lireStepSandbox`) à un travailleur OCCT gardé chaud entre les lectures
// (`sandbox-step-chaud.worker.mts`). Mesure la durée de chaque lecture et la mémoire résidente gardée entre deux
// lectures par le travailleur chaud. Aucun code du produit n'est modifié.
//
// Depuis la racine : npx tsx scripts/bench/sandbox-step-chaud-bench.mts [--suite 10,10,150,10,10] [--out f.json]
// Fichiers synthétiques (prismes à 64 côtés) : aucune donnée de projet. Jamais sur un serveur où tourne la CI.
import { writeFileSync } from "node:fs";
import { cpus, totalmem } from "node:os";
import { Worker } from "node:worker_threads";
import { MoteurExact } from "../../packages/geometry-exact/src/index.ts";
import { lireStepSandbox } from "../../apps/api/src/lib/sandbox-step.ts";

const arg = (nom: string) => { const i = process.argv.indexOf(nom); return i > 0 ? process.argv[i + 1] : undefined; };
const SUITE = (arg("--suite") ?? "10,10,150,10,10").split(",").map(Number);
const mio = (n: number) => +(n / 1048576).toFixed(1);
const rss = () => process.memoryUsage().rss;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

const moteur = await MoteurExact.charger();
const fichiers = new Map<number, Buffer>();
const fichier = (n: number) => {
  if (!fichiers.has(n)) {
    const pieces = Array.from({ length: n }, (_, i) => ({ nom: `P${i}`, solides: [{ extrusion: {
      profil: Array.from({ length: 64 }, (_, k) => ({ x: (i % 40) * 3 + Math.cos((2 * Math.PI * k) / 64), y: Math.floor(i / 40) * 3 + Math.sin((2 * Math.PI * k) / 64) })),
      z0: 0, hauteur: 2 + (i % 7) * 0.13,
    } }] }));
    fichiers.set(n, Buffer.from(moteur.exporterStepPieces(pieces, { horodatage: "2026-12-21T00:00:00", nomFichier: `chaud-${n}.step` })));
  }
  return fichiers.get(n)!;
};
for (const n of new Set(SUITE)) fichier(n);
await pause(500);

// 1. Tel quel : un travailleur neuf par lecture.
const froid = [];
for (const n of SUITE) {
  const t0 = performance.now();
  const r = await lireStepSandbox(fichier(n), new AbortController().signal);
  froid.push({ pieces: n, fichierMio: mio(fichier(n).length), ms: Math.round(performance.now() - t0), code: r.ok ? "ok" : r.code });
  await pause(1000);
  froid.at(-1)!["rssApresMio" as never] = mio(rss()) as never;
}

// 2. Travailleur chaud : OCCT chargé une fois.
const base = rss();
const w = new Worker(new URL("./sandbox-step-chaud.worker-dev.mjs", import.meta.url), { execArgv: [] });
const attendre = () => new Promise<Record<string, number | string>>((r) => w.once("message", r));
const t0 = performance.now();
const pret = await attendre();
const chargementMs = Math.round(performance.now() - t0);
const chaud = [];
for (const n of SUITE) {
  const donnees = Uint8Array.from(fichier(n));
  const t = performance.now();
  w.postMessage(donnees, [donnees.buffer]);
  const m = await attendre();
  const ms = Math.round(performance.now() - t);
  await pause(1000);
  chaud.push({ pieces: n, ms, lectureMs: Math.round(Number(m["ms"])), code: m["genre"], rssGardeeMio: mio(rss() - base) });
}
await w.terminate();
await pause(1000);
const rapport = {
  lot: "B8.3c", date: new Date().toISOString().slice(0, 10), machine: { coeurs: cpus().length, memoireGio: +(totalmem() / 2 ** 30).toFixed(1), node: process.version },
  suite: SUITE, froid, chaud: { chargementMs, chargementTravailleurMs: Math.round(Number(pret["chargementMs"])), lectures: chaud, rssApresArretMio: mio(rss() - base) },
};
console.log(JSON.stringify(rapport, null, 1));
const out = arg("--out");
if (out) writeFileSync(out, JSON.stringify(rapport, null, 2) + "\n");
