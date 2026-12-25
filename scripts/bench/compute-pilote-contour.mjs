#!/usr/bin/env node
/**
 * Pilote CE-04 (contour de site) dans un vrai navigateur : même calcul sur le fil principal et dans un Worker.
 * Sans serveur ni base. Usage : CHROMIUM_PATH=… N=30 node scripts/bench/compute-pilote-contour.mjs
 * Contours : P.118 (exemple public), puis cercles synthétiques de 1 000 et 20 000 sommets.
 */
import { readFileSync } from "node:fs";
import os from "node:os";
import { build } from "esbuild";
import { chromium } from "playwright";

const N = Number(process.env.N ?? 30);
const ADRESSE = "http://banc.localhost";
const PILOTE = "./apps/web/src/modules/studio/taches/pilote-diagramme-ce04";
const compiler = async (contents) => (await build({
  stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "iife", platform: "browser", minify: true,
})).outputFiles[0].text;
const [page_, worker] = await Promise.all([
  compiler(`import { calculerDiagrammeSite } from "${PILOTE}"; globalThis.calculer = calculerDiagrammeSite;`),
  compiler(`import { NATURE_DIAGRAMME_SITE, calculerDiagrammeSite } from "${PILOTE}";
    import { brancher } from "./apps/web/src/lib/calcul/protocole-worker";
    brancher(self as never, { [NATURE_DIAGRAMME_SITE]: { executer: (c: never) => calculerDiagrammeSite(c) } });`),
]);
const parcelle = JSON.parse(readFileSync("apps/api/src/data/examples/p118-parcel.json", "utf8"));
const bornes = parcelle.vertexOrder.map((id) => { const { lon, lat } = parcelle.bornesWgs84FromSource.find((b) => b.id === id).wgs84; return [lon, lat]; });
const cercle = (n) => Array.from({ length: n }, (_, i) => [10 + 0.001 * Math.cos((2 * Math.PI * i) / n), 45 + 0.001 * Math.sin((2 * Math.PI * i) / n)]);
const contours = { "P.118": bornes, "1 000 sommets": cercle(1000), "20 000 sommets": cercle(20000) };

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await navigateur.newPage();
  await page.route(`${ADRESSE}/**`, (r) => {
    const js = r.request().url().endsWith("/worker.js");
    // Origine isolée : horloge au pas de 5 µs au lieu de 100 µs.
    return r.fulfill({ contentType: js ? "text/javascript" : "text/html", body: js ? worker : "<!doctype html><title>Banc</title>",
      headers: { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp" } });
  });
  await page.goto(ADRESSE);
  await page.addScriptTag({ content: page_ });
  const calculs = await page.evaluate(async ({ contours, n }) => {
    const w = new Worker("/worker.js");
    const demander = (id, charge) => new Promise((ok) => { w.onmessage = (e) => ok(e.data); w.postMessage({ id, nature: "geodata.diagramme-contour-v1", charge }); });
    const sorties = [];
    for (const [contour, anneau] of Object.entries(contours)) {
      const charge = { zone: { id: "z", revision: 1, geometrie: { type: "Polygon", coordinates: [[...anneau, anneau[0]]] } }, attendue: { zoneId: "z", revision: 1, crsSource: "OGC:CRS84" } };
      const principal = [], parWorker = [], bloque = [];
      let rendu = null, erreur = null;
      for (let i = 0; i < n; i++) {
        let d = performance.now();
        rendu = globalThis.calculer(charge);
        principal.push(performance.now() - d);
        d = performance.now();
        const attente = demander(i, charge);
        bloque.push(performance.now() - d); // copie de la demande, seul travail du fil principal
        const reponse = await attente;
        parWorker.push(performance.now() - d);
        erreur ??= reponse.erreur ?? null;
        if (!reponse.erreur && JSON.stringify(reponse.valeur) !== JSON.stringify(rendu)) erreur ??= "résultat différent";
      }
      sorties.push({ contour, sommets: anneau.length, rendu: !!rendu, erreur, principal, parWorker, bloque });
    }
    return sorties;
  }, { contours, n: N });
  const centile = (v, q) => { const t = [...v].sort((a, b) => a - b); return Math.round(t[Math.max(0, Math.ceil(q * t.length) - 1)] * 1000) / 1000; };
  const resume = (v) => ({ p50Ms: centile(v, 0.5), p95Ms: centile(v, 0.95), maxMs: centile(v, 1) });
  console.log(JSON.stringify({
    date: new Date().toISOString(), machine: `${os.cpus()[0].model} × ${os.cpus().length}`, chromium: navigateur.version(), n: N,
    calculs: calculs.map((c) => ({ ...c, principal: resume(c.principal), parWorker: resume(c.parWorker), bloque: resume(c.bloque) })),
  }, null, 2));
} finally { await navigateur.close(); }
