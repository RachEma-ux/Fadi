// Compute Engine, lot B8.3b (CE-08, BIM) : qualification du bornage de la lecture STEP côté serveur
// (`apps/api/src/lib/sandbox-step.ts`, travailleur `sandbox-step.worker.ts`). Pour des fichiers STEP synthétiques de
// taille croissante, mesure la durée de `lireStepSandbox`, le pic de mémoire résidente du processus (travailleur compris)
// et la taille de la scène rendue. Constat seulement : aucun réglage n'est modifié.
//
// Depuis la racine : npx tsx scripts/bench/sandbox-step-bench.mts [--pieces 10,100,1000] [--cotes 64] [--out f.json]
// Fichiers synthétiques propres au banc (prismes à n côtés) : aucune donnée de projet. Ne pas lancer sur un serveur où
// tourne un job de CI.
import { writeFileSync } from "node:fs";
import { cpus, totalmem } from "node:os";
import { MoteurExact } from "../../packages/geometry-exact/src/index.ts";
import { lireStepSandbox } from "../../apps/api/src/lib/sandbox-step.ts";

const arg = (nom: string) => { const i = process.argv.indexOf(nom); return i > 0 ? process.argv[i + 1] : undefined; };
const PIECES = (arg("--pieces") ?? "10,100,1000").split(",").map(Number);
const COTES = Number(arg("--cotes") ?? 64);
const REPETITIONS = Number(arg("--reps") ?? 3);
const mio = (n: number) => +(n / 1048576).toFixed(2);
/** Médiane vraie : moyenne des deux valeurs du milieu quand le nombre de mesures est pair. */
const mediane = (xs: number[]) => { const t = [...xs].sort((a, b) => a - b), m = t.length >> 1; return t.length % 2 ? t[m]! : (t[m - 1]! + t[m]!) / 2; };

const moteur = await MoteurExact.charger();
const prisme = (i: number) => {
  const cx = (i % 40) * 3, cy = Math.floor(i / 40) * 3;
  const profil = Array.from({ length: COTES }, (_, k) => ({ x: cx + Math.cos((2 * Math.PI * k) / COTES), y: cy + Math.sin((2 * Math.PI * k) / COTES) }));
  return { nom: `P${i}`, solides: [{ extrusion: { profil, z0: 0, hauteur: 2 + (i % 7) * 0.13 } }] };
};

async function lire(octets: Buffer) {
  const base = process.memoryUsage().rss;
  let pic = base;
  const sonde = setInterval(() => { pic = Math.max(pic, process.memoryUsage().rss); }, 5);
  const t0 = performance.now();
  const r = await lireStepSandbox(octets, new AbortController().signal);
  const ms = performance.now() - t0;
  clearInterval(sonde);
  pic = Math.max(pic, process.memoryUsage().rss);
  // Mémoire rendue après l'arrêt du travailleur (délai dépassé compris) : relevée une seconde après la réponse.
  await new Promise((r) => setTimeout(r, 1000));
  const apres = process.memoryUsage().rss;
  return { ms, picMio: mio(pic), hausseMio: mio(pic - base), resteMio: mio(apres - base), code: r.ok ? "ok" : r.code, sceneMio: r.ok ? mio(Buffer.byteLength(r.contenu)) : null };
}

const resultats = [];
for (const n of PIECES) {
  const t0 = performance.now();
  const step = Buffer.from(moteur.exporterStepPieces(Array.from({ length: n }, (_, i) => prisme(i)), { horodatage: "2026-12-21T00:00:00", nomFichier: `banc-${n}.step` }));
  const ecriture = performance.now() - t0;
  const mesures = [];
  for (let k = 0; k < REPETITIONS; k++) mesures.push(await lire(step));
  const t = mesures.map((m) => m.ms).sort((a, b) => a - b);
  const ligne = {
    pieces: n, cotes: COTES, fichierMio: mio(step.length), ecritureMs: Math.round(ecriture),
    lectureMedianeMs: Math.round(mediane(t)), lectureMaxMs: Math.round(t.at(-1)!),
    picRssMio: Math.max(...mesures.map((m) => m.picMio)), hausseRssMio: Math.max(...mesures.map((m) => m.hausseMio)),
    resteApresRssMio: Math.max(...mesures.map((m) => m.resteMio)),
    code: mesures[0]!.code, sceneMio: mesures[0]!.sceneMio,
  };
  resultats.push(ligne);
  console.log(JSON.stringify(ligne));
}
const rapport = { lot: "B8.3b", date: new Date().toISOString().slice(0, 10), machine: { coeurs: cpus().length, memoireGio: +(totalmem() / 2 ** 30).toFixed(1), node: process.version }, repetitions: REPETITIONS, resultats };
const out = arg("--out");
if (out) writeFileSync(out, JSON.stringify(rapport, null, 2) + "\n");
