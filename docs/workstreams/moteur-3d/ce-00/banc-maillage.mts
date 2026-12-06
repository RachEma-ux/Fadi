/** Mesure CPU du noyau de projection Studio, sans DOM, navigateur ou GPU. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { arch, cpus, release } from "node:os";
import { pathToFileURL } from "node:url";
const base = "185fcbd8f464d3888b594a711d4ffdcaf51511da";
const root = resolve(process.env.FADI_SOURCE ?? process.cwd());
const dir = resolve(root, "packages/atelier-model/src/studio");
const refs = { "projections.ts": "384bec896db8b4d84618a6b7df259178a8c9d154", "mesh-3d.ts": "422265041484410e486a3a335738cd9cf7fc197b", "document-2d.ts": "f00a04bec909989448de86d643a7ccd2e57cb239" };
for (const [name, expected] of Object.entries(refs)) {
  const buf = await readFile(resolve(dir, name));
  assert.equal(createHash("sha1").update(`blob ${buf.length}\0`).update(buf).digest("hex"), expected, name);
}
const load = (name: string) => import(pathToFileURL(resolve(dir, name)).href);
const { studioMesh3dIncremental } = await load("projections.ts");
const { studioMesh3d } = await load("mesh-3d.ts");
const { newStudioDocument, applyStudioCommands } = await load("document-2d.ts");
const raw: object[] = [];
for (const size of [64, 256, 1024]) {
  const doc = applyStudioCommands(newStudioDocument("ce00"), Array.from({length:size},(_,j)=>({
    toolId: "studio.solide.boite", params: { id: `b${j}`, type:"box", placement:{origin:{x:3*(j%32),y:4*Math.floor(j/32),z:0},rotation:0},width:1,depth:2,height:1+(j%4)*.25 }
  })));
  const docB = applyStudioCommands(doc,[{ toolId:"studio.solide.deplacer", params:{id:"b1",dx:.25,dy:0,dz:0}}]);
  const refA = studioMesh3d(doc), refB = studioMesh3d(docB);
  assert.notDeepEqual(refA, refB);
  const digest = (val: unknown) => createHash("sha256").update(JSON.stringify(val)).digest("hex");
  const expected = { "froid": digest(refA), "stable": digest(refA), "edition-locale": digest(refB) };
  const cache = studioMesh3dIncremental(doc,null).cache;
  const modes = ["froid", "stable", "edition-locale"] as const;
  for (let i=-3;i<20;i++) for (let j=0;j<modes.length;j++) {
    const mode = modes[(j + i + 3) % modes.length]!;
    const start=performance.now();
    const r=studioMesh3dIncremental(mode==="edition-locale"?docB:doc,mode==="froid"?null:cache);
    const ms = performance.now()-start;
    assert.equal(digest(r.mesh), expected[mode]);
    assert.equal(r.remailles.length, mode==="froid"?size:mode==="stable"?0:1);
    assert.equal(r.invalidation.complet, mode==="froid");
    if (mode!=="froid") assert.equal(r.cache.morceaux.get("b0"),cache.morceaux.get("b0"));
    raw.push({phase:i<0?"echauffement":"mesure",i,size,mode,ms,remailles:r.remailles.length,sha256:expected[mode]});
  }
}
console.log(JSON.stringify({base,blobs:refs,type:"projection CPU sur objets natifs synthétiques",environnement:{node:process.version,arch:arch(),os:release(),cpu:cpus()[0]?.model},raw},null,2));
