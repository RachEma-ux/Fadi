/** Banc CE-00 : vrai ordonnanceur, charge synthétique et Workers Node, pas le Worker Chromium Studio. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { arch, cpus, release } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";

const base = "185fcbd8f464d3888b594a711d4ffdcaf51511da";
const root = resolve(process.env.FADI_SOURCE ?? process.cwd());
const dir = "apps/web/src/modules/studio/taches";
const refs = {
  "ordonnanceur.ts": "2353aebc9a2c3da259ba4b4f45313f41e1852f70",
  "empreinte.ts": "a5f5a276f32b64bb6749e72189ea625b75431f1c",
  "transferts.ts": "86e346515d4d52e6b73f78d0f241d5a66efb37f3",
};
for (const [file, sha] of Object.entries(refs)) {
  const src = await readFile(resolve(root, dir, file));
  const hash = createHash("sha1").update(`blob ${src.length}\0`).update(src).digest("hex");
  assert.equal(hash, sha, file);
}
const load = (n: string) => import(pathToFileURL(resolve(root, dir, n)).href);
const { Ordonnanceur } = await load("ordonnanceur.ts");
const { posterAvecTransfert, assurerPossede } = await load("transferts.ts");

const code = `
const { parentPort } = require("node:worker_threads");
parentPort.on("message", ({ n, data }) => {
  const a = new Uint32Array(data);
  let s = 0x682;
  for (let i = 0; i < n; i++) s = (Math.imul(s ^ a[i % a.length], 1664525) + 1013904223) >>> 0;
  parentPort.postMessage(s);
});
`;

const sizes = { petite: 125_000, moyenne: 1_000_000, fond: 3_000_000 };
const cases = [
  { profil: "interactive-seule", charges: ["petite", "moyenne"] },
  { profil: "interactive-et-fond", charges: ["fond", "petite", "moyenne"] },
] as const;
const expected = new Map<number, number>();
const raw: object[] = [];
for (const { profil, charges } of cases) {
    const workers = [new Worker(code, { eval: true }), new Worker(code, { eval: true })];
    await Promise.all(workers.map(w => new Promise<void>((ok, fail) => { w.once("online", ok); w.once("error", fail); })));
    try {
      for (let i = -3; i < 20; i++) {
        const phase = i < 0 ? "echauffement" : "mesure";
        const t0 = performance.now();
        const events = new Map<string, Record<string, number>>();
        const ord = new Ordonnanceur({
          delaiMs: 10_000, concurrence: 2, concurrenceFond: 1, reprisesMax: 0,
          surEvenement: (e: { cle: string; etat: string }) => {
            const row = events.get(e.cle) ?? {};
            row[e.etat] = performance.now() - t0;
            events.set(e.cle, row);
          },
          executer: ({ charge, emplacement, signal }: { charge: number; emplacement: number; signal: AbortSignal }) =>
            new Promise((ok, fail) => {
              const w = workers[emplacement]!;
              const data = new Uint32Array(4096);
              for (let j = 0; j < data.length; j++) data[j] = Math.imul(j + 1, 2654435761) >>> 0;
              const clean = () => { w.off("message", done); w.off("error", error); signal.removeEventListener("abort", abort); };
              const done = (s: number) => { clean(); ok(s); };
              const error = (e: Error) => { clean(); fail(e); };
              const abort = () => error(new Error("délai ou annulation"));
              w.once("message", done); w.once("error", error);
              signal.addEventListener("abort", abort, { once: true });
              try {
                posterAvecTransfert((m: unknown, l: ArrayBuffer[]) => w.postMessage(m, l), { n: charge, data: data.buffer }, [data.buffer]);
                assert.equal(data.byteLength, 0);
                assert.throws(() => assurerPossede(data.buffer), /transféré/);
              } catch (e) { clean(); fail(e); }
            }),
        });
        const jobs = charges.map(cle => ord.soumettre({
          cle, classe: cle === "fond" ? "fond" : "interactive", nature: "banc-synthetique",
          charge: sizes[cle], empreinte: { revision: 1, parametres: cle },
        }));
        const results = await Promise.all(jobs.map(h => h.issue));
        for (const [j, r] of results.entries()) {
          const cle = charges[j]!;
          assert.equal(r.etat, "done");
          assert.equal(typeof r.valeur, "number");
          if (!expected.has(sizes[cle])) expected.set(sizes[cle], r.valeur);
          else assert.equal(r.valeur, expected.get(sizes[cle]));
          const t = events.get(cle)!;
          assert.ok(t.done >= t.running && t.running >= t.queued);
          raw.push({ phase, profil, i, cle, iterations: sizes[cle], octets: 16384, digest: r.valeur,
            attenteMs: t.running - t.queued, executionMs: t.done - t.running,
            totalMs: t.done - t.queued });
        }
      }
    } finally { await Promise.all(workers.map(w => w.terminate())); }
}
console.log(JSON.stringify({ base, blobs: refs, type: "ordonnanceur réel, charges synthétiques Workers Node", environnement: { node: process.version, arch: arch(), os: release(), cpu: cpus()[0]?.model }, raw }, null, 2));
