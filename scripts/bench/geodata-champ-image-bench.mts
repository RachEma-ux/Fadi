// Compute Engine, lot B8.1 (CE-08) : banc des calculs GeoData du fil principal, en constat (aucun gain revendiqué avant
// la méthode de mesure B7c). Depuis la racine : npx tsx scripts/bench/geodata-champ-image-bench.mts [--out f.json]
// Grilles et indicateurs synthétiques, propres au banc : aucune donnée de projet.
import { writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { execSync } from "node:child_process";
import { bornesValeurs, copieTransferable, grilleDuPas, grilleTypeeDuPas, imageGrille, imageGrilleTypee } from "../../apps/web/src/modules/geodata/champs-ops.ts";
import { colorationIndicateur } from "../../apps/web/src/modules/geodata/composition-ops.ts";

const REPETITIONS = 7;
const mediane = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
const chrono = (f: () => unknown): { medianeMs: number; minMs: number; maxMs: number } => {
  f(); // chauffe
  const t = Array.from({ length: REPETITIONS }, () => { const t0 = performance.now(); f(); return performance.now() - t0; });
  return { medianeMs: +mediane(t).toFixed(2), minMs: +Math.min(...t).toFixed(2), maxMs: +Math.max(...t).toFixed(2) };
};

const grilles = [256, 512, 1024, 2048].map((n) => {
  const values = Array.from({ length: n * n }, (_, i) => (i % 101 === 0 ? null : Math.sin(i / 997) * 10));
  const pas = { instant: "2026-01-01T00:00:00Z", grille: { x0: 0, y0: 0, dx: 1, dy: 1, width: n, height: n, values } } as Parameters<typeof grilleDuPas>[0];
  const bornes = bornesValeurs([pas])!;
  const typee = grilleTypeeDuPas(pas);
  // Copie de la demande vers le Worker (l'hôte ne transfère jamais une charge) : tableau de nombres ou null, copié en entier.
  return { cellules: `${n}×${n}`, imageGrille: chrono(() => imageGrille(grilleDuPas(pas), bornes)), bornesValeurs: chrono(() => bornesValeurs([pas])),
    structuredClonePas: chrono(() => structuredClone(pas)),
    // Lot B8.1-c : grille typée préparée une fois par pas, puis à chaque demande copie typée transférée (le transfert
    // lui-même ne copie rien ; structuredClone avec transfert le simule dans le même fil).
    grilleTypeeUneFoisParPas: chrono(() => grilleTypeeDuPas(pas)),
    copieTypeeEtTransfert: chrono(() => { const c = copieTransferable(typee); return structuredClone(c.grille, { transfer: c.tampons }); }),
    imageGrilleTypee: chrono(() => imageGrilleTypee(typee, bornes)) };
});
const indicateurs = [1_000, 10_000, 50_000].map((n) => {
  const vs = new Map(Array.from({ length: n }, (_, i) => [`c${i}`, i % 37 === 0 ? { valeur: null, motifAbsence: "non-publiee" } : { valeur: (i * 7919) % 10007, motifAbsence: null }]));
  return { codes: n, colorationIndicateur: chrono(() => colorationIndicateur(vs as unknown as Parameters<typeof colorationIndicateur>[0], "u")) };
});
const sha = (() => { try { return execSync("git rev-parse --short=8 HEAD", { encoding: "utf8" }).trim(); } catch { return null; } })();
const rapport = { banc: "geodata-champ-image", commit: sha, node: process.version, processeurs: cpus().length, modele: cpus()[0]?.model ?? null, repetitions: REPETITIONS, grilles, indicateurs };
console.log(JSON.stringify(rapport, null, 2));
const i = process.argv.indexOf("--out");
if (i > 0 && process.argv[i + 1]) writeFileSync(process.argv[i + 1]!, `${JSON.stringify(rapport, null, 2)}\n`);
